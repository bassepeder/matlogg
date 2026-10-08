import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { db, getSettings, saveSettings } from './db';
import {
  addCopies,
  agoLabel,
  buildSharedDay,
  cleanSharedDay,
  decryptJson,
  encryptJson,
  initials,
  LOGGED_SLOT,
  loggedDates,
  newIdentity,
  parseFriendCode,
  previewFriend,
  RECIPES_SLOT,
  shareCode,
  sharedStreak,
  sharedWindow,
  stopSharing,
  toEntries,
  type FriendSlot,
} from './friends';
import { sum, entryNutrients } from './nutrition';
import { DEFAULT_MEALS, type Entry } from './types';

const per100 = { kcal: 200, protein: 10, carbs: 20, fat: 8 };
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: 1,
  date: '2026-11-29',
  meal: 'dinner',
  foodId: 'ean:7032069735558',
  name: 'Pizza',
  source: 'openfoodfacts',
  grams: 250,
  per100,
  createdAt: 5,
  ...over,
});
const goals = { kcal: 2000, protein: 130, carbs: 220, fat: 67 };

describe('encryption', () => {
  it('round-trips, and fails with the wrong key', async () => {
    const a = newIdentity('Kari');
    const b = newIdentity('Ola');
    const sealed = await encryptJson(a.key, { hello: 'æøå 🍕' });
    expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain('hello');
    expect(await decryptJson(a.key, sealed)).toEqual({ hello: 'æøå 🍕' });
    expect(await decryptJson(b.key, sealed)).toBeNull();
    expect(await decryptJson(a.key, 'garbage')).toBeNull();
  });

  it('generates a new identity each time', () => {
    const a = newIdentity(' Kari ');
    const b = newIdentity('Kari');
    expect(a.name).toBe('Kari');
    expect(a.feed).toMatch(/^[a-f0-9]{32}$/);
    expect(a.key).toHaveLength(43);
    expect([a.feed, a.key, a.writeKey]).not.toEqual([b.feed, b.key, b.writeKey]);
  });
});

describe('friend links', () => {
  it('parses a link or a bare code', () => {
    const id = newIdentity('Kari');
    const code = shareCode(id);
    const want = { feed: id.feed, key: id.key };
    expect(parseFriendCode(code)).toEqual(want);
    expect(parseFriendCode(`https://bassepeder.github.io/matlogg/#/friend?c=${code}`)).toEqual(want);
    expect(parseFriendCode(`Kari deler med deg: https://x.test/#/friend?c=${code}\n`)).toEqual(want);
    expect(parseFriendCode(shareCode({ feed: id.feed, key: id.writeKey }))).not.toEqual(want);
  });

  it('rejects anything else', () => {
    expect(parseFriendCode('https://bassepeder.github.io/matlogg/')).toBeNull();
    expect(parseFriendCode('abc.def')).toBeNull();
    expect(parseFriendCode(null)).toBeNull();
  });
});

describe('a shared day', () => {
  it('round-trips entries, goals and meal names', () => {
    const mine = [
      entry(),
      entry({
        id: 2,
        meal: 'custom-1',
        foodId: 'custom:abc',
        name: 'Grøt',
        source: 'custom',
        grams: 300,
        createdAt: 2,
      }),
    ];
    const day = buildSharedDay('Kari', goals, [...DEFAULT_MEALS, { id: 'custom-1', name: 'Kvelds' }], mine);
    expect(day.entries.map((e) => [e.name, e.foodId])).toEqual([
      ['Grøt', undefined],
      ['Pizza', 'ean:7032069735558'],
    ]);
    expect(day.meals.at(-1)).toEqual({ id: 'custom-1', label: 'Kvelds' });
    expect(day.meals[0]).toEqual({ id: 'breakfast', label: '' }); // shown in the viewer's language
    expect(day.entries.map((e) => e.createdAt)).toEqual([0, 1]); // the order, not the time of day

    const theirs = toEntries(cleanSharedDay(JSON.parse(JSON.stringify(day)))!, '2026-11-29');
    expect(sum(theirs.map(entryNutrients)).kcal).toBe(sum(mine.map(entryNutrients)).kcal);
    expect(theirs.every((e) => e.date === '2026-11-29' && (e.id ?? 0) < 0)).toBe(true);
  });

  it('drops malformed fields', () => {
    const day = cleanSharedDay({
      v: 1,
      name: 'x'.repeat(100),
      goals: { kcal: 'lots' },
      meals: [{ id: 'dinner', label: 'Middag' }, { label: 'no id' }],
      entries: [
        {
          meal: 'dinner',
          name: 'Ok',
          grams: 100,
          per100,
          source: 'evil',
          foodId: 'javascript:alert(1)',
          image: 'https://tracker.example/p.gif',
          createdAt: 1,
        },
        { meal: 'dinner', name: 'No nutrition', grams: 100 },
        { name: 'No meal', grams: 100, per100 },
        null,
      ],
    })!;
    expect(day.name).toHaveLength(40);
    expect(day.goals.kcal).toBe(0);
    expect(day.meals).toEqual([{ id: 'dinner', label: 'Middag' }]);
    expect(day.entries).toHaveLength(1);
    expect(day.entries[0]).toMatchObject({ name: 'Ok', source: 'custom', foodId: undefined, image: undefined });
    expect(cleanSharedDay({ v: 2, entries: [] })).toBeNull();
    expect(cleanSharedDay('nope')).toBeNull();
  });

  it('shares product pictures but not your own photos', async () => {
    const picture = 'https://bilder.ngdata.no/7032069735558/kmh/large.jpg';
    const images = new Map([
      ['ean:7032069735558', picture],
      ['custom:abc', 'data:image/jpeg;base64,AAAA'],
    ]);
    const mine = [entry(), entry({ id: 2, foodId: 'custom:abc', name: 'Grøt', source: 'custom' })];
    const day = buildSharedDay('Kari', goals, DEFAULT_MEALS, mine, images);
    const theirs = toEntries(cleanSharedDay(JSON.parse(JSON.stringify(day)))!, '2026-11-29');
    expect(theirs.map((e) => e.image)).toEqual([picture, undefined]);

    const [id] = await addCopies(theirs, '2026-11-30', 'dinner');
    expect(await db.entries.get(id)).not.toHaveProperty('image');
  });
});

