import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkDigitOk, fillMissing, findByBarcode } from './barcode';
import { db } from './db';
import type { Food } from './types';

const ean = '7035620030673';
const saved = (extra: Partial<Food> = {}): Food => ({
  id: `ean:${ean}`,
  source: 'openfoodfacts',
  ean,
  name: 'Kyllingfilet',
  per100: { kcal: 111, protein: 24, carbs: 0, fat: 1.6 },
  updatedAt: 1,
  ...extra,
});
const offPicture = 'https://images.openfoodfacts.org/p.jpg';
const off = {
  status: 1,
  product: {
    product_name: 'Kyllingfilet',
    nutriments: { 'energy-kcal_100g': 111, proteins_100g: 24, carbohydrates_100g: 0, fat_100g: 1.6 },
    image_front_small_url: offPicture,
    ingredients_text: 'Kyllingfilet (98 %), salt',
  },
};

describe('findByBarcode', () => {
  beforeEach(async () => {
    await db.foods.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(off))),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fills in the picture of a saved food that has none', async () => {
    await db.foods.put(saved());
    const r = await findByBarcode(ean);
    expect(r.food?.name).toBe('Kyllingfilet');
    await vi.waitFor(async () => expect((await db.foods.get(`ean:${ean}`))?.image).toBe(offPicture));
  });

  it('fills in the ingredient list but leaves a picture the user removed', async () => {
    await db.foods.put(saved({ productImage: 'https://images.openfoodfacts.org/old.jpg' }));
    await findByBarcode(ean);
    await vi.waitFor(async () =>
      expect((await db.foods.get(`ean:${ean}`))?.ingredientList).toBe('Kyllingfilet (98 %), salt'),
    );
    expect((await db.foods.get(`ean:${ean}`))?.image).toBeUndefined();
  });

  it('fills in the ingredient list of a product opened from the diary', async () => {
    const food = saved({ image: offPicture });
    await db.foods.put(food);
    await fillMissing(food);
    expect((await db.foods.get(food.id))?.ingredientList).toBe('Kyllingfilet (98 %), salt');
  });

  it('fills in the picture of a product that already has its ingredient list', async () => {
    const food = saved({ ingredientList: 'Kyllingfilet, salt' });
    await db.foods.put(food);
    await fillMissing(food);
    expect(await db.foods.get(food.id)).toMatchObject({ image: offPicture, ingredientList: 'Kyllingfilet, salt' });
  });

  it('looks nothing up when nothing is missing', async () => {
    await db.foods.put(saved({ image: offPicture, ingredientList: 'Kyllingfilet, salt' }));
    await findByBarcode(ean);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('checkDigitOk', () => {
  it('accepts real barcodes and catches a mistyped last digit', () => {
    for (const code of ['7038010054471', '5998200749667', '20465384', '0055742357653', '9800001504115']) {
      expect(checkDigitOk(code)).toBe(true);
    }
    expect(checkDigitOk('7000000000017')).toBe(false);
    expect(checkDigitOk('7038010054472')).toBe(false);
  });
});
