import { describe, expect, it } from 'vitest';

import { goalsOn } from './nutrition';
import { isTrainingDay, splits, trainingSplit, withTraining } from './training';
import type { Goals } from './types';

// Monday, Wednesday, Friday and Saturday.
const training = { days: [0, 2, 4, 5], diff: 300 };
const goals: Goals = { kcal: 2100, protein: 140, carbs: 228, fat: 70, training };
const MONDAY = '2026-12-07';
const TUESDAY = '2026-12-08';

describe('training days', () => {
  it('splits around the calorie goal', () => {
    expect(trainingSplit(2100, training)).toEqual({ training: 2230, rest: 1930 });
    const week = [0, 1, 2, 3, 4, 5, 6].map((i) => withTraining(goals, [], `2026-12-${String(7 + i).padStart(2, '0')}`));
    expect(week.map((g) => g.kcal)).toEqual([2230, 1930, 2230, 1930, 2230, 2230, 1930]);
    expect(week.reduce((s, g) => s + g.kcal, 0) / 7).toBeCloseTo(2100, -1);
  });

  it('puts the whole difference in carbs', () => {
    const day = withTraining(goals, [], MONDAY);
    expect(day.carbs).toBe(261); // 228 + 130 / 4
    expect([day.protein, day.fat]).toEqual([140, 70]);
    expect(withTraining(goals, [], TUESDAY).carbs).toBe(186); // 228 − 170 / 4
  });

  it('flips single days', () => {
    expect(isTrainingDay(training, [], MONDAY)).toBe(true);
    expect(isTrainingDay(training, [MONDAY], MONDAY)).toBe(false);
    expect(isTrainingDay(training, [TUESDAY], TUESDAY)).toBe(true);
    expect(withTraining(goals, [TUESDAY], TUESDAY).kcal).toBe(2230);
  });

  it('does nothing without a real split', () => {
    expect(splits(undefined)).toBe(false);
    expect(splits({ days: [], diff: 300 })).toBe(false);
    expect(splits({ days: [0, 1, 2, 3, 4, 5, 6], diff: 300 })).toBe(false);
    expect(splits({ days: [0], diff: 0 })).toBe(false);
    const plain = { ...goals, training: { days: [], diff: 300 } };
    expect(withTraining(plain, [], MONDAY)).toBe(plain);
  });

  it('follows the goals each day had', () => {
    const settings = {
      goals: { kcal: 2100, protein: 140, carbs: 228, fat: 70 },
      pastGoals: [{ until: '2026-12-07', goals }],
      flippedDays: [],
    };
    expect(goalsOn(settings, MONDAY).kcal).toBe(2230);
    expect(goalsOn(settings, TUESDAY).kcal).toBe(2100);
  });
});
