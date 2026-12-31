import { afterEach, describe, expect, it } from 'vitest';

import {
  bmi,
  estimateMaintenance,
  fmtDelta,
  fmtMetric,
  goalDirection,
  goalProgress,
  isCurrent,
  lastMaintenance,
  latestValues,
  previousValue,
  relativeDay,
  startingBurn,
  suggestCalories,
  trendAt,
  weeklyChangeAt,
  weeklyRate,
  weightTrend,
  type BodyEntry,
} from './body';
import { addDays } from './dates';
import { setLangSetting } from './i18n';

afterEach(() => setLangSetting('en'));

const day = (n: number) => addDays('2026-09-01', n);
const w = (n: number, weight: number, extra: Partial<BodyEntry> = {}): BodyEntry => ({
  date: day(n),
  weight,
  updatedAt: n,
  ...extra,
});
const ramp = (days: number, perDay: number, every = 1) =>
  Array.from({ length: Math.ceil(days / every) }, (_, i) => w(i * every, 90 - perDay * i * every));

describe('weightTrend', () => {
  it('smooths weigh-ins and fills gaps linearly', () => {
    const s = weightTrend([w(10, 82), w(0, 80)]);
    expect(s.map((p) => p.date)).toEqual(Array.from({ length: 11 }, (_, i) => day(i)));
    expect(s[0]).toEqual({ date: day(0), trend: 80, weight: 80 });
    expect(s[1].weight).toBeUndefined();
    expect(s[1].trend).toBeCloseTo(80.02); // the filled-in 80.2 kg, at 10 %
    expect(s[10].weight).toBe(82);
  });

  it('starts from the average of the first week', () => {
    const s = weightTrend([w(0, 81), w(1, 79), w(2, 80), w(9, 85)]);
    expect(s[0]).toEqual({ date: day(0), trend: 80, weight: 81 });
  });

  it('ignores days with only measurements', () => {
    expect(weightTrend([{ date: day(0), waist: 90, updatedAt: 0 }])).toEqual([]);
  });

  it('gives the same trend for daily and sparse weigh-ins', () => {
    const daily = weightTrend(ramp(60, 0.1));
    const sparse = weightTrend(ramp(60, 0.1, 3));
    const end = sparse[sparse.length - 1].date;
    expect(trendAt(sparse, end)).toBeCloseTo(trendAt(daily, end)!, 1);
  });

  it('holds the last value, and is undefined before the first', () => {
    const s = weightTrend([w(0, 80), w(1, 81)]);
    expect(trendAt(s, day(30))).toBeCloseTo(80.55); // from 80.5, 10 % of the way to 81
    expect(trendAt(s, day(-1))).toBeUndefined();
  });
});

describe('weeklyRate', () => {
  const rateOf = (entries: BodyEntry[]) => weeklyRate(weightTrend(entries), entries.at(-1)!.date);

  it('follows a steady loss from the start', () => {
    expect(rateOf(ramp(21, 0.1))).toBeCloseTo(-0.7);
    expect(rateOf(ramp(60, 0.1))).toBeCloseTo(-0.7);
  });

  it('is unknown once the last weigh-in is over two weeks old', () => {
    const entries = ramp(30, 0.1);
    const last = entries.at(-1)!.date;
    expect(weeklyRate(weightTrend(entries), addDays(last, 14))).toBeCloseTo(-0.7);
    expect(weeklyRate(weightTrend(entries), addDays(last, 15))).toBeNull();
  });

  it('needs three weeks and eight weigh-ins', () => {
    expect(rateOf(ramp(20, 0.1))).toBeNull();
    expect(rateOf(ramp(60, 0.1, 4))).toBeNull();
    expect(rateOf(ramp(60, 0.1, 3))).toBeCloseTo(-0.7);
  });
});

