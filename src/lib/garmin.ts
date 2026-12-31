import { inRange, type BodyEntry } from './body';
import { addDays, isISODate, todayISO } from './dates';
import { db, getSettings, saveSettings } from './db';
import { isDemo } from './demo';
import { t } from './i18n';
import { apiUrl } from './lookup';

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

// Garmin answers at most a year at a time.
const MAX_DAYS = 364;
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
  const { synced } = garmin;
  const latest = (...dates: string[]) => dates.sort().at(-1)!;
  const oldest = addDays(today, -MAX_DAYS);
  const recent = latest(oldest, addDays(synced ?? today, -OVERLAP_DAYS));
  const from = synced ? recent : oldest;
  const weighIns = readWeighIns(await get(`/weight-service/weight/range/${from}/${today}`, bearer));

  await db.transaction('rw', db.body, db.settings, async () => {
    const settings = await getSettings();
    // Disconnected in the meantime.
    if (settings.garmin?.key !== garmin.key) return;
    const { weighed } = settings.garmin;
    for (const w of weighIns) {
      if (weighed?.includes(w.date)) continue;
      await db.body.put({ ...w, ...(await db.body.get(w.date)), updatedAt: Date.now() });
    }
    await saveSettings({
      garmin: {
        ...settings.garmin,
        synced: today,
        weighed: weighIns.map((w) => w.date),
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

export async function disconnectGarmin(): Promise<void> {
  token = undefined;
  await saveSettings({ garmin: undefined });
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
