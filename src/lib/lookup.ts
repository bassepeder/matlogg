import { t } from './i18n';
import { OPTIONAL_NUTRIENTS } from './nutrition';
import type { Food, Nutrients, Portion, StorePrice } from './types';

export interface LookupResult {
  food?: Food;
  partial?: {
    ean?: string;
    name?: string;
    brand?: string;
    packageGrams?: number;
    image?: string;
    ingredientList?: string;
  };
  warnings?: string[];
}

export class LookupError extends Error {
  constructor(
    message: string,
    // 'busy' means rate limited or overloaded.
    readonly kind: 'unreachable' | 'timeout' | 'http' | 'busy' = 'http',
    readonly status?: number,
  ) {
    super(message);
  }
}

const num = (v: unknown): number | undefined => {
  // '' is a missing value, not zero
  const n = typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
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

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// Kassalapp sends HTML entities and <b> around allergens, and Open Food Facts marks them with _.
function ingredientText(v: string | null | undefined): string | undefined {
  const plain = v
    ?.replace(/<[^>]*>/g, '')
    .replace(/&(#x?[\da-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#'
        ? String.fromCodePoint(Number(e[1].toLowerCase() === 'x' ? `0${e.slice(1)}` : e.slice(1)))
        : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/_/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain || undefined;
}

function complete(n: Partial<Nutrients>): Nutrients {
  const out: Nutrients = { kcal: n.kcal ?? 0, protein: n.protein ?? 0, carbs: n.carbs ?? 0, fat: n.fat ?? 0 };
  for (const k of OPTIONAL_NUTRIENTS) if (n[k] != null) out[k] = n[k];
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
  lang?: string;
  images?: { selected?: { front?: Record<string, { rev?: number | string }> } };
  ingredients_text?: string;
  ingredients_text_nb?: string;
  ingredients_text_no?: string;
}

// search sometimes leaves out image_front_small_url
function openFoodFactsFrontImage(code: string, p: OffProduct): string | undefined {
  const front = p.images?.selected?.front ?? {};
  const lang = [p.lang, 'nb', 'no', 'en'].find((l) => l && front[l]) ?? Object.keys(front)[0];
  const rev = lang ? front[lang]?.rev : undefined;
  if (!lang || rev == null) return undefined;
  const folder = code.length > 8 ? code.padStart(13, '0').replace(/^(\d{3})(\d{3})(\d{3})(\d+)$/, '$1/$2/$3/$4') : code;
  return `https://images.openfoodfacts.org/images/products/${folder}/front_${lang}.${rev}.200.jpg`;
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
    packageGrams: toGrams(p.product_quantity, p.product_quantity_unit),
    image: p.image_front_small_url ?? openFoodFactsFrontImage(ean, p),
    ingredientList: ingredientText(p.ingredients_text_nb || p.ingredients_text_no || p.ingredients_text),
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
      ingredientList: partial.ingredientList,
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
  'lang',
  'images',
  'ingredients_text',
  'ingredients_text_nb',
  'ingredients_text_no',
].join(',');

const SEARCH_WORD = /[^\p{L}\p{N}]+/u;

// A plain text search misses "Tropisk juice" from REMA 1000 for "rema 1000 juice".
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

// Products without nutrition go last.
export async function searchOpenFoodFacts(query: string, limit = 15): Promise<LookupResult[]> {
  const params = new URLSearchParams({
    q: offSearchQuery(query),
    page_size: String(limit * 2),
    langs: 'nb,no,en',
    fields: OFF_FIELDS,
  });
  let data: { hits?: OffProduct[] };
  try {
    data = await fetchJson(`https://search.openfoodfacts.org/search?${params}`, 'off');
  } catch (e) {
    // An overloaded Open Food Facts may answer without a CORS header.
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
      'off',
    );
  } catch (e) {
    // OFF answers 404 with a JSON body for a barcode it doesn't know
    if (e instanceof LookupError && e.status === 404) return null;
    throw e;
  }
  if (json?.status === 0 || !json?.product) return null;
  return parseOpenFoodFacts(ean, json.product);
}

// VetDuAt (Tradesolution EPD, via a proxy that injects the vetduat.no Origin)

interface VetduatSearchProduct {
  variantIdentityGuid?: string;
  erStorhusholdningsprodukt?: boolean;
}

interface VetduatPackage {
  gtin?: number | string;
  gln?: number | string;
  markedsnavn?: string;
  varemerke?: string;
  mengde?: number;
  mengdetypeenhet?: string;
  harBilde?: boolean;
  deklarasjonListe?: string[];
  ingredienser?: string;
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

// lines look like "Energi kcal pr 100=233.0000"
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

// GTINs sometimes come back as numbers, without their leading zeros.
const sameGtin = (a: unknown, b: string) => a != null && String(a).replace(/^0+/, '') === b.replace(/^0+/, '');

// A multipack and its single item are different packages of one product.
export function parseVetduatProduct(product: VetduatProduct, proxyBase: string, scanned?: string): LookupResult {
  const packages = product.pakninger ?? [];
  const pkg = scanned
    ? packages.find((p) => sameGtin(p.gtin, scanned))
    : (packages.find((p) => p.isBasispakning) ?? packages[0]);
  // Some come padded to 14 digits.
  const ean = scanned ?? (pkg?.gtin != null ? String(pkg.gtin).replace(/^0(?=\d{13}$)/, '') : '');
  const gln = pkg?.gln != null ? String(pkg.gln) : '';
  const nutrition = parseVetduatDeklarasjon(pkg?.deklarasjonListe);
  const name = (pkg?.markedsnavn || product.fellesProduktnavn || '').trim() || undefined;
  const brand = pkg?.varemerke?.trim() || undefined;
  const gtin = pkg?.gtin != null ? String(pkg.gtin) : '';
  const image = pkg?.harBilde && gtin && gln ? `${proxyBase}/api/images/medium/${gtin}/${gln}` : undefined;
  const partial = {
    ean: ean || undefined,
    name,
    brand,
    packageGrams: vetduatGrams(pkg?.mengde, pkg?.mengdetypeenhet),
    image,
    ingredientList: ingredientText(pkg?.ingredienser),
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
      ingredientList: partial.ingredientList,
      updatedAt: Date.now(),
    },
  };
}

// The worker only answers the origins in its ALLOW_ORIGINS.
export const API = {
  url: 'https://matlogg-api.bassepeder.workers.dev',
  origins: ['https://bassepeder.github.io', 'http://localhost:5173', 'http://localhost:4173'],
};

export function apiUrl(origin: string | undefined = globalThis.location?.origin): string {
  return origin && API.origins.includes(origin) ? API.url : '';
}

const SEARCH_TIMEOUT_MS = 10_000;
const PICTURE_WAIT_MS = 3000;

// The timeout covers the body too.
async function fetchJson<T>(url: string, source: 'off' | 'vetduat' | 'kassal', init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SEARCH_TIMEOUT_MS);
  const failed = () =>
    ctrl.signal.aborted
      ? new LookupError(t(`lookup.${source}Timeout`), 'timeout')
      : new LookupError(t(`lookup.${source}Unreachable`), 'unreachable');
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: ctrl.signal });
    } catch {
      throw failed();
    }
    if (!res.ok)
      throw new LookupError(
        t(`lookup.${source}Error`, { status: res.status }),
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

function vetduatJson<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  return fetchJson<T>(`${base}${path}`, 'vetduat', init);
}