describe('goalProgress', () => {
  it('computes progress and an ETA', () => {
    const p = goalProgress(84, 80, 86, -0.5, '2026-11-28');
    expect(p.fraction).toBeCloseTo(1 / 3);
    expect(p.left).toBeCloseTo(4);
    expect(p.reached).toBe(false);
    expect(p.eta).toBe('2027-01-23'); // 4 kg at 0.5 kg a week = 8 weeks
  });

  it('works for gaining weight', () => {
    const p = goalProgress(62, 65, 60, 0.25, '2026-11-28');
    expect(p.fraction).toBeCloseTo(0.4);
    expect(p.eta).toBe(addDays('2026-11-28', 84));
  });

  it('has no ETA when moving away or too slowly', () => {
    expect(goalProgress(84, 80, 86, 0.3).eta).toBeUndefined();
    expect(goalProgress(84, 80, 86, -0.01).eta).toBeUndefined();
    expect(goalProgress(84, 80, 86, null).eta).toBeUndefined();
  });

  it('is reached at or past the goal', () => {
    expect(goalProgress(79.9, 80, 86, -0.5)).toMatchObject({ reached: true, fraction: 1, left: 0 });
  });
});

describe('estimateMaintenance', () => {
  const today = addDays(day(59), 1);
  const intake = (kcal: number, days = 60, skip = (_: number) => false) =>
    new Map(Array.from({ length: days }, (_, i) => [day(i), skip(i) ? 0 : kcal] as [string, number]));

  it('adds the weight change to intake', () => {
    // Eating 2000 kcal a day while losing 0.1 kg a day means burning 2770.
    const m = estimateMaintenance(weightTrend(ramp(60, 0.1)), intake(2000), today)!;
    expect(m.kcal).toBe(2770);
    expect(m.days).toBe(28);
    expect(m.logged).toBe(28);
    expect(m.weekly).toBeCloseTo(-0.7, 1);
  });

  it('equals intake when the weight holds steady', () => {
    const steady = Array.from({ length: 30 }, (_, i) => w(i, 80 + (i % 2 ? 0.4 : -0.4)));
    const m = estimateMaintenance(weightTrend(steady), intake(2400, 30), addDays(day(29), 1))!;
    expect(Math.abs(m.kcal - 2400)).toBeLessThan(60);
  });

  it('averages only the days with food logged', () => {
    const m = estimateMaintenance(
      weightTrend(ramp(60, 0)),
      intake(2200, 60, (i) => i % 4 === 0),
      today,
    )!;
    expect(m.kcal).toBe(2200);
    expect(m.logged).toBe(21);
  });

  it('is right after three weeks of a steady loss', () => {
    expect(estimateMaintenance(weightTrend(ramp(21, 0.1)), intake(2000), day(21))!.kcal).toBe(2770);
  });

  it('skips half-logged days', () => {
    const food = intake(2200);
    for (let i = 0; i < 60; i += 5) food.set(day(i), 500);
    const m = estimateMaintenance(weightTrend(ramp(60, 0)), food, today)!;
    expect(m.kcal).toBe(2200);
    expect(m.logged).toBe(23);
  });

  it('goes away a week after the last weigh-in', () => {
    const series = weightTrend(ramp(40, 0.1));
    expect(estimateMaintenance(series, intake(2000), day(47))).not.toBeNull();
    expect(estimateMaintenance(series, intake(2000), day(48))).toBeNull();
  });

  it('needs three weeks, eight weigh-ins and most days logged', () => {
    expect(estimateMaintenance(weightTrend(ramp(20, 0.1)), intake(2000), day(20))).toBeNull();
    expect(estimateMaintenance(weightTrend(ramp(60, 0.1, 4)), intake(2000), today)).toBeNull();
    expect(estimateMaintenance(weightTrend([w(0, 80), w(20, 79), w(40, 78)]), intake(2000), today)).toBeNull();
    expect(
      estimateMaintenance(
        weightTrend(ramp(60, 0.1)),
        intake(2000, 60, (i) => i % 2 === 0),
        today,
      ),
    ).toBeNull();
  });

  it('leaves out today', () => {
    const food = intake(2000);
    food.set(day(59), 300);
    const m = estimateMaintenance(weightTrend(ramp(60, 0)), food, day(59))!;
    expect(m.kcal).toBe(2000);
  });

  it('keeps the last number through a break', () => {
    const series = weightTrend(ramp(40, 0.1));
    const back = day(80);
    expect(estimateMaintenance(series, intake(2000, 40), back)).toBeNull();
    const m = lastMaintenance(series, intake(2000, 40), back)!;
    expect([m.kcal, m.until, isCurrent(m, back)]).toEqual([2770, day(39), false]);
    expect(isCurrent(estimateMaintenance(series, intake(2000, 40), day(41))!, day(41))).toBe(true);
  });

  it('keeps weight gained while nothing was logged out of the last number', () => {
    const gained = Array.from({ length: 12 }, (_, i) => w(40 + i, 86 + i * 0.3));
    const m = lastMaintenance(weightTrend([...ramp(40, 0.1), ...gained]), intake(2000, 40), day(60))!;
    expect([m.kcal, m.until]).toEqual([2770, day(39)]);
  });

  it('has no last number when there was never enough data', () => {
    expect(lastMaintenance([], intake(2000), today)).toBeNull();
    expect(lastMaintenance(weightTrend(ramp(15, 0.1)), intake(2000), today)).toBeNull();
    expect(lastMaintenance(weightTrend(ramp(60, 0.1)), new Map(), today)).toBeNull();
  });
});

