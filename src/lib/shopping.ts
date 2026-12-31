import { todayISO } from './dates';
import { db, getSettings, newId, saveSettings, type RecentFood } from './db';
import { quantityLabel } from './entries';
import { isPhoto } from './image';
import { apiUrl, kassalPrices, type LookupResult } from './lookup';
import { fmtKcal } from './nutrition';
import type { Food, Ingredient, ShoppingItem, StorePrice } from './types';

export type NewItem = Omit<ShoppingItem, 'id' | 'done' | 'prices'>;

const eanOf = (foodId: string) => foodId.match(/^ean:(\d+)$/)?.[1];
// The user's own photos are too big to copy around.
const picture = (image?: string) => (isPhoto(image) ? undefined : image);

export const fromFood = (f: Food): NewItem => ({
  foodId: f.id,
  name: f.name,
  brand: f.brand,
  ean: f.ean ?? eanOf(f.id),
  image: picture(f.image),
});

export const fromIngredients = (ingredients: Ingredient[]): NewItem[] =>
  ingredients.map((i) => ({
    foodId: i.foodId,
    name: i.name,
    brand: i.brand,
    ean: eanOf(i.foodId),
    image: picture(i.image),
    amount: quantityLabel(i),
  }));

const isSame = (a: NewItem, b: NewItem) =>
  a.foodId && b.foodId ? a.foodId === b.foodId : a.name.toLowerCase() === b.name.toLowerCase();

function addAmounts(a?: string, b?: string): string | undefined {
  const grams = [a, b].map((x) => Number(x?.match(/^(\d+) g$/)?.[1]));
  if (grams.every(Boolean)) return `${grams[0] + grams[1]} g`;
  return [a, b].filter(Boolean).join(' + ') || undefined;
}

export function addItems(list: ShoppingItem[], added: NewItem[]): ShoppingItem[] {
  const out = [...list];
  for (const item of added) {
    const i = out.findIndex((x) => isSame(x, item));
    if (i < 0) out.push({ ...item, id: newId() });
    else if (out[i].done) out[i] = { ...out[i], done: undefined, amount: item.amount };
    else out[i] = { ...out[i], amount: addAmounts(out[i].amount, item.amount) };
  }
  return out;
}

export async function updateShopping(change: (list: ShoppingItem[]) => ShoppingItem[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await saveSettings({ shopping: change((await getSettings()).shopping ?? []) });
  });
}

export const addToShopping = (added: NewItem[]) => updateShopping((list) => addItems(list, added));

// Products without nutrition are fine here.
export function productHits(own: Food[], results: LookupResult[]): NewItem[] {
  const seen = new Set(own.map((f) => f.ean));
  return results.flatMap(({ food, partial }) => {
    const p = food ?? partial;
    if (!p?.name || !p.ean || seen.has(p.ean)) return [];
    seen.add(p.ean);
    return [{ foodId: `ean:${p.ean}`, name: p.name, brand: p.brand, ean: p.ean, image: p.image }];
  });
}

const USUAL_TIMES = 3;

export function usualItems(recent: RecentFood[], list: ShoppingItem[]): NewItem[] {
  return recent
    .filter((r) => r.count >= USUAL_TIMES)
    .sort((a, b) => b.count - a.count)
    .map(({ entry, image }) => ({
      foodId: entry.foodId,
      name: entry.name,
      brand: entry.brand,
      ean: eanOf(entry.foodId),
      image: picture(image),
    }))
    .filter((item) => !list.some((x) => isSame(x, item)))
    .slice(0, 6);
}

// Kassalapp takes 100 barcodes at a time.
export const withoutPrices = (list: ShoppingItem[], today = todayISO()): string[] =>
  [...new Set(list.flatMap((i) => (i.ean && i.prices?.date !== today ? [i.ean] : [])))].slice(0, 100);

export async function refreshPrices(today = todayISO()): Promise<void> {
  const eans = withoutPrices((await getSettings()).shopping ?? [], today);
  if (!eans.length || !apiUrl()) return;
  const found = await kassalPrices(eans, apiUrl());
  await updateShopping((list) =>
    list.map((i) =>
      i.ean && eans.includes(i.ean) ? { ...i, prices: { date: today, stores: found.get(i.ean) ?? [] } } : i,
    ),
  );
}

export function priceRange(stores: StorePrice[]): string {
  const all = stores.map((s) => Math.round(s.price));
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  return `${lo === hi ? fmtKcal(lo) : `${fmtKcal(lo)}–${fmtKcal(hi)}`} kr`;
}
