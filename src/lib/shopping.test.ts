import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { db, getSettings, saveSettings, type RecentFood } from './db';
import { setLangSetting } from './i18n';
import {
  addItems,
  addToShopping,
  fromIngredients,
  priceRange,
  productHits,
  refreshPrices,
  usualItems,
} from './shopping';
import type { Food, Ingredient, ShoppingItem } from './types';

const per100 = { kcal: 100, protein: 1, carbs: 1, fat: 1 };
const milk: ShoppingItem = { id: 'a', name: 'Lettmelk', foodId: 'ean:7038010001642', ean: '7038010001642' };
const ingredient = (foodId: string, name: string, grams: number): Ingredient => ({ foodId, name, grams, per100 });

beforeEach(async () => {
  setLangSetting('en');
  await db.settings.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('addItems', () => {
  it('adds the amounts together when it is already on the list', () => {
    const [flour] = addItems([], [{ name: 'Mel', amount: '400 g' }]);
    expect(addItems([flour], [{ name: 'mel', amount: '200 g' }])).toEqual([{ ...flour, amount: '600 g' }]);
    expect(addItems([flour], [{ name: 'Mel', amount: '2 pk' }])[0].amount).toBe('400 g + 2 pk');
    expect(addItems([flour], [{ name: 'Mel' }])).toEqual([flour]);
  });

  it('starts over with something already in the basket', () => {
    const list = addItems([{ ...milk, done: true, amount: '2' }], [{ name: 'Lettmelk', foodId: milk.foodId }]);
    expect(list).toEqual([{ ...milk, done: undefined, amount: undefined }]);
  });

  it('keeps two products with the same name apart', () => {
    expect(addItems([milk], [{ name: 'Lettmelk', foodId: 'ean:7038010000980' }])).toHaveLength(2);
  });
});

it('turns a recipe into items with amounts and barcodes', () => {
  const items = fromIngredients([
    ingredient('ean:7038010014604', 'Norvegia', 100),
    { ...ingredient('custom:1', 'Lefse', 80), quantity: 2, unitLabel: 'stk', image: 'data:image/jpeg;base64,x' },
  ]);
  expect(items[0]).toMatchObject({ name: 'Norvegia', ean: '7038010014604', amount: '100 g' });
  expect(items[1]).toMatchObject({ ean: undefined, image: undefined, amount: '2 pcs · 80 g' });
});

it('lists each barcode once, also without nutrition', () => {
  const food = { id: 'ean:1', ean: '1', name: 'Egg' } as Food;
  const hits = productHits(
    [food],
    [{ food }, { partial: { ean: '2', name: 'Dopapir' } }, { partial: { ean: '2', name: 'Dopapir 8pk' } }, {}],
  );
  expect(hits.map((h) => h.name)).toEqual(['Dopapir']);
});

it('suggests what is logged often and not on the list', () => {
  const recent = (foodId: string, count: number) => ({ entry: { foodId, name: foodId }, count }) as RecentFood;
  const items = usualItems([recent('a', 3), recent('b', 9), recent('c', 2), recent(milk.foodId!, 20)], [milk]);
  expect(items.map((i) => i.name)).toEqual(['b', 'a']);
});

describe('prices', () => {
  const today = '2026-12-31';
  const store = (name: string, current_price: string | null, last_checked: string | null) => ({
    name,
    current_price,
    last_checked,
  });

  it('fetches once a day and leaves out old prices', async () => {
    vi.stubGlobal('location', { origin: 'http://localhost:5173' });
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00Z'), toFake: ['Date'] });
    const fetchMock = vi.fn(async (_url: string) =>
      Response.json({
        data: [
          {
            ean: milk.ean,
            stores: [
              store('Meny', '22.20', '2026-12-31T09:00:00Z'),
              store('Oda', '20.00', '2026-12-30T09:00:00Z'),
              store('Coop', '15.00', '2023-01-31T09:00:00Z'),
              store('Joker', null, null),
            ],
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await saveSettings({ shopping: [milk] });
    await addToShopping([{ name: 'Dopapir' }]);
    await refreshPrices(today);
    await refreshPrices(today);
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/kassal\/prices\?eans=7038010001642$/);
    const [first, second] = (await getSettings()).shopping!;
    expect(first.prices).toEqual({
      date: today,
      stores: [
        { store: 'Oda', price: 20 },
        { store: 'Meny', price: 22.2 },
      ],
    });
    expect(second.prices).toBeUndefined();
  });

  it('keeps the old prices when it fails', async () => {
    vi.stubGlobal('location', { origin: 'http://localhost:5173' });
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    const old = { ...milk, prices: { date: '2026-12-30', stores: [{ store: 'Oda', price: 20 }] } };
    await saveSettings({ shopping: [old] });
    await expect(refreshPrices(today)).rejects.toThrow();
    expect((await getSettings()).shopping).toEqual([old]);
  });

  it('shows one price or a range', () => {
    expect(priceRange([{ store: 'Oda', price: 20.4 }])).toBe('20 kr');
    expect(priceRange([20, 24.9].map((price) => ({ store: '', price })))).toBe('20–25 kr');
  });
});
