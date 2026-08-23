import { describe, expect, it } from 'vitest';

import type { Entry } from './types';
import { isoWeek, periodStats, weekDays, weekStart, weekStats } from './week';

const e = (date: string, kcal: number, protein = 0): Entry => ({
  date,
  meal: 'lunch',
  foodId: 'x',
  name: 'x',
  source: 'custom',
  grams: 100,
  per100: { kcal, protein, carbs: 0, fat: 0 },
  createdAt: 0,
});

describe('weeks', () => {
  it('start on Monday', () => {
    expect(weekStart('2026-11-27')).toBe('2026-11-23'); // Friday
    expect(weekStart('2026-11-23')).toBe('2026-11-23'); // Monday
    expect(weekStart('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(weekDays('2026-11-23')).toHaveLength(7);
    expect(weekDays('2026-11-23')[6]).toBe('2026-11-29');
  });

  it('crosses months and years', () => {
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('have ISO week numbers', () => {
    expect(isoWeek('2026-11-27')).toBe(48);
    expect(isoWeek('2026-01-01')).toBe(1); // a Thursday
    expect(isoWeek('2027-01-01')).toBe(53); // a Friday, still in 2026's last week
    expect(isoWeek('2025-12-29')).toBe(1); // a Monday, already 2026's week 1
  });
});

describe('week stats', () => {
  const entries = [
    e('2026-11-23', 2000, 100),
    e('2026-11-24', 1500),
    e('2026-11-24', 500, 50),
    e('2026-11-27', 800),
    e('2026-11-20', 9999),
  ];

  it('totals each day of the week', () => {
    const s = weekStats(entries, '2026-11-23', '2026-11-27');
    expect(s.days.map((d) => Math.round(d.totals.kcal))).toEqual([2000, 2000, 0, 0, 800, 0, 0]);
    expect(s.days.map((d) => d.logged)).toEqual([true, true, false, false, true, false, false]);
  });

  it('averages finished days with entries', () => {
    const s = weekStats(entries, '2026-11-23', '2026-11-27');
    expect(s.counted).toBe(2);
    expect(s.average).toMatchObject({ kcal: 2000, protein: 75 });
  });

  it('has no average before any day is finished', () => {
    expect(weekStats([e('2026-11-23', 500)], '2026-11-23', '2026-11-23').average).toBeNull();
  });
});

describe('periodStats', () => {
  const goal = (kcal: number) => () => ({ kcal, protein: 100, carbs: 200, fat: 60 });
  const day = (iso: string, kcal: number): Entry => ({
    date: iso,
    meal: 'lunch',
    foodId: 'x',
    name: 'x',
    source: 'custom',
    grams: 100,
    per100: { kcal, protein: 10, carbs: 20, fat: 5 },
    createdAt: 1,
  });

  it('averages over several weeks', () => {
    // Weeks starting Mon 9, 16 and 23 Nov 2026; today is Sun 29.
    const entries = [
      day('2026-11-09', 1800),
      day('2026-11-10', 2200),
      day('2026-11-18', 2600),
      day('2026-11-24', 1900),
      day('2026-11-29', 500),
    ];
    const p = periodStats(entries, '2026-11-23', 3, '2026-11-29', goal(2000));
    expect(p.weeks.map((w) => [w.start, w.average && Math.round(w.average.kcal), w.counted])).toEqual([
      ['2026-11-09', 2000, 2],
      ['2026-11-16', 2600, 1],
      ['2026-11-23', 1900, 1],
    ]);
    expect(p.counted).toBe(4); // today is not over
    expect(Math.round(p.average!.kcal)).toBe(2125);
    expect(p.within).toBe(2); // 1800 and 1900; 2200 and 2600 are over
  });

  it('judges each day by the goal it had', () => {
    const entries = [day('2026-11-10', 2200), day('2026-11-17', 2200), day('2026-11-18', 2600)];
    const goalsOn = (iso: string) => goal(iso < '2026-11-16' ? 2500 : 2000)();
    const p = periodStats(entries, '2026-11-16', 2, '2026-11-29', goalsOn);
    expect(p.within).toBe(1); // 2200 was within 2500, and is over 2000
    expect(p.weeks.map((w) => w.goalKcal)).toEqual([2500, 2000]);
    expect(p.goals.kcal).toBeCloseTo((2500 + 2000 + 2000) / 3);
  });

  it('has no average when nothing is logged', () => {
    const p = periodStats([], '2026-11-23', 4, '2026-11-29', goal(2000));
    expect(p.average).toBeNull();
    expect(p.weeks).toHaveLength(4);
    expect(p.weeks.every((w) => w.average === null)).toBe(true);
  });
});
