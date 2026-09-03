import { describe, expect, it } from 'vitest';

import { foodsForClaude, readSaved, recipeForClaude } from './claude';
import { buildRecipeFood } from './recipe';
import type { Entry } from './types';

const per100 = { kcal: 106, protein: 23, carbs: 0, fat: 1.5 };

describe('readSaved', () => {
  it('reads what the worker stored', () => {
    const data = JSON.stringify({
      id: 'recipe:abc',
      name: 'Frokost',
      servings: 2,
      ingredients: [
        { foodId: 'mvt:03.001', name: 'Kylling', grams: 200, per100 },
        { foodId: 'ean:123', name: 'Potet', image: 'https://bilder.ngdata.no/potet.jpg', grams: 200, per100 },
        { foodId: 'ean:7035620025037', name: 'Kyllingfilet', grams: 300, per100 },
      ],
    });
    const saved = readSaved(data)!;
    expect(saved).toMatchObject({ id: 'recipe:abc', name: 'Frokost', servings: 2 });
    // Only Matvaretabellen ids and barcodes are kept.
    expect(saved.ingredients.map((i) => i.foodId)).toEqual(['mvt:03.001', '', 'ean:7035620025037']);
    expect(saved.ingredients[1].image).toBe('https://bilder.ngdata.no/potet.jpg');
  });

  it('skips what it cannot use', () => {
    const ingredients = [{ name: 'Kylling', grams: 200, per100 }];
    expect(readSaved('not json')).toBeNull();
    expect(readSaved(JSON.stringify({ id: 'recipe:a', name: 'Tom', servings: 1, ingredients: [] }))).toBeNull();
    expect(readSaved(JSON.stringify({ id: 'ean:123', name: 'A', servings: 1, ingredients }))).toBeNull();
  });
});

describe('foodsForClaude', () => {
  it('lists each logged food once, newest first, without dates or amounts', () => {
    const entry = (foodId: string, name: string, createdAt: number, source: Entry['source'] = 'kassalapp'): Entry => ({
      date: '2026-12-01',
      meal: 'dinner',
      foodId,
      name,
      source,
      grams: 150,
      per100,
      createdAt,
    });
    const entries = [
      entry('ean:1', 'First Price Kylling', 1),
      entry('mvt:15.001', 'Potet', 3, 'matvaretabellen'),
      entry('ean:1', 'First Price Kylling', 2),
      entry('quick', 'Hurtig', 4, 'quick'),
    ];
    const images = new Map([['ean:1', 'https://bilder.ngdata.no/kylling.jpg']]);
    expect(JSON.parse(JSON.stringify(foodsForClaude(entries, images)))).toEqual([
      { id: 'mvt:15.001', name: 'Potet', per100 },
      { id: 'ean:1', name: 'First Price Kylling', image: 'https://bilder.ngdata.no/kylling.jpg', per100 },
    ]);
  });
});

describe('recipeForClaude', () => {
  it('leaves out photos the user took', () => {
    const recipe = buildRecipeFood({
      id: 'recipe:abc',
      name: 'Frokost',
      servings: 2,
      ingredients: [
        { foodId: 'mvt:03.001', name: 'Kylling', grams: 200, per100, image: 'data:image/jpeg;base64,AAAA' },
        { foodId: '', name: 'Potet', grams: 200, per100, image: 'https://bilder.ngdata.no/potet.jpg' },
      ],
    });
    const sent = recipeForClaude({ ...recipe, image: 'data:image/jpeg;base64,BBBB' });
    expect(JSON.parse(JSON.stringify(sent))).toEqual({
      id: 'recipe:abc',
      name: 'Frokost',
      servings: 2,
      ingredients: [
        { id: 'mvt:03.001', name: 'Kylling', grams: 200, per100 },
        { name: 'Potet', image: 'https://bilder.ngdata.no/potet.jpg', grams: 200, per100 },
      ],
    });
  });
});
