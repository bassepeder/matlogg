import { copyEntries, db, getSettings, newId, saveSettings } from './db';
import type { Entry, MealId, SavedMeal } from './types';
import { mealSignature } from './usual';

export const findSaved = (saved: SavedMeal[], entries: Entry[]): SavedMeal | undefined =>
  saved.find((m) => mealSignature(m.entries) === mealSignature(entries));

async function update(change: (saved: SavedMeal[]) => SavedMeal[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await saveSettings({ savedMeals: change((await getSettings()).savedMeals ?? []) });
  });
}

// The same foods saved again replace the old one, with the amounts of today.
export async function saveMeal(name: string, entries: Entry[]): Promise<void> {
  const lines = entries.map(({ id: _id, date: _date, meal: _meal, createdAt: _at, ...line }) => line);
  await update((saved) => {
    const old = findSaved(saved, entries);
    const next = { id: old?.id ?? newId(), name, entries: lines };
    return old ? saved.map((m) => (m === old ? next : m)) : [...saved, next];
  });
}

export const deleteSavedMeal = (id: string) => update((saved) => saved.filter((m) => m.id !== id));

export const logSavedMeal = (saved: SavedMeal, date: string, meal: MealId) =>
  copyEntries(
    saved.entries.map((line) => ({ ...line, date, meal, createdAt: 0 })),
    date,
  );