describe('helpers', () => {
  it('counts the shared streak', () => {
    const days = (...n: number[]) => new Set(n.map((d) => `2026-11-${String(d).padStart(2, '0')}`));
    expect(sharedStreak(days(27, 28, 29), days(26, 27, 28, 29), '2026-11-29')).toBe(3);
    expect(sharedStreak(days(27, 28), days(27, 28, 29), '2026-11-29')).toBe(2);
    expect(sharedStreak(days(26, 27), days(26, 27), '2026-11-29')).toBe(0);
    expect(sharedStreak(days(29), days(), '2026-11-29')).toBe(0);
  });

  it('collects logged dates', () => {
    const slot = (date: string, over: Partial<FriendSlot>): FriendSlot => ({ feed: 'f', date, updated: 1, ...over });
    const day = buildSharedDay('Kari', goals, DEFAULT_MEALS, [entry()]);
    const dates = loggedDates([
      slot('2026-11-29', { day }),
      slot('2026-11-28', { day: { ...day, entries: [] } }),
      slot(LOGGED_SLOT, { logged: ['2026-09-01', '2026-11-27'] }),
      slot(RECIPES_SLOT, { recipes: [] }),
    ]);
    expect([...dates].sort()).toEqual(['2026-09-01', '2026-11-27', '2026-11-29']);
  });

  it('covers the last 14 days', () => {
    const w = sharedWindow('2026-11-29');
    expect(w).toHaveLength(14);
    expect([w[0], w[13]]).toEqual(['2026-11-29', '2026-11-16']);
  });

  it('formats time ago and initials', () => {
    const now = 1_000_000_000_000;
    expect(agoLabel(now - 30_000, now)).toBe('just now');
    expect(agoLabel(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(agoLabel(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(agoLabel(now - 50 * 3_600_000, now)).toBe('2 days ago');
    expect([initials('Kari Nordmann'), initials('ola'), initials('Per Ole Hansen'), initials('')]).toEqual([
      'KN',
      'O',
      'PH',
      '?',
    ]);
  });
});

describe('previewFriend', () => {
  afterEach(() => vi.unstubAllGlobals());

  const serve = async (id: { feed: string; key: string }) => {
    const data = await encryptJson(
      id.key,
      buildSharedDay('Anna', { kcal: 2000, protein: 130, carbs: 220, fat: 67 }, DEFAULT_MEALS, []),
    );
    vi.stubGlobal('location', { origin: 'http://localhost:5173' });
    vi.stubGlobal('fetch', async () => Response.json({ days: [{ date: '2026-11-29', data, updated: 1 }] }));
  };

  it('reads the name from a day with nothing logged', async () => {
    const id = newIdentity('Anna');
    await serve(id);
    expect((await previewFriend(id))?.name).toBe('Anna');
  });

  it('finds nothing when the key in the link is wrong', async () => {
    const id = newIdentity('Anna');
    await serve(id);
    expect(await previewFriend({ feed: id.feed, key: newIdentity('x').key })).toBeNull();
  });
});

describe('stopSharing', () => {
  it('keeps the name for next time', async () => {
    await saveSettings({ share: newIdentity('Kari') });
    await stopSharing();
    const settings = await getSettings();
    expect(settings.share).toBeUndefined();
    expect(settings.shareName).toBe('Kari');
  });
});
