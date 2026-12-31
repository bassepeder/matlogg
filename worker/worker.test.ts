import { afterEach, describe, expect, it, vi } from 'vitest';

import worker, { parseLabelAnswer, searchMatvaretabellen, type Env } from './worker';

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

  it('finds a picture by barcode alone, if VetDuAt lists the product', async () => {
    const vetduatWith = (gtin: string) =>
      vi.fn(async (url: string) =>
        url.endsWith('/api/products/search')
          ? Response.json({ products: [{ gtin, gln: '7080000083435' }] })
          : new Response('img', { headers: { 'Content-Type': 'image/jpeg' } }),
      );
    const listed = vetduatWith('7039010019828');
    vi.stubGlobal('fetch', listed);
    const res = await worker.fetch(new Request('https://api.test/api/images/gtin/7039010019828'));
    expect(await res.text()).toBe('img');
    expect(listed.mock.calls[1][0]).toBe(
      'https://vetduatbffapi.tradesolution.no/api/images/medium/7039010019828/7080000083435',
    );

    vi.stubGlobal('fetch', vetduatWith('7039010013932'));
    expect((await worker.fetch(new Request('https://api.test/api/images/gtin/7039010019828'))).status).toBe(404);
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

  it('asks for the prices of many barcodes at once', async () => {
    const fetchMock = upstream('{"data":[]}');
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/kassal/prices?eans=7038010001642,7020655841165,x,7038010001642', undefined, env);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://kassal.app/api/v1/products/prices-bulk');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ eans: ['7020655841165', '7038010001642'], days: 1 });
    expect(sentHeaders(init).get('Authorization')).toBe('Bearer test-key');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=43200');
    expect(await (await call('/kassal/prices?eans=abc', undefined, env)).json()).toEqual({ data: [] });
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

describe('Garmin route', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('passes the key and the query on', async () => {
    const fetchMock = upstream('[]');
    vi.stubGlobal('fetch', fetchMock);
    const headers = { Authorization: 'Bearer abc' };
    const res = await call('/garmin/activitylist-service/activities/search/activities?startDate=2026-12-17', {
      headers,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?startDate=2026-12-17',
    );
    expect(sentHeaders(init).get('Authorization')).toBe('Bearer abc');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const preflight = await call('/garmin/x', { method: 'OPTIONS' });
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });

  it('keeps the status and refuses other paths', async () => {
    const fetchMock = upstream('', { status: 401 });
    vi.stubGlobal('fetch', fetchMock);
    const token = '/garmin/personalapitoken-service/personal-api/personal-api-key/token';
    expect((await call(token, { method: 'POST' })).status).toBe(401);
    expect((await call(token)).status).toBe(404);
    expect((await call('/garmin/sleep-service/sleep/dailySleep')).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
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

  it('reads the first number and skips text without one', () => {
    expect(parseLabelAnswer({ kcal: 250, fat: '12,5 g (3 %)', carbs: 'n/a', protein: '', salt: 1 })).toEqual({
      kcal: 250,
      fat: 12.5,
      salt: 1,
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

// Just enough SQL for what the worker runs, on in-memory tables.
type Row = { feed: string; date: string; data: string; updated: number };
type Arg = string | number;

function fakeDb() {
  const feeds = new Map<string, { feed: string; write_hash: string }>();
  const days = new Map<string, Row>();
  const connectors = new Map<string, string | null>();
  const foods = new Map<string, string | null>();
  const inbox = new Map<string, { id: string; token: string; data: string; created: number }>();
  const run = (sql: string, a: Arg[]): unknown => {
    const feed = String(a[0]);
    if (sql.startsWith('SELECT token_hash FROM connectors')) return connectors.has(feed) ? { token_hash: feed } : null;
    if (sql.startsWith('INSERT INTO connectors')) return connectors.has(feed) || connectors.set(feed, null);
    if (sql.startsWith('UPDATE connectors SET recipes'))
      return connectors.has(String(a[1])) && connectors.set(String(a[1]), feed);
    if (sql.startsWith('UPDATE connectors SET foods'))
      return connectors.has(String(a[1])) && foods.set(String(a[1]), a[0] as string | null);
    if (sql.startsWith('SELECT foods FROM connectors')) return connectors.has(feed) ? { foods: foods.get(feed) } : null;
    if (sql.startsWith('SELECT recipes FROM connectors'))
      return connectors.has(feed) ? { recipes: connectors.get(feed) } : null;
    if (sql.startsWith('DELETE FROM connectors')) return connectors.delete(feed);
    if (sql.startsWith('INSERT INTO inbox'))
      return inbox.set(feed, { id: feed, token: String(a[1]), data: String(a[2]), created: Number(a[3]) });
    if (sql.startsWith('SELECT id, data FROM inbox'))
      return [...inbox.values()].filter((i) => i.token === feed).map(({ id, data }) => ({ id, data }));
    if (sql.startsWith('DELETE FROM inbox WHERE token_hash = ? AND id = ?')) return inbox.delete(String(a[1]));
    if (sql.startsWith('DELETE FROM inbox WHERE created')) {
      for (const [k, i] of inbox) if (i.created < Number(a[0])) inbox.delete(k);
      return;
    }
    if (sql.startsWith('DELETE FROM inbox')) {
      for (const [k, i] of inbox) if (i.token === feed) inbox.delete(k);
      return;
    }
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

describe("Claude's connector", () => {
  afterEach(() => vi.unstubAllGlobals());

  const token = 't'.repeat(43);
  // Claude sends no Origin.
  const rpc = (env: Env, method: string, params?: unknown, id: number | null = 1, t = token) =>
    worker.fetch(
      new Request(`https://api.test/mcp/${t}`, {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      }),
      env,
    );
  const tool = async (env: Env, name: string, args: unknown) => {
    const body = (await (await rpc(env, 'tools/call', { name, arguments: args })).json()) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    return { text: body.result.content[0].text, failed: !!body.result.isError };
  };
  const chicken = { kcal: 106, protein: 23, carbs: 0, fat: 1.5 };
  const oil = { kcal: 900, protein: 0, carbs: 0, fat: 100 };
  const connected = async () => {
    const { env } = fakeDb();
    await call(`/inbox/${token}`, { method: 'PUT' }, env);
    return env;
  };
  const waiting = async (env: Env) =>
    ((await (await call(`/inbox/${token}`, undefined, env)).json()) as { items: { id: string; data: string }[] }).items;

  it('only answers a registered token', async () => {
    const { env } = fakeDb();
    expect((await rpc(env, 'tools/list')).status).toBe(404);
    await call(`/inbox/${token}`, { method: 'PUT' }, env);
    expect((await rpc(env, 'tools/list', undefined, 1, 'x'.repeat(43))).status).toBe(404);
    const res = await rpc(env, 'tools/list');
    const body = (await res.json()) as { id: number; result: { tools: { name: string }[] } };
    expect(body.id).toBe(1);
    expect(body.result.tools.map((t) => t.name)).toEqual([
      'search_food',
      'list_recipes',
      'list_logged_foods',
      'save_recipe',
    ]);
  });

  it('speaks enough MCP to connect', async () => {
    const env = await connected();
    const init = await rpc(env, 'initialize', { protocolVersion: '2025-06-18' });
    expect(((await init.json()) as { result: { protocolVersion: string } }).result.protocolVersion).toBe('2025-06-18');
    expect((await rpc(env, 'notifications/initialized', undefined, null)).status).toBe(202);
    const unknown = (await (await rpc(env, 'resources/list')).json()) as { error: { code: number } };
    expect(unknown.error.code).toBe(-32601);
  });

  it('searches VetDuAt and drops the same barcode from Kassalapp', async () => {
    const pkg = {
      gtin: '07038010009457',
      gln: 7080001234567,
      harBilde: true,
      markedsnavn: 'Tine Gresk Yoghurt',
      varemerke: 'Tine',
      isBasispakning: true,
      deklarasjonListe: ['Energi kJ pr 100=500.0000', 'Energi kcal pr 100=120.0000', 'Protein pr 100=4.0000'],
    };
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/products/search')) return new Response('{"products":[{"variantIdentityGuid":"ab-1"}]}');
      if (url.endsWith('/api/products/ab-1')) return new Response(JSON.stringify({ pakninger: [{ gtin: 1 }, pkg] }));
      const twice = { ean: '7038010009457', name: 'Gresk', nutrition: [{ code: 'energi_kcal', amount: 120 }] };
      const other = { ean: '7038010000000', name: 'Skyr', nutrition: [{ code: 'energi_kcal', amount: 60 }] };
      return new Response(JSON.stringify({ data: [twice, other] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const env = { ...(await connected()), KASSAL_API_KEY: 'k' };
    const found = JSON.parse((await tool(env, 'search_food', { query: 'xyzzy' })).text);
    expect(found).toEqual([
      {
        id: 'ean:07038010009457',
        name: 'Tine Gresk Yoghurt',
        brand: 'Tine',
        image: 'https://api.test/api/images/medium/07038010009457/7080001234567',
        per100: { kcal: 120, protein: 4 },
      },
      { id: 'ean:7038010000000', name: 'Skyr', per100: { kcal: 60 } },
    ]);
  });

  it('searches Matvaretabellen and Kassalapp', async () => {
    const product = {
      ean: '7038010009457',
      name: 'Gresk Yoghurt Naturell',
      brand: 'Tine',
      image: 'https://bilder.ngdata.no/7038010009457/kmh/large.jpg',
      nutrition: [
        { code: 'energi_kcal', amount: 120 },
        { code: 'protein', amount: 4 },
      ],
    };
    const fetchMock = upstream(JSON.stringify({ data: [product, { ean: '1', name: 'No nutrition' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const env = { ...(await connected()), KASSAL_API_KEY: 'k' };
    const { text } = await tool(env, 'search_food', { query: 'yoghurt' });
    const found = JSON.parse(text) as { id: string; name: string; per100: { kcal: number } }[];
    expect(found.some((f) => f.id.startsWith('mvt:') && /yoghurt/i.test(f.name))).toBe(true);
    expect(found.at(-1)).toEqual({
      id: 'ean:7038010009457',
      name: 'Gresk Yoghurt Naturell',
      brand: 'Tine',
      image: 'https://bilder.ngdata.no/7038010009457/kmh/large.jpg',
      per100: { kcal: 120, protein: 4 },
    });
    expect((await tool(env, 'search_food', {})).failed).toBe(true);
  });

  it('finds generic foods by Norwegian or English words', () => {
    expect(searchMatvaretabellen('agurk')[0].name).toMatch(/^Agurk/);
    expect(searchMatvaretabellen('cucumber raw')[0].id).toBe('mvt:06.010');
    expect(searchMatvaretabellen('xyzzy')).toEqual([]);
  });

  it('leaves a recipe in the inbox until the app removes it', async () => {
    const env = await connected();
    const saved = await tool(env, 'save_recipe', {
      name: 'Frokost',
      servings: 2,
      ingredients: [
        { id: 'mvt:03.001', name: 'Kylling', grams: 200, per100: chicken },
        { name: 'Olje', image: 'https://bilder.ngdata.no/olje.jpg', grams: 10, per100: { ...oil, bogus: 1 } },
      ],
    });
    expect(saved.failed).toBe(false);
    const { id, perServing } = JSON.parse(saved.text);
    expect(id).toMatch(/^recipe:[\w-]{36}$/);
    expect(perServing).toEqual({ grams: 105, kcal: 151, protein: 23, carbs: 0, fat: 6.5 });

    const [item, ...rest] = await waiting(env);
    expect(rest).toEqual([]);
    expect(JSON.parse(item.data)).toEqual({
      id,
      name: 'Frokost',
      servings: 2,
      ingredients: [
        { foodId: 'mvt:03.001', name: 'Kylling', grams: 200, per100: chicken },
        { foodId: '', name: 'Olje', image: 'https://bilder.ngdata.no/olje.jpg', grams: 10, per100: oil },
      ],
    });
    await call(`/inbox/${token}/${item.id}`, { method: 'DELETE' }, env);
    expect(await waiting(env)).toEqual([]);
  });

  it('replaces a recipe when given its id', async () => {
    const env = await connected();
    const recipe = { name: 'A', ingredients: [{ name: 'B', grams: 5, per100: chicken }] };
    const saved = await tool(env, 'save_recipe', { ...recipe, id: 'recipe:demo-taco' });
    expect(JSON.parse(saved.text).id).toBe('recipe:demo-taco');
    expect(JSON.parse((await waiting(env))[0].data).id).toBe('recipe:demo-taco');
    expect((await tool(env, 'save_recipe', { ...recipe, id: 'ean:123' })).failed).toBe(true);
    expect(await waiting(env)).toHaveLength(1);
  });

  it("gives Claude the app's recipes", async () => {
    const env = await connected();
    expect((await tool(env, 'list_recipes', {})).failed).toBe(true);
    const send = (body: string, t = token) => call(`/inbox/${t}/recipes`, { method: 'PUT', body }, env);
    expect((await send('{"recipes":[{"id":"recipe:a","name":"Frokost"}]}')).status).toBe(200);
    expect((await send('{"recipes":"x"}')).status).toBe(413);
    await send('{"recipes":[]}', 'x'.repeat(43));
    expect(JSON.parse((await tool(env, 'list_recipes', {})).text)).toEqual([{ id: 'recipe:a', name: 'Frokost' }]);
  });

  it('gives Claude the logged foods only while they are shared', async () => {
    const env = await connected();
    expect((await tool(env, 'list_logged_foods', {})).failed).toBe(true);
    const send = (body: string) => call(`/inbox/${token}/foods`, { method: 'PUT', body }, env);
    expect((await send('{"foods":[{"id":"ean:123","name":"Kylling"}]}')).status).toBe(200);
    expect(JSON.parse((await tool(env, 'list_logged_foods', {})).text)).toEqual([{ id: 'ean:123', name: 'Kylling' }]);
    expect((await send('{"foods":null}')).status).toBe(200);
    expect((await tool(env, 'list_logged_foods', {})).failed).toBe(true);
    expect((await call(`/inbox/${token}/recipes`, { method: 'PUT', body: '{"recipes":null}' }, env)).status).toBe(413);
  });

  it('tells Claude what is wrong with a recipe', async () => {
    const env = await connected();
    const bad = async (args: unknown) => (await tool(env, 'save_recipe', args)).text;
    expect(await bad({ ingredients: [] })).toBe('name is required.');
    expect(await bad({ name: 'A', ingredients: [] })).toBe('ingredients must hold 1 to 100 items.');
    expect(await bad({ name: 'A', ingredients: [{ name: 'B', grams: 0, per100: chicken }] })).toBe(
      'ingredients[0].grams must be above 0.',
    );
    expect(await bad({ name: 'A', ingredients: [{ name: 'B', grams: 5, per100: { kcal: 1 } }] })).toBe(
      'ingredients[0].per100 needs kcal, protein, carbs and fat.',
    );
    expect(await waiting(env)).toEqual([]);
  });

  it('drops recipes nobody collected for a month', async () => {
    const env = await connected();
    const add = () => tool(env, 'save_recipe', { name: 'A', ingredients: [{ name: 'B', grams: 5, per100: chicken }] });
    vi.useFakeTimers({ now: Date.now() - 31 * 86_400_000 });
    await add();
    vi.useRealTimers();
    await add();
    expect(await waiting(env)).toHaveLength(1);
  });

  it('stops answering once disconnected', async () => {
    const env = await connected();
    await tool(env, 'save_recipe', { name: 'A', ingredients: [{ name: 'B', grams: 5, per100: chicken }] });
    await call(`/inbox/${token}`, { method: 'DELETE' }, env);
    expect((await rpc(env, 'tools/list')).status).toBe(404);
    expect(await waiting(env)).toEqual([]);
  });

  it('keeps the inbox to the app', async () => {
    const env = await connected();
    const res = await worker.fetch(new Request(`https://api.test/inbox/${token}`), env);
    expect(res.status).toBe(403);
  });
});
