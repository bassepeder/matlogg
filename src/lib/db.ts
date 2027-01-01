import { Dexie, type EntityTable } from 'dexie';

import type { BodyEntry } from './body';
import { addDays, todayISO } from './dates';
import { DEMO_DB, isDemo } from './demo';
import type { FriendSlot } from './friends';
import { mealsOf, type Entry, type Food, type Goals, type Meal, type MealId, type Settings } from './types';

// The demo has its own database.
export const db = new Dexie(isDemo() ? DEMO_DB : 'matlogg') as Dexie & {
  entries: EntityTable<Entry, 'id'>;
  foods: EntityTable<Food, 'id'>;
  settings: EntityTable<Settings, 'id'>;
  body: EntityTable<BodyEntry, 'date'>;
  friendDays: Dexie.Table<FriendSlot, [string, string]>;
};

db.version(1).stores({
  entries: '++id, date, createdAt, foodId',
  foods: 'id, ean, updatedAt',
  settings: 'id',
});

db.version(2).stores({
  body: 'date',
});

db.version(3).stores({
  friendDays: '[feed+date], feed',
});

export const DEFAULT_SETTINGS: Settings = {
  id: 'app',
  goals: { kcal: 2000, protein: 130, carbs: 219, fat: 67, carbsAuto: true },
  diaryImages: true,
  searchProcessing: true,
  shoppingTab: true,
};

export async function getSettings(): Promise<Settings> {
  const stored = await db.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...stored, goals: { ...DEFAULT_SETTINGS.goals, ...stored?.goals } };
}

// Two overlapping saves would undo each other.
export async function saveSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = await getSettings();
    await db.settings.put({ ...current, ...patch, id: 'app' });
  });
}

// Earlier days with something logged keep the goals they had.
export async function saveGoals(patch: Partial<Goals>, today = todayISO()): Promise<void> {
  await db.transaction('rw', db.settings, db.entries, async () => {
    const s = await getSettings();
    const past = s.pastGoals ?? [];
    const yesterday = addDays(today, -1);
    const keep = past.at(-1)?.until !== yesterday && (await db.entries.where('date').below(today).count()) > 0;
    await saveSettings({
      goals: { ...s.goals, ...patch },
      pastGoals: keep ? [...past, { until: yesterday, goals: s.goals }] : s.pastGoals,
    });
  });
}

// A product is saved as soon as it's opened from search (the log screen needs it), but it
// only counts as yours once scanned, edited, logged or used in a recipe.
export function ownFoods(foods: Food[], loggedIds: Iterable<string>): Food[] {
  const used = new Set(loggedIds);
  for (const f of foods) for (const ing of f.ingredients ?? []) used.add(ing.foodId);
  return foods.filter((f) => f.source === 'custom' || f.source === 'recipe' || f.scanned || f.edited || used.has(f.id));
}

export async function myFoods(): Promise<Food[]> {
  const [foods, logged] = await Promise.all([db.foods.toArray(), db.entries.orderBy('foodId').uniqueKeys()]);
  return ownFoods(foods, logged as string[]);
}

const UNUSED_FOOD_DAYS = 30;

// Entries and recipes keep their own copy of the nutrition.
export async function pruneUnusedFoods(now = Date.now()): Promise<number> {
  return db.transaction('rw', db.foods, db.entries, async () => {
    const [foods, logged] = await Promise.all([db.foods.toArray(), db.entries.orderBy('foodId').uniqueKeys()]);
    const own = new Set(ownFoods(foods, logged as string[]).map((f) => f.id));
    const cutoff = now - UNUSED_FOOD_DAYS * 86_400_000;
    const stale = foods.filter((f) => !own.has(f.id) && (f.updatedAt ?? 0) < cutoff).map((f) => f.id);
    await db.foods.bulkDelete(stale);
    return stale.length;
  });
}

export interface RecentFood {
  entry: Entry;
  count: number;
  image?: string;
}

