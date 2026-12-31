// VetDuAt's API only answers requests whose Origin is https://vetduat.no.

import matvaretabellen from '../public/data/matvaretabellen.json';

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
const IMAGE_MISS_TTL = 24 * 60 * 60;

// An empty list allows any origin.
const ALLOW_ORIGINS = ['https://bassepeder.github.io', 'http://localhost:5173', 'http://localhost:4173'];

const KASSAL = 'https://kassal.app/api/v1';
// free tier: 10 000 calls/month
const KASSAL_TTL = 30 * 24 * 60 * 60;
const KASSAL_MISS_TTL = 24 * 60 * 60;
// Prices are updated once a day.
const KASSAL_PRICE_TTL = 12 * 60 * 60;

const GARMIN = 'https://personal.connectapi.garmin.com';
const GARMIN_ROUTES =
  /^(POST \/personalapitoken-service\/personal-api\/personal-api-key\/token|GET \/weight-service\/weight\/range\/[\d-]+\/[\d-]+|GET \/activitylist-service\/activities\/search\/activities|GET \/usersummary-service\/v2\/dailysummaries)$/;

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
  let eans: string[] | undefined;
  if (url.pathname === '/kassal/prices') {
    const asked = (url.searchParams.get('eans') ?? '').split(',').filter((e) => /^\d{8,14}$/.test(e));
    if (!asked.length) return json({ data: [] }, 200, cors);
    eans = [...new Set(asked)].sort().slice(0, 100);
    upstream = `${KASSAL}/products/prices-bulk`;
  } else if (url.pathname === '/kassal/search') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (q.length < 3) return json({ data: [] }, 200, cors);
    upstream = `${KASSAL}/products?${new URLSearchParams({ search: q, size: '15', unique: '1', exclude_without_ean: '1' })}`;
  } else {
    const ean = url.pathname.match(/^\/kassal\/ean\/(\d{8,14})$/)?.[1];
    if (!ean) return json({ error: 'not_found' }, 404, cors);
    upstream = `${KASSAL}/products/ean/${ean}`;
  }

  const cache = edgeCache();
  const key = new Request(eans ? `${upstream}?eans=${eans}` : upstream);
  const hit = await cache?.match(key);
  if (hit) {
    const out = new Headers(hit.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    return new Response(hit.body, { status: hit.status, headers: out });
  }

  let res: Response;
  try {
    res = await fetch(upstream, {
      headers: {
        Authorization: `Bearer ${env.KASSAL_API_KEY}`,
        Accept: 'application/json',
        ...(eans ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(eans ? { method: 'POST', body: JSON.stringify({ eans, days: 1 }) } : {}),
    });
  } catch {
    return json({ error: 'unreachable' }, 502, cors);
  }
  const body = await res.text();
  // An unknown barcode is cached too, but errors and rate limiting are not.
  const ttl = res.ok ? (eans ? KASSAL_PRICE_TTL : KASSAL_TTL) : res.status === 404 ? KASSAL_MISS_TTL : 0;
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
    // "12,5 g (3 %)" is 12.5.
    const v = typeof raw === 'string' ? Number(raw.replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? NaN) : raw;
    if (amount(v) && v < 4000) read[k] = v;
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

    // A day ahead allows for time zones.
    const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
    const newest = new Date(now + TWO_DAYS_MS).toISOString().slice(0, 10);

    if (/^\d/.test(slot) && (slot < oldest || slot > newest)) return json({ error: 'date' }, 400, cors);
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

// The token in the URL is the only credential.

const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'sugar', 'fiber', 'satFat', 'salt'] as const;
type Per100 = Partial<Record<(typeof NUTRIENTS)[number], number>>;

interface FoundFood {
  id: string;
  name: string;
  brand?: string;
  image?: string;
  per100: Per100;
  portions?: { label: string; grams: number }[];
}

interface MvtRow {
  id: string;
  n: string;
  en?: string;
  k: number;
  p: number;
  c: number;
  f: number;
  fi?: number;
  su?: number;
  sf?: number;
  sa?: number;
  po?: [string, number][];
  kw?: string;
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const words = (s: string) =>
  plain(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

let mvtIndex: { row: MvtRow; name: string; first: string; words: string[] }[] | undefined;

// Every query word must start a word in the name, the English name or the keywords.
export function searchMatvaretabellen(query: string, limit = 10): FoundFood[] {
  mvtIndex ??= (matvaretabellen as unknown as { foods: MvtRow[] }).foods.map((row) => ({
    row,
    name: plain(row.n),
    first: words(row.n)[0],
    words: words(`${row.n} ${row.en ?? ''} ${row.kw ?? ''}`),
  }));
  const tokens = words(query);
  if (!tokens.length) return [];
  // "Potet, kokt" before "Potetchips".
  const exact = (item: { first: string }) => Number(item.first === tokens[0]);
  return mvtIndex
    .filter((item) => tokens.every((t) => item.words.some((w) => w.startsWith(t))))
    .sort((a, b) => exact(b) - exact(a) || a.name.length - b.name.length)
    .slice(0, limit)
    .map(({ row: r }) => ({
      id: `mvt:${r.id}`,
      name: r.n,
      per100: { kcal: r.k, protein: r.p, carbs: r.c, fat: r.f, sugar: r.su, fiber: r.fi, satFat: r.sf, salt: r.sa },
      portions: r.po?.map(([label, grams]) => ({ label, grams })),
    }));
}

const KASSAL_NUTRIENTS: Record<string, keyof Per100> = {
  energi_kcal: 'kcal',
  protein: 'protein',
  karbohydrater: 'carbs',
  fett_totalt: 'fat',
  sukkerarter: 'sugar',
  kostfiber: 'fiber',
  mettet_fett: 'satFat',
  salt: 'salt',
};

async function searchKassal(query: string, env: Env, ctx: ExecutionContext | undefined): Promise<FoundFood[]> {
  const res = await kassal(new URL(`https://kassal/kassal/search?${new URLSearchParams({ q: query })}`), env, ctx, {});
  if (!res.ok) return [];
  const body = (await res.json()) as {
    data?: {
      ean?: string;
      name?: string;
      brand?: string;
      image?: string;
      nutrition?: { code: string; amount: number }[];
    }[];
  };
  const found: FoundFood[] = [];
  for (const p of body.data ?? []) {
    const per100: Per100 = {};
    for (const n of p.nutrition ?? []) if (KASSAL_NUTRIENTS[n.code]) per100[KASSAL_NUTRIENTS[n.code]] = n.amount;
    if (p.ean && p.name && per100.kcal != null) {
      found.push({
        id: `ean:${p.ean}`,
        name: p.name,
        brand: p.brand || undefined,
        image: p.image || undefined,
        per100,
      });
    }
  }
  return found;
}

const VETDUAT_NUTRIENTS: [RegExp, keyof Per100][] = [
  [/^energi kcal/i, 'kcal'],
  [/^protein/i, 'protein'],
  [/^karbohydrater/i, 'carbs'],
  [/^fett \(totalt\)/i, 'fat'],
  [/^sukkerarter/i, 'sugar'],
  [/^kostfiber/i, 'fiber'],
  [/^mettede fettsyrer/i, 'satFat'],
  [/^salt/i, 'salt'],
];

interface VetduatProduct {
  fellesProduktnavn?: string;
  pakninger?: {
    gtin?: number | string;
    gln?: number | string;
    harBilde?: boolean;
    markedsnavn?: string;
    varemerke?: string;
    deklarasjonListe?: string[];
    isBasispakning?: boolean;
  }[];
}

async function vetduatJson<T>(path: string, body?: unknown): Promise<T> {
  const url = new URL(`https://vetduat${path}`);
  const init = body
    ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
    : undefined;
  return (await vetduat(new Request(url, init), url, {})).json();
}

// The search only gives ids.
async function searchVetduat(query: string, origin: string, limit = 5): Promise<FoundFood[]> {
  try {
    const hits = await vetduatJson<{
      products?: { variantIdentityGuid?: string; erStorhusholdningsprodukt?: boolean }[];
    }>('/api/products/search', { search: query, top: limit * 4, skip: 0, count: true });
    // skip catering packs (25 kg sacks etc.)
    const retail = (hits.products ?? []).filter((hit) => !hit.erStorhusholdningsprodukt).slice(0, limit);
    const found = await Promise.all(
      retail.map(async (hit): Promise<FoundFood | null> => {
        if (!hit.variantIdentityGuid) return null;
        const product = await vetduatJson<VetduatProduct>(`/api/products/${hit.variantIdentityGuid}`);
        const pkg = product.pakninger?.find((p) => p.isBasispakning) ?? product.pakninger?.[0];
        const per100: Per100 = {};
        // lines look like "Energi kcal pr 100=233.0000"
        for (const line of pkg?.deklarasjonListe ?? []) {
          const [label, value] = line.split('=');
          const key = VETDUAT_NUTRIENTS.find(([re]) => re.test(label.trim()))?.[1];
          if (key && amount(Number(value))) per100[key] = Number(value);
        }
        const name = (pkg?.markedsnavn || product.fellesProduktnavn || '').trim();
        if (pkg?.gtin == null || !name || per100.kcal == null) return null;
        const brand = pkg.varemerke?.trim() || undefined;
        const image =
          pkg.harBilde && pkg.gln != null ? `${origin}/api/images/medium/${pkg.gtin}/${pkg.gln}` : undefined;
        return { id: `ean:${pkg.gtin}`, name, brand, image, per100 };
      }),
    );
    return found.filter((f) => f !== null);
  } catch {
    return [];
  }
}

// a string is an error for Claude to read
function readRecipe(args: unknown): { recipe: object; summary: object } | string {
  if (!isRecord(args)) return 'Arguments are missing.';
  const name = typeof args.name === 'string' ? args.name.trim().slice(0, 200) : '';
  if (!name) return 'name is required.';
  const servings = args.servings ?? 1;
  if (!amount(servings) || servings < 1) return 'servings must be 1 or more.';
  const list = args.ingredients;
  if (!Array.isArray(list) || !list.length || list.length > 100) return 'ingredients must hold 1 to 100 items.';

  const ingredients = [];
  const total = { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const [i, ing] of list.entries()) {
    const at = `ingredients[${i}]`;
    if (!isRecord(ing)) return `${at} must be an object.`;
    if (typeof ing.name !== 'string' || !ing.name.trim()) return `${at}.name is required.`;
    if (!amount(ing.grams) || ing.grams <= 0) return `${at}.grams must be above 0.`;
    const from = isRecord(ing.per100) ? ing.per100 : {};
    const per100: Per100 = {};
    for (const k of NUTRIENTS) if (amount(from[k])) per100[k] = from[k];
    if (per100.kcal == null || per100.protein == null || per100.carbs == null || per100.fat == null) {
      return `${at}.per100 needs kcal, protein, carbs and fat.`;
    }
    ingredients.push({
      foodId: typeof ing.id === 'string' ? ing.id.slice(0, 60) : '',
      name: ing.name.trim().slice(0, 200),
      brand: typeof ing.brand === 'string' ? ing.brand.slice(0, 100) || undefined : undefined,
      image: typeof ing.image === 'string' ? ing.image : undefined,
      grams: ing.grams,
      per100,
    });
    total.grams += ing.grams;
    for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) total[k] += (per100[k]! * ing.grams) / 100;
  }
  const count = Math.round(servings);
  const round = (n: number) => Math.round(n * 10) / 10;
  const per = (n: number) => ({
    grams: round(total.grams / n),
    kcal: round(total.kcal / n),
    protein: round(total.protein / n),
    carbs: round(total.carbs / n),
    fat: round(total.fat / n),
  });
  return {
    recipe: { name, servings: count, ingredients },
    summary: { saved: name, servings: count, wholeRecipe: per(1), ...(count > 1 ? { perServing: per(count) } : {}) },
  };
}

const per100Schema = {
  type: 'object',
  description: 'Nutrition per 100 g. Copy it from the search result.',
  properties: Object.fromEntries(NUTRIENTS.map((k) => [k, { type: 'number' }])),
  required: ['kcal', 'protein', 'carbs', 'fat'],
};

const TOOLS = [
  {
    name: 'search_food',
    description:
      'Searches for foods and returns nutrition per 100 g. Covers the Norwegian food composition table (generic foods such as "kyllingfilet" or "potet", with ids starting "mvt:") and products sold in Norwegian grocery stores (ids starting "ean:"). Norwegian search words work best. Portions give the weight in grams of a unit such as "stk" or "skive".',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'One food or product, for example "gresk yoghurt".' } },
      required: ['query'],
    },
  },
  {
    name: 'list_recipes',
    description:
      "Returns the recipes in the user's Matlogg app with their ingredients and weights, as of the last time the app was open. Call it again after the user says they changed something in the app.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_logged_foods',
    description:
      'Returns the foods and products the user has logged in their Matlogg diary in the last 90 days, most recent first, with nutrition per 100 g. Not when or how much. Use it when the user refers to something they have eaten or logged before, and prefer these over search results for the same food. An entry can go straight into save_recipe as an ingredient. Fails unless the user has chosen to share them.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'save_recipe',
    description:
      "Saves a meal or recipe to the user's Matlogg app as a list of ingredients with weights. It shows up under Recipes the next time the app is opened. Pass the id of an existing recipe to replace it; the whole recipe is replaced, so send every ingredient. Search for each ingredient first and copy its id, name, brand, image and per100 from the result. When several results could be what the user means and the choice changes the numbers, list them and let the user pick before saving. Weights are for the food as described by its name, so raw weight for a raw food. Returns the recipe's id and the totals to check with the user. Recipes cannot be removed from here.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Only to replace a recipe: its id from list_recipes or an earlier save.' },
        name: { type: 'string' },
        servings: { type: 'integer', minimum: 1, description: 'How many portions the recipe makes. 1 if left out.' },
        ingredients: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'The id from search_food. Leave out for a food that was not found.' },
              name: { type: 'string' },
              brand: { type: 'string' },
              image: { type: 'string' },
              grams: { type: 'number' },
              per100: per100Schema,
            },
            required: ['name', 'grams', 'per100'],
          },
        },
      },
      required: ['name', 'ingredients'],
    },
  },
];

