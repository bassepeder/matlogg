import { t } from './i18n';
import type { Food, Nutrients, Portion } from './types';

export interface LookupResult {
  food?: Food;
  partial?: { ean?: string; name?: string; brand?: string; packageGrams?: number; image?: string };
  warnings?: string[];
}

export class LookupError extends Error {
  constructor(
    message: string,
    // 'busy' means rate limited or overloaded, so it's worth backing off.
    readonly kind: 'unreachable' | 'timeout' | 'http' | 'busy' = 'http',
    readonly status?: number,
  ) {
    super(message);
  }
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
};

function toGrams(amount: unknown, unit: unknown): number | undefined {
  const n = num(amount);
  if (n == null || n <= 0) return undefined;
  switch (String(unit ?? 'g').toLowerCase()) {
    case 'kg':
    case 'l':
      return n * 1000;
    case 'cl':
      return n * 10;
    case 'dl':
      return n * 100;
    case 'g':
    case 'ml':
      return n;
    default:
      return undefined;
  }
}

function hasNutrition(n: Partial<Nutrients>): n is Nutrients {
  return n.kcal != null && (n.protein != null || n.carbs != null || n.fat != null);
}

function complete(n: Partial<Nutrients>): Nutrients {
  const out: Nutrients = { kcal: n.kcal ?? 0, protein: n.protein ?? 0, carbs: n.carbs ?? 0, fat: n.fat ?? 0 };
  for (const k of ['sugar', 'fiber', 'satFat', 'salt'] as const) if (n[k] != null) out[k] = n[k];
  return out;
}

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_nb?: string;
  product_name_no?: string;
  product_name_en?: string;
  brands?: string | string[];
  nutriments?: Record<string, number | string | undefined>;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_quantity?: number | string;
  serving_size?: string;
  image_front_small_url?: string;
}

export function parseOpenFoodFacts(ean: string, p: OffProduct): LookupResult {
  const n = p.nutriments ?? {};
  const per100: Partial<Nutrients> = {
    kcal: num(n['energy-kcal_100g']),
    protein: num(n['proteins_100g']),
    carbs: num(n['carbohydrates_100g']),
    fat: num(n['fat_100g']),
    sugar: num(n['sugars_100g']),
    fiber: num(n['fiber_100g']),
    satFat: num(n['saturated-fat_100g']),
    salt: num(n['salt_100g']),
  };
  if (per100.kcal == null) {
    const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
    if (kj != null) per100.kcal = Math.round(kj / 4.184);
  }
  for (const k of Object.keys(per100) as (keyof Nutrients)[]) if (per100[k] == null) delete per100[k];

  const name =
    (p.product_name_nb || p.product_name_no || p.product_name || p.product_name_en || '').trim() || undefined;
  const partial = {
    ean,
    name,
    brand: offBrand(p.brands),
    packageGrams: toGrams(p.product_quantity, p.product_quantity_unit ?? 'g'),
    image: p.image_front_small_url,
  };
  if (!hasNutrition(per100) || !name) return { partial };

  const serving = num(p.serving_quantity);
  const servingLabel = p.serving_size?.trim();
  const label = servingLabel && !/^[\d.,\s]*(g|ml)$/i.test(servingLabel) ? servingLabel : 'serving';
  const portions: Portion[] | undefined = serving && serving > 0 ? [{ label, grams: serving }] : undefined;

  return {
    partial,
    food: {
      id: `ean:${ean}`,
      source: 'openfoodfacts',
      ean,
      name,
      brand: partial.brand,
      per100: complete(per100),
      portions,
      packageGrams: partial.packageGrams,
      image: partial.image,
      updatedAt: Date.now(),
    },
  };
}

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_nb',
  'product_name_no',
  'product_name_en',
  'brands',
  'nutriments',
  'product_quantity',
  'product_quantity_unit',
  'serving_quantity',
  'serving_size',
  'image_front_small_url',
].join(',');

const SEARCH_WORD = /[^\p{L}\p{N}]+/u;

// Matches Norwegian products where every word starts a word in the name or is part of a
// brand. That way "rema 1000 juice" finds "Tropisk juice" from REMA 1000, which a plain
// text search misses.
export function offSearchQuery(query: string): string {
  const words = query.toLowerCase().split(SEARCH_WORD).filter(Boolean).slice(0, 8);
  return ['countries:"en:norway"', ...words.map((w) => `(${w}* OR brands:*${w}*)`)].join(' AND ');
}

