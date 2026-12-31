import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PATHS } from '../components/Icon';
import { db } from './db';
import { markNewsSeen, NEWS, unseenNews } from './news';

const stored = new Map<string, string>();

beforeEach(async () => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  await db.entries.clear();
  await db.body.clear();
});

afterEach(() => vi.unstubAllGlobals());

const weighIn = () => db.body.put({ date: '2026-12-31', weight: 80, updatedAt: 1 });

describe('unseen news', () => {
  it('shows once to someone who already uses the app', async () => {
    await weighIn();
    const ids = async () => (await unseenNews()).map((n) => n.id);
    // 1.0 is only in the changelog.
    const all = NEWS.slice(0, -1).map((n) => n.id);
    expect(await ids()).toEqual(all);
    // Not closed yet.
    expect(await ids()).toEqual(all);
    markNewsSeen();
    expect(await unseenNews()).toEqual([]);
  });

  it('never shows old news to someone who just started', async () => {
    expect(await unseenNews()).toEqual([]);
    await weighIn();
    expect(await unseenNews()).toEqual([]);
  });

  it('only shows what came after the last time', async () => {
    await weighIn();
    markNewsSeen();
    const next = { ...NEWS[0], id: NEWS[0].id + 1 };
    NEWS.unshift(next);
    expect(await unseenNews()).toEqual([next]);
    NEWS.shift();
  });

  it('stays quiet when nothing can be remembered', async () => {
    await weighIn();
    vi.stubGlobal('localStorage', undefined);
    expect(await unseenNews()).toEqual([]);
  });

  it('has an icon and both languages for every entry', () => {
    for (const { id, icon, title, text, link } of NEWS) {
      expect(PATHS[icon], `icon of ${id}`).toBeTruthy();
      for (const words of [title, text, ...(link ? [link.text] : [])]) {
        expect(words, `texts of ${id}`).toEqual({ en: expect.stringMatching(/./), nb: expect.stringMatching(/./) });
      }
    }
  });

  it('has the newest first', () => {
    const ids = NEWS.map((n) => n.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    const dates = NEWS.map((n) => n.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});