export async function lookupVetduat(ean: string, base: string): Promise<LookupResult | null> {
  if (!base) return null;
  const search = await vetduatJson<{ products?: VetduatSearchProduct[] }>(base, '/api/products/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ search: ean, top: 3, skip: 0, count: true }),
  });
  // The first hit that really has a package with this barcode.
  for (const hit of (search?.products ?? []).filter((p) => p.variantIdentityGuid)) {
    const product = await vetduatJson<VetduatProduct>(
      base,
      `/api/products/${encodeURIComponent(hit.variantIdentityGuid!)}`,
    );
    if (product.pakninger?.some((p) => sameGtin(p.gtin, ean))) return parseVetduatProduct(product, base, ean);
  }
  return null;
}

// VetDuAt drops the number from store brands ("Aioli 250g Rema").
export function vetduatFallbackQuery(query: string): string | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !/^\d+$/.test(w));
  return kept.length && kept.length < words.length ? kept.join(' ') : null;
}

export async function searchVetduat(query: string, base: string, limit = 8): Promise<LookupResult[]> {
  if (!base) return [];
  const find = async (search: string) => {
    const data = await vetduatJson<{ products?: VetduatSearchProduct[] }>(base, '/api/products/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ search, top: limit * 4, skip: 0, count: true }),
    });
    // skip catering packs (25 kg sacks etc.)
    return (data?.products ?? []).filter((p) => p.variantIdentityGuid && !p.erStorhusholdningsprodukt).slice(0, limit);
  };
  let products = await find(query);
  const fallback = products.length ? null : vetduatFallbackQuery(query);
  if (fallback) products = await find(fallback);
  let failure: unknown;
  const details = await Promise.all(
    products.map(async (p) => {
      try {
        const product = await vetduatJson<VetduatProduct>(
          base,
          `/api/products/${encodeURIComponent(p.variantIdentityGuid!)}`,
        );
        return parseVetduatProduct(product, base);
      } catch (e) {
        failure = e;
        return null;
      }
    }),
  );
  // Otherwise a search where every product failed to load would be remembered as having no hits.
  if (failure && details.every((r) => !r)) throw failure;
  return details.filter((r): r is LookupResult => !!r && !!r.food);
}

