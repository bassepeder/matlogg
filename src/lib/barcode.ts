import { db } from './db';
import { lookupBarcode, type LookupResult } from './lookup';

export async function findByBarcode(code: string, vetduatProxy?: string): Promise<LookupResult> {
  const saved = await db.foods.where('ean').equals(code).first();
  if (saved) {
    // It was saved when opened from search, but scanning it makes it one of your foods.
    if (!saved.scanned) await db.foods.update(saved.id, { scanned: true });
    return { food: { ...saved, scanned: true } };
  }
  const result = await lookupBarcode(code, vetduatProxy);
  if (!result.food) return result;
  const food = { ...result.food, scanned: true };
  await db.foods.put(food);
  return { ...result, food };
}
