import { inRange, type BodyEntry, type BodyMetric } from './body';
import { fromISODate, isISODate } from './dates';
import { db, getSettings } from './db';
import { t } from './i18n';
import { OPTIONAL_NUTRIENTS, parseNum } from './nutrition';
import { mealLabel, mealsOf, type Entry, type Meal, type MealId, type Nutrients } from './types';

// MyFitnessPal only exports totals per meal and day, not the foods.

export interface MfpMeal {
  date: string;
  meal: string;
  per100: Nutrients;
}

export type MfpBody = Omit<BodyEntry, 'updatedAt'>;

export interface MfpExport {
  meals: MfpMeal[];
  // kg and cm
  body: MfpBody[];
  // Only the exercise file says, with a Kilograms or Pounds column.
  unit?: 'kg' | 'lb';
}

// Old exports leave multi-line notes unquoted.
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

// some headers have a unit and some don't: "Fat (g)", "Saturated Fat"
const columnKey = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)$/, '');

const round = (n: number, decimals = 1) => Math.round(n * 10 ** decimals) / 10 ** decimals;

const KJ_PER_KCAL = 4.184;
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', ...OPTIONAL_NUTRIENTS] as const;
type Totals = Required<Nutrients>;

function readNutrition(header: string[], rows: string[][]): MfpMeal[] {
  const col = (name: string) => header.indexOf(name);
  const [date, meal, kcal, kj] = ['date', 'meal', 'calories', 'kilojoules'].map(col);
  const cols = {
    protein: col('protein'),
    carbs: col('carbohydrates'),
    fat: col('fat'),
    sugar: col('sugar'),
    fiber: col('fiber'),
    satFat: col('saturated fat'),
    sodium: col('sodium'),
  };
  const num = (row: string[], i: number) => Math.max(0, parseNum(row[i]) ?? 0);

  // Exports with a Time column can have several rows for one meal.
  const meals = new Map<string, { date: string; meal: string; totals: Totals }>();
  for (const row of rows) {
    const name = row[meal]?.trim();
    const energy = parseNum(row[kcal >= 0 ? kcal : kj]);
    if (!isISODate(row[date]) || !name || energy == null || energy < 0) continue;
    const n: Totals = {
      kcal: kcal >= 0 ? energy : energy / KJ_PER_KCAL,
      protein: num(row, cols.protein),
      carbs: num(row, cols.carbs),
      fat: num(row, cols.fat),
      sugar: num(row, cols.sugar),
      fiber: num(row, cols.fiber),
      satFat: num(row, cols.satFat),
      salt: (num(row, cols.sodium) * 2.5) / 1000,
    };
    const key = `${row[date]}|${name}`;
    const seen = meals.get(key);
    if (seen) for (const k of NUTRIENTS) seen.totals[k] += n[k];
    else meals.set(key, { date: row[date], meal: name, totals: n });
  }

  const out: MfpMeal[] = [];
  for (const { totals, ...m } of meals.values()) {
    if (!totals.kcal && !totals.protein && !totals.carbs && !totals.fat) continue;
    const per100: Nutrients = {
      kcal: round(totals.kcal),
      protein: round(totals.protein),
      carbs: round(totals.carbs),
      fat: round(totals.fat),
    };
    // untracked nutrients come as 0
    for (const k of OPTIONAL_NUTRIENTS) if (totals[k] > 0) per100[k] = round(totals[k], k === 'salt' ? 2 : 1);
    out.push({ ...m, per100 });
  }
  return out;
}

// Custom measurements are named by the user, like "Fitbit body fat %".
const METRIC_COLUMNS: [RegExp, BodyMetric][] = [
  [/^weight$/, 'weight'],
  [/body ?fat/, 'fat'],
  [/^waist$/, 'waist'],
  [/^hips?$/, 'hips'],
  [/^neck$/, 'neck'],
  [/^chest$/, 'chest'],
  [/^(upper )?arms?$|^biceps?$/, 'arm'],
  [/^thighs?$/, 'thigh'],
];

const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;

function metricColumns(header: string[]): (BodyMetric | undefined)[] {
  return header.map((h) => METRIC_COLUMNS.find(([re]) => re.test(h))?.[1]);
}

// The export doesn't give a length unit.
function readMeasurements(header: string[], rows: string[][], unit: 'kg' | 'lb'): MfpBody[] {
  const metrics = metricColumns(header);
  const days = new Map<string, MfpBody>();
  for (const row of rows) {
    const date = row[0];
    if (!isISODate(date)) continue;
    const day = days.get(date) ?? { date };
    metrics.forEach((metric, i) => {
      const v = parseNum(row[i]);
      if (!metric || v == null || day[metric] != null) return;
      const value = metric === 'fat' || unit === 'kg' ? v : v * (metric === 'weight' ? KG_PER_LB : CM_PER_INCH);
      if (inRange(metric, value)) day[metric] = round(value, 2);
    });
    if (Object.keys(day).length > 1) days.set(date, day);
  }
  return [...days.values()];
}