async function callTool(
  name: unknown,
  args: unknown,
  tokenHash: string,
  origin: string,
  db: D1Database,
  env: Env,
  ctx: ExecutionContext | undefined,
): Promise<{ result: unknown; failed?: boolean }> {
  if (name === 'search_food') {
    const query = isRecord(args) && typeof args.query === 'string' ? args.query.trim().slice(0, 100) : '';
    if (!query) return { result: 'query is required.', failed: true };
    // Every call here comes from Claude's servers.
    if (env.COSTLY_LIMIT && !(await env.COSTLY_LIMIT.limit({ key: tokenHash })).success) {
      return { result: 'Too many searches. Try again in a minute.', failed: true };
    }
    const [vetduatHits, kassalHits] = await Promise.all([searchVetduat(query, origin), searchKassal(query, env, ctx)]);
    // vetduat zero-pads some barcodes
    const ean = (f: FoundFood) => f.id.replace(/^ean:0*/, '');
    const seen = new Set(vetduatHits.map(ean));
    return {
      result: [...searchMatvaretabellen(query), ...vetduatHits, ...kassalHits.filter((f) => !seen.has(ean(f)))],
    };
  }
  if (name === 'list_recipes') {
    const row = await db
      .prepare('SELECT recipes FROM connectors WHERE token_hash = ?')
      .bind(tokenHash)
      .first<{ recipes: string | null }>();
    return row?.recipes
      ? { result: row.recipes }
      : { result: 'Matlogg has not sent its recipes yet. Ask the user to open the app.', failed: true };
  }
  if (name === 'list_logged_foods') {
    const row = await db
      .prepare('SELECT foods FROM connectors WHERE token_hash = ?')
      .bind(tokenHash)
      .first<{ foods: string | null }>();
    return row?.foods
      ? { result: row.foods }
      : {
          result:
            'The user has not shared the foods they have logged. They can turn it on in Matlogg under Settings, Integrations, and then open the app once.',
          failed: true,
        };
  }
  if (name === 'save_recipe') {
    const read = readRecipe(args);
    if (typeof read === 'string') return { result: read, failed: true };
    const given = isRecord(args) ? args.id : undefined;
    if (given != null && !(typeof given === 'string' && /^recipe:[\w-]{1,80}$/.test(given))) {
      return { result: 'id must be a recipe id from list_recipes or an earlier save.', failed: true };
    }
    const id = given ?? `recipe:${crypto.randomUUID()}`;
    const now = Date.now();
    await db.batch([
      db
        .prepare('INSERT INTO inbox (id, token_hash, data, created) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), tokenHash, JSON.stringify({ id, ...read.recipe }), now),
      db.prepare('DELETE FROM inbox WHERE created < ?').bind(now - INBOX_KEEP_DAYS * 86_400_000),
    ]);
    return { result: { id, ...read.summary } };
  }
  return { result: 'Unknown tool.', failed: true };
}

const TOKEN = '[\\w-]{43}';
// recipes nobody collects get dropped
const INBOX_KEEP_DAYS = 30;
const RECIPES_MAX_CHARS = 1_000_000;

async function mcp(request: Request, url: URL, env: Env, ctx: ExecutionContext | undefined): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'not_configured' }, 501, {});
  const token = url.pathname.match(new RegExp(`^/mcp/(${TOKEN})$`))?.[1];
  const tokenHash = token ? await sha256(token) : '';
  const known =
    token && (await db.prepare('SELECT token_hash FROM connectors WHERE token_hash = ?').bind(tokenHash).first());
  if (!known) return json({ error: 'not_found' }, 404, {});
  if (request.method !== 'POST') return json({ error: 'method' }, 405, {});

  let msg: unknown;
  try {
    msg = await request.json();
  } catch {
    msg = null;
  }
  if (!isRecord(msg) || typeof msg.method !== 'string') {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400, {});
  }
  // No id means a notification.
  if (msg.id == null) return new Response(null, { status: 202 });
  const reply = (result: unknown) => json({ jsonrpc: '2.0', id: msg.id, result }, 200, {});
  const params = isRecord(msg.params) ? msg.params : {};

  switch (msg.method) {
    case 'initialize':
      return reply({
        protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'matlogg', version: '1' },
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      const { result, failed } = await callTool(params.name, params.arguments, tokenHash, url.origin, db, env, ctx);
      const text = typeof result === 'string' ? result : JSON.stringify(result);
      return reply({ content: [{ type: 'text', text }], ...(failed ? { isError: true } : {}) });
    }
    default:
      return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } }, 200, {});
  }
}

