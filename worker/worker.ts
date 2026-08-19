// Matlogg's worker. Four routes:
//
//   /api/*      VetDuAt (Tradesolution EPD): search, barcode lookup, images
//   /kassal/*   Kassalapp search and barcode lookup; needs the KASSAL_API_KEY secret
//   /label      nutrition table from a photo, via Workers AI (the AI binding)
//   /share/*    shared days and backups in D1 (the DB binding), encrypted by the app
//
// VetDuAt's API only answers requests whose Origin is https://vetduat.no, so a browser on any
// other site is refused. /api/* forwards with that Origin.

interface LabelModel {
  run(model: string, input: unknown): Promise<unknown>;
}

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  KASSAL_API_KEY?: string;
  AI?: LabelModel;
  DB?: D1Database;
  // Per IP, with the numbers in wrangler.toml.
  LIMIT?: RateLimit;
  COSTLY_LIMIT?: RateLimit;
}

type Cors = Record<string, string>;

const UPSTREAM = 'https://vetduatbffapi.tradesolution.no';
const SITE = 'https://vetduat.no';

const IMAGE_TTL = 7 * 24 * 60 * 60;

// An empty list allows any origin.
const ALLOW_ORIGINS = ['https://bassepeder.github.io', 'http://localhost:5173', 'http://localhost:4173'];

const KASSAL = 'https://kassal.app/api/v1';
// free tier: 10 000 calls/month
const KASSAL_TTL = 30 * 24 * 60 * 60;
const KASSAL_MISS_TTL = 24 * 60 * 60;

const LABEL_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const LABEL_MAX_BYTES = 4 * 1024 * 1024;
const LABEL_FIELDS = ['kcal', 'kj', 'fat', 'satFat', 'carbs', 'sugar', 'fiber', 'protein', 'salt'] as const;
type LabelField = (typeof LABEL_FIELDS)[number];
// per 100 g, energy in kcal
export type Nutrition = Partial<Record<Exclude<LabelField, 'kj'>, number>>;

const LABEL_PROMPT = `This is a photo of the nutrition table on a food package, most likely in Norwegian
("Næringsinnhold per 100 g": Energi, Fett, hvorav mettede fettsyrer, Karbohydrater, hvorav sukkerarter,
Kostfiber, Protein, Salt). Read the values PER 100 g (or per 100 ml), never the per-portion column.
Answer with only a JSON object with these keys, each a number or null when the table does not show it:
kcal, kj, fat, satFat, carbs, sugar, fiber, protein, salt. Use a dot as decimal separator. "<0.5" is 0.5.
If the photo shows no nutrition table, answer {"error":"no_table"}.`;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// There's no edge cache outside Cloudflare, for example in the tests.
const edgeCache = () => (globalThis as { caches?: CacheStorage }).caches?.default;

async function cachePut(cache: Cache, ctx: ExecutionContext | undefined, key: Request, res: Response): Promise<void> {
  const put = cache.put(key, res);
  if (ctx) ctx.waitUntil(put);
  else await put;
}

function json(body: unknown, status: number, cors: Cors, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', ...extra },
  });
}

async function kassal(url: URL, env: Env, ctx: ExecutionContext | undefined, cors: Cors): Promise<Response> {
  if (!env.KASSAL_API_KEY) return json({ error: 'not_configured' }, 501, cors);
  let upstream: string;
  if (url.pathname === '/kassal/search') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (q.length < 3) return json({ data: [] }, 200, cors);
    upstream = `${KASSAL}/products?${new URLSearchParams({ search: q, size: '15', unique: '1', exclude_without_ean: '1' })}`;
  } else {
    const ean = url.pathname.match(/^\/kassal\/ean\/(\d{8,14})$/)?.[1];
    if (!ean) return json({ error: 'not_found' }, 404, cors);
    upstream = `${KASSAL}/products/ean/${ean}`;
  }

  const cache = edgeCache();
  const key = new Request(upstream);
  const hit = await cache?.match(key);
  if (hit) {
    const out = new Headers(hit.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    return new Response(hit.body, { status: hit.status, headers: out });
  }

  let res: Response;
  try {
    res = await fetch(upstream, {
      headers: { Authorization: `Bearer ${env.KASSAL_API_KEY}`, Accept: 'application/json' },
    });
  } catch {
    return json({ error: 'unreachable' }, 502, cors);
  }
  const body = await res.text();
  // An unknown barcode is cached too, but errors and rate limiting are not.
  const ttl = res.ok ? KASSAL_TTL : res.status === 404 ? KASSAL_MISS_TTL : 0;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(ttl ? { 'Cache-Control': `public, max-age=${ttl}` } : {}),
  };
  if (ttl && cache) await cachePut(cache, ctx, key, new Response(body, { status: res.status, headers }));
  return new Response(body, { status: res.status, headers: { ...headers, ...cors } });
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// The model answers with an object, or with some text around one.
export function parseLabelAnswer(answer: unknown): Nutrition | null {
  let data: unknown = answer;
  if (typeof answer === 'string') {
    const m = answer.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      data = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  if (!isRecord(data) || data.error) return null;
  const read: Partial<Record<LabelField, number>> = {};
  for (const k of LABEL_FIELDS) {
    const raw = data[k];
    const v = typeof raw === 'string' ? Number(raw.replace(',', '.').replace(/[^\d.]/g, '')) : raw;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 4000) read[k] = v;
  }
  const { kj, ...out }: Partial<Record<LabelField, number>> = read;
  const nutrition: Nutrition = out;
  if (nutrition.kcal == null && kj != null) nutrition.kcal = Math.round(kj / 4.184);
  return Object.keys(nutrition).length >= 3 ? nutrition : null;
}

