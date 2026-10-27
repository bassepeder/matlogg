import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

import { importBackup, parseBackup } from './backup';
import type { BodyEntry } from './body';
import { db } from './db';
import type { Entry, Food, Settings } from './types';

const e = (id: number, name: string, createdAt: number): Entry => ({
  id,
  date: '2026-11-27',
  meal: 'lunch',
  foodId: name,
  name,
  source: 'custom',
  grams: 100,
  per100: { kcal: 100, protein: 1, carbs: 1, fat: 1 },
  createdAt,
});
const backup = (entries: Entry[], body: BodyEntry[] = [], settings: Settings[] = []) =>
  parseBackup(
    JSON.stringify({
      app: 'matlogg',
      version: 1,
      exportedAt: '2026-11-20T10:00:00Z',
      entries,
      foods: [],
      settings,
      body,
    }),
  );

beforeEach(async () => {
  await db.foods.clear();
  await db.entries.clear();
  await db.body.clear();
  await db.settings.clear();
});

describe('restoring a backup', () => {
  it('keeps existing entries when ids clash', async () => {
    await db.entries.bulkAdd([e(1, 'New phone breakfast', 5000), e(2, 'New phone lunch', 6000)]);
    const r = await importBackup(backup([e(1, 'Old dinner', 1000), e(2, 'Old snack', 2000)]));
    expect(r).toEqual({ added: 2, skipped: 0, body: 0 });
    expect((await db.entries.toArray()).map((x) => x.name).sort()).toEqual([
      'New phone breakfast',
      'New phone lunch',
      'Old dinner',
      'Old snack',
    ]);
  });

  it("keeps this device's keys when importing a file", async () => {
    const goals = { kcal: 2000, protein: 130, carbs: 220, fat: 67 };
    const share = (feed: string) => ({ feed, key: 'k', writeKey: 'w', name: 'Me' });
    const mine: Settings = { id: 'app', goals, backup: { code: 'MINE', created: 1 }, share: share('mine') };
    const theirs: Settings = {
      id: 'app',
      goals: { ...goals, kcal: 1500 },
      backup: { code: 'THEIRS', created: 2 },
      share: share('theirs'),
      friends: [{ feed: 'f', key: 'k', name: 'Them' }],
      claude: { token: 'theirs' },
    };
    await db.settings.put(mine);
    await importBackup(backup([], [], [theirs]));
    expect(await db.settings.get('app')).toEqual({
      ...mine,
      goals: theirs.goals,
      friends: undefined,
      claude: undefined,
    });

    await importBackup(backup([], [], [theirs]), true);
    expect(await db.settings.get('app')).toEqual(theirs);
  });

  it("keeps this device's settings when it has a diary, and adds the meals new entries need", async () => {
    const goals = { kcal: 2000, protein: 130, carbs: 220, fat: 67 };
    const mine: Settings = { id: 'app', goals };
    const supper = { id: 'custom-supper', name: 'Supper' };
    const theirs: Settings = { id: 'app', goals: { ...goals, kcal: 1500 }, meals: [{ id: 'lunch' }, supper] };
    await db.settings.put(mine);
    await db.entries.add(e(1, 'Breakfast here', 5000));
    await importBackup(backup([{ ...e(2, 'Soup', 1000), meal: 'custom-supper' }], [], [theirs]));
    const after = await db.settings.get('app');
    expect(after?.goals).toEqual(goals);
    expect(after?.meals?.map((m) => m.id)).toEqual(['breakfast', 'lunch', 'dinner', 'snacks', 'custom-supper']);
  });

  it('is idempotent', async () => {
    const b = backup([e(1, 'Old dinner', 1000), e(2, 'Old snack', 2000)]);
    await importBackup(b);
    expect(await importBackup(b)).toEqual({ added: 0, skipped: 2, body: 0 });
    expect(await db.entries.count()).toBe(2);
  });

  it('keeps the newest version of a food', async () => {
    const food = (id: string, protein: number, updatedAt: number): Food => ({
      id,
      source: 'kassalapp',
      name: id,
      per100: { kcal: 111, protein, carbs: 0, fat: 2 },
      updatedAt,
    });
    await db.foods.bulkPut([food('fixed', 25, 300), food('stale', 23, 100)]);
    await importBackup({ ...backup([]), foods: [food('fixed', 23, 100), food('stale', 24, 200), food('new', 22, 50)] });
    const protein = Object.fromEntries((await db.foods.toArray()).map((f) => [f.id, f.per100.protein]));
    expect(protein).toEqual({ fixed: 25, stale: 24, new: 22 });
  });

  it('merges weigh-ins by day', async () => {
    await db.body.bulkPut([
      { date: '2026-11-01', weight: 80, updatedAt: 500 },
      { date: '2026-11-02', weight: 79.8, updatedAt: 100 },
    ]);
    const r = await importBackup(
      backup(
        [],
        [
          { date: '2026-11-01', weight: 70, updatedAt: 200 },
          { date: '2026-11-02', weight: 79.6, updatedAt: 300 },
          { date: '2026-10-31', weight: 80.4, updatedAt: 300 },
        ],
      ),
    );
    expect(r.body).toBe(2);
    expect((await db.body.toArray()).map((b) => [b.date, b.weight])).toEqual([
      ['2026-10-31', 80.4],
      ['2026-11-01', 80],
      ['2026-11-02', 79.6],
    ]);
  });
});
