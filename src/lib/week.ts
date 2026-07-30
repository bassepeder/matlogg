import { addDays, fromISODate, toISODate } from './dates';
import { entryNutrients, sum } from './nutrition';
import type { Entry, Nutrients } from './types';

export function weekStart(iso: string): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

// ISO 8601 week number, where week 1 is the week with the year's first Thursday.
export function isoWeek(iso: string): number {
  const [y, m, day] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // the Thursday of this week
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

export interface DayStats {
  iso: string;
  totals: Nutrients;
  logged: boolean;
  // True for today and later.
  open: boolean;
}

export interface WeekStats {
  days: DayStats[];
  average: Nutrients | null;
  counted: number;
}

const counts = (d: DayStats) => d.logged && !d.open;

function average(days: DayStats[]): Nutrients | null {
  const n = days.length;
  if (!n) return null;
  const total = sum(days.map((d) => d.totals));
  return { kcal: total.kcal / n, protein: total.protein / n, carbs: total.carbs / n, fat: total.fat / n };
}

// A day with nothing logged counts as not tracked, not as zero kcal.
export function weekStats(entries: Entry[], start: string, today: string): WeekStats {
  const days = weekDays(start).map((iso) => {
    const list = entries.filter((e) => e.date === iso);
    return { iso, totals: sum(list.map(entryNutrients)), logged: list.length > 0, open: iso >= today };
  });
  const counted = days.filter((d) => d.logged && !d.open);
  const total = sum(counted.map((d) => d.totals));
  const n = counted.length;
  const average = n
    ? { kcal: total.kcal / n, protein: total.protein / n, carbs: total.carbs / n, fat: total.fat / n }
    : null;
  return { days, average, counted: n };
}

export interface PeriodWeek {
  start: string;
  average: Nutrients | null;
  counted: number;
}

export interface PeriodStats {
  weeks: PeriodWeek[];
  average: Nutrients | null;
  counted: number;
  within: number;
}

export function periodStats(
  entries: Entry[],
  lastStart: string,
  weeks: number,
  today: string,
  goalKcal: number,
): PeriodStats {
  const stats = Array.from({ length: weeks }, (_, i) =>
    weekStats(entries, addDays(lastStart, -7 * (weeks - 1 - i)), today),
  );
  const counted = stats.flatMap((w) => w.days.filter((d) => d.logged && !d.open));
  const total = sum(counted.map((d) => d.totals));
  const n = counted.length;
  return {
    weeks: stats.map((w) => ({ start: w.days[0].iso, average: w.average, counted: w.counted })),
    average: n
      ? { kcal: total.kcal / n, protein: total.protein / n, carbs: total.carbs / n, fat: total.fat / n }
      : null,
    counted: n,
    within: counted.filter((d) => goalKcal > 0 && d.totals.kcal <= goalKcal * 1.02).length,
  };
}
