import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';

import { db, getSettings } from './db';
import { deleteSavedMeal, findSaved, logSavedMeal, saveMeal } from './savedMeals';
import type { Entry } from './types';

const line = (name: string, grams: number, extra: Partial<Entry> = {}): Entry => ({
  id: grams,
  date: '2026-12-30',
  meal: 'breakfast',
  foodId: name,
  name,
  source: 'custom',
  grams,
  per100: { kcal: 100, protein: 1, carbs: 1, fat: 1 },
  createdAt: grams,
  ...extra,
});
const breakfast = [line('Grovbrød', 80), line('Norvegia', 30)];
const saved = async () => (await getSettings()).savedMeals ?? [];

beforeEach(async () => {
  await db.settings.clear();
  await db.entries.clear();
});

it('logs a saved meal as ordinary lines on another day and meal', async () => {
  await saveMeal('Vanlig frokost', breakfast);
  await logSavedMeal((await saved())[0], '2026-12-31', 'lunch');
  const entries = await db.entries.orderBy('createdAt').toArray();
  expect(entries.map((e) => [e.date, e.meal, e.name, e.grams])).toEqual([
    ['2026-12-31', 'lunch', 'Grovbrød', 80],
    ['2026-12-31', 'lunch', 'Norvegia', 30],
  ]);
});

it('keeps a recipe inside the meal together, apart from the last time', async () => {
  const taco = { group: 'recipe:1@5', recipeId: 'recipe:1', recipeName: 'Taco' };
  await saveMeal('Fredag', [line('Kjøttdeig', 125, taco), line('Lefse', 80, taco), line('Brus', 330)]);
  await logSavedMeal((await saved())[0], '2026-12-31', 'dinner');
  const [a, b, c] = await db.entries.orderBy('createdAt').toArray();
  expect(a.group).toBe(b.group);
  expect(a.group).not.toBe(taco.group);
  expect(c.group).toBeUndefined();
});

it('replaces the meal when the same foods are saved again', async () => {
  await saveMeal('Frokost', breakfast);
  const [{ id }] = await saved();
  await saveMeal('Stor frokost', [line('Norvegia', 60), line('Grovbrød', 120)]);
  expect(await saved()).toMatchObject([{ id, name: 'Stor frokost', entries: [{ grams: 60 }, { grams: 120 }] }]);
  expect(findSaved(await saved(), breakfast)?.id).toBe(id);
  expect(findSaved(await saved(), [breakfast[0]])).toBeUndefined();
  await deleteSavedMeal(id);
  expect(await saved()).toEqual([]);
});