// Kassalapp, through the proxy

interface KassalProduct {
  name?: string | null;
  brand?: string | null;
  ean?: string | null;
  image?: string | null;
  weight?: number | null;
  weight_unit?: string | null;
  ingredients?: string | null;
  nutrition?: { code: string; amount: number }[] | null;
  store?: { name?: string } | null;
}

// catering packs have no shop and weigh 2 kg or more
const isCatering = (p: KassalProduct) => !p.store && (toGrams(p.weight, p.weight_unit) ?? 0) >= 2000;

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

// 501 means the worker has no Kassalapp API key.
const kassalMissing = (e: unknown) => e instanceof LookupError && e.status === 501;

// Kassalapp links VetDuAt pictures by barcode alone, an address VetDuAt has dropped.
const OLD_VETDUAT_IMAGE = /^https:\/\/api\.vetduat\.no\/api\/images\/\w+\/(\d{8,14})$/;

function kassalImage(image: string | null | undefined, proxyBase: string): string | undefined {
  const gtin = proxyBase ? image?.match(OLD_VETDUAT_IMAGE)?.[1] : undefined;
  return gtin ? `${proxyBase}/api/images/gtin/${gtin}` : (image ?? undefined);
}

export function parseKassal(ean: string, p: KassalProduct, nutrition = p.nutrition, proxyBase = ''): LookupResult {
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
  const partial = {
    ean,
    name,
    brand: p.brand?.trim() || undefined,
    packageGrams: toGrams(p.weight, p.weight_unit),
    image: kassalImage(p.image, proxyBase),
    ingredientList: ingredientText(p.ingredients),
  };
  // Kassalapp lists some products with every value at 0.
  const empty = Object.values(per100).every((v) => !v);
  if (!hasNutrition(per100) || empty || !name) return { partial };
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
      ingredientList: partial.ingredientList,
      updatedAt: Date.now(),
    },
  };
}

export async function searchKassal(query: string, base: string, limit = 12): Promise<LookupResult[]> {
  if (!base) return [];
  let data: { data?: KassalProduct[] };
  try {
    data = await fetchJson(`${base}/kassal/search?${new URLSearchParams({ q: query })}`, 'kassal');
  } catch (e) {
    if (kassalMissing(e)) return [];
    if (e instanceof LookupError && e.kind === 'busy') throw new LookupError(t('lookup.kassalBusy'), 'busy');
    throw e;
  }
  const results = (data.data ?? [])
    .filter((p) => p.ean && !isCatering(p))
    .map((p) => parseKassal(p.ean!, p, p.nutrition, base));
  return [...results.filter((r) => r.food), ...results.filter((r) => !r.food && r.partial?.name)].slice(0, limit);
}

