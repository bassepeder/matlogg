import { addDays, fromISODate, todayISO } from './dates';
import { locale, t } from './i18n';

// There's one record per day, keyed by date, so logging the same day again edits it.
export const METRICS = ['weight', 'fat', 'waist', 'hips', 'chest', 'neck', 'arm', 'thigh'] as const;
export type BodyMetric = (typeof METRICS)[number];
export type Measure = Exclude<BodyMetric, 'weight'>;
export const MEASURES = METRICS.filter((m): m is Measure => m !== 'weight');

export type BodyEntry = { date: string; note?: string; updatedAt: number } & Partial<Record<BodyMetric, number>>;

export const METRIC_UNIT: Record<BodyMetric, 'kg' | '%' | 'cm'> = {
  weight: 'kg',
  fat: '%',
  waist: 'cm',
  hips: 'cm',
  chest: 'cm',
  neck: 'cm',
  arm: 'cm',
  thigh: 'cm',
};

// Anything outside these ranges is a typo, like a missing decimal or kg typed as cm.
const METRIC_RANGE: Record<BodyMetric, [number, number]> = {
  weight: [20, 400],
  fat: [2, 75],
  waist: [30, 250],
  hips: [30, 250],
  chest: [30, 250],
  neck: [15, 80],
  arm: [10, 90],
  thigh: [20, 140],
};

export function inRange(metric: BodyMetric, value: number): boolean {
  const [min, max] = METRIC_RANGE[metric];
  return value >= min && value <= max;
}

export function metricLabel(m: BodyMetric): string {
  return t(`body.metric.${m}`);
}

export function hasValue(e: BodyEntry, m: BodyMetric): boolean {
  return typeof e[m] === 'number' && Number.isFinite(e[m]);
}

export function dayDiff(from: string, to: string): number {
  return Math.round((fromISODate(to).getTime() - fromISODate(from).getTime()) / 86_400_000);
}

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// How much of each day's weight goes into the trend. About the last two weeks count.
export const TREND_ALPHA = 0.1;

export interface TrendPoint {
  date: string;
  trend: number;
  weight?: number;
}

// EMA, one point per day, gaps filled in on a straight line. Starts from the first week's
// average. A single odd first weigh-in skewed the maintenance estimate.
export function weightTrend(entries: BodyEntry[]): TrendPoint[] {
  const weighed = entries.filter((e) => hasValue(e, 'weight')).sort(byDate) as (BodyEntry & { weight: number })[];
  if (!weighed.length) return [];
  const firstWeek = weighed.filter((e) => dayDiff(weighed[0].date, e.date) < 7);
  let trend = firstWeek.reduce((s, e) => s + e.weight, 0) / firstWeek.length;
  const out: TrendPoint[] = [{ date: weighed[0].date, trend, weight: weighed[0].weight }];
  for (let i = 1; i < weighed.length; i++) {
    const prev = weighed[i - 1];
    const cur = weighed[i];
    const gap = dayDiff(prev.date, cur.date);
    for (let d = 1; d < gap; d++) {
      trend += TREND_ALPHA * (prev.weight + ((cur.weight - prev.weight) * d) / gap - trend);
      out.push({ date: addDays(prev.date, d), trend });
    }
    trend += TREND_ALPHA * (cur.weight - trend);
    out.push({ date: cur.date, trend, weight: cur.weight });
  }
  return out;
}

// After the last weigh-in the trend just holds its last value.
export function trendAt(series: TrendPoint[], date: string): number | undefined {
  if (!series.length || date < series[0].date) return undefined;
  const i = dayDiff(series[0].date, date);
  return series[Math.min(i, series.length - 1)].trend;
}

const WINDOW = 28;

// trend lags the scale by ~10 days
function fitWeight(series: TrendPoint[], end: string): { start: string; kgPerDay: number } | null {
  const first = addDays(end, -(WINDOW - 1));
  const start = first > series[0].date ? first : series[0].date;
  const points = series.filter((p) => p.weight != null && p.date >= start && p.date <= end);
  // Three weeks and eight weigh-ins keep the noise under about ±200 kcal.
  if (points.length < 8 || dayDiff(points[0].date, points[points.length - 1].date) < 20) return null;
  const xs = points.map((p) => dayDiff(start, p.date));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = points.reduce((s, p) => s + p.weight!, 0) / points.length;
  let sxy = 0;
  let sxx = 0;
  points.forEach((p, i) => {
    sxy += (xs[i] - mx) * (p.weight! - my);
    sxx += (xs[i] - mx) ** 2;
  });
  return { start, kgPerDay: sxy / sxx };
}

// In kg per week.
export function weeklyRate(series: TrendPoint[]): number | null {
  const fit = series.length ? fitWeight(series, series[series.length - 1].date) : null;
  return fit && fit.kgPerDay * 7;
}

export interface GoalProgress {
  start: number;
  goal: number;
  // 0 at the start weight, 1 at the goal.
  fraction: number;
  // kilos left, 0 once reached
  left: number;
  reached: boolean;
  // Only set if the goal is less than two years away at the current rate.
  eta?: string;
}

export function goalProgress(
  current: number,
  goal: number,
  start: number,
  rate: number | null,
  today = todayISO(),
): GoalProgress {
  const dir = Math.sign(goal - start) || Math.sign(goal - current) || 1;
  const toGo = (goal - current) * dir;
  const reached = toGo <= 0.05;
  const fraction = reached ? 1 : goal === start ? 0 : Math.min(1, Math.max(0, (current - start) / (goal - start)));
  let eta: string | undefined;
  const pace = rate == null ? 0 : rate * dir;
  if (!reached && pace >= 0.05) {
    const days = Math.round((toGo / pace) * 7);
    if (days <= 730) eta = addDays(today, days);
  }
  return { start, goal, fraction, left: reached ? 0 : toGo, reached, eta };
}

