import { describe, expect, it } from 'vitest';

import { estimateMaintenance, goalDirection, weeklyRate, weightTrend } from './body';
import { addDays } from './dates';
import { buildDemo, DEMO_DAYS } from './demoData';
import { sharedStreak, toEntries } from './friends';
import { entryNutrients, sum } from './nutrition';
import { usualMeal } from './usual';
import { periodStats, weekStart } from './week';

const today = '2026-11-29';
const demo = buildDemo(today);
const kcalByDay = new Map<string, number>();
for (const e of demo.entries) kcalByDay.set(e.date, (kcalByDay.get(e.date) ?? 0) + entryNutrients(e).kcal);

describe('demo data', () => {
  it('is deterministic and ends today', () => {
    const again = buildDemo(today);
    expect(again.entries.length).toBe(demo.entries.length);
    expect(again.entries.map((e) => [e.date, e.name, e.grams])).toEqual(
      demo.entries.map((e) => [e.date, e.name, e.grams]),
    );
    const dates = [...kcalByDay.keys()].sort();
    expect(dates.at(-1)).toBe(today);
    expect(dates[0] >= addDays(today, -DEMO_DAYS)).toBe(true);
    expect(dates.length).toBeGreaterThan(150);
    expect(dates.length).toBeLessThan(DEMO_DAYS - 12); // some days are skipped
  });

  it('averages close to the goal', () => {
    const full = [...kcalByDay].filter(([d]) => d !== today).map(([, k]) => k);
    const avg = full.reduce((a, b) => a + b, 0) / full.length;
    expect(avg).toBeGreaterThan(1800);
    expect(avg).toBeLessThan(2500);
    expect(Math.min(...full)).toBeGreaterThan(1100);
    expect(Math.max(...full)).toBeLessThan(3600);
    const p = periodStats(demo.entries, weekStart(today), 13, today, () => demo.settings.goals);
    expect(p.within).toBeGreaterThan(10);
    expect(p.within).toBeLessThan(p.counted - 5);
    expect(p.weeks.every((w) => w.average)).toBe(true);
  });

  it('links entries to foods and groups recipes', () => {
    const ids = new Set(demo.foods.map((f) => f.id));
    expect(demo.entries.every((e) => ids.has(e.foodId))).toBe(true);
    expect(demo.entries.some((e) => e.group && e.recipeName === 'Taco')).toBe(true);
    expect(demo.foods.filter((f) => f.source === 'recipe')).toHaveLength(2);
  });

  it('has enough history for usual meals and maintenance', () => {
    expect(
      usualMeal(
        demo.entries.filter((e) => e.date < today),
        'breakfast',
      )?.entries.map((e) => e.name),
    ).toEqual(['Havregryn Lettkokte, 1.2kg', 'Lettmelk 1,0% 1l Tine', 'Banan']);
    const series = weightTrend(demo.body);
    expect(weeklyRate(series, today)!).toBeLessThan(-0.1);
    expect(goalDirection(series.at(-1)!.trend, demo.settings.body!.goalWeight!)).toBe(-1);
    const burned = estimateMaintenance(series, kcalByDay, today)!;
    expect(burned.kcal).toBeGreaterThan(2000);
    expect(burned.kcal).toBeLessThan(3200);
    expect(demo.body.some((b) => b.waist && b.fat)).toBe(true);
  });

  it('has a holiday week and falling measurements', () => {
    const series = weightTrend(demo.body);
    const at = (ago: number) => series.find((p) => p.date >= addDays(today, -ago))!.trend;
    expect(at(182) - at(125)).toBeGreaterThan(1.8); // the first two months (the trend lags the scale a little)
    expect(Math.abs(at(105) - at(80))).toBeLessThan(0.6); // the plateau
    expect(at(75) - at(0)).toBeGreaterThan(2); // and on from there
    // In the holiday week nothing is weighed, little is logged, and there's a note on the first morning home.
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, -(94 + i)));
    expect(demo.body.some((b) => week.includes(b.date))).toBe(false);
    expect(week.filter((d) => kcalByDay.has(d)).length).toBeLessThan(5);
    expect(demo.body.find((b) => b.note)?.date).toBe(addDays(today, -93));
    const measured = demo.body.filter((b) => b.waist);
    expect(measured[0].waist! - measured.at(-1)!.waist!).toBeGreaterThan(5);
    expect(measured[0].fat! - measured.at(-1)!.fat!).toBeGreaterThan(3);
  });

  it('has two friends with days, recipes and a streak', () => {
    expect(demo.settings.friends?.map((f) => f.name)).toEqual(['Kari', 'Jonas']);
    const mine = new Set(kcalByDay.keys());
    for (const f of demo.settings.friends!) {
      const slots = demo.friendSlots.filter((s) => s.feed === f.feed);
      const days = slots.filter((s) => s.day);
      expect(days.length).toBeGreaterThan(10);
      expect(slots.find((s) => s.date === 'recipes')?.recipes).toHaveLength(1);
      expect(days.some((s) => s.day!.entries.some((e) => e.image))).toBe(true);
      expect(sharedStreak(mine, new Set(days.map((s) => s.date)), today)).toBeGreaterThanOrEqual(5);
      const todays = days.find((s) => s.date === today)!;
      expect(sum(toEntries(todays.day, today).map(entryNutrients)).kcal).toBeGreaterThan(300);
    }
  });
});
