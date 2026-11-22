import { addDays, isISODate, todayISO } from './dates';
import { db, getSettings, saveSettings } from './db';
import { isDemo } from './demo';
import { t } from './i18n';
import { apiUrl } from './lookup';
import { OPTIONAL, resolveGoals } from './nutrition';
import { cleanImage, cleanNutrients, decodeFood, encodeFood, saveSharedFood } from './share';
import type { Entry, Food, Friend, Goals, Meal, MealId, Nutrients, ShareIdentity } from './types';
import { builtInMealLabel, DEFAULT_MEALS, isBuiltInMeal, mealLabel } from './types';

// Sharing works without accounts. A feed is a random id with an encryption key and a write
// key. The link holds the id and the encryption key, so the server can't read anything.

export const SHARED_DAYS = 14;
export const RECIPES_SLOT = 'recipes';
// The dates with anything logged, so a streak can go back further than the 14 shared days.
export const LOGGED_SLOT = 'logged';
export const LOGGED_DAYS = 365;

export interface SharedEntry {
  meal: MealId;
  name: string;
  brand?: string;
  source: Entry['source'];
  // Only kept for Matvaretabellen foods and barcodes, so a copy points at the same food.
  foodId?: string;
  grams: number;
  quantity?: number;
  unitLabel?: string;
  unitGrams?: number;
  per100: Nutrients;
  group?: string;
  recipeName?: string;
  image?: string;
  // The position in the day's order. The actual time isn't shared.
  createdAt: number;
}

export interface SharedDay {
  v: 1;
  name: string;
  goals: Omit<Goals, 'carbsAuto'>;
  meals: { id: MealId; label: string }[];
  entries: SharedEntry[];
}

export interface SharedLogged {
  v: 1;
  days: string[];
}

export interface SharedRecipes {
  v: 1;
  name: string;
  recipes: string[];
}

export interface FriendSlot {
  feed: string;
  date: string;
  updated: number;
  day?: SharedDay;
  recipes?: Omit<Food, 'id'>[];
  logged?: string[];
}

// Encoding and encryption

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));

async function aesKey(key: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', fromBase64Url(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptBytes(key: string, data: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = randomBytes(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key), data));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64Url(out);
}

export async function decryptBytes(key: string, text: string): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const bytes = fromBase64Url(text);
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.subarray(0, 12) },
        await aesKey(key),
        bytes.subarray(12),
      ),
    );
  } catch {
    return null;
  }
}

export async function encryptJson(key: string, value: unknown): Promise<string> {
  return encryptBytes(key, new Uint8Array(new TextEncoder().encode(JSON.stringify(value))));
}