async function inbox(request: Request, url: URL, env: Env, cors: Cors): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'not_configured' }, 501, cors);
  const m = url.pathname.match(new RegExp(`^/inbox/(${TOKEN})(?:/(recipes|foods|[\\w-]{36}))?$`));
  if (!m) return json({ error: 'not_found' }, 404, cors);
  const tokenHash = await sha256(m[1]);
  const item: string | undefined = m[2];

  if (request.method === 'PUT' && !item) {
    await db
      .prepare('INSERT INTO connectors (token_hash, created) VALUES (?, ?) ON CONFLICT (token_hash) DO NOTHING')
      .bind(tokenHash, Date.now())
      .run();
    return json({ ok: true }, 200, cors);
  }
  if (request.method === 'PUT' && (item === 'recipes' || item === 'foods')) {
    const body = await request.text();
    let list: unknown;
    try {
      list = (JSON.parse(body) as Record<string, unknown>)[item];
    } catch {}
    const remove = item === 'foods' && list === null;
    if ((!Array.isArray(list) && !remove) || body.length > RECIPES_MAX_CHARS) return json({ error: 'size' }, 413, cors);
    await db
      .prepare(`UPDATE connectors SET ${item} = ? WHERE token_hash = ?`)
      .bind(remove ? null : JSON.stringify(list), tokenHash)
      .run();
    return json({ ok: true }, 200, cors);
  }
  if (request.method === 'GET' && !item) {
    const { results } = await db
      .prepare('SELECT id, data FROM inbox WHERE token_hash = ? ORDER BY created')
      .bind(tokenHash)
      .all<{ id: string; data: string }>();
    return json({ items: results ?? [] }, 200, cors, { 'Cache-Control': 'no-store' });
  }
  if (request.method === 'DELETE' && item?.length === 36) {
    await db.prepare('DELETE FROM inbox WHERE token_hash = ? AND id = ?').bind(tokenHash, item).run();
    return json({ ok: true }, 200, cors);
  }
  if (request.method === 'DELETE') {
    await db.batch([
      db.prepare('DELETE FROM inbox WHERE token_hash = ?').bind(tokenHash),
      db.prepare('DELETE FROM connectors WHERE token_hash = ?').bind(tokenHash),
    ]);
    return json({ ok: true }, 200, cors);
  }
  return json({ error: 'method' }, 405, cors);
}