// the usual rule of thumb for a kilo of fat tissue
const KCAL_PER_KG = 7700;

export interface Maintenance {
  kcal: number;
  intake: number;
  // kg/week
  weekly: number;
  days: number;
  logged: number;
}

// What you ate minus the energy in the weight change.
export function estimateMaintenance(
  series: TrendPoint[],
  kcalByDay: Map<string, number>,
  today = todayISO(),
): Maintenance | null {
  if (!series.length) return null;
  const yesterday = addDays(today, -1);
  const last = series[series.length - 1].date;
  const end = last < yesterday ? last : yesterday;
  if (dayDiff(end, yesterday) > 7) return null;
  const fit = fitWeight(series, end);
  if (!fit) return null;
  const days = dayDiff(fit.start, end) + 1;

  const eaten: number[] = [];
  for (let d = fit.start; d <= end; d = addDays(d, 1)) {
    const kcal = kcalByDay.get(d) ?? 0;
    if (kcal > 0) eaten.push(kcal);
  }
  const median = [...eaten].sort((a, b) => a - b)[Math.floor(eaten.length / 2)];
  // Days under half the median are most likely half-logged.
  const full = eaten.filter((k) => k >= median / 2);
  if (full.length < days * 0.6) return null;

  const intake = full.reduce((s, k) => s + k, 0) / full.length;
  const kcal = intake - fit.kgPerDay * KCAL_PER_KG;
  if (kcal < 800 || kcal > 6000) return null;
  return { kcal: Math.round(kcal / 10) * 10, intake, weekly: fit.kgPerDay * 7, days, logged: full.length };
}

export function weeklyChangeAt(kcal: number, maintenance: number): number {
  return ((kcal - maintenance) * 7) / KCAL_PER_KG;
}

export interface CalorieSuggestion {
  kcal: number;
  // kg/week, negative when losing
  weekly: number;
}

const LOWEST_SUGGESTION = 1200;

// Aims for half a kilo a week down or a quarter up, rounded to 50 kcal and never under 1200.
export function suggestCalories(maintenance: number, direction: -1 | 0 | 1): CalorieSuggestion {
  const wanted = direction < 0 ? -0.5 : direction > 0 ? 0.25 : 0;
  const kcal = Math.max(LOWEST_SUGGESTION, Math.round((maintenance + (wanted * KCAL_PER_KG) / 7) / 50) * 50);
  return { kcal, weekly: direction === 0 ? 0 : weeklyChangeAt(kcal, maintenance) };
}

// Returns 0 when the trend is within half a kilo of the goal.
export function goalDirection(trend: number, goalWeight: number): -1 | 0 | 1 {
  return Math.abs(goalWeight - trend) < 0.5 ? 0 : goalWeight < trend ? -1 : 1;
}

export function bmi(weight: number, heightCm: number): number {
  return weight / (heightCm / 100) ** 2;
}

export function latestValues(
  entries: BodyEntry[],
): Map<BodyMetric, { first: BodyEntry; last: BodyEntry; count: number }> {
  const out = new Map<BodyMetric, { first: BodyEntry; last: BodyEntry; count: number }>();
  for (const e of [...entries].sort(byDate)) {
    for (const m of METRICS) {
      if (!hasValue(e, m)) continue;
      const seen = out.get(m);
      if (seen) {
        seen.last = e;
        seen.count++;
      } else out.set(m, { first: e, last: e, count: 1 });
    }
  }
  return out;
}

export function previousValue(entries: BodyEntry[], date: string, metric: BodyMetric): BodyEntry | undefined {
  let best: BodyEntry | undefined;
  for (const e of entries) if (e.date < date && hasValue(e, metric) && (!best || e.date > best.date)) best = e;
  return best;
}

// When two devices have a record for the same day, the one edited last wins.
export function mergeBody(local: BodyEntry[], incoming: BodyEntry[]): { put: BodyEntry[]; skipped: number } {
  const have = new Map(local.map((e) => [e.date, e]));
  const put: BodyEntry[] = [];
  for (const e of incoming) {
    const mine = have.get(e.date);
    if (!mine || (e.updatedAt ?? 0) > (mine.updatedAt ?? 0)) {
      put.push(e);
      have.set(e.date, e);
    }
  }
  return { put, skipped: incoming.length - put.length };
}

const formatters = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number, signed = false): Intl.NumberFormat {
  const key = `${locale()}:${min}:${max}:${signed}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      signDisplay: signed ? 'exceptZero' : 'auto',
    });
    formatters.set(key, f);
  }
  return f;
}

// Weight always gets one decimal so a column of weights lines up.
export function fmtMetric(metric: BodyMetric, value: number): string {
  return metric === 'weight' ? nf(1, 1).format(value) : nf(0, 1).format(value);
}

export function fmtDelta(metric: BodyMetric, value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return metric === 'weight' ? nf(1, 1, true).format(rounded) : nf(0, 1, true).format(rounded);
}

export function withUnit(metric: BodyMetric, text: string): string {
  return `${text} ${METRIC_UNIT[metric]}`;
}

export function shortDate(iso: string, today = todayISO()): string {
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(
    locale(),
    sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' },
  ).format(fromISODate(iso));
}

export function relativeDay(iso: string, today = todayISO()): string {
  const n = dayDiff(iso, today);
  if (n <= 0) return t('body.today');
  if (n === 1) return t('body.yesterday');
  if (n < 7) return t('body.daysAgo', { n });
  return shortDate(iso, today);
}
