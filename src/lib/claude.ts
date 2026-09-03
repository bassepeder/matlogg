import { addDays, todayISO } from './dates';
import { db, getSettings, saveSettings } from './db';
import { isDemo } from './demo';
import { randomBytes, toBase64Url } from './friends';
import { t } from './i18n';
import { API, apiUrl, lookupBarcode } from './lookup';
import { buildRecipeFood } from './recipe';
import { cleanImage, cleanIngredient } from './share';
import type { Entry, Food, Ingredient } from './types';

// The worker keeps a copy of the recipes for Claude and an inbox of recipes Claude saved.

export const connectorUrl = (token: string) => `${API.url}/mcp/${token}`;

async function inbox(token: string, method: string, path = '', body?: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl()}/inbox/${token}${path}`, { method, body, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error(t('claude.unreachable'));
  }
  if (!res.ok) throw new Error(t('claude.failed'));
  return res;
}

export async function connectClaude(): Promise<void> {
  const token = toBase64Url(randomBytes(32));
  await inbox(token, 'PUT');
  await saveSettings({ claude: { token } });
}

export async function disconnectClaude(): Promise<void> {
  const token = (await getSettings()).claude?.token;
  if (!token) return;
  await inbox(token, 'DELETE');
  await saveSettings({ claude: undefined });
}

// Ingredients have the shape save_recipe takes.
export function recipeForClaude(recipe: Food) {
  return {
    id: recipe.id,
    name: recipe.name,
    servings: recipe.servings ?? 1,
    ingredients: (recipe.ingredients ?? []).map((i) => ({
      id: i.foodId || undefined,
      name: i.name,
      brand: i.brand,
      image: cleanImage(i.image),
      grams: i.grams,
      per100: i.per100,
    })),
  };
}

export async function shareFoods(on: boolean): Promise<void> {
  const claude = (await getSettings()).claude;
  if (!claude) return;
  if (!on) {
    await inbox(claude.token, 'PUT', '/foods', '{"foods":null}');
    sent.delete('foods');
  }
  await saveSettings({ claude: { token: claude.token, foods: on || undefined } });
}

const FOODS_DAYS = 90;
const FOODS_MAX = 300;

// Newest first, each food once, no dates or amounts.
export function foodsForClaude(entries: Entry[], images: Map<string, string | undefined>) {
  const seen = new Set<string>();
  const foods = [];
  for (const e of [...entries].sort((a, b) => b.createdAt - a.createdAt)) {
    const key = e.foodId || `${e.name}|${e.brand}`;
    if (e.source === 'quick' || seen.has(key)) continue;
    seen.add(key);
    foods.push({
      id: e.foodId || undefined,
      name: e.name,
      brand: e.brand,
      image: cleanImage(images.get(e.foodId)),
      per100: e.per100,
    });
    if (foods.length === FOODS_MAX) break;
  }
  return foods;
}

const sent = new Map<string, string>();

async function send(token: string, what: 'recipes' | 'foods', list: unknown[]): Promise<void> {
  const body = JSON.stringify({ [what]: list });
  if (sent.get(what) === token + body) return;
  await inbox(token, 'PUT', `/${what}`, body);
  sent.set(what, token + body);
}

type Saved = Pick<Food, 'id' | 'name'> & { servings: number; ingredients: Ingredient[] };

const PRODUCT_ID = /^ean:\d{8,14}$/;

export function readSaved(data: string): Saved | null {
  try {
    const r = JSON.parse(data) as Saved;
    // cleanIngredient would drop the product ids.
    const ingredients = r.ingredients
      .map((raw) => {
        const i = cleanIngredient(raw);
        return i && PRODUCT_ID.test(raw.foodId) ? { ...i, foodId: raw.foodId } : i;
      })
      .filter((i): i is Ingredient => i !== null);
    if (!r.id.startsWith('recipe:') || !ingredients.length) return null;
    return { id: r.id, name: r.name, servings: r.servings, ingredients };
  } catch {
    return null;
  }
}

// Products Claude picked aren't on the phone yet.
async function saveProducts(ingredients: Ingredient[]): Promise<void> {
  for (const i of ingredients) {
    if (!PRODUCT_ID.test(i.foodId) || (await db.foods.get(i.foodId))) continue;
    const food = await lookupBarcode(i.foodId.slice(4), apiUrl()).then(
      (r) => r.food,
      () => undefined,
    );
    if (food?.id === i.foodId) await db.foods.put(food);
  }
}

async function collectFromClaude(): Promise<void> {
  const token = (await getSettings()).claude?.token;
  if (!token || !apiUrl()) return;
  const { items } = (await (await inbox(token, 'GET')).json()) as { items: { id: string; data: string }[] };
  for (const item of items) {
    const saved = readSaved(item.data);
    if (saved) {
      // Claude doesn't know about the photo or the cooked weight.
      const old = await db.foods.get(saved.id);
      const recipe = buildRecipeFood({ ...saved, cookedGrams: old?.cookedGrams });
      await db.foods.put(old?.image ? { ...recipe, image: old.image } : recipe);
    }
    await inbox(token, 'DELETE', `/${item.id}`);
    if (saved) await saveProducts(saved.ingredients);
  }
}

export async function startClaudeSync(): Promise<void> {
  if (isDemo() || !apiUrl()) return;
  const { liveQuery } = await import('dexie');
  let timer: ReturnType<typeof setTimeout> | undefined;
  liveQuery(async () => {
    const claude = (await db.settings.get('app'))?.claude;
    if (!claude) return null;
    const recipes = (await db.foods.filter((f) => f.source === 'recipe').toArray()).map(recipeForClaude);
    if (!claude.foods) return { token: claude.token, recipes, foods: null };
    const entries = await db.entries.where('date').aboveOrEqual(addDays(todayISO(), -FOODS_DAYS)).toArray();
    const saved = await db.foods.bulkGet([...new Set(entries.map((e) => e.foodId))]);
    const images = new Map(saved.map((f) => [f?.id ?? '', f?.image]));
    return { token: claude.token, recipes, foods: foodsForClaude(entries, images) };
  }).subscribe({
    next: (now) => {
      clearTimeout(timer);
      if (!now) return;
      timer = setTimeout(() => {
        void send(now.token, 'recipes', now.recipes).catch(() => {});
        if (now.foods) void send(now.token, 'foods', now.foods).catch(() => {});
      }, 2000);
    },
    error: () => {},
  });

  const wake = () => {
    if (document.visibilityState === 'visible') void collectFromClaude().catch(() => {});
  };
  document.addEventListener('visibilitychange', wake);
  wake();
}
