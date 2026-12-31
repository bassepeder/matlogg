import { inRange, type BodyEntry } from './body';
import { addDays, isISODate, todayISO } from './dates';
import { db, getSettings, saveSettings } from './db';
import { isDemo } from './demo';
import { t } from './i18n';
import { apiUrl } from './lookup';
import { goalsOn } from './nutrition';
import { flipDay, isTrainingDay, splits } from './training';
import type { Settings } from './types';

export const GARMIN_KEY_URL = 'https://connect.garmin.com/app/settings/personalApiToken';

async function call(path: string, authorization: string, method = 'GET'): Promise<Response> {
  try {
    return await fetch(`${apiUrl()}/garmin${path}`, {
      method,
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error(t('claude.unreachable'));
  }
}

class RejectedKey extends Error {}

// Garmin's tokens last 24 hours.
const TOKEN_MS = 23 * 60 * 60_000;
let token: { key: string; value: string; at: number } | undefined;

async function getToken(key: string): Promise<string> {
  if (token?.key === key && Date.now() - token.at < TOKEN_MS) return token.value;
  const res = await call('/personalapitoken-service/personal-api/personal-api-key/token', `ApiKey ${key}`, 'POST');
  if (res.status === 401) throw new RejectedKey(t('garmin.rejected'));
  if (!res.ok) throw new Error(t('claude.failed'));
  token = { key, value: (await res.text()).trim(), at: Date.now() };
  return token.value;
}

async function get(path: string, bearer: string): Promise<unknown> {
  const res = await call(path, `Bearer ${bearer}`);
  if (res.status === 401) token = undefined;
  if (!res.ok) throw new Error(t('claude.failed'));
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

type WeighIn = Pick<BodyEntry, 'date' | 'weight' | 'fat'>;

interface WeightRange {
  dailyWeightSummaries?: { summaryDate: string; latestWeight?: { weight?: number; bodyFat?: number } }[];
}

export function readWeighIns(raw: unknown): WeighIn[] {
  return ((raw as WeightRange | null)?.dailyWeightSummaries ?? []).flatMap(({ summaryDate, latestWeight }) => {
    const { weight = 0, bodyFat = 0 } = latestWeight ?? {};
    // Garmin documents kilos but has been seen sending grams.
    const kg = weight > 1000 ? weight / 1000 : weight;
    if (!isISODate(summaryDate) || !inRange('weight', kg)) return [];
    const day: WeighIn = { date: summaryDate, weight: Math.round(kg * 100) / 100 };
    if (inRange('fat', bodyFat)) day.fat = Math.round(bodyFat * 100) / 100;
    return [day];
  });
}

interface Activity {
  startTimeLocal: string;
  duration?: number;
  activityType?: { typeKey?: string };
}

const MIN_WORKOUT_SECONDS = 20 * 60;

export function readWorkoutDays(raw: unknown): string[] {
  const workouts = ((raw as Activity[] | null) ?? []).filter(
    (a) => (a.duration ?? 0) >= MIN_WORKOUT_SECONDS && !a.activityType?.typeKey?.includes('walking'),
  );
  return [...new Set(workouts.map((a) => a.startTimeLocal.slice(0, 10)))];
}

export function markTraining(settings: Settings, dates: string[]): string[] {
  return dates.reduce((flipped, date) => {
    const { training } = goalsOn(settings, date);
    return splits(training) && !isTrainingDay(training, flipped, date) ? flipDay(flipped, date) : flipped;
  }, settings.flippedDays ?? []);
}

interface DailySummaries {
  data?: { calendarDate: string; calories?: { burnedActive?: number } }[];
}

export function readActive(raw: unknown): Map<string, number> {
  return new Map(
    ((raw as DailySummaries | null)?.data ?? []).map((d) => [d.calendarDate, d.calories?.burnedActive ?? 0]),
  );
}

const USUAL_DAYS = 28;
export const MIN_USUAL_DAYS = 7;

export function usualBurn(active: Map<string, number>, date: string): { days: number; kcal: number } {
  // 0 means the watch wasn't worn.
  const worn = Array.from({ length: USUAL_DAYS }, (_, i) => active.get(addDays(date, -1 - i)) ?? 0).filter(Boolean);
  return { days: worn.length, kcal: worn.reduce((s, n) => s + n, 0) / (worn.length || 1) };
}

export function energyDiffs(active: Map<string, number>, from: string, today: string): Record<string, number> {
  const diffs: Record<string, number> = {};
  for (let date = from; date <= today; date = addDays(date, 1)) {
    const usual = usualBurn(active, date);
    const burned = active.get(date);
    const diff = burned && usual.days >= MIN_USUAL_DAYS ? burned - usual.kcal : 0;
    // Today isn't over.
    diffs[date] = Math.round((date === today ? Math.max(0, diff) : diff) / 10) * 10;
  }
  return diffs;
}

// Garmin answers at most a year at a time.
const MAX_DAYS = 364 - USUAL_DAYS;
const OVERLAP_DAYS = 14;

export async function syncGarmin(today = todayISO()): Promise<void> {
  const { garmin } = await getSettings();
  if (!garmin || !apiUrl()) return;
  let bearer: string;
  try {
    bearer = await getToken(garmin.key);
  } catch (e) {
    if (e instanceof RejectedKey) await saveSettings({ garmin: { ...garmin, rejected: true } });
    throw e;
  }
  const { synced, energyFrom } = garmin;
  const latest = (...dates: string[]) => dates.sort().at(-1)!;
  const oldest = addDays(today, -MAX_DAYS);
  const recent = latest(oldest, addDays(synced ?? today, -OVERLAP_DAYS));
  const from = synced ? recent : oldest;
  const weighIns = readWeighIns(await get(`/weight-service/weight/range/${from}/${today}`, bearer));
  const workouts = readWorkoutDays(
    await get(`/activitylist-service/activities/search/activities?startDate=${recent}&endDate=${today}`, bearer),
  );
  let diffs: Record<string, number> = {};
  let burn: NonNullable<Settings['garmin']>['burn'];
  if (energyFrom) {
    const start = latest(energyFrom, recent);
    const range = `startDate=${addDays(start, -USUAL_DAYS)}&endDate=${today}`;
    const active = readActive(await get(`/usersummary-service/v2/dailysummaries?${range}`, bearer));
    const usual = usualBurn(active, today);
    diffs = energyDiffs(active, start, today);
    burn = { date: today, kcal: active.get(today) ?? 0, usual: usual.kcal, days: usual.days };
  }

  await db.transaction('rw', db.body, db.settings, async () => {
    const settings = await getSettings();
    // Disconnected or switched off in the meantime.
    if (settings.garmin?.key !== garmin.key || settings.garmin.energyFrom !== energyFrom) return;
    const { weighed, trained } = settings.garmin;
    for (const w of weighIns) {
      if (weighed?.includes(w.date)) continue;
      await db.body.put({ ...w, ...(await db.body.get(w.date)), updatedAt: Date.now() });
    }
    // Days from before the first sync keep the goal they had.
    const fresh = workouts.filter((d) => (trained ? !trained.includes(d) : d === today));
    await saveSettings({
      flippedDays: markTraining(settings, fresh),
      energyDiffs: { ...settings.energyDiffs, ...diffs },
      garmin: {
        ...settings.garmin,
        synced: today,
        weighed: weighIns.map((w) => w.date),
        trained: workouts,
        burn,
        rejected: undefined,
      },
    });
  });
}

export async function connectGarmin(key: string): Promise<void> {
  await getToken(key);
  await saveSettings({ garmin: { ...(await getSettings()).garmin, key, rejected: undefined } });
  await syncGarmin();
}

// Days that are over keep the goal they had.
const pastDiffs = (settings: Settings) =>
  Object.fromEntries(Object.entries(settings.energyDiffs ?? {}).filter(([date]) => date < todayISO()));

export async function followEnergy(on: boolean): Promise<void> {
  const settings = await getSettings();
  if (!settings.garmin) return;
  await saveSettings({
    garmin: { ...settings.garmin, energyFrom: on ? todayISO() : undefined },
    energyDiffs: pastDiffs(settings),
  });
  if (on) await syncGarmin();
}

export async function disconnectGarmin(): Promise<void> {
  token = undefined;
  await saveSettings({ garmin: undefined, energyDiffs: pastDiffs(await getSettings()) });
}

const MIN_GAP_MS = 15 * 60_000;

export function startGarminSync(): void {
  if (isDemo()) return;
  let last = 0;
  const wake = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP_MS) return;
    syncGarmin().then(
      () => (last = Date.now()),
      () => {},
    );
  };
  document.addEventListener('visibilitychange', wake);
  wake();
}
