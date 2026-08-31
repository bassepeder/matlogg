// Run with `pnpm foods`.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const API = 'https://www.matvaretabellen.no/api';
const OUT_DIR = new URL('../public/data/', import.meta.url);
const OUT = new URL('matvaretabellen.json', OUT_DIR);
const NAMES_OUT = new URL('../src/lib/portion-names.en.json', import.meta.url);
const GROUPS_OUT = new URL('../src/lib/mvt-groups.json', import.meta.url);

interface ApiQuantity {
  quantity?: number;
}
interface ApiPortion {
  id?: string;
  portionName: string;
  unit: string;
  quantity: number;
}
interface ApiFood {
  foodId: string;
  foodName: string;
  foodGroupId?: string;
  calories?: ApiQuantity;
  energy?: ApiQuantity;
  constituents?: { nutrientId: string; quantity?: number }[];
  portions?: ApiPortion[];
  searchKeywords?: string[];
}

// keep in sync with MvtRow in src/lib/matvaretabellen.ts
interface Row {
  id: string;
  n: string;
  en?: string;
  g?: string;
  k: number;
  p: number;
  c: number;
  f: number;
  fi?: number;
  su?: number;
  sf?: number;
  sa?: number;
  po?: [string, number][];
  kw?: string;
}

interface Table {
  source: string;
  fetchedAt: string;
  foods: Row[];
}

async function get(path: string): Promise<{ foods: ApiFood[] }> {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as { foods: ApiFood[] };
}

const round1 = (n: number | undefined): number | undefined => (n == null ? undefined : Math.round(n * 10) / 10);
const nutrient = (food: ApiFood, id: string): number | undefined =>
  food.constituents?.find((c) => c.nutrientId === id)?.quantity;

async function previous(): Promise<Table | null> {
  try {
    return JSON.parse(await readFile(OUT, 'utf8')) as Table;
  } catch {
    return null;
  }
}

function toRow(f: ApiFood, e: ApiFood | undefined, kcal: number, portionNamesEn: Record<string, string>): Row {
  const sodiumMg = nutrient(f, 'Na');
  const portions = (f.portions ?? [])
    .filter((p) => p.unit === 'g' && p.quantity > 0)
    .map((p): [string, number] => {
      const enName = e?.portions?.find((x) => x.id === p.id)?.portionName;
      if (enName && enName !== p.portionName) portionNamesEn[p.portionName] = enName;
      return [p.portionName, round1(p.quantity) ?? 0];
    });

  const row: Row = {
    id: f.foodId,
    n: f.foodName.trim(),
    en: e?.foodName?.trim(),
    g: f.foodGroupId,
    k: Math.round(kcal),
    p: round1(nutrient(f, 'Protein')) ?? 0,
    c: round1(nutrient(f, 'Karbo')) ?? 0,
    f: round1(nutrient(f, 'Fett')) ?? 0,
    fi: round1(nutrient(f, 'Fiber')),
    su: round1(nutrient(f, 'Mono+Di')),
    sf: round1(nutrient(f, 'Mettet')),
    sa: round1(nutrient(f, 'NaCl') ?? (sodiumMg != null ? (sodiumMg * 2.5) / 1000 : undefined)),
    po: portions.length ? portions : undefined,
    kw: f.searchKeywords?.length ? f.searchKeywords.join(' ') : undefined,
  };
  // undefined values are dropped, keeps the file small
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as unknown as Row;
}

function names(rows: Row[], max = 8): string {
  const shown = rows
    .slice(0, max)
    .map((r) => r.n)
    .join(', ');
  return rows.length > max ? `${shown} and ${rows.length - max} more` : shown;
}

function report(before: Table | null, after: Row[]): void {
  if (!before) {
    console.log('No earlier copy to compare with.');
    return;
  }
  const old = new Map(before.foods.map((r) => [r.id, r]));
  const now = new Map(after.map((r) => [r.id, r]));
  const added = after.filter((r) => !old.has(r.id));
  const removed = before.foods.filter((r) => !now.has(r.id));
  const changed = after.filter((r) => old.has(r.id) && JSON.stringify(old.get(r.id)) !== JSON.stringify(r));

  console.log(
    `Since ${before.fetchedAt}: ${added.length} added, ${removed.length} removed, ${changed.length} changed.`,
  );
  if (added.length) console.log(`  Added: ${names(added)}`);
  if (removed.length) console.log(`  Removed: ${names(removed)}`);
  if (changed.length) console.log(`  Changed: ${names(changed)}`);
}

const before = await previous();
const [nb, en] = await Promise.all([get('nb/foods.json'), get('en/foods.json')]);
const enById = new Map(en.foods.map((f) => [f.foodId, f]));

const foods: Row[] = [];
const skipped: string[] = [];
const portionNamesEn: Record<string, string> = {};

for (const f of nb.foods) {
  const kcal = f.calories?.quantity ?? (f.energy?.quantity != null ? f.energy.quantity / 4.184 : undefined);
  if (kcal == null) {
    skipped.push(f.foodName);
    continue;
  }
  foods.push(toRow(f, enById.get(f.foodId), kcal, portionNamesEn));
}

foods.sort((a, b) => a.n.localeCompare(b.n, 'nb'));

const table: Table = {
  source: 'Matvaretabellen, Mattilsynet (www.matvaretabellen.no)',
  fetchedAt: new Date().toISOString().slice(0, 10),
  foods,
};
const body = JSON.stringify(table);
await mkdir(OUT_DIR, { recursive: true });
await writeFile(OUT, body);

const sortedNames = Object.fromEntries(Object.entries(portionNamesEn).sort(([a], [b]) => a.localeCompare(b, 'nb')));
await writeFile(NAMES_OUT, JSON.stringify(sortedNames, null, 2) + '\n');

// The app picks an emoji from the food group before the table itself has loaded.
const groups: Record<string, string[]> = {};
for (const r of foods) if (r.g) (groups[r.g] ??= []).push(r.id);
await writeFile(GROUPS_OUT, JSON.stringify(groups, null, 2) + '\n');

console.log(`Wrote ${foods.length} foods (${(body.length / 1024).toFixed(0)} KB) to ${OUT.pathname}`);
if (skipped.length) console.log(`Skipped ${skipped.length} without energy data: ${skipped.join(', ')}`);
report(before, foods);