export function parseMfp(texts: string[]): MfpExport | null {
  const meals: MfpMeal[] = [];
  const measurements: { header: string[]; rows: string[][] }[] = [];
  let unit: MfpExport['unit'];
  let found = false;
  for (const text of texts) {
    const [head = [], ...rows] = parseCsv(text);
    const header = head.map(columnKey);
    if (header[0] !== 'date') continue;
    if (header.includes('meal') && (header.includes('calories') || header.includes('kilojoules'))) {
      // Two exports can cover the same days.
      const seen = new Set(meals.map((m) => `${m.date}|${m.meal}`));
      meals.push(...readNutrition(header, rows).filter((m) => !seen.has(`${m.date}|${m.meal}`)));
      found = true;
    } else if (header.includes('exercise')) {
      unit = header.includes('pounds') ? 'lb' : header.includes('kilograms') ? 'kg' : unit;
    } else if (metricColumns(header).some(Boolean)) {
      measurements.push({ header, rows });
      found = true;
    }
  }
  if (!found) return null;
  const days = new Map<string, MfpBody>();
  for (const m of measurements) {
    for (const day of readMeasurements(m.header, m.rows, unit ?? 'kg')) {
      days.set(day.date, { ...day, ...days.get(day.date) });
    }
  }
  return { meals, body: [...days.values()], unit };
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

export async function readMfpFiles(files: Iterable<Blob>): Promise<MfpExport> {
  const texts: string[] = [];
  try {
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isZip(bytes)) {
        texts.push(decode(bytes));
        continue;
      }
      const { unzipSync } = await import('fflate');
      const csvs = unzipSync(bytes, { filter: (f) => /\.csv$/i.test(f.name) });
      texts.push(...Object.values(csvs).map(decode));
    }
  } catch {
    throw new Error(t('mfp.notExport'));
  }
  const data = parseMfp(texts);
  if (!data) throw new Error(t('mfp.notExport'));
  return data;
}

// Either app may be in English or Norwegian.
const BUILT_IN_NAMES: Record<string, MealId> = {
  breakfast: 'breakfast',
  frokost: 'breakfast',
  lunch: 'lunch',
  lunsj: 'lunch',
  dinner: 'dinner',
  middag: 'dinner',
  snacks: 'snacks',
  snack: 'snacks',
  mellommåltid: 'snacks',
};

export function mapMeals(
  names: string[],
  meals: Meal[],
  newId: (i: number) => string,
): { ids: Map<string, MealId>; added: Meal[] } {
  const ids = new Map<string, MealId>();
  const added: Meal[] = [];
  for (const name of names) {
    if (ids.has(name)) continue;
    const lower = name.toLocaleLowerCase();
    const all = [...meals, ...added];
    const match =
      all.find((m) => mealLabel(m.id, all).toLocaleLowerCase() === lower) ??
      // A renamed built-in meal no longer answers to its default name.
      all.find((m) => m.id === BUILT_IN_NAMES[lower] && !m.name?.trim());
    if (match) {
      ids.set(name, match.id);
      continue;
    }
    const meal = { id: newId(added.length), name };
    added.push(meal);
    ids.set(name, meal.id);
  }
  return { ids, added };
}

export const MFP_FOOD_ID = 'mfp';

// `order` keeps createdAt unique.
function toEntry(m: MfpMeal, meal: MealId, order: number): Entry {
  return {
    date: m.date,
    meal,
    foodId: MFP_FOOD_ID,
    name: 'MyFitnessPal',
    source: 'quick',
    grams: 100,
    per100: m.per100,
    createdAt: fromISODate(m.date).getTime() + order,
  };
}

export const countDays = (meals: MfpMeal[]) => new Set(meals.map((m) => m.date)).size;

export interface MfpResult {
  days: number;
  skipped: number;
  body: number;
  meals: Meal[];
}

// Days that already have something are left alone, for food and body separately.
export async function importMfp(data: MfpExport, now = Date.now()): Promise<MfpResult> {
  return db.transaction('rw', [db.entries, db.body, db.settings], async () => {
    const logged = new Set((await db.entries.orderBy('date').uniqueKeys()) as string[]);
    const fresh = data.meals.filter((m) => !logged.has(m.date));

    const settings = await getSettings();
    const current = mealsOf(settings);
    const { ids, added } = mapMeals(
      fresh.map((m) => m.meal),
      current,
      (i) => `custom-${now.toString(36)}-${i}`,
    );
    if (added.length) await db.settings.put({ ...settings, meals: [...current, ...added] });
    await db.entries.bulkAdd(fresh.map((m, i) => toEntry(m, ids.get(m.meal)!, i)));

    const measured = new Set((await db.body.toCollection().primaryKeys()) as string[]);
    const body = data.body.filter((b) => !measured.has(b.date)).map((b) => ({ ...b, updatedAt: now }));
    await db.body.bulkAdd(body);

    return {
      days: countDays(fresh),
      skipped: countDays(data.meals) - countDays(fresh),
      body: body.length,
      meals: added,
    };
  });
}