describe('helpers', () => {
  it('converts a calorie goal to a weekly change', () => {
    expect(weeklyChangeAt(2000, 2550)).toBeCloseTo(-0.5);
  });

  it('suggests a calorie goal', () => {
    expect(suggestCalories(2600, -1)).toEqual({ kcal: 2050, weekly: expect.closeTo(-0.5, 1) });
    expect(suggestCalories(2600, 1).kcal).toBe(2900);
    expect(suggestCalories(2612, 0)).toEqual({ kcal: 2600, weekly: 0 });
    // It never goes below the floor, and the weekly figure shows the slower pace that gives.
    const low = suggestCalories(1500, -1);
    expect(low.kcal).toBe(1200);
    expect(low.weekly).toBeCloseTo(-0.27, 2);
    expect([goalDirection(84, 80), goalDirection(62, 65), goalDirection(80.3, 80)]).toEqual([-1, 1, 0]);
  });

  it('estimates the burn from body details', () => {
    const today = '2026-12-31';
    const body = { height: 180, born: 1991 };
    expect(startingBurn(80, { ...body, sex: 'male' }, today)).toBe(2460);
    expect(startingBurn(80, { ...body, sex: 'female' }, today)).toBe(2220);
    expect(startingBurn(80, body, today)).toBe(2340);
    expect(startingBurn(80, { ...body, sex: 'male', activity: 'some' }, today)).toBe(2810);
    expect(startingBurn(80, { ...body, sex: 'male', activity: 'high' }, today)).toBe(3160);
  });

  it('has no estimate without height and birth year, or for anyone who may be under 18', () => {
    const today = '2026-12-31';
    expect(startingBurn(80, { height: 180 }, today)).toBeNull();
    expect(startingBurn(80, { born: 1991 }, today)).toBeNull();
    expect(startingBurn(60, { height: 170, born: 2008 }, today)).toBeNull();
    expect(startingBurn(60, { height: 170, born: 2007 }, today)).not.toBeNull();
  });

  it('computes BMI from kg and cm', () => {
    expect(bmi(81, 180)).toBeCloseTo(25);
  });

  it('finds first, latest and previous values', () => {
    const list = [w(0, 80, { waist: 92 }), w(5, 79), w(9, 78.5, { waist: 90 })];
    const latest = latestValues(list);
    expect(latest.get('waist')).toMatchObject({ first: { date: day(0) }, last: { date: day(9) }, count: 2 });
    expect(latest.get('weight')?.count).toBe(3);
    expect(latest.has('hips')).toBe(false);
    expect(previousValue(list, day(9), 'waist')?.date).toBe(day(0));
    expect(previousValue(list, day(0), 'weight')).toBeUndefined();
  });

  it('formats weights and deltas', () => {
    expect(fmtMetric('weight', 82)).toBe('82.0');
    expect(fmtMetric('waist', 88)).toBe('88');
    expect(fmtDelta('weight', 0.25)).toBe('+0.3');
    expect(fmtDelta('weight', 0.01)).toBe('0.0');
    setLangSetting('nb');
    expect(fmtMetric('weight', 82.45)).toBe('82,5');
  });

  it('formats relative days', () => {
    expect(relativeDay('2026-11-28', '2026-11-28')).toBe('today');
    expect(relativeDay('2026-11-27', '2026-11-28')).toBe('yesterday');
    expect(relativeDay('2026-11-25', '2026-11-28')).toBe('3 days ago');
    expect(relativeDay('2026-11-18', '2026-11-28')).toBe('18 Nov');
    expect(relativeDay('2025-11-18', '2026-11-28')).toBe('18 Nov 2025');
  });
});