// Garmin refuses calls from a browser.
async function garmin(request: Request, url: URL, cors: Cors): Promise<Response> {
  const path = url.pathname.slice('/garmin'.length);
  if (!GARMIN_ROUTES.test(`${request.method} ${path}`)) return json({ error: 'not_found' }, 404, cors);
  let res: Response;
  try {
    res = await fetch(GARMIN + path + url.search, {
      method: request.method,
      headers: { Authorization: request.headers.get('Authorization') ?? '', Accept: '*/*' },
    });
  } catch {
    return json({ error: 'unreachable' }, 502, cors);
  }
  return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Cache-Control': 'no-store' } });
}

function corsHeaders(origin: string): Cors {
  const allow = ALLOW_ORIGINS.length === 0 ? '*' : ALLOW_ORIGINS.includes(origin) ? origin : ALLOW_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Write-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const isImagePath = (path: string) => path.startsWith('/api/images/');
const VETDUAT_ROUTES = /^(POST \/api\/products\/search|GET \/api\/products\/[\w-]+|GET \/api\/images\/[\w/-]+)$/;

// Kassalapp links VetDuAt pictures by barcode alone, an address VetDuAt has dropped.
async function imageByGtin(gtin: string, ctx: ExecutionContext | undefined, cors: Cors): Promise<Response> {
  const cache = edgeCache();
  const key = new Request(`https://vetduat/gtin-image/${gtin}`);
  const hit = await cache?.match(key);
  if (hit)
    return new Response(hit.body, { status: hit.status, headers: { ...Object.fromEntries(hit.headers), ...cors } });

  let image: Response | null;
  try {
    image = await vetduatImage(gtin);
  } catch {
    return new Response('Upstream unreachable', { status: 502, headers: cors });
  }
  const status = image ? 200 : 404;
  const body = image ? await image.arrayBuffer() : null;
  const headers: Record<string, string> = image
    ? {
        'Content-Type': image.headers.get('Content-Type') ?? 'image/jpeg',
        'Cache-Control': `public, max-age=${IMAGE_TTL}, immutable`,
      }
    : { 'Cache-Control': `public, max-age=${IMAGE_MISS_TTL}` };
  if (cache) await cachePut(cache, ctx, key, new Response(body, { status, headers }));
  return new Response(body, { status, headers: { ...headers, ...cors } });
}

async function vetduatImage(gtin: string): Promise<Response | null> {
  const same = (g: unknown) => String(g ?? '').replace(/^0+/, '') === gtin.replace(/^0+/, '');
  const { products } = await vetduatJson<{ products?: { gtin?: string; gln?: string }[] }>('/api/products/search', {
    search: gtin,
    top: 3,
    skip: 0,
    count: true,
  });
  const listed = products?.find((h) => same(h.gtin));
  // VetDuAt answers with a placeholder for products without a picture.
  if (!listed?.gln) return null;
  const path = `/api/images/medium/${gtin}/${listed.gln}`;
  const res = await vetduat(new Request(`https://vetduat${path}`), new URL(`https://vetduat${path}`), {});
  return res.ok ? res : null;
}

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
    const origin = request.headers.get('Origin') ?? '';
    const cors = corsHeaders(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    // The app loads images without a referrer.
    const isMcp = url.pathname.startsWith('/mcp/');
    if (ALLOW_ORIGINS.length && !ALLOW_ORIGINS.includes(origin) && !isImagePath(url.pathname) && !isMcp) {
      return json({ error: 'forbidden' }, 403, cors);
    }
    const costly = ['/label', '/kassal/search', '/kassal/prices'].includes(url.pathname);
    const limiter = costly ? env.COSTLY_LIMIT : env.LIMIT;
    const ip = request.headers.get('CF-Connecting-IP') ?? '';
    if (limiter && !(await limiter.limit({ key: ip })).success) return json({ error: 'rate_limited' }, 429, cors);

    if (isMcp) return mcp(request, url, env, ctx);
    if (url.pathname.startsWith('/kassal/')) return kassal(url, env, ctx, cors);
    if (url.pathname === '/label') return readLabel(request, env, cors);
    if (url.pathname.startsWith('/share/')) return share(request, url, env, cors);
    if (url.pathname.startsWith('/inbox/')) return inbox(request, url, env, cors);
    if (url.pathname.startsWith('/garmin/')) return garmin(request, url, cors);
    const gtin = url.pathname.match(/^\/api\/images\/gtin\/(\d{8,14})$/)?.[1];
    if (gtin) return imageByGtin(gtin, ctx, cors);
    if (url.pathname.startsWith('/api/')) return vetduat(request, url, cors);
    return new Response('Not found', { status: 404, headers: cors });
  },
};