// POST /label with the photo (JPEG or PNG) as the body.
async function readLabel(request: Request, env: Env, cors: Cors): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405, cors);
  if (!env.AI) return json({ error: 'not_configured' }, 501, cors);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > LABEL_MAX_BYTES) return json({ error: 'size' }, 413, cors);
  const sent = request.headers.get('Content-Type');
  const type = sent?.startsWith('image/') ? sent : 'image/jpeg';
  let result: unknown;
  try {
    result = await env.AI.run(LABEL_MODEL, {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: LABEL_PROMPT },
            { type: 'image_url', image_url: { url: `data:${type};base64,${toBase64(bytes)}` } },
          ],
        },
      ],
      max_tokens: 300,
      temperature: 0,
    });
  } catch {
    return json({ error: 'ai_failed' }, 502, cors);
  }
  const nutrition = parseLabelAnswer(isRecord(result) && result.response != null ? result.response : result);
  return nutrition ? json({ nutrition }, 200, cors) : json({ error: 'no_table' }, 422, cors);
}

// A feed's content is encrypted with a key that never reaches the server.
export const SHARE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS share_feeds (feed TEXT PRIMARY KEY, write_hash TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS share_days (feed TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (feed, date))',
];
const SHARE_KEEP_DAYS = 21;
const SHARE_MAX_CHARS = 200_000;
// A whole diary, gzipped and encrypted.
const BACKUP_MAX_CHARS = 1_900_000;

interface DayRow {
  date: string;
  data: string;
  updated: number;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function share(request: Request, url: URL, env: Env, cors: Cors): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'not_configured' }, 501, cors);
  const m = url.pathname.match(/^\/share\/([a-f0-9]{32})(?:\/(\d{4}-\d{2}-\d{2}|recipes|logged|backup))?$/);
  if (!m) return json({ error: 'not_found' }, 404, cors);
  const feed = m[1];
  const slot: string | undefined = m[2];
  const noStore = { 'Cache-Control': 'no-store' };

  if (request.method === 'GET' && !slot) {
    const known = await db
      .prepare("SELECT feed FROM share_feeds WHERE feed = ? AND write_hash != ''")
      .bind(feed)
      .first<{ feed: string }>();
    if (!known) return json({ error: 'gone' }, 404, cors, noStore);
    const { results } = await db
      .prepare('SELECT date, data, updated FROM share_days WHERE feed = ? ORDER BY date')
      .bind(feed)
      .all<DayRow>();
    return json({ days: results ?? [] }, 200, cors, noStore);
  }

  const writeKey = request.headers.get('X-Write-Key') ?? '';
  if (writeKey.length < 20 || writeKey.length > 100) return json({ error: 'forbidden' }, 403, cors);
  const hash = await sha256(writeKey);
  const owner = await db
    .prepare('SELECT write_hash FROM share_feeds WHERE feed = ?')
    .bind(feed)
    .first<{ write_hash: string }>();
  if (owner && owner.write_hash !== hash) return json({ error: 'forbidden' }, 403, cors);

  if (request.method === 'DELETE' && !slot) {
    // An old link must not be able to claim the id.
    const backup = await db
      .prepare("SELECT date FROM share_days WHERE feed = ? AND date = 'backup'")
      .bind(feed)
      .first<{ date: string }>();
    await db.batch([
      db.prepare('DELETE FROM share_days WHERE feed = ?').bind(feed),
      backup
        ? db.prepare('DELETE FROM share_feeds WHERE feed = ?').bind(feed)
        : db.prepare("UPDATE share_feeds SET write_hash = '' WHERE feed = ?").bind(feed),
    ]);
    return json({ ok: true }, 200, cors);
  }

  if (request.method === 'DELETE' && slot) {
    await db.prepare('DELETE FROM share_days WHERE feed = ? AND date = ?').bind(feed, slot).run();
    return json({ ok: true }, 200, cors);
  }

  if (request.method === 'PUT' && slot) {
    let data: unknown;
    try {
      const body: unknown = await request.json();
      data = isRecord(body) ? body.data : null;
    } catch {
      data = null;
    }
    const max = slot === 'backup' ? BACKUP_MAX_CHARS : SHARE_MAX_CHARS;
    if (typeof data !== 'string' || !data || data.length > max) return json({ error: 'size' }, 413, cors);
    const now = Date.now();
    // Named slots sort after any date.
    const oldest = new Date(now - SHARE_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    await db.batch([
      ...(owner
        ? []
        : [db.prepare('INSERT INTO share_feeds (feed, write_hash, created) VALUES (?, ?, ?)').bind(feed, hash, now)]),
      db
        .prepare(
          'INSERT INTO share_days (feed, date, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT (feed, date) DO UPDATE SET data = excluded.data, updated = excluded.updated',
        )
        .bind(feed, slot, data, now),
      db.prepare('DELETE FROM share_days WHERE feed = ? AND date < ?').bind(feed, oldest),
    ]);
    return json({ updated: now }, 200, cors);
  }

  return json({ error: 'method' }, 405, cors);
}

