import { addDays, fromISODate, toISODate } from './dates';
import { entryNutrients, meanGoals, sum } from './nutrition';
import type { Entry, Goals, Nutrients } from './types';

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
  const counted = days.filter(counts);
  return { days, average: average(counted), counted: counted.length };
}

// The mean over the days that count, or over all of them when none do.
export function averageGoals(days: DayStats[], goalsOn: (iso: string) => Goals): Goals {
  const counted = days.filter(counts);
  return meanGoals((counted.length ? counted : days).map((d) => goalsOn(d.iso)));
}

export interface PeriodWeek {
  start: string;
  average: Nutrients | null;
  counted: number;
  goalKcal: number;
}

export interface PeriodStats {
  weeks: PeriodWeek[];
  average: Nutrients | null;
  counted: number;
  within: number;
  goals: Goals;
}

export function periodStats(
  entries: Entry[],
  lastStart: string,
  weeks: number,
  today: string,
  goalsOn: (iso: string) => Goals,
): PeriodStats {
  const stats = Array.from({ length: weeks }, (_, i) =>
    weekStats(entries, addDays(lastStart, -7 * (weeks - 1 - i)), today),
  );
  const counted = stats.flatMap((w) => w.days.filter(counts));
  return {
    weeks: stats.map((w) => ({
      start: w.days[0].iso,
      average: w.average,
      counted: w.counted,
      goalKcal: averageGoals(w.days, goalsOn).kcal,
    })),
    average: average(counted),
    counted: counted.length,
    within: counted.filter((d) => {
      const goal = goalsOn(d.iso).kcal;
      return goal > 0 && d.totals.kcal <= goal * 1.02;
    }).length,
    goals: averageGoals(
      stats.flatMap((w) => w.days),
      goalsOn,
    ),
  };
}
