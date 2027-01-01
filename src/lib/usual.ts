import type { Entry, MealId } from './types';

type Line = Pick<Entry, 'foodId' | 'name' | 'recipeName'>;

const key = (e: Line) => `${e.foodId || 'x'}|${e.name}`;

// Identifies a meal by its set of foods, whatever the amounts and order.
export function mealSignature(entries: Line[]): string {
  return [...new Set(entries.map(key))].sort().join('\n');
}

interface UsualMeal {
  entries: Entry[];
  times: number;
}

// The set of foods most often logged together in a meal, once eaten on `minTimes` days.
export function usualMeal(history: Entry[], meal: MealId, minTimes = 3): UsualMeal | null {
  const byDay = new Map<string, Entry[]>();
  for (const e of history) if (e.meal === meal) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);

  const seen = new Map<string, { times: number; latest: string }>();
  for (const [date, entries] of byDay) {
    const sig = mealSignature(entries);
    const s = seen.get(sig);
    if (s) {
      s.times++;
      if (date > s.latest) s.latest = date;
    } else seen.set(sig, { times: 1, latest: date });
  }

  let best: { times: number; latest: string } | undefined;
  for (const s of seen.values())
    if (s.times >= minTimes && (!best || s.times > best.times || (s.times === best.times && s.latest > best.latest)))
      best = s;
  if (!best) return null;
  return { entries: [...byDay.get(best.latest)!].sort((a, b) => a.createdAt - b.createdAt), times: best.times };
}

export function usualNames(entries: Line[], shown = 2): string {
  const names = [...new Set(entries.map((e) => e.recipeName ?? e.name).filter(Boolean))];
  return names.slice(0, shown).join(', ') + (names.length > shown ? ` +${names.length - shown}` : '');
}
