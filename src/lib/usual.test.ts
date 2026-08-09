import { describe, expect, it } from 'vitest';

import type { Entry } from './types';
import { mealSignature, usualMeal, usualNames } from './usual';

let n = 0;
const e = (date: string, meal: string, name: string, grams = 100, extra: Partial<Entry> = {}): Entry => ({
  id: ++n,
  date,
  meal,
  foodId: `ean:${name}`,
  name,
  source: 'custom',
  grams,
  per100: { kcal: 100, protein: 1, carbs: 1, fat: 1 },
  createdAt: n,
  ...extra,
});
const breakfast = (date: string, grams = 60) => [
  e(date, 'breakfast', 'Havregryn', grams),
  e(date, 'breakfast', 'Proteinshake', 300),
];

describe('usualMeal', () => {
  it('finds the most frequent set of foods', () => {
    const history = [
      ...breakfast('2026-11-20'),
      ...breakfast('2026-11-22'),
      ...breakfast('2026-11-25', 80),
      e('2026-11-23', 'breakfast', 'Egg'),
      e('2026-11-25', 'lunch', 'Salat'),
    ];
    const usual = usualMeal(history, 'breakfast')!;
    expect(usual.times).toBe(3);
    expect(usual.entries.map((x) => [x.name, x.grams])).toEqual([
      ['Havregryn', 80],
      ['Proteinshake', 300],
    ]);
  });

  it('needs three days with the same foods', () => {
    expect(usualMeal([...breakfast('2026-11-20'), ...breakfast('2026-11-22')], 'breakfast')).toBeNull();
    const varied = [
      ...breakfast('2026-11-20'),
      ...breakfast('2026-11-21'),
      e('2026-11-22', 'breakfast', 'Havregryn'),
      e('2026-11-23', 'breakfast', 'Proteinshake'),
    ];
    expect(usualMeal(varied, 'breakfast')).toBeNull();
    expect(usualMeal(varied, 'dinner')).toBeNull();
  });

  it('prefers the more frequent set, then the more recent', () => {
    const eggs = (d: string) => [e(d, 'breakfast', 'Egg')];
    const history = [
      ...breakfast('2026-11-01'),
      ...breakfast('2026-11-02'),
      ...breakfast('2026-11-03'),
      ...eggs('2026-11-10'),
      ...eggs('2026-11-11'),
      ...eggs('2026-11-12'),
    ];
    expect(usualMeal(history, 'breakfast')!.entries[0].name).toBe('Egg');
    expect(usualMeal([...history, ...breakfast('2026-11-04')], 'breakfast')!.entries[0].name).toBe('Havregryn');
  });

  it('ignores order and amounts', () => {
    expect(mealSignature([e('d', 'm', 'B', 50), e('d', 'm', 'A', 10)])).toBe(
      mealSignature([e('d', 'm', 'A', 999), e('d', 'm', 'B', 1)]),
    );
  });
});

describe('usualNames', () => {
  it('lists the first names and counts the rest', () => {
    expect(usualNames(breakfast('d'))).toBe('Havregryn, Proteinshake');
    expect(usualNames([...breakfast('d'), e('d', 'm', 'Banan'), e('d', 'm', 'Kaffe')])).toBe(
      'Havregryn, Proteinshake +2',
    );
    expect(
      usualNames([
        e('d', 'm', 'Kjøttdeig', 100, { recipeName: 'Taco' }),
        e('d', 'm', 'Lefse', 100, { recipeName: 'Taco' }),
      ]),
    ).toBe('Taco');
  });
});
