import { describe, expect, it } from 'vitest';

import { addDays, dayLabel, mealForTime, toISODate } from './dates';
import { goalsOn, kcalFromMacros, parseNum, scale, sum, toInput } from './nutrition';

describe('scale', () => {
  it('scales per-100 g values to an amount', () => {
    const egg = { kcal: 148, protein: 12.9, carbs: 0.3, fat: 10.5, salt: 0.3 };
    const two = scale(egg, 112);
    expect(two.kcal).toBeCloseTo(165.76);
    expect(two.protein).toBeCloseTo(14.448);
    expect(two.salt).toBeCloseTo(0.336);
    expect(two.fiber).toBeUndefined();
  });
});

describe('sum', () => {
  it('adds required and present optional values', () => {
    const total = sum([
      { kcal: 100, protein: 10, carbs: 5, fat: 2, sugar: 1 },
      { kcal: 50, protein: 1, carbs: 10, fat: 0 },
    ]);
    expect(total).toEqual({ kcal: 150, protein: 11, carbs: 15, fat: 2, sugar: 1 });
  });
});

describe('parseNum', () => {
  it('accepts Norwegian decimal commas', () => {
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum(' 1 000 ')).toBe(1000);
    expect(parseNum('0.5')).toBe(0.5);
  });
  it('returns undefined for empty or invalid input', () => {
    expect(parseNum('')).toBeUndefined();
    expect(parseNum('abc')).toBeUndefined();
    expect(parseNum('1e3')).toBeUndefined();
    expect(parseNum('0x10')).toBeUndefined();
    expect(parseNum(null)).toBeUndefined();
  });
});

describe('kcalFromMacros', () => {
  it('uses 4/4/9 kcal per gram plus 2 for fiber', () => {
    expect(kcalFromMacros({ protein: 10, carbs: 20, fat: 5, fiber: 3 })).toBe(40 + 80 + 45 + 6);
  });
});

describe('dates', () => {
  it('uses the local calendar date', () => {
    expect(toISODate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('labels nearby days', () => {
    expect(dayLabel('2026-11-26', '2026-11-26')).toBe('Today');
    expect(dayLabel('2026-11-25', '2026-11-26')).toBe('Yesterday');
  });
  it('guesses the meal from the time of day', () => {
    expect(mealForTime(new Date(2026, 0, 1, 7, 0))).toBe('breakfast');
    expect(mealForTime(new Date(2026, 0, 1, 12, 0))).toBe('lunch');
    expect(mealForTime(new Date(2026, 0, 1, 17, 30))).toBe('dinner');
    expect(mealForTime(new Date(2026, 0, 1, 21, 0))).toBe('snacks');
  });
});

describe('amount fields', () => {
  it('keep two decimals', () => {
    expect(parseNum(toInput(0.333))).toBe(0.33);
    expect(parseNum(toInput(0.47))).toBe(0.47);
    expect(toInput(66.6667)).toMatch(/^66[.,]67$/);
    expect(toInput(100)).toBe('100');
  });
});

describe('goalsOn', () => {
  const goals = (kcal: number) => ({ kcal, protein: 100, carbs: 0, fat: 50, carbsAuto: true });
  const settings = {
    goals: goals(2400),
    pastGoals: [
      { until: '2026-12-04', goals: goals(2000) },
      { until: '2026-12-08', goals: goals(1700) },
    ],
  };

  it('gives each day the goals it had', () => {
    expect(goalsOn(settings, '2026-11-01').kcal).toBe(2000);
    expect(goalsOn(settings, '2026-12-04').kcal).toBe(2000);
    expect(goalsOn(settings, '2026-12-05').kcal).toBe(1700);
    expect(goalsOn(settings, '2026-12-09').kcal).toBe(2400);
    expect(goalsOn({ goals: goals(2400) }, '2026-11-01').kcal).toBe(2400);
  });

  it('works out carbs from the goals of that day', () => {
    expect(goalsOn(settings, '2026-12-01').carbs).toBe(288); // (2000 − 400 − 450) / 4
  });
});
