import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  db,
  getSettings,
  lastLogged,
  myFoods,
  ownFoods,
  pruneUnusedFoods,
  recentFoods,
  removeMeal,
  restoreMeal,
  saveGoals,
  saveMeals,
} from './db';
import type { Entry, Food } from './types';

const per100 = { kcal: 100, protein: 1, carbs: 1, fat: 1 };
const food = (id: string, source: Food['source'], extra: Partial<Food> = {}): Food => ({
  id,
  source,
  name: id,
  per100,
  ...extra,
});
const entry = (foodId: string): Entry => ({
  date: '2026-11-29',
  meal: 'lunch',
  foodId,
  name: foodId,
  source: 'vetduat',
  grams: 100,
  per100,
  createdAt: 1,
});

describe('ownFoods', () => {
  it('excludes products that were only opened', () => {
    const foods = [food('ean:1', 'vetduat'), food('ean:2', 'openfoodfacts'), food('ean:3', 'vetduat')];
    expect(ownFoods(foods, ['ean:3']).map((f) => f.id)).toEqual(['ean:3']);
  });

  it('includes scanned products', () => {
    expect(ownFoods([food('ean:1', 'vetduat', { scanned: true })], [])).toHaveLength(1);
  });

  it('includes edited products', () => {
    expect(ownFoods([food('ean:1', 'vetduat', { edited: true })], [])).toHaveLength(1);
  });

  it('includes own foods and recipes', () => {
    const foods = [food('custom:1', 'custom'), food('recipe:1', 'recipe')];
    expect(ownFoods(foods, [])).toHaveLength(2);
  });

  it('includes products used in a recipe', () => {
    const ingredient = { foodId: 'ean:1', name: 'Milk', grams: 100, per100 };
    const foods = [food('ean:1', 'vetduat'), food('recipe:1', 'recipe', { ingredients: [ingredient] })];
    expect(ownFoods(foods, []).map((f) => f.id)).toEqual(['ean:1', 'recipe:1']);
  });
});

describe('myFoods', () => {
  beforeEach(async () => {
    await db.foods.clear();
    await db.entries.clear();
  });

  it('includes logged products', async () => {
    await db.foods.bulkPut([food('ean:1', 'vetduat'), food('ean:2', 'vetduat')]);
    expect(await myFoods()).toEqual([]);
    await db.entries.add(entry('ean:2'));
    expect((await myFoods()).map((f) => f.id)).toEqual(['ean:2']);
  });
});

describe('removing and restoring a meal', () => {
  beforeEach(async () => {
    await db.entries.clear();
    await db.settings.clear();
  });

  it('restores the meal and its entries', async () => {
    await saveMeals([{ id: 'breakfast' }, { id: 'lunch' }, { id: 'dinner' }]);
    const mine = await db.entries.add({ ...entry('x'), meal: 'lunch' });
    const other = await db.entries.add({ ...entry('y'), meal: 'dinner' });

    const moved = await removeMeal('lunch', 'dinner');
    expect(moved).toEqual([mine]);
    expect((await db.entries.get(mine))?.meal).toBe('dinner');

    await restoreMeal({ id: 'lunch' }, 1, moved);
    expect((await getSettings()).meals?.map((m) => m.id)).toEqual(['breakfast', 'lunch', 'dinner']);
    expect((await db.entries.get(mine))?.meal).toBe('lunch');
    expect((await db.entries.get(other))?.meal).toBe('dinner');
  });
});

describe('lastLogged', () => {
  beforeEach(() => db.entries.clear());

  it('is the newest amount the user picked, not one scaled from a recipe', async () => {
    await db.entries.bulkAdd([
      { ...entry('pizza'), createdAt: 1, grams: 100 },
      { ...entry('pizza'), createdAt: 3, grams: 245, quantity: 0.5, unitLabel: 'package', unitGrams: 490 },
      { ...entry('pizza'), createdAt: 5, grams: 66.7, group: 'g1' },
      { ...entry('other'), createdAt: 9, grams: 30 },
    ]);
    expect((await lastLogged('pizza'))?.quantity).toBe(0.5);
    expect(await lastLogged('never')).toBeUndefined();
  });
});