export async function decryptJson(key: string, text: string): Promise<unknown> {
  const plain = await decryptBytes(key, text);
  if (!plain) return null;
  try {
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

export function newIdentity(name: string): ShareIdentity {
  const feed = [...randomBytes(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { feed, key: toBase64Url(randomBytes(32)), writeKey: toBase64Url(randomBytes(32)), name: name.trim() };
}

// Links

export function shareCode(id: Pick<ShareIdentity, 'feed' | 'key'>): string {
  return `${id.feed}.${id.key}`;
}

export function friendLink(id: Pick<ShareIdentity, 'feed' | 'key'>): string {
  const base = new URL(import.meta.env.BASE_URL, location.origin).href;
  return `${base}#/friend?c=${shareCode(id)}`;
}

export function parseFriendCode(text: string | null | undefined): Pick<Friend, 'feed' | 'key'> | null {
  const m = (text ?? '').match(/([a-f0-9]{32})\.([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/);
  return m ? { feed: m[1], key: m[2] } : null;
}

// What is shared

const SHAREABLE_ID = /^(mvt:[\w.]+|ean:\d{8,14})$/;

export function buildSharedDay(name: string, goals: Goals, meals: Meal[], entries: Entry[]): SharedDay {
  const used = new Set(entries.map((e) => e.meal));
  const list = [...meals, ...[...used].filter((id) => !meals.some((m) => m.id === id)).map((id) => ({ id }))];
  const shared: SharedDay['goals'] = { kcal: goals.kcal, protein: goals.protein, carbs: goals.carbs, fat: goals.fat };
  for (const k of OPTIONAL) if (goals[k] != null) shared[k] = goals[k];
  return {
    v: 1,
    name,
    goals: shared,
    // A built-in meal that wasn't renamed is sent without a name, so each viewer sees it in their own language.
    meals: list.map((m) => ({ id: m.id, label: meals.find((x) => x.id === m.id)?.name?.trim() ?? '' })),
    entries: [...entries]
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((e, i) => ({
        meal: e.meal,
        name: e.name,
        brand: e.brand,
        source: e.source,
        foodId: SHAREABLE_ID.test(e.foodId) ? e.foodId : undefined,
        grams: e.grams,
        quantity: e.quantity,
        unitLabel: e.unitLabel,
        unitGrams: e.unitGrams,
        per100: e.per100,
        group: e.group,
        recipeName: e.recipeName,
        createdAt: i,
      })),
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
const SOURCES: Entry['source'][] = [
  'matvaretabellen',
  'openfoodfacts',
  'vetduat',
  'kassalapp',
  'custom',
  'recipe',
  'quick',
];

// This was written by someone else's device, so only keep fields that have the right shape.
export function cleanSharedDay(raw: unknown): SharedDay | null {
  const d = raw as Partial<SharedDay> | null;
  if (!d || d.v !== 1 || !Array.isArray(d.entries)) return null;
  const g = (d.goals ?? {}) as Partial<Goals>;
  const entries: SharedEntry[] = [];
  for (const e of d.entries.slice(0, 300) as Partial<SharedEntry>[]) {
    const per100 = cleanNutrients(e?.per100);
    const meal = str(e?.meal, 60);
    if (!per100 || !meal || !isNum(e.grams)) continue;
    const hasUnit = typeof e.unitLabel === 'string' && isNum(e.quantity) && isNum(e.unitGrams);
    entries.push({
      meal,
      name: str(e.name, 200) ?? '',
      brand: str(e.brand, 100),
      source: SOURCES.includes(e.source as Entry['source']) ? (e.source as Entry['source']) : 'custom',
      foodId: typeof e.foodId === 'string' && SHAREABLE_ID.test(e.foodId) ? e.foodId : undefined,
      grams: e.grams,
      quantity: hasUnit ? e.quantity : undefined,
      unitLabel: hasUnit ? e.unitLabel!.slice(0, 60) : undefined,
      unitGrams: hasUnit ? e.unitGrams : undefined,
      per100,
      group: str(e.group, 80),
      recipeName: str(e.recipeName, 200),
      image: cleanImage(e.image),
      createdAt: isNum(e.createdAt) ? e.createdAt : 0,
    });
  }
  const meals = (Array.isArray(d.meals) ? d.meals : []).slice(0, 30).flatMap((m) => {
    const id = str(m?.id, 60);
    return id ? [{ id, label: str(m?.label, 60) ?? '' }] : [];
  });
  const goals: SharedDay['goals'] = {
    kcal: isNum(g.kcal) ? g.kcal : 0,
    protein: isNum(g.protein) ? g.protein : 0,
    carbs: isNum(g.carbs) ? g.carbs : 0,
    fat: isNum(g.fat) ? g.fat : 0,
  };
  for (const k of OPTIONAL) if (isNum(g[k])) goals[k] = g[k];
  return {
    v: 1,
    name: str(d.name, 40) ?? '',
    goals,
    meals,
    entries,
  };
}

export function toEntries(day: SharedDay | undefined, date: string): Entry[] {
  return (day?.entries ?? []).map((e, i) => ({ ...e, id: -(i + 1), date, foodId: e.foodId ?? '' }));
}

// The server

const base = (proxy: string) => proxy.replace(/\/+$/, '');

export class ShareError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ShareError(t('friends.unreachable'));
  }
  return res;
}

export async function putSealed(
  proxy: string,
  id: Pick<ShareIdentity, 'feed' | 'writeKey'>,
  slot: string,
  data: string,
): Promise<void> {
  const res = await request(`${base(proxy)}/share/${id.feed}/${slot}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Write-Key': id.writeKey },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) throw new ShareError(t('friends.failed'), res.status);
}

export async function putSlot(proxy: string, id: ShareIdentity, slot: string, value: unknown): Promise<void> {
  await putSealed(proxy, id, slot, await encryptJson(id.key, value));
}

export async function getSealed(
  proxy: string,
  feed: string,
): Promise<{ date: string; data: string; updated: number }[] | null> {
  const res = await request(`${base(proxy)}/share/${feed}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new ShareError(t(res.status === 501 ? 'friends.unavailable' : 'friends.failed'), res.status);
  return ((await res.json()) as { days?: { date: string; data: string; updated: number }[] }).days ?? [];
}

export async function deleteFeed(proxy: string, id: Pick<ShareIdentity, 'feed' | 'writeKey'>): Promise<void> {
  const res = await request(`${base(proxy)}/share/${id.feed}`, {
    method: 'DELETE',
    headers: { 'X-Write-Key': id.writeKey },
  });
  if (!res.ok) throw new ShareError(t('friends.failed'), res.status);
}

export async function deleteSlot(
  proxy: string,
  id: Pick<ShareIdentity, 'feed' | 'writeKey'>,
  slot: string,
): Promise<void> {
  const res = await request(`${base(proxy)}/share/${id.feed}/${slot}`, {
    method: 'DELETE',
    headers: { 'X-Write-Key': id.writeKey },
  });
  if (!res.ok) throw new ShareError(t('friends.failed'), res.status);
}

export async function fetchFeed(proxy: string, friend: Pick<Friend, 'feed' | 'key'>): Promise<FriendSlot[] | null> {
  const res = await request(`${base(proxy)}/share/${friend.feed}`);
  if (res.status === 404) return null;
  if (res.status === 501) throw new ShareError(t('friends.unavailable'), 501);
  if (!res.ok) throw new ShareError(t('friends.failed'), res.status);
  const { days } = (await res.json()) as { days?: { date: string; data: string; updated: number }[] };
  const out: FriendSlot[] = [];
  for (const row of days ?? []) {
    const value = await decryptJson(friend.key, row.data);
    if (!value) continue;
    const updated = isNum(row.updated) ? row.updated : 0;
    if (row.date === RECIPES_SLOT) {
      const list = Array.isArray((value as SharedRecipes).recipes) ? (value as SharedRecipes).recipes : [];
      const recipes = list.slice(0, 100).flatMap((r) => {
        const f = typeof r === 'string' ? decodeFood(r) : null;
        return f && f.source === 'recipe' ? [f] : [];
      });
      out.push({ feed: friend.feed, date: RECIPES_SLOT, updated, recipes });
    } else if (row.date === LOGGED_SLOT) {
      const list = Array.isArray((value as SharedLogged).days) ? (value as SharedLogged).days : [];
      out.push({
        feed: friend.feed,
        date: LOGGED_SLOT,
        updated,
        logged: list.filter((d) => typeof d === 'string' && isISODate(d)).slice(-(LOGGED_DAYS + 1)),
      });
    } else if (isISODate(row.date)) {
      const day = cleanSharedDay(value);
      if (day) out.push({ feed: friend.feed, date: row.date, updated, day });
    }
  }
  return out;
}

// Publishing your own days

const PUBLISHED_KEY = 'matlogg.published';

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}

function readPublished(feed: string): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(PUBLISHED_KEY) ?? 'null') as {
      feed: string;
      slots: Record<string, string>;
    } | null;
    return saved?.feed === feed ? saved.slots : {};
  } catch {
    return {};
  }
}

function writePublished(feed: string, slots: Record<string, string>) {
  try {
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify({ feed, slots }));
  } catch {}
}

export function sharedWindow(today = todayISO()): string[] {
  return Array.from({ length: SHARED_DAYS }, (_, i) => addDays(today, -i));
}

let publishing: Promise<void> | null = null;
let again = false;

// Uploads whatever has changed since last time. If it's called while already running, it
// runs once more afterwards. Days with nothing in them are never uploaded.
export function publishNow(): Promise<void> {
  if (isDemo()) return Promise.resolve(); // example data is never sent anywhere
  if (publishing) {
    again = true;
    return publishing;
  }
  publishing = (async () => {
    try {
      const settings = await getSettings();
      const id = settings.share;
      const proxy = apiUrl();
      if (!id || !proxy) return;
      const meals = settings.meals?.length ? settings.meals : DEFAULT_MEALS;
      const dates = sharedWindow();
      const entries = await db.entries
        .where('date')
        .between(dates[dates.length - 1], dates[0], true, true)
        .toArray();
      const recipes = (await db.foods.filter((f) => f.source === 'recipe').toArray())
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        .slice(0, 60);
      const goals = resolveGoals(settings.goals);

      const published = readPublished(id.feed);
      const slots: [string, unknown, boolean][] = dates.map((date) => {
        const list = entries.filter((e) => e.date === date);
        return [date, buildSharedDay(id.name, goals, meals, list), list.length > 0];
      });
      slots.push([
        RECIPES_SLOT,
        { v: 1, name: id.name, recipes: recipes.map(encodeFood) } satisfies SharedRecipes,
        recipes.length > 0,
      ]);
      const since = addDays(dates[0], -LOGGED_DAYS);
      const logged = ((await db.entries.orderBy('date').uniqueKeys()) as string[]).filter(
        (d) => d >= since && d <= dates[0],
      );
      slots.push([LOGGED_SLOT, { v: 1, days: logged } satisfies SharedLogged, logged.length > 0]);

      for (const [slot, value, hasContent] of slots) {
        const h = hash(JSON.stringify(value));
        if (published[slot] === h || (!hasContent && !published[slot])) continue;
        await putSlot(proxy, id, slot, value);
        published[slot] = h;
        writePublished(id.feed, published);
      }
      // Days that have left the 14-day window are removed from the server.
      for (const slot of Object.keys(published)) {
        if (!isISODate(slot) || dates.includes(slot)) continue;
        await deleteSlot(proxy, id, slot);
        delete published[slot];
        writePublished(id.feed, published);
      }
    } catch {
      // We're offline or the server is down. The next change will try again.
    } finally {
      publishing = null;
      if (again) {
        again = false;
        void publishNow();
      }
    }
  })();
  return publishing;
}

export async function startSharing(name: string): Promise<ShareIdentity> {
  const settings = await getSettings();
  const id = settings.share ? { ...settings.share, name: name.trim() } : newIdentity(name);
  await saveSettings({ share: id });
  await publishNow();
  return id;
}

export async function stopSharing(): Promise<void> {
  const settings = await getSettings();
  const id = settings.share;
  const proxy = apiUrl();
  if (!id) return;
  if (proxy) await deleteFeed(proxy, id);
  await saveSettings({ share: undefined });
  try {
    localStorage.removeItem(PUBLISHED_KEY);
  } catch {}
}

// Following friends

const lastFetch = new Map<string, number>();
const FETCH_EVERY_MS = 60_000;
let refreshing: Promise<void> | null = null;

// Friends fetched within the last minute are skipped unless `force` is set.
export function refreshFriends(force = false): Promise<void> {
  if (isDemo()) return Promise.resolve(); // the demo's friends exist only on this device
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const settings = await getSettings();
      const proxy = apiUrl();
      const friends = settings.friends ?? [];
      if (!proxy || !friends.length) return;
      let changed = false;
      const next = await Promise.all(
        friends.map(async (friend) => {
          if (!force && Date.now() - (lastFetch.get(friend.feed) ?? 0) < FETCH_EVERY_MS) return friend;
          try {
            const slots = await fetchFeed(proxy, friend);
            lastFetch.set(friend.feed, Date.now());
            await db.transaction('rw', db.friendDays, async () => {
              await db.friendDays.where('feed').equals(friend.feed).delete();
              if (slots) await db.friendDays.bulkPut(slots);
            });
            const name =
              slots
                ?.map((s) => s.day?.name)
                .filter(Boolean)
                .pop() ?? friend.name;
            const gone = slots === null;
            if (name !== friend.name || gone !== !!friend.gone) {
              changed = true;
              return { ...friend, name, gone: gone || undefined };
            }
          } catch {}
          return friend;
        }),
      );
      if (changed) {
        // Friends may have been added or removed in the meantime, so only touch the ones we fetched.
        const now = (await getSettings()).friends ?? [];
        await saveSettings({ friends: now.map((f) => next.find((n) => n.feed === f.feed) ?? f) });
      }
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function previewFriend(
  code: Pick<Friend, 'feed' | 'key'>,
): Promise<{ name: string; slots: FriendSlot[] } | null> {
  const proxy = apiUrl();
  if (!proxy) throw new ShareError(t('friends.unavailable'));
  const slots = await fetchFeed(proxy, code);
  if (!slots) return null;
  // If there are slots but none of them decrypt, the key is wrong.
  const name =
    slots
      .map((s) => s.day?.name)
      .filter(Boolean)
      .pop() ?? '';
  return { name, slots };
}

export async function addFriend(
  code: Pick<Friend, 'feed' | 'key'>,
  name: string,
  slots: FriendSlot[] = [],
): Promise<void> {
  const settings = await getSettings();
  const friends = (settings.friends ?? []).filter((f) => f.feed !== code.feed);
  await saveSettings({ friends: [...friends, { feed: code.feed, key: code.key, name: name || t('friends.unnamed') }] });
  if (slots.length) await db.friendDays.bulkPut(slots);
  lastFetch.set(code.feed, Date.now());
}

export async function removeFriend(feed: string): Promise<void> {
  const settings = await getSettings();
  await saveSettings({ friends: (settings.friends ?? []).filter((f) => f.feed !== feed) });
  await db.friendDays.where('feed').equals(feed).delete();
  lastFetch.delete(feed);
  if (getPerson() === feed) setPerson(null);
}

// Small helpers for the views

export function loggedDates(slots: FriendSlot[]): Set<string> {
  return new Set(slots.flatMap((s) => (s.logged ? s.logged : s.day?.entries.length ? [s.date] : [])));
}

// The streak can end today or yesterday, so not having logged yet today doesn't break it.
export function sharedStreak(mine: Set<string>, theirs: Set<string>, today = todayISO()): number {
  const both = (d: string) => mine.has(d) && theirs.has(d);
  let day = both(today) ? today : addDays(today, -1);
  let n = 0;
  while (both(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function agoLabel(then: number, now = Date.now()): string {
  const min = Math.floor((now - then) / 60_000);
  if (min < 2) return t('friends.justNow');
  if (min < 60) return t('friends.minAgo', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t('friends.hoursAgo', { n: h });
  return t('friends.daysAgo', { n: Math.floor(h / 24) });
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1][0] : '')).toLocaleUpperCase();
}

// Keeping it going

export async function sendLink(id: ShareIdentity): Promise<boolean> {
  const url = friendLink(id);
  const text = t('friends.linkText', { name: id.name });
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Matlogg', text, url });
      return false;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
  }
  await navigator.clipboard?.writeText(`${text}: ${url}`).catch(() => undefined);
  return true;
}

let started = false;

export async function startFriendSync(): Promise<void> {
  if (started || isDemo()) return;
  started = true;
  const { liveQuery } = await import('dexie');
  let timer: ReturnType<typeof setTimeout> | undefined;
  liveQuery(async () => {
    const settings = await db.settings.get('app');
    if (!settings?.share) return false;
    // Reading the tables here is what makes liveQuery run this again when they change.
    const dates = sharedWindow();
    await db.entries
      .where('date')
      .between(dates[dates.length - 1], dates[0], true, true)
      .toArray();
    await db.foods.toArray();
    return true;
  }).subscribe({
    next: (sharing) => {
      clearTimeout(timer);
      if (sharing) timer = setTimeout(() => void publishNow(), 2000);
    },
    error: () => {},
  });

  const wake = () => {
    if (document.visibilityState !== 'visible') return;
    void publishNow();
    void refreshFriends();
  };
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', wake);
  wake();
}

// Whose day is on screen

// This lives outside the views so it survives changing day and switching between diary and week.
const PERSON_KEY = 'matlogg.person';
const personListeners = new Set<() => void>();
let person: string | null = (() => {
  try {
    return sessionStorage.getItem(PERSON_KEY);
  } catch {
    return null;
  }
})();

export function getPerson(): string | null {
  return person;
}

export function setPerson(feed: string | null) {
  if (feed === person) return;
  person = feed;
  try {
    if (feed) sessionStorage.setItem(PERSON_KEY, feed);
    else sessionStorage.removeItem(PERSON_KEY);
  } catch {}
  for (const l of personListeners) l();
}

export function subscribePerson(listener: () => void) {
  personListeners.add(listener);
  return () => void personListeners.delete(listener);
}

// Using what a friend shares

export async function addCopies(entries: Entry[], date: string, meal: MealId): Promise<number[]> {
  const now = Date.now();
  const groups = new Map<string, string>();
  const regroup = (g: string) => groups.get(g) ?? groups.set(g, `${g.split('@')[0]}@${now}-${groups.size}`).get(g)!;
  const copies = entries.map(({ id: _id, ...e }, i) => ({
    ...e,
    date,
    meal,
    createdAt: now + i,
    ...(e.group ? { group: regroup(e.group) } : {}),
  }));
  return (await db.entries.bulkAdd(copies, { allKeys: true })) as number[];
}

export function sharedMealLabel(meal: { id: MealId; label: string }): string {
  return meal.label || (isBuiltInMeal(meal.id) ? builtInMealLabel(meal.id) : meal.id);
}

// Picks the same meal if you have it, then one with the same name, and otherwise your last meal.
export function matchMeal(theirs: { id: MealId; label: string } | undefined, mine: Meal[]): MealId {
  if (theirs && mine.some((m) => m.id === theirs.id)) return theirs.id;
  const label = theirs ? sharedMealLabel(theirs).trim().toLocaleLowerCase() : undefined;
  const byName = label ? mine.find((m) => mealLabel(m.id, mine).trim().toLocaleLowerCase() === label) : undefined;
  return byName?.id ?? mine[mine.length - 1].id;
}

export interface FriendRecipe {
  food: Food;
  from: string;
}

export function friendRecipes(slots: FriendSlot[], friends: Friend[]): FriendRecipe[] {
  return slots
    .filter((s) => s.date === RECIPES_SLOT && s.recipes)
    .flatMap((s) => {
      const from = friends.find((f) => f.feed === s.feed)?.name;
      return from ? s.recipes!.map((r, i) => ({ from, food: { ...r, id: `friend:${s.feed}:${i}` } as Food })) : [];
    });
}

// A friend's recipe is copied into your foods the first time you use it. After that the copy is reused.
export async function adoptRecipe(recipe: Food): Promise<Food> {
  const same = (f: Food) =>
    f.source === 'recipe' &&
    f.name === recipe.name &&
    (f.ingredients?.length ?? 0) === (recipe.ingredients?.length ?? 0) &&
    Math.round(f.per100.kcal) === Math.round(recipe.per100.kcal);
  const existing = await db.foods.filter(same).first();
  if (existing) return existing;
  const { id: _id, ...rest } = recipe;
  return saveSharedFood(rest);
}
