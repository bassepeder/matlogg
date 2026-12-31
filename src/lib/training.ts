import { fromISODate } from './dates';
import type { Goals } from './types';

// Monday is 0.
export type Training = NonNullable<Goals['training']>;

// 0 or 7 training days leave nothing to split
export function splits(t: Training | undefined): t is Training {
  return !!t && t.diff > 0 && t.days.length > 0 && t.days.length < 7;
}

// `flipped` dates are the opposite of their weekday.
export function isTrainingDay(t: Training, flipped: string[] | undefined, date: string): boolean {
  const weekday = (fromISODate(date).getDay() + 6) % 7;
  return t.days.includes(weekday) !== !!flipped?.includes(date);
}

export const flipDay = (flipped: string[], date: string): string[] =>
  flipped.includes(date) ? flipped.filter((d) => d !== date) : [...flipped, date];

// The week still averages `kcal`.
export function trainingSplit(kcal: number, t: Training): { training: number; rest: number } {
  const share = t.days.length / 7;
  const round = (n: number) => Math.round(n / 10) * 10;
  return { training: round(kcal + t.diff * (1 - share)), rest: Math.max(0, round(kcal - t.diff * share)) };
}

// the difference is all carbs
export function withKcal(goals: Goals, kcal: number): Goals {
  return { ...goals, kcal, carbs: Math.max(0, Math.round(goals.carbs + (kcal - goals.kcal) / 4)) };
}

export function withTraining(goals: Goals, flipped: string[] | undefined, date: string): Goals {
  const t = goals.training;
  if (!splits(t)) return goals;
  const split = trainingSplit(goals.kcal, t);
  return withKcal(goals, isTrainingDay(t, flipped, date) ? split.training : split.rest);
}