function corsHeaders(origin: string): Cors {
  const allow = ALLOW_ORIGINS.length === 0 ? '*' : ALLOW_ORIGINS.includes(origin) ? origin : ALLOW_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Write-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const isImagePath = (path: string) => path.startsWith('/api/images/');
const VETDUAT_ROUTES = /^(POST \/api\/products\/search|GET \/api\/products\/[\w-]+|GET \/api\/images\/[\w/-]+)$/;

async function vetduat(request: Request, url: URL, cors: Cors): Promise<Response> {
  if (!VETDUAT_ROUTES.test(`${request.method} ${url.pathname}`)) {
    return new Response('Not found', { status: 404, headers: cors });
  }
  const upstream = UPSTREAM + url.pathname;
  const isImage = isImagePath(url.pathname);
  const headers = new Headers();
  headers.set('Origin', SITE);
  headers.set('Referer', SITE + '/');
  headers.set('Accept', request.headers.get('Accept') ?? 'application/json');
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);

  const init: RequestInit = {
    method: request.method,
    headers,
    body: request.method === 'POST' ? await request.arrayBuffer() : undefined,
  };

  let res: Response;
  try {
    res = await fetch(upstream, isImage ? { ...init, cf: { cacheEverything: true, cacheTtl: IMAGE_TTL } } : init);
  } catch {
    return new Response('Upstream unreachable', { status: 502, headers: cors });
  }

  const out = new Headers(cors);
  const type = res.headers.get('Content-Type');
  if (type) out.set('Content-Type', type);
  if (isImage && res.ok) out.set('Cache-Control', `public, max-age=${IMAGE_TTL}, immutable`);
  return new Response(res.body, { status: res.status, headers: out });
}

export default {
  async fetch(request: Request, env: Env = {}, ctx?: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(request.headers.get('Origin') ?? '');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    // Images are exempt: the app loads them without a referrer, so they carry no Origin.
    const origin = request.headers.get('Origin') ?? '';
    if (ALLOW_ORIGINS.length && !ALLOW_ORIGINS.includes(origin) && !isImagePath(url.pathname)) {
      return json({ error: 'forbidden' }, 403, cors);
    }
    const costly = url.pathname === '/label' || url.pathname === '/kassal/search';
    const limiter = costly ? env.COSTLY_LIMIT : env.LIMIT;
    const ip = request.headers.get('CF-Connecting-IP') ?? '';
    if (limiter && !(await limiter.limit({ key: ip })).success) return json({ error: 'rate_limited' }, 429, cors);

    if (url.pathname.startsWith('/kassal/')) return kassal(url, env, ctx, cors);
    if (url.pathname === '/label') return readLabel(request, env, cors);
    if (url.pathname.startsWith('/share/')) return share(request, url, env, cors);
    if (url.pathname.startsWith('/api/')) return vetduat(request, url, cors);
    return new Response('Not found', { status: 404, headers: cors });
  },
};
