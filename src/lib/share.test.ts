import { describe, expect, it } from 'vitest';

import { cleanImage, decodeFood, encodeFood } from './share';
import type { Food } from './types';

const food: Food = {
  id: 'custom:abc',
  source: 'custom',
  name: 'Cottage cheese med eple & peanøttsmør',
  brand: 'Hjemmelaget',
  per100: { kcal: 142, protein: 9.8, carbs: 8.1, fat: 7.6, sugar: 6 },
  portions: [{ label: 'bolle', grams: 250 }],
  updatedAt: 1,
};

describe('share links', () => {
  it('round-trips a food', () => {
    const data = encodeFood(food);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/); // safe in a URL without escaping
    expect(decodeFood(data)).toEqual({
      source: 'custom',
      name: 'Cottage cheese med eple & peanøttsmør',
      brand: 'Hjemmelaget',
      ean: undefined,
      per100: { kcal: 142, protein: 9.8, carbs: 8.1, fat: 7.6, sugar: 6 },
      portions: [{ label: 'bolle', grams: 250 }],
      packageGrams: undefined,
    });
  });

  it('rejects broken or tampered data', () => {
    expect(decodeFood('not-base64!!')).toBeNull();
    expect(decodeFood('')).toBeNull();
    const bad = btoa(JSON.stringify({ v: 1, name: 'X', per100: { kcal: 'lots', protein: 1, carbs: 1, fat: 1 } }));
    expect(decodeFood(bad)).toBeNull();
    const negative = btoa(JSON.stringify({ v: 1, name: 'X', per100: { kcal: -5, protein: 1, carbs: 1, fat: 1 } }));
    expect(decodeFood(negative)).toBeNull();
  });

  it('drops invalid optional fields', () => {
    const data = btoa(
      JSON.stringify({
        v: 1,
        name: '  Bolle  ',
        ean: 'javascript:alert(1)',
        per100: { kcal: 300, protein: 8, carbs: 50, fat: 7, salt: 'x' },
        portions: [
          { label: 'stk', grams: 60 },
          { label: 'bad', grams: -1 },
        ],
      }),
    );
    const f = decodeFood(data)!;
    expect(f.name).toBe('Bolle');
    expect(f.ean).toBeUndefined();
    expect(f.per100.salt).toBeUndefined();
    expect(f.portions).toEqual([{ label: 'stk', grams: 60 }]);
  });

  it('keeps product images', () => {
    const proxied = 'https://matlogg-api.bassepeder.workers.dev/api/images/medium/7038010054471/7080000083435';
    const off = 'https://images.openfoodfacts.org/images/products/703/206/973/5558/front_nb.200.jpg';
    const per100 = { kcal: 100, protein: 10, carbs: 5, fat: 4 };
    const recipe: Food = {
      id: 'recipe:1',
      source: 'recipe',
      name: 'Bowl',
      per100,
      servings: 2,
      ingredients: [
        { foodId: 'ean:1', name: 'Cottage cheese', grams: 200, per100, image: proxied },
        { foodId: 'mvt:01.234', name: 'Eple', grams: 100, per100 },
        { foodId: 'ean:2', name: 'Sporet', grams: 50, per100, image: 'https://tracker.example/pixel.gif' },
      ],
    };
    expect(decodeFood(encodeFood(recipe))?.ingredients?.map((i) => i.image)).toEqual([proxied, undefined, undefined]);
    expect(decodeFood(encodeFood({ ...food, image: off }))?.image).toBe(off);
  });

  it('only keeps images from known hosts', () => {
    expect(cleanImage('https://bilder.kolonial.no/local_products/x.jpg?w=1000')).toBe(
      'https://bilder.kolonial.no/local_products/x.jpg?w=1000',
    );
    expect(cleanImage('http://images.openfoodfacts.org/x.jpg')).toBeUndefined();
    expect(cleanImage('https://images.openfoodfacts.org.evil.example/x.jpg')).toBeUndefined();
    expect(cleanImage('javascript:alert(1)')).toBeUndefined();
    expect(cleanImage('data:image/png;base64,AAAA')).toBeUndefined();
    expect(cleanImage(42)).toBeUndefined();
    // Also when a tampered link carries one directly.
    const tampered = btoa(
      JSON.stringify({
        v: 1,
        name: 'X',
        image: 'https://tracker.example/p.gif',
        per100: { kcal: 1, protein: 1, carbs: 1, fat: 1 },
      }),
    );
    expect(decodeFood(tampered)?.image).toBeUndefined();
  });
});