export function offBrand(brands: string | string[] | undefined): string | undefined {
  // Skip stray one- and two-letter tags ("r") when a real brand follows.
  const all = (Array.isArray(brands) ? brands : (brands?.split(',') ?? []))
    .map((b) => b.trim().replace(/^[a-z]{2}:/, ''))
    .filter(Boolean);
  const first = all.find((b) => b.length > 2) ?? all[0];
  if (!first) return undefined;
  if (/[A-ZÆØÅ\s]/.test(first)) return first; // already written the way the brand writes it
  return first
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// Hits come with full nutrition, so there's no extra request per hit. Products that have a
// name but no nutrition are put last. They can still be picked and filled in from the label.
export async function searchOpenFoodFacts(query: string, limit = 15): Promise<LookupResult[]> {
  const params = new URLSearchParams({
    q: offSearchQuery(query),
    page_size: String(limit * 2),
    langs: 'nb,no,en',
    fields: OFF_FIELDS,
  });
  let data: { hits?: OffProduct[] };
  try {
    data = await fetchJson(`https://search.openfoodfacts.org/search?${params}`, {
      unreachable: 'lookup.offUnreachable',
      timeout: 'lookup.offTimeout',
      error: 'lookup.offError',
    });
  } catch (e) {
    // When Open Food Facts is overloaded it may answer without a CORS header, which the browser
    // reports as a network failure. If we're online, treat that as busy.
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const kind = e instanceof LookupError ? e.kind : 'unreachable';
    if (kind === 'busy' || (kind === 'unreachable' && online)) throw new LookupError(t('lookup.offSearchBusy'), 'busy');
    throw e;
  }
  const results = (data.hits ?? []).filter((p) => p.code).map((p) => parseOpenFoodFacts(p.code!, p));
  const withNutrition = results.filter((r) => r.food);
  const nameOnly = results.filter((r) => !r.food && r.partial?.name);
  return [...withNutrition, ...nameOnly].slice(0, limit);
}

export async function lookupOpenFoodFacts(ean: string): Promise<LookupResult | null> {
  let json: { status?: number; product?: OffProduct } | null;
  try {
    json = await fetchJson(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=${OFF_FIELDS}`,
      { unreachable: 'lookup.offUnreachable', timeout: 'lookup.offTimeout', error: 'lookup.offError' },
    );
  } catch (e) {
    // Open Food Facts answers 404 with a JSON body for a barcode it doesn't know.
    if (e instanceof LookupError && e.status === 404) return null;
    throw e;
  }
  if (json?.status === 0 || !json?.product) return null;
  return parseOpenFoodFacts(ean, json.product);
}

// VetDuAt (Tradesolution EPD, via a proxy that injects the vetduat.no Origin)

interface VetduatSearchProduct {
  variantIdentityGuid?: string;
}

interface VetduatPackage {
  gtin?: number | string;
  gln?: number | string;
  markedsnavn?: string;
  varemerke?: string;
  firmaNavn?: string;
  mengde?: number;
  mengdetypeenhet?: string;
  harBilde?: boolean;
  deklarasjonListe?: string[];
  isBasispakning?: boolean;
}

interface VetduatProduct {
  fellesProduktnavn?: string;
  pakninger?: VetduatPackage[];
}

const VETDUAT_NUTRIENTS: { re: RegExp; key: keyof Nutrients }[] = [
  { re: /^energi kcal/i, key: 'kcal' },
  { re: /^protein/i, key: 'protein' },
  { re: /^karbohydrater/i, key: 'carbs' },
  { re: /^fett \(totalt\)/i, key: 'fat' },
  { re: /^sukkerarter/i, key: 'sugar' },
  { re: /^kostfiber/i, key: 'fiber' },
  { re: /^mettede fettsyrer/i, key: 'satFat' },
  { re: /^salt/i, key: 'salt' },
];

// The lines look like "Energi kcal pr 100=233.0000".
export function parseVetduatDeklarasjon(list: string[] | undefined): Partial<Nutrients> {
  const out: Partial<Nutrients> = {};
  let kj: number | undefined;
  for (const line of list ?? []) {
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const label = line.slice(0, eq).trim();
    const value = num(line.slice(eq + 1));
    if (value == null) continue;
    if (/^energi kj/i.test(label)) kj = value;
    const match = VETDUAT_NUTRIENTS.find((n) => n.re.test(label));
    if (match) out[match.key] = value;
  }
  if (out.kcal == null && kj != null) out.kcal = Math.round(kj / 4.184);
  return out;
}

const VETDUAT_UNITS: Record<string, string> = {
  gram: 'g',
  kilogram: 'kg',
  liter: 'l',
  desiliter: 'dl',
  centiliter: 'cl',
  milliliter: 'ml',
};

function vetduatGrams(amount: unknown, unit: unknown): number | undefined {
  const u = VETDUAT_UNITS[String(unit ?? '').toLowerCase()] ?? String(unit ?? 'g');
  return toGrams(amount, u);
}

// GTINs sometimes come back as numbers, which drops the leading zeros.
const sameGtin = (a: unknown, b: string) => a != null && String(a).replace(/^0+/, '') === b.replace(/^0+/, '');

// With `scanned`, this reads the package that has that barcode, since a multipack and its
// single item are different packages of one product. The scanned code is kept for next time.
export function parseVetduatProduct(product: VetduatProduct, proxyBase: string, scanned?: string): LookupResult {
  const packages = product.pakninger ?? [];
  const pkg = scanned
    ? packages.find((p) => sameGtin(p.gtin, scanned))
    : (packages.find((p) => p.isBasispakning) ?? packages[0]);
  const ean = scanned ?? (pkg?.gtin != null ? String(pkg.gtin) : '');
  const gln = pkg?.gln != null ? String(pkg.gln) : '';
  const nutrition = parseVetduatDeklarasjon(pkg?.deklarasjonListe);
  const name = (pkg?.markedsnavn || product.fellesProduktnavn || '').trim() || undefined;
  const brand = pkg?.varemerke?.trim() || pkg?.firmaNavn?.trim() || undefined;
  const gtin = pkg?.gtin != null ? String(pkg.gtin) : '';
  const image = pkg?.harBilde && gtin && gln ? `${proxyBase}/api/images/medium/${gtin}/${gln}` : undefined;
  const partial = {
    ean: ean || undefined,
    name,
    brand,
    packageGrams: vetduatGrams(pkg?.mengde, pkg?.mengdetypeenhet),
    image,
  };
  if (!hasNutrition(nutrition) || !name || !ean) return { partial };
  return {
    partial,
    food: {
      id: `ean:${ean}`,
      source: 'vetduat',
      ean,
      name,
      brand,
      per100: complete(nutrition),
      packageGrams: partial.packageGrams,
      image,
      updatedAt: Date.now(),
    },
  };
}

function normalizeProxy(base: string): string {
  return base.trim().replace(/\/+$/, '');
}

// This is the worker in worker/. It only answers the origins in its ALLOW_ORIGINS, so a copy
// of the app hosted somewhere else has to deploy its own worker and change this.
export const API = {
  url: 'https://matlogg-api.bassepeder.workers.dev',
  origins: ['https://bassepeder.github.io', 'http://localhost:5173', 'http://localhost:4173'],
};

export function apiUrl(origin: string | undefined = globalThis.location?.origin): string {
  return origin && API.origins.includes(origin) ? API.url : '';
}

export const SEARCH_TIMEOUT_MS = 10_000;

type FetchMessages = {
  unreachable: 'lookup.vetduatUnreachable' | 'lookup.offUnreachable' | 'lookup.kassalUnreachable';
  timeout: 'lookup.vetduatTimeout' | 'lookup.offTimeout' | 'lookup.kassalTimeout';
  error: 'lookup.vetduatError' | 'lookup.offError' | 'lookup.kassalError';
};

// The timeout covers the body too, so a hung server shows an error instead of spinning forever.
async function fetchJson<T>(url: string, messages: FetchMessages, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEARCH_TIMEOUT_MS);
  const failed = () =>
    ctrl.signal.aborted
      ? new LookupError(t(messages.timeout), 'timeout')
      : new LookupError(t(messages.unreachable), 'unreachable');
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: ctrl.signal });
    } catch {
      throw failed();
    }
    if (!res.ok)
      throw new LookupError(
        t(messages.error, { status: res.status }),
        res.status === 429 || res.status === 503 ? 'busy' : 'http',
        res.status,
      );
    try {
      return (await res.json()) as T;
    } catch {
      throw failed();
    }
  } finally {
    clearTimeout(timer);
  }
}

const VETDUAT_MESSAGES: FetchMessages = {
  unreachable: 'lookup.vetduatUnreachable',
  timeout: 'lookup.vetduatTimeout',
  error: 'lookup.vetduatError',
};

function vetduatJson<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(`${base}${path}`, VETDUAT_MESSAGES, init);
}

export async function lookupVetduat(ean: string, proxy: string): Promise<LookupResult | null> {
  const base = normalizeProxy(proxy);
  if (!base) return null;
  const search = await vetduatJson<{ products?: VetduatSearchProduct[] }>(base, '/api/products/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ search: ean, top: 3, skip: 0, count: true }),
  });
  // This is a text search, so a hit isn't necessarily the right barcode. Use the first product
  // that actually has a package with it.
  for (const hit of (search?.products ?? []).filter((p) => p.variantIdentityGuid)) {
    const product = await vetduatJson<VetduatProduct>(
      base,
      `/api/products/${encodeURIComponent(hit.variantIdentityGuid!)}`,
    );
    if (product.pakninger?.some((p) => sameGtin(p.gtin, ean))) return parseVetduatProduct(product, base, ean);
  }
  return null;
}

// VetDuAt needs every word to match, and it writes store brands without the number, as in
// "Aioli 250g Rema". So "rema 1000 aioli" finds nothing. When a search comes back empty,
// try once more without the words that are only digits.
export function vetduatFallbackQuery(query: string): string | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !/^\d+$/.test(w));
  return kept.length && kept.length < words.length ? kept.join(' ') : null;
}

export async function searchVetduat(query: string, proxy: string, limit = 8): Promise<LookupResult[]> {
  const base = normalizeProxy(proxy);
  if (!base) return [];
  const find = async (search: string) => {
    const data = await vetduatJson<{ products?: VetduatSearchProduct[] }>(base, '/api/products/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ search, top: limit, skip: 0, count: true }),
    });
    return (data?.products ?? []).filter((p) => p.variantIdentityGuid);
  };
  let products = await find(query);
  const fallback = products.length ? null : vetduatFallbackQuery(query);
  if (fallback) products = await find(fallback);
  const details = await Promise.all(
    products.map(async (p) => {
      try {
        const product = await vetduatJson<VetduatProduct>(
          base,
          `/api/products/${encodeURIComponent(p.variantIdentityGuid!)}`,
        );
        return parseVetduatProduct(product, base);
      } catch {
        return null;
      }
    }),
  );
  return details.filter((r): r is LookupResult => !!r && !!r.food);
}

// Kassalapp (through the proxy, which holds the API key)

interface KassalProduct {
  name?: string | null;
  brand?: string | null;
  ean?: string | null;
  image?: string | null;
  weight?: number | null;
  weight_unit?: string | null;
  nutrition?: { code: string; amount: number }[] | null;
}

const KASSAL_NUTRIENTS: Record<string, keyof Nutrients> = {
  energi_kcal: 'kcal',
  protein: 'protein',
  karbohydrater: 'carbs',
  fett_totalt: 'fat',
  sukkerarter: 'sugar',
  kostfiber: 'fiber',
  mettet_fett: 'satFat',
  salt: 'salt',
};

const KASSAL_MESSAGES = {
  unreachable: 'lookup.kassalUnreachable',
  timeout: 'lookup.kassalTimeout',
  error: 'lookup.kassalError',
} as const;

// A 501 means the worker has no Kassalapp API key.
const kassalMissing = (e: unknown) => e instanceof LookupError && e.status === 501;

export function parseKassal(ean: string, p: KassalProduct, nutrition = p.nutrition): LookupResult {
  const per100: Partial<Nutrients> = {};
  let kj: number | undefined;
  for (const n of nutrition ?? []) {
    const amount = num(n.amount);
    if (amount == null) continue;
    if (n.code === 'energi_kj') kj = amount;
    else if (KASSAL_NUTRIENTS[n.code]) per100[KASSAL_NUTRIENTS[n.code]] = amount;
  }
  if (per100.kcal == null && kj != null) per100.kcal = Math.round(kj / 4.184);

  const name = p.name?.trim() || undefined;
  const weight = num(p.weight);
  const partial = {
    ean,
    name,
    brand: p.brand?.trim() || undefined,
    packageGrams: weight && weight > 0 ? toGrams(weight, p.weight_unit ?? 'g') : undefined,
    image: p.image ?? undefined,
  };
  if (!hasNutrition(per100) || !name) return { partial };
  return {
    partial,
    food: {
      id: `ean:${ean}`,
      source: 'kassalapp',
      ean,
      name,
      brand: partial.brand,
      per100: complete(per100),
      packageGrams: partial.packageGrams,
      image: partial.image,
      updatedAt: Date.now(),
    },
  };
}

export async function searchKassal(query: string, proxy: string, limit = 12): Promise<LookupResult[]> {
  const base = normalizeProxy(proxy);
  if (!base) return [];
  let data: { data?: KassalProduct[] };
  try {
    data = await fetchJson(`${base}/kassal/search?${new URLSearchParams({ q: query })}`, KASSAL_MESSAGES);
  } catch (e) {
    if (kassalMissing(e)) return [];
    if (e instanceof LookupError && e.kind === 'busy') throw new LookupError(t('lookup.kassalBusy'), 'busy');
    throw e;
  }
  const results = (data.data ?? []).filter((p) => p.ean).map((p) => parseKassal(p.ean!, p));
  return [...results.filter((r) => r.food), ...results.filter((r) => !r.food && r.partial?.name)].slice(0, limit);
}

// Returns null if Kassalapp doesn't have the product, and undefined if the worker has no Kassalapp.
export async function lookupKassal(ean: string, proxy: string): Promise<LookupResult | null | undefined> {
  const base = normalizeProxy(proxy);
  if (!base) return undefined;
  let json: { data?: { products?: KassalProduct[]; nutrition?: KassalProduct['nutrition'] } };
  try {
    json = await fetchJson(`${base}/kassal/ean/${encodeURIComponent(ean)}`, KASSAL_MESSAGES);
  } catch (e) {
    if (e instanceof LookupError && e.status === 501) return undefined;
    // Kassalapp answers 404 for a barcode it doesn't know.
    if (e instanceof LookupError && e.status === 404) return null;
    throw e;
  }
  const products = json.data?.products ?? [];
  if (!products.length) return null;
  // The same barcode is listed once per shop, with names of varying quality. Take the most complete.
  const best = [...products].sort(
    (a, b) => (b.brand?.length ?? 0) + (b.name?.length ?? 0) - ((a.brand?.length ?? 0) + (a.name?.length ?? 0)),
  )[0];
  return parseKassal(ean, best, json.data?.nutrition ?? best.nutrition);
}

export async function lookupBarcode(ean: string, vetduatProxy?: string): Promise<LookupResult> {
  const errors: string[] = [];
  let partial: LookupResult['partial'];
  // VetDuAt has the best names, so keep a name and brand it found on nutrition from a later source.
  const withEarlier = (r: LookupResult & { food: Food }): LookupResult => {
    if (partial?.name) r.food.name = partial.name;
    if (partial?.brand) r.food.brand = partial.brand;
    r.food.packageGrams ??= partial?.packageGrams;
    return { ...r, warnings: errors };
  };

  // EPD is the grocery industry's own master data, so ask it first.
  if (vetduatProxy) {
    try {
      const r = await lookupVetduat(ean, vetduatProxy);
      if (r?.food) return { ...r, warnings: errors };
      partial = r?.partial;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  let offFailed = false;
  try {
    const r = await lookupOpenFoodFacts(ean);
    if (r?.food) return withEarlier(r as LookupResult & { food: Food });
    partial = { ...r?.partial, ...stripEmpty(partial) };
  } catch (e) {
    offFailed = true;
    errors.push((e as Error).message);
  }

  let kassalAnswered = false;
  if (vetduatProxy) {
    try {
      const r = await lookupKassal(ean, vetduatProxy);
      kassalAnswered = r !== undefined;
      if (r?.food) return withEarlier(r as LookupResult & { food: Food });
      if (r?.partial) partial = { ...r.partial, ...stripEmpty(partial) };
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  if (offFailed && !kassalAnswered && !partial) throw new LookupError(errors.join(' '));
  return { partial, warnings: errors };
}

function stripEmpty<T extends object>(o: T | undefined): Partial<T> {
  if (!o) return {};
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as Partial<T>;
}
