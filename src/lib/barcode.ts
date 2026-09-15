import { db } from './db';
import { lookupBarcode, type LookupResult } from './lookup';

export async function findByBarcode(code: string, vetduatProxy?: string): Promise<LookupResult> {
  const saved = await db.foods.where('ean').equals(code).first();
  if (saved) {
    // It was saved when opened from search, but scanning it makes it one of your foods.
    if (!saved.scanned) await db.foods.update(saved.id, { scanned: true });
    // productImage alone means the user removed the picture.
    const noPicture = !saved.image && !saved.productImage;
    if (noPicture || !saved.ingredientList) void fillMissing(saved.id, code, noPicture, vetduatProxy);
    return { food: { ...saved, scanned: true } };
  }
  const result = await lookupBarcode(code, vetduatProxy);
  if (!result.food) return result;
  const food = { ...result.food, scanned: true };
  await db.foods.put(food);
  return { ...result, food };
}

async function fillMissing(id: string, code: string, noPicture: boolean, proxy?: string): Promise<void> {
  const r = await lookupBarcode(code, proxy).catch(() => null);
  const image = noPicture ? (r?.food?.image ?? r?.partial?.image) : undefined;
  const ingredientList = r?.food?.ingredientList ?? r?.partial?.ingredientList;
  const saved = await db.foods.get(id);
  if (!saved) return;
  await db.foods.update(id, {
    ...(image && { image }),
    ...(ingredientList && !saved.ingredientList && { ingredientList }),
  });
}