describe('recentFoods', () => {
  beforeEach(async () => {
    await db.foods.clear();
    await db.entries.clear();
  });

  it('includes the product image', async () => {
    await db.foods.bulkPut([food('ean:1', 'vetduat', { image: 'https://img.test/1.jpg' }), food('ean:2', 'vetduat')]);
    await db.entries.bulkAdd([entry('ean:1'), entry('ean:2'), entry('mvt:3')]);
    const byId = new Map((await recentFoods()).map((r) => [r.entry.foodId, r.image]));
    expect(byId.get('ean:1')).toBe('https://img.test/1.jpg');
    expect(byId.get('ean:2')).toBeUndefined();
    expect(byId.get('mvt:3')).toBeUndefined();
  });

  it('leaves out foods that have been deleted', async () => {
    await db.entries.bulkAdd([entry('custom:deleted'), entry('mvt:3')]);
    expect((await recentFoods()).map((r) => r.entry.foodId)).toEqual(['mvt:3']);
  });
});

describe('pruneUnusedFoods', () => {
  const DAY = 86_400_000;
  const now = 100 * DAY;
  const old = { updatedAt: now - 31 * DAY };

  beforeEach(async () => {
    await db.foods.clear();
    await db.entries.clear();
  });

  it('deletes only old, unused products', async () => {
    const ingredient = { foodId: 'ean:in-recipe', name: 'Milk', grams: 100, per100 };
    await db.foods.bulkPut([
      food('ean:opened-old', 'vetduat', old),
      food('ean:no-date', 'openfoodfacts'),
      food('ean:opened-recent', 'vetduat', { updatedAt: now - 29 * DAY }),
      food('ean:scanned', 'vetduat', { ...old, scanned: true }),
      food('ean:edited', 'vetduat', { ...old, edited: true }),
      food('ean:logged', 'vetduat', old),
      food('ean:in-recipe', 'vetduat', old),
      food('custom:1', 'custom', old),
      food('recipe:1', 'recipe', { ...old, ingredients: [ingredient] }),
    ]);
    await db.entries.add(entry('ean:logged'));

    expect(await pruneUnusedFoods(now)).toBe(2);
    expect((await db.foods.toCollection().primaryKeys()).sort()).toEqual([
      'custom:1',
      'ean:edited',
      'ean:in-recipe',
      'ean:logged',
      'ean:opened-recent',
      'ean:scanned',
      'recipe:1',
    ]);
    expect(await pruneUnusedFoods(now)).toBe(0);
  });
});

describe('saveGoals', () => {
  const goals = (kcal: number) => ({ kcal, protein: 130, carbs: 220, fat: 67 });
  beforeEach(async () => {
    await db.entries.clear();
    await db.settings.clear();
  });

  it('keeps the old goals for earlier days', async () => {
    await db.entries.add({ ...entry('a'), date: '2026-12-01' });
    await saveGoals(goals(1800), '2026-12-05');
    await saveGoals(goals(1700), '2026-12-05'); // changed again the same day
    await saveGoals(goals(2400), '2026-12-09');
    const s = await getSettings();
    expect(s.goals.kcal).toBe(2400);
    expect(s.pastGoals?.map((p) => [p.until, p.goals.kcal])).toEqual([
      ['2026-12-04', 2000],
      ['2026-12-08', 1700],
    ]);
  });

  it('keeps both changes when two saves overlap', async () => {
    await Promise.all([saveGoals({ kcal: 1800 }, '2026-12-05'), saveGoals({ protein: 150 }, '2026-12-05')]);
    expect(await getSettings()).toMatchObject({ goals: { kcal: 1800, protein: 150 } });
  });

  it('keeps nothing when no earlier day has entries', async () => {
    await db.entries.add({ ...entry('a'), date: '2026-12-05' });
    await saveGoals(goals(1800), '2026-12-05');
    expect((await getSettings()).pastGoals).toBeUndefined();
  });
});