export async function recentFoods(scanLimit = 500): Promise<RecentFood[]> {
  const latest = await db.entries.orderBy('createdAt').reverse().limit(scanLimit).toArray();
  const byFood = new Map<string, RecentFood>();
  for (const entry of latest) {
    // Quick adds and ingredients from shared recipes have no food to log again.
    if (entry.source === 'quick' || !entry.foodId) continue;
    const seen = byFood.get(entry.foodId);
    if (!seen) byFood.set(entry.foodId, { entry, count: 1 });
    else {
      seen.count++;
      // prefer an amount the user picked over one scaled from a recipe
      if (seen.entry.group && !entry.group) seen.entry = entry;
    }
  }
  // The saved food may have changed since it was logged, or been deleted.
  const list = [...byFood.values()];
  const foods = await db.foods.bulkGet(list.map((r) => r.entry.foodId));
  return list.flatMap((r, i) => {
    const f = foods[i];
    if (!f) return r.entry.foodId.startsWith('mvt:') ? [r] : [];
    return [{ ...r, entry: { ...r.entry, name: f.name, brand: f.brand, per100: f.per100 }, image: f.image }];
  });
}

export async function recipeUsage(scanLimit = 3000): Promise<Map<string, number>> {
  const latest = await db.entries.orderBy('createdAt').reverse().limit(scanLimit).toArray();
  const groups = new Map<string, string>();
  for (const e of latest) if (e.group && e.recipeId) groups.set(e.group, e.recipeId);
  const counts = new Map<string, number>();
  for (const id of groups.values()) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

// what the log screen opens at. lines scaled from a recipe don't count
export async function lastLogged(foodId: string): Promise<Entry | undefined> {
  const entries = await db.entries.where('foodId').equals(foodId).sortBy('createdAt');
  return entries.reverse().find((e) => !e.group);
}

export async function copyEntries(entries: Entry[], date: string): Promise<void> {
  const now = Date.now();
  const groups = new Map<string, string>();
  const regroup = (g: string) => groups.get(g) ?? groups.set(g, `${g.split('@')[0]}@${now}-${groups.size}`).get(g)!;
  await db.entries.bulkAdd(
    entries.map(({ id: _id, ...e }, i) => ({
      ...e,
      date,
      createdAt: now + i,
      ...(e.group ? { group: regroup(e.group) } : {}),
    })),
  );
}

// Quick adds all share one food id and weight.
const entryKey = (e: Entry) => `${e.foodId}|${e.name}|${Math.round(e.grams * 10)}|${Math.round(e.per100.kcal)}`;

export function notYetCopied(from: Entry[], already: Entry[]): Entry[] {
  const left = new Map<string, number>();
  for (const e of already) left.set(entryKey(e), (left.get(entryKey(e)) ?? 0) + 1);
  return from.filter((e) => {
    const n = left.get(entryKey(e)) ?? 0;
    if (n > 0) left.set(entryKey(e), n - 1);
    return n === 0;
  });
}

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export async function deleteAllData(): Promise<void> {
  await db.delete();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('matlogg.')) localStorage.removeItem(key);
  } catch {}
}

export async function saveMeals(meals: Meal[]): Promise<void> {
  if (!meals.length) throw new Error('At least one meal is required');
  await saveSettings({ meals });
}

export function countMealEntries(id: MealId): Promise<number> {
  return db.entries.filter((e) => e.meal === id).count();
}

// `moveTo` is required when the meal has entries.
export async function removeMeal(id: MealId, moveTo?: MealId): Promise<number[]> {
  return db.transaction('rw', db.entries, db.settings, async () => {
    const s = await getSettings();
    const meals = mealsOf(s);
    const rest = meals.filter((m) => m.id !== id);
    if (!rest.length) throw new Error('At least one meal is required');
    const entries = db.entries.filter((e) => e.meal === id);
    const moved = (await entries.primaryKeys()) as number[];
    if (moved.length) {
      if (!moveTo || !rest.some((m) => m.id === moveTo)) throw new Error('Choose a meal to move the entries to');
      await entries.modify({ meal: moveTo });
    }
    await db.settings.put({ ...s, meals: rest, id: 'app' });
    return moved;
  });
}

export async function restoreMeal(meal: Meal, index: number, entryIds: number[]): Promise<void> {
  await db.transaction('rw', db.entries, db.settings, async () => {
    const s = await getSettings();
    const meals = mealsOf(s).filter((m) => m.id !== meal.id);
    meals.splice(Math.min(index, meals.length), 0, meal);
    await db.entries.where('id').anyOf(entryIds).modify({ meal: meal.id });
    await db.settings.put({ ...s, meals, id: 'app' });
  });
}
