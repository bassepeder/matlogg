import { afterEach, describe, expect, it, vi } from 'vitest';

import worker, { parseLabelAnswer, type Env } from './worker';

const APP = 'https://bassepeder.github.io';
// Sent from the app's origin unless the test names another.
const call = (path: string, init?: RequestInit, env?: Env) => {
  const headers = new Headers(init?.headers);
  if (!headers.has('Origin')) headers.set('Origin', APP);
  return worker.fetch(new Request(`https://api.test${path}`, { ...init, headers }), env);
};

// A fetch that always gives the same answer and records what it was asked.
const upstream = (body: string, init?: ResponseInit) =>
  vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, init));
const sentHeaders = (init: RequestInit | undefined) => new Headers(init?.headers);

describe('VetDuAt route', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('forwards with the vetduat.no origin', async () => {
    const fetchMock = upstream('{"ok":true}', { headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/products/search', {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json', Origin: 'https://bassepeder.github.io' },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://vetduatbffapi.tradesolution.no/api/products/search');
    expect(sentHeaders(init).get('Origin')).toBe('https://vetduat.no');
    expect(init?.cf).toBeUndefined();
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://bassepeder.github.io');
    expect(res.headers.get('Cache-Control')).toBeNull();
  });

  it('refuses other origins', async () => {
    const fetchMock = upstream('{}');
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/products/search', {
      method: 'POST',
      body: '{}',
      headers: { Origin: 'https://example.com' },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    const none = await worker.fetch(new Request('https://api.test/kassal/search?q=melk'), { KASSAL_API_KEY: 'k' });
    expect(none.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('only forwards the calls the app makes', async () => {
    const fetchMock = upstream('{}', { headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'a=b' } });
    vi.stubGlobal('fetch', fetchMock);
    expect((await call('/api/users', { method: 'POST', body: '{}' })).status).toBe(404);
    expect((await call('/api/products/search', { method: 'DELETE' })).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    const res = await call('/api/products/3f2a-1b?x=1');
    expect(fetchMock.mock.calls[0][0]).toBe('https://vetduatbffapi.tradesolution.no/api/products/3f2a-1b');
    expect(res.headers.get('Content-Type')).toBe('application/json');
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });

  it('limits requests per IP', async () => {
    const fetchMock = upstream('{}');
    vi.stubGlobal('fetch', fetchMock);
    const keys: string[] = [];
    const full = { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) };
    const open = { limit: async () => ({ success: true }) };
    const from = { headers: { 'CF-Connecting-IP': '203.0.113.7' } };
    expect((await call('/api/products/abc', from, { LIMIT: full, COSTLY_LIMIT: open })).status).toBe(429);
    expect((await call('/kassal/search?q=melk', from, { LIMIT: open, COSTLY_LIMIT: full })).status).toBe(429);
    expect((await call('/label', { ...from, method: 'POST' }, { LIMIT: open, COSTLY_LIMIT: full })).status).toBe(429);
    expect((await call('/api/products/abc', from, { LIMIT: open, COSTLY_LIMIT: full })).status).toBe(200);
    expect(keys).toEqual(['203.0.113.7', '203.0.113.7', '203.0.113.7']);
  });

  it('allows localhost dev and preview', async () => {
    vi.stubGlobal('fetch', upstream('{}'));
    for (const origin of ['http://localhost:5173', 'http://localhost:4173']) {
      const res = await call('/api/products/search', { method: 'POST', body: '{}', headers: { Origin: origin } });
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }
    const other = await call('/api/products/search', {
      method: 'POST',
      body: '{}',
      headers: { Origin: 'http://localhost:9999' },
    });
    expect(other.status).toBe(403);
  });

  it('caches product images for a week, whatever the origin', async () => {
    const fetchMock = upstream('img', { headers: { 'Content-Type': 'image/jpeg' } });
    vi.stubGlobal('fetch', fetchMock);
    const res = await worker.fetch(new Request('https://api.test/api/images/medium/7038010068157/7080000083435'));
    expect(fetchMock.mock.calls[0][1]?.cf).toEqual({ cacheEverything: true, cacheTtl: 604800 });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=604800, immutable');
  });

  it('does not cache failed images', async () => {
    vi.stubGlobal('fetch', upstream('nope', { status: 404 }));
    const res = await call('/api/images/medium/1/2');
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBeNull();
  });
});

describe('kassalapp route', () => {
  afterEach(() => vi.unstubAllGlobals());
  const env: Env = { KASSAL_API_KEY: 'test-key' };

  it('searches with the key from the environment', async () => {
    const fetchMock = upstream('{"data":[]}', { headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('fetch', fetchMock);
    const res = await call(
      '/kassal/search?q=%20Rema%201000%20%20Tunfisk',
      { headers: { Origin: 'https://bassepeder.github.io' } },
      env,
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://kassal.app/api/v1/products?search=rema+1000+tunfisk&size=15&unique=1&exclude_without_ean=1',
    );
    expect(sentHeaders(init).get('Authorization')).toBe('Bearer test-key');
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://bassepeder.github.io');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=2592000');
  });

  it('only accepts digits for a barcode', async () => {
    const fetchMock = upstream('{"data":{}}');
    vi.stubGlobal('fetch', fetchMock);
    await call('/kassal/ean/7032069727508', undefined, env);
    expect(fetchMock.mock.calls[0][0]).toBe('https://kassal.app/api/v1/products/ean/7032069727508');
    expect((await call('/kassal/ean/..%2Fwebhooks', undefined, env)).status).toBe(404);
    expect((await call('/kassal/shopping-lists', undefined, env)).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('skips short searches and does not cache errors', async () => {
    const fetchMock = upstream('{"message":"Too Many Attempts."}', { status: 429 });
    vi.stubGlobal('fetch', fetchMock);
    expect(await (await call('/kassal/search?q=ab', undefined, env)).json()).toEqual({ data: [] });
    expect(fetchMock).not.toHaveBeenCalled();
    const res = await call('/kassal/search?q=melk', undefined, env);
    expect(res.status).toBe(429);
    expect(res.headers.get('Cache-Control')).toBeNull();
  });

  it('answers 501 without a key', async () => {
    expect((await call('/kassal/search?q=melk', undefined, {})).status).toBe(501);
  });
});

describe('label route', () => {
  const photo: RequestInit = {
    method: 'POST',
    body: new Uint8Array([1, 2, 3]),
    headers: { 'Content-Type': 'image/jpeg' },
  };
  type LabelInput = { messages: { content: [unknown, { image_url: { url: string } }] }[] };
  const answering = (response: string): Env => ({ AI: { run: async () => ({ response }) } });

  it('returns nutrition from the model', async () => {
    const run = vi.fn(async (_model: string, _input: unknown) => ({
      response:
        'Here you go: {"kcal":232,"kj":976,"fat":7.6,"satFat":3.3,"carbs":29,"sugar":5.5,"fiber":1.9,"protein":11,"salt":1.1}',
    }));
    const res = await call('/label', photo, { AI: { run } });
    const input = run.mock.calls[0][1] as LabelInput;
    expect(input.messages[0].content[1].image_url.url).toBe('data:image/jpeg;base64,AQID');
    expect(await res.json()).toEqual({
      nutrition: { kcal: 232, fat: 7.6, satFat: 3.3, carbs: 29, sugar: 5.5, fiber: 1.9, protein: 11, salt: 1.1 },
    });
  });

  it('parses objects, decimal commas and kJ', () => {
    expect(parseLabelAnswer({ kcal: null, kj: 1000, fat: '7,6 g', carbs: 29, protein: '<0.5', salt: null })).toEqual({
      kcal: 239,
      fat: 7.6,
      carbs: 29,
      protein: 0.5,
    });
  });

  it('reports no table, no binding and model failures', async () => {
    expect((await call('/label', photo, answering('{"error":"no_table"}'))).status).toBe(422);
    expect((await call('/label', photo, answering('I cannot read this'))).status).toBe(422);
    expect((await call('/label', photo, {})).status).toBe(501);
    const failing: Env = {
      AI: {
        run: async () => {
          throw new Error('boom');
        },
      },
    };
    expect((await call('/label', photo, failing)).status).toBe(502);
    expect((await call('/label', { method: 'GET' }, answering(''))).status).toBe(405);
  });
});

// Just enough SQL for what the worker runs, on two in-memory tables.
type Row = { feed: string; date: string; data: string; updated: number };
type Arg = string | number;

function fakeDb() {
  const feeds = new Map<string, { feed: string; write_hash: string }>();
  const days = new Map<string, Row>();
  const run = (sql: string, a: Arg[]): unknown => {
    const feed = String(a[0]);
    if (sql.startsWith('SELECT write_hash')) return feeds.get(feed) ?? null;
    if (sql.startsWith('SELECT feed FROM share_feeds')) return feeds.get(feed)?.write_hash ? feeds.get(feed) : null;
    if (sql.startsWith("SELECT date FROM share_days WHERE feed = ? AND date = 'backup'"))
      return days.get(`${feed}|backup`) ?? null;
    if (sql.startsWith('UPDATE share_feeds SET write_hash')) return feeds.set(feed, { feed, write_hash: '' });
    if (sql.startsWith('SELECT date'))
      return [...days.values()]
        .filter((d) => d.feed === feed)
        .sort((x, y) => (x.date < y.date ? -1 : 1))
        .map(({ date, data, updated }) => ({ date, data, updated }));
    if (sql.startsWith('INSERT INTO share_feeds')) return feeds.set(feed, { feed, write_hash: String(a[1]) });
    if (sql.startsWith('INSERT INTO share_days'))
      return days.set(`${feed}|${a[1]}`, { feed, date: String(a[1]), data: String(a[2]), updated: Number(a[3]) });
    if (sql.startsWith('DELETE FROM share_days WHERE feed = ? AND date = ?')) return days.delete(`${feed}|${a[1]}`);
    if (sql.startsWith('DELETE FROM share_days WHERE feed = ? AND date')) {
      for (const [k, d] of days) if (d.feed === feed && d.date < String(a[1])) days.delete(k);
      return;
    }
    if (sql.startsWith('DELETE FROM share_days')) {
      for (const [k, d] of days) if (d.feed === feed) days.delete(k);
      return;
    }
    if (sql.startsWith('DELETE FROM share_feeds')) return feeds.delete(feed);
    throw new Error(`unexpected SQL: ${sql}`);
  };
  type Stmt = {
    bind: (...a: Arg[]) => Stmt;
    first: () => Promise<unknown>;
    all: () => Promise<{ results: unknown }>;
    run: () => Promise<unknown>;
    go: () => unknown;
  };
  const stmt = (sql: string, args: Arg[] = []): Stmt => ({
    bind: (...a) => stmt(sql, a),
    first: async () => run(sql, args),
    all: async () => ({ results: run(sql, args) }),
    run: async () => run(sql, args),
    go: () => run(sql, args),
  });
  const db = { prepare: (sql: string) => stmt(sql), batch: async (list: Stmt[]) => list.map((st) => st.go()) };
  return { env: { DB: db as unknown as D1Database } satisfies Env, days };
}

type Shared = { days: { date: string; data: string }[] };
const shared = async (res: Response) => (await res.json()) as Shared;

describe('shared days', () => {
  const feed = 'a'.repeat(32);
  const key = 'k'.repeat(43);
  const today = new Date().toISOString().slice(0, 10);
  const put = (env: Env, slot: string, data: string, writeKey = key, f = feed) =>
    call(
      `/share/${f}/${slot}`,
      {
        method: 'PUT',
        body: JSON.stringify({ data }),
        headers: { 'X-Write-Key': writeKey, Origin: 'https://bassepeder.github.io' },
      },
      env,
    );

  it('stores and reads a day', async () => {
    const { env } = fakeDb();
    expect((await call(`/share/${feed}`, undefined, env)).status).toBe(404);
    const saved = await put(env, today, 'ciphertext');
    expect(saved.status).toBe(200);
    expect(saved.headers.get('Access-Control-Allow-Origin')).toBe('https://bassepeder.github.io');
    await put(env, 'recipes', 'more');
    await put(env, today, 'ciphertext-2');
    const res = await call(`/share/${feed}`, undefined, env);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await shared(res)).days.map((d) => [d.date, d.data])).toEqual([
      [today, 'ciphertext-2'],
      ['recipes', 'more'],
    ]);
  });

  it('only lets the owner write or delete', async () => {
    const { env } = fakeDb();
    await put(env, today, 'mine');
    expect((await put(env, today, 'hijack', 'x'.repeat(43))).status).toBe(403);
    expect(
      (await call(`/share/${feed}`, { method: 'DELETE', headers: { 'X-Write-Key': 'x'.repeat(43) } }, env)).status,
    ).toBe(403);
    expect((await put(env, today, 'no key', '')).status).toBe(403);
    expect((await shared(await call(`/share/${feed}`, undefined, env))).days[0].data).toBe('mine');
  });

  it('deletes the whole feed', async () => {
    const { env, days } = fakeDb();
    await put(env, today, 'mine');
    expect((await call(`/share/${feed}`, { method: 'DELETE', headers: { 'X-Write-Key': key } }, env)).status).toBe(200);
    expect((await call(`/share/${feed}`, undefined, env)).status).toBe(404);
    expect(days.size).toBe(0);
  });

  it('keeps a stopped feed from being claimed, but frees a backup feed', async () => {
    const { env } = fakeDb();
    const other = 'x'.repeat(43);
    const stop = (f: string) => call(`/share/${f}`, { method: 'DELETE', headers: { 'X-Write-Key': key } }, env);
    await put(env, today, 'mine');
    await stop(feed);
    expect((await put(env, today, 'forged', other)).status).toBe(403);
    expect((await put(env, today, 'again')).status).toBe(403);
    expect((await call(`/share/${feed}`, undefined, env)).status).toBe(404);

    const backupFeed = 'b'.repeat(32);
    await put(env, 'backup', 'diary', key, backupFeed);
    await stop(backupFeed);
    expect((await put(env, 'backup', 'diary', key, backupFeed)).status).toBe(200);
  });

  it('deletes one day', async () => {
    const { env } = fakeDb();
    await put(env, today, 'a');
    await put(env, 'recipes', 'b');
    const del = (k: string) =>
      call(`/share/${feed}/${today}`, { method: 'DELETE', headers: { 'X-Write-Key': k } }, env);
    expect((await del('x'.repeat(43))).status).toBe(403);
    expect((await del(key)).status).toBe(200);
    expect((await shared(await call(`/share/${feed}`, undefined, env))).days.map((d) => d.date)).toEqual(['recipes']);
  });

  it('prunes old days and rejects bad input', async () => {
    const { env } = fakeDb();
    await put(env, '2020-01-01', 'old');
    await put(env, today, 'new');
    expect((await shared(await call(`/share/${feed}`, undefined, env))).days.map((d) => d.date)).toEqual([today]);
    expect((await put(env, today, 'x'.repeat(200_001))).status).toBe(413);
    expect((await put(env, 'backup', 'x'.repeat(200_001))).status).toBe(200); // a whole diary is allowed to be bigger
    expect((await put(env, 'backup', 'x'.repeat(1_900_001))).status).toBe(413);
    expect((await put(env, today, 'x', key, 'not-a-feed')).status).toBe(404);
    expect((await put(env, 'DROP TABLE', 'x')).status).toBe(404);
    expect((await put(env, 'notes', 'x')).status).toBe(404);
    expect((await call(`/share/${feed}`, undefined, {})).status).toBe(501);
  });
});
