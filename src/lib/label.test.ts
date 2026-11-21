import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanLabel, readLabel } from './label';

const photo = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('cleanLabel', () => {
  it('keeps known nutrients only', () => {
    expect(
      cleanLabel({ kcal: 232, fat: 7.6, protein: 11, salt: 1.1, carbs: 'many', sugar: -1, fiber: 250, hack: 1 }),
    ).toEqual({ kcal: 232, fat: 7.6, protein: 11, salt: 1.1 });
    expect(cleanLabel(null)).toEqual({});
  });
});

describe('readLabel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the photo and returns the values', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      answer({ nutrition: { kcal: 232, fat: 7.6, carbs: 29, protein: 11 } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await readLabel(photo, 'https://proxy.test/')).toEqual({ kcal: 232, fat: 7.6, carbs: 29, protein: 11 });
    expect(fetchMock.mock.calls[0][0]).toBe('https://proxy.test/label');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST');
  });

  it('maps errors to messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer({ error: 'no_table' }, 422)),
    );
    await expect(readLabel(photo, 'https://proxy.test')).rejects.toThrow(/nutrition table/);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer({ nutrition: { kcal: 100 } })),
    );
    await expect(readLabel(photo, 'https://proxy.test')).rejects.toThrow(/nutrition table/);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer({}, 501)),
    );
    await expect(readLabel(photo, 'https://proxy.test')).rejects.toThrow(/not available/);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    await expect(readLabel(photo, 'https://proxy.test')).rejects.toThrow(/connection/);
  });
});