// Returns null if Kassalapp doesn't have the product, and undefined if the worker has no Kassalapp.
export async function lookupKassal(ean: string, base: string): Promise<LookupResult | null | undefined> {
  if (!base) return undefined;
  let json: { data?: { products?: KassalProduct[]; nutrition?: KassalProduct['nutrition'] } };
  try {
    json = await fetchJson(`${base}/kassal/ean/${encodeURIComponent(ean)}`, 'kassal');
  } catch (e) {
    if (kassalMissing(e)) return undefined;
    // 404 means Kassalapp doesn't know the barcode.
    if (e instanceof LookupError && e.status === 404) return null;
    throw e;
  }
  const products = json.data?.products ?? [];
  if (!products.length) return null;
  // one row per shop for the same barcode, and the names vary a lot. take the most complete
  const best = [...products].sort(
    (a, b) => (b.brand?.length ?? 0) + (b.name?.length ?? 0) - ((a.brand?.length ?? 0) + (a.name?.length ?? 0)),
  )[0];
  return parseKassal(ean, best, json.data?.nutrition ?? best.nutrition, base);
}

interface KassalPrices {
  // The price comes as text, like "24.90".
  data?: { ean: string; stores: { name: string; current_price: string | null; last_checked: string | null }[] }[];
}

// Chains that stopped sharing prices are still listed with their last one.
const PRICE_DAYS = 14;

export async function kassalPrices(eans: string[], base: string, now = Date.now()): Promise<Map<string, StorePrice[]>> {
  const { data }: KassalPrices = await fetchJson(`${base}/kassal/prices?eans=${eans.join(',')}`, 'kassal');
  const current = (checked: string | null) => !!checked && now - Date.parse(checked) < PRICE_DAYS * 86_400_000;
  return new Map(
    (data ?? []).map(({ ean, stores }) => [
      ean,
      stores
        .flatMap((s) => {
          const price = num(s.current_price);
          return price && current(s.last_checked) ? [{ store: s.name, price }] : [];
        })
        .sort((a, b) => a.price - b.price),
    ]),
  );
}

export async function lookupBarcode(ean: string, proxy?: string): Promise<LookupResult> {
  const errors: string[] = [];
  let partial: LookupResult['partial'];
  // VetDuAt has the best names.
  type Found = LookupResult & { food: Food };
  const withEarlier = (r: Found): Found => {
    if (partial?.name) r.food.name = partial.name;
    if (partial?.brand) r.food.brand = partial.brand;
    r.food.packageGrams ??= partial?.packageGrams;
    r.food.image ??= partial?.image;
    r.food.ingredientList ??= partial?.ingredientList;
    return { ...r, warnings: errors };
  };
  type Source = () => Promise<LookupResult | null | undefined>;
  const fromOff: Source = () => lookupOpenFoodFacts(ean);
  const fromKassal: Source = () => lookupKassal(ean, proxy ?? '');
  const withPicture = async (r: Found, ...later: Source[]): Promise<LookupResult> => {
    const search = (async () => {
      for (const source of later) {
        if (r.food.image) break;
        r.food.image = (await source().catch(() => null))?.partial?.image;
      }
    })();
    // The nutrition is already here.
    await Promise.race([search, new Promise((done) => setTimeout(done, PICTURE_WAIT_MS))]);
    return r;
  };

  // EPD is the grocery industry's own master data.
  if (proxy) {
    try {
      const r = await lookupVetduat(ean, proxy);
      if (r?.food) return withPicture(withEarlier(r as Found), fromKassal, fromOff);
      partial = r?.partial;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  // shop data before volunteer data
  let kassalAnswered = false;
  if (proxy) {
    try {
      const r = await fromKassal();
      kassalAnswered = r !== undefined;
      if (r?.food) return withPicture(withEarlier(r as Found), fromOff);
      if (r?.partial) partial = { ...r.partial, ...stripEmpty(partial) };
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  let offFailed = false;
  try {
    const r = await fromOff();
    if (r?.food) return withEarlier(r as Found);
    partial = { ...r?.partial, ...stripEmpty(partial) };
  } catch (e) {
    offFailed = true;
    errors.push((e as Error).message);
  }

  if (offFailed && !kassalAnswered && !partial) throw new LookupError(errors.join(' '));
  return { partial, warnings: errors };
}

function stripEmpty<T extends object>(o: T | undefined): Partial<T> {
  if (!o) return {};
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as Partial<T>;
}
