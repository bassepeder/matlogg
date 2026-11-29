import { db } from './db';
import { lookupBarcode, type LookupResult } from './lookup';
import type { Food } from './types';

export async function findByBarcode(code: string, proxy?: string): Promise<LookupResult> {
  const saved = await db.foods.where('ean').equals(code).first();
  if (saved) {
    // It was saved when opened from search, but scanning it makes it one of your foods.
    if (!saved.scanned) await db.foods.update(saved.id, { scanned: true });
    void fillMissing(saved, proxy);
    return { food: { ...saved, scanned: true } };
  }
  const result = await lookupBarcode(code, proxy);
  if (!result.food) return result;
  const food = { ...result.food, scanned: true };
  await db.foods.put(food);
  return { ...result, food };
}

export async function fillMissing(food: Food, proxy?: string): Promise<void> {
  // productImage alone means the user removed the picture.
  const noPicture = !food.image && !food.productImage;
  if (!food.ean || (!noPicture && food.ingredientList)) return;
  const r = await lookupBarcode(food.ean, proxy).catch(() => null);
  const image = noPicture ? (r?.food?.image ?? r?.partial?.image) : undefined;
  const ingredientList = r?.food?.ingredientList ?? r?.partial?.ingredientList;
  const saved = await db.foods.get(food.id);
  if (!saved) return;
  await db.foods.update(food.id, {
    ...(image && !saved.image && !saved.productImage && { image }),
    ...(ingredientList && !saved.ingredientList && { ingredientList }),
  });
}

// The GS1 check digit on EAN-8, UPC-A, EAN-13 and GTIN-14.
export function checkDigitOk(code: string): boolean {
  if (![8, 12, 13, 14].includes(code.length)) return true;
  const digits = [...code].map(Number);
  const last = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === last;
}
