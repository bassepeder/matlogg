import { mergeBody, type BodyEntry } from './body';
import { db } from './db';
import { t } from './i18n';
import { mealsOf, type Entry, type Food, type Settings } from './types';

export interface Backup {
  app: 'matlogg';
  version: 1;
  exportedAt: string;
  entries: Entry[];
  foods: Food[];
  settings: Settings[];
  body: BodyEntry[];
}

export async function collectBackup(): Promise<Backup> {
  return {
    app: 'matlogg',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: await db.entries.toArray(),
    foods: await db.foods.toArray(),
    settings: await db.settings.toArray(),
    body: await db.body.toArray(),
  };
}

export async function exportBackup(): Promise<{ filename: string; blob: Blob }> {
  const data = await collectBackup();
  const date = data.exportedAt.slice(0, 10);
  // The file isn't encrypted.
  const settings = data.settings.map((s) => ({ ...s, garmin: undefined }));
  return {
    filename: `matlogg-backup-${date}.json`,
    blob: new Blob([JSON.stringify({ ...data, settings })], { type: 'application/json' }),
  };
}

export function parseBackup(text: string): Backup {
  let data: Partial<Backup>;
  try {
    data = JSON.parse(text) as Partial<Backup>;
  } catch {
    throw new Error(t('settings.notBackup'));
  }
  const lists = [data.entries, data.foods, data.settings, data.body];
  if (data.app !== 'matlogg' || !lists.every(Array.isArray)) throw new Error(t('settings.notBackup'));
  return data as Backup;
}

// Entry ids are local counters.
const contentKey = (e: Entry) => [e.date, e.meal, e.foodId, e.name, e.grams, e.createdAt].join('|');

// Merging these keys would send this diary to whoever made the file.
export async function importBackup(
  backup: Backup,
  trusted = false,
): Promise<{ added: number; skipped: number; body: number }> {
  return db.transaction('rw', [db.entries, db.foods, db.settings, db.body], async () => {
    const onDevice = await db.foods.bulkGet(backup.foods.map((f) => f.id));
    await db.foods.bulkPut(
      backup.foods.filter((f, i) => {
        const current = onDevice[i];
        return !current || (f.updatedAt ?? 0) > (current.updatedAt ?? 0);
      }),
    );
    const have = new Set((await db.entries.toArray()).map(contentKey));
    const hadDiary = have.size > 0;
    const fresh = backup.entries.filter((e) => !have.has(contentKey(e)) && have.add(contentKey(e)));
    await db.entries.bulkAdd(fresh.map(({ id: _id, ...e }) => e));
    const mine = await db.settings.get('app');
    // A file's settings are only used on a device without a diary.
    if (trusted || !mine || !hadDiary) {
      const { backup: code, share, friends, claude, garmin } = mine ?? {};
      const keys = { backup: code, share, friends, claude, garmin };
      await db.settings.bulkPut(backup.settings.map((s) => (trusted ? s : { ...s, ...keys })));
    } else {
      const meals = mealsOf(mine);
      const theirs = backup.settings.find((s) => s.id === 'app')?.meals ?? [];
      const used = new Set(fresh.map((e) => e.meal));
      const missing = theirs.filter((m) => used.has(m.id) && !meals.some((x) => x.id === m.id));
      if (missing.length) await db.settings.put({ ...mine, meals: [...meals, ...missing] });
    }
    const body = mergeBody(await db.body.toArray(), backup.body);
    await db.body.bulkPut(body.put);
    return { added: fresh.length, skipped: backup.entries.length - fresh.length, body: body.put.length };
  });
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
