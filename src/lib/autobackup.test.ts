import { describe, expect, it } from 'vitest';

import {
  formatCode,
  identityOf,
  keepPhotos,
  newCode,
  normalizeCode,
  open,
  seal,
  withoutPhotos,
  backupNudge,
  nudgeDue,
} from './autobackup';
import type { Backup } from './backup';

const backup: Backup = {
  app: 'matlogg',
  version: 1,
  exportedAt: '2026-11-29T10:00:00.000Z',
  entries: Array.from({ length: 400 }, (_, i) => ({
    id: i,
    date: '2026-11-29',
    meal: 'lunch',
    foodId: `ean:${i}`,
    name: `Brødskive med ost nr. ${i} æøå`,
    source: 'custom' as const,
    grams: 100,
    per100: { kcal: 250, protein: 10, carbs: 30, fat: 9 },
    createdAt: i,
  })),
  foods: [],
  settings: [],
  body: [{ date: '2026-11-29', weight: 84.6, updatedAt: 1 }],
};

describe('recovery codes', () => {
  it('are 32 characters and random', () => {
    const a = newCode();
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{32}$/);
    expect(newCode()).not.toBe(a);
    expect(formatCode(a)).toMatch(/^(\w{4}-){7}\w{4}$/);
  });

  it('normalize spacing and case', () => {
    const code = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    expect(normalizeCode(formatCode(code))).toBe(code);
    expect(normalizeCode(` ${formatCode(code).toLowerCase().replace(/-/g, ' ')}\n`)).toBe(code);
    expect(normalizeCode('O123456789ABCDEFGHJKMNPQRSTVWXYZ')).toBe(code); // the letter O for zero
    expect(normalizeCode('0L23456789ABCDEFGHJKMNPQRSTVWXYZ')).toBe(code); // L for one
    expect(normalizeCode('too short')).toBeNull();
    expect(normalizeCode(`${code}0`)).toBeNull();
    expect(normalizeCode('U'.repeat(32))).toBeNull();
    expect(normalizeCode(null)).toBeNull();
  });

  it('derive a stable identity', async () => {
    const a = await identityOf('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect(a).toEqual(await identityOf('0123456789ABCDEFGHJKMNPQRSTVWXYZ'));
    expect(a.feed).toMatch(/^[a-f0-9]{32}$/);
    expect(a.key).toHaveLength(43);
    expect(new Set([a.feed, a.key, a.writeKey]).size).toBe(3);
    const b = await identityOf('1123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect([b.feed, b.key, b.writeKey]).not.toEqual([a.feed, a.key, a.writeKey]);
  });
});

describe('a sealed backup', () => {
  it('opens with the right code only', async () => {
    const mine = await identityOf(newCode());
    const other = await identityOf(newCode());
    const sealed = await seal(mine.key, backup);
    expect(sealed).not.toContain('Brødskive');
    expect(await open(mine.key, sealed)).toEqual(backup);
    expect(await open(other.key, sealed)).toBeNull();
    expect(await open(mine.key, 'garbage')).toBeNull();
  });

  it('is compressed', async () => {
    const { key } = await identityOf(newCode());
    expect((await seal(key, backup)).length).toBeLessThan(JSON.stringify(backup).length / 4);
  });
});

describe('photos', () => {
  const per100 = { kcal: 1, protein: 1, carbs: 1, fat: 1 };
  const photo = 'data:image/jpeg;base64,AAAA';
  const url = 'https://images.openfoodfacts.org/x.jpg';
  const foods = [
    { id: 'recipe:1', source: 'recipe' as const, name: 'Taco', per100, image: photo },
    { id: 'ean:1', source: 'openfoodfacts' as const, name: 'Pizza', per100, image: url },
    { id: 'custom:1', source: 'custom' as const, name: 'Grøt', per100 },
  ];

  it('are left out of the backup', () => {
    const out = withoutPhotos({ ...backup, foods });
    expect(out.foods.map((f) => f.image)).toEqual([undefined, url, undefined]);
    expect(foods[0].image).toBe(photo); // the diary itself is not touched
    expect(JSON.stringify(out)).not.toContain('data:image');
  });

  it('are left out of recipe ingredients too', () => {
    const ingredient = { foodId: 'custom:1', name: 'Grøt', grams: 100, per100 };
    const recipe = {
      ...foods[0],
      image: undefined,
      ingredients: [
        { ...ingredient, image: photo },
        { ...ingredient, image: url },
      ],
    };
    const out = withoutPhotos({ ...backup, foods: [recipe] });
    expect(out.foods[0].ingredients!.map((i) => i.image)).toEqual([undefined, url]);
  });

  it('fall back to the product picture', () => {
    const scanned = [
      { id: 'ean:2', source: 'vetduat' as const, name: 'Skyr', per100, image: photo, productImage: url },
    ];
    const out = withoutPhotos({ ...backup, foods: scanned });
    expect(out.foods[0]).toMatchObject({ image: url, productImage: undefined });
    expect(keepPhotos(out, scanned).foods[0]).toMatchObject({ image: photo, productImage: url });
    expect(keepPhotos(out, []).foods[0].image).toBe(url); // a new phone shows the product's picture
  });

  it('survive a restore on the same phone', () => {
    const restored = keepPhotos(withoutPhotos({ ...backup, foods }), foods);
    expect(restored.foods.map((f) => f.image)).toEqual([photo, url, undefined]);
    // A new phone has no photos to keep.
    expect(keepPhotos(withoutPhotos({ ...backup, foods }), []).foods[0].image).toBeUndefined();
  });
});

describe('reminders', () => {
  const now = 1_800_000_000_000;
  const day = 86_400_000;

  it('nudges to turn backup on after three logged days', () => {
    expect(backupNudge(undefined, 2, now)).toBeNull();
    expect(backupNudge(undefined, 3, now)).toBe('on');
  });

  it('nudges to save the code after three days', () => {
    expect(backupNudge({ code: 'x', created: now - day }, 30, now)).toBeNull();
    expect(backupNudge({ code: 'x', created: now - 3 * day }, 30, now)).toBe('code');
    expect(backupNudge({ code: 'x', created: now - 30 * day, saved: true }, 30, now)).toBeNull();
  });

  it('returns once after two weeks', () => {
    expect(nudgeDue(0, 0, now)).toBe(true);
    expect(nudgeDue(1, now - 13 * day, now)).toBe(false);
    expect(nudgeDue(1, now - 14 * day, now)).toBe(true);
    expect(nudgeDue(2, 0, now)).toBe(false);
  });
});
