import type { BodyEntry } from './body';
import { addDays, fromISODate, todayISO } from './dates';
import { db } from './db';
import { buildSharedDay, LOGGED_SLOT, RECIPES_SLOT, SHARED_DAYS, type FriendSlot } from './friends';
import { API } from './lookup';
import { resolveGoals } from './nutrition';
import { buildRecipeFood, recipeEntries } from './recipe';
import {
  DEFAULT_MEALS,
  type Entry,
  type Food,
  type Friend,
  type Goals,
  type Ingredient,
  type Nutrients,
  type Settings,
  type ShoppingItem,
} from './types';

// The same seed gives the same diary.

export const DEMO_DAYS = 183;

// A week away in the middle, where little is logged, more is eaten and nothing is weighed.
const HOLIDAY = { from: 100, to: 94 };
const onHoliday = (ago: number) => ago <= HOLIDAY.from && ago >= HOLIDAY.to;

// (share of the period, kg) pairs
const WEIGHT: [number, number][] = [
  [0, 92],
  [0.33, 88.6],
  [0.43, 87.9],
  [0.5, 88.3],
  [0.56, 87.8],
  [1, 84.7],
];

function weightAt(share: number): number {
  const i = Math.max(
    1,
    WEIGHT.findIndex(([t]) => t >= share),
  );
  const [t0, k0] = WEIGHT[i - 1];
  const [t1, k1] = WEIGHT[i];
  return k0 + ((k1 - k0) * (share - t0)) / (t1 - t0);
}

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

interface Item {
  id: string;
  source?: 'vetduat' | 'kassalapp';
  name: string;
  brand?: string;
  ean?: string;
  image?: string;
  ingredientList?: string;
  per100: Nutrients;
  grams: number;
  unit?: { label: string; grams: number };
}

const n = (
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  sugar: number,
  satFat: number,
  fiber: number,
  salt: number,
): Nutrients => ({ kcal, protein, carbs, fat, sugar, satFat, fiber, salt });
const item = (key: string, name: string, per100: Nutrients, grams: number, extra: Partial<Item> = {}): Item => ({
  id: `custom:demo-${key}`,
  name,
  per100,
  grams,
  ...extra,
});

const vetduat = (ean: string, gln: string, name: string, per100: Nutrients, grams: number, extra: Partial<Item>) => ({
  ...item(ean, name, per100, grams, extra),
  id: `ean:${ean}`,
  source: 'vetduat' as const,
  ean,
  image: `${API.url}/api/images/medium/${ean}/${gln}`,
});
const kassalapp = (ean: string, name: string, per100: Nutrients, grams: number, extra: Partial<Item>) => ({
  ...item(ean, name, per100, grams, extra),
  id: `ean:${ean}`,
  source: 'kassalapp' as const,
  ean,
  image: `https://bilder.ngdata.no/${ean}/kmh/large.jpg`,
});

const F = {
  oats: vetduat(
    '7020655841165',
    '7080000757466',
    'Havregryn Lettkokte, 1.2kg',
    n(369, 14.1, 57.2, 6.7, 1, 1, 12, 0),
    60,
    {
      brand: 'Urkraft',
      ingredientList: 'HAVREGRYN',
    },
  ),
  milk: kassalapp('7038010001642', 'Lettmelk 1,0% 1l Tine', n(41, 3.5, 4.5, 1, 4.5, 0.6, 0, 0.1), 200, {
    brand: 'Tine',
    unit: { label: 'glass', grams: 200 },
    ingredientList: 'Lettmelk',
  }),
  banana: item('banana', 'Banan', n(92, 1.1, 21, 0.3, 16, 0.1, 1.7, 0), 120, { unit: { label: 'stk', grams: 120 } }),
  shake: kassalapp(
    '7038010072376',
    'Yt Proteinshake Sjokolade 300ml Tine',
    n(58, 6.7, 5.7, 0.9, 4.6, 0.6, 0, 0.29),
    300,
    {
      brand: 'Tine',
      unit: { label: 'flaske', grams: 300 },
      ingredientList:
        'Lettmelk, melkeproteiner, 1% kakao, modifisert stivelse, surhetsregulerende middel (natriumsitrater), aromaer, stabilisator (gellan-gummi), salt, søtstoff (acesulfam k, aspartam) inneholder en kilde til fenylalanin',
    },
  ),
  egg: kassalapp('7035620047633', 'Egg Frittgående 12stk S/M First Price', n(149, 13, 0.3, 10.6, 0.3, 3, 0, 0.4), 110, {
    brand: 'First price',
    unit: { label: 'stk', grams: 55 },
    ingredientList: 'Egg.',
  }),
  bread: item('bread', 'Grovbrød', n(245, 9.5, 41, 3.2, 2.5, 0.5, 7, 1), 80, { unit: { label: 'skive', grams: 40 } }),
  cheese: vetduat(
    '7038010014604',
    '7080000366668',
    'Norvegia Original 500g Tine',
    n(344, 27, 0, 26, 0, 16, 0, 1.2),
    30,
    {
      brand: 'TINE',
      ingredientList: 'pasteurisert melk, syrekultur, salt, mikrobiell løpe',
    },
  ),
  ham: item('ham', 'Kokt skinke', n(105, 19, 1.5, 2.5, 1, 0.9, 0, 2), 30),
  yoghurt: item('yoghurt', 'Yoghurt naturell', n(63, 3.7, 4.7, 3.4, 4.7, 2.2, 0, 0.1), 200),
  muesli: item('muesli', 'Müsli', n(380, 10, 62, 9, 15, 2, 8, 0.1), 50),
  chicken: kassalapp('7035620067983', 'Kyllingfilet 1,5kg First Price', n(111, 23, 0, 2.1, 0, 0.5, 0, 0.1), 180, {
    brand: 'First price',
    ingredientList: 'Kyllingfilet (opprinnelse: norge).',
  }),
  rice: item('rice', 'Ris, kokt', n(130, 2.7, 28, 0.3, 0.1, 0.1, 0.4, 0), 200),
  broccoli: item('broccoli', 'Brokkoli', n(34, 3, 4, 0.4, 1.7, 0.1, 2.6, 0), 150),
  salmon: item('salmon', 'Laks, ovnsbakt', n(206, 22, 0, 13, 0, 2.5, 0, 0.1), 150),
  potato: item('potato', 'Poteter, kokte', n(79, 1.8, 17, 0.1, 0.7, 0, 1.6, 0), 250),
  mince: item('mince', 'Kjøttdeig av storfe', n(190, 19, 0, 13, 0, 5.5, 0, 0.2), 125),
  pasta: item('pasta', 'Pasta, kokt', n(150, 5.5, 30, 0.9, 0.6, 0.2, 1.8, 0), 220),
  sauce: item('sauce', 'Tomatsaus', n(55, 1.5, 9, 1.2, 6, 0.2, 1.5, 0.8), 120),
  pizza: vetduat(
    '7039010600644',
    '7080000083435',
    'Grandiosa Original Porsjon 375g',
    n(209, 11, 25, 7, 1.7, 3.6, 0, 0.9),
    375,
    {
      unit: { label: 'stk', grams: 375 },
      ingredientList:
        'hvetemel, vann, Jarlsbergost 18 %, pizzakjøtt (storfekjøtt, vann, soyaprotein, hvetestivelse, potetmel, salt, krydder, krydderekstrakt, konserveringsmiddel (natriumnitritt)), tomatpuré, paprika, krydder, rapsolje, gjær, sukker, salt, melbehandlingsmiddel (askorbinsyre).',
    },
  ),
  wrap: item('wrap', 'Tortillalefse', n(300, 8, 50, 7, 2.5, 3, 3, 1.3), 80, { unit: { label: 'stk', grams: 40 } }),
  sourcream: item('sourcream', 'Lettrømme', n(190, 3, 3.5, 18, 3.5, 11, 0, 0.1), 40),
  apple: item('apple', 'Eple', n(52, 0.3, 12, 0.2, 10, 0, 2.4, 0), 150, { unit: { label: 'stk', grams: 150 } }),
  nuts: item('nuts', 'Nøtteblanding', n(610, 20, 12, 53, 5, 7, 7, 0), 30),
  cottage: vetduat(
    '7038010054471',
    '7080000366668',
    'Tine Cottage Cheese Original 400g',
    n(96, 13, 1.5, 4.3, 1.5, 2.6, 0, 0.4),
    150,
    {
      brand: 'TINE',
      ingredientList:
        'skummet melk, fløte, melkesyrekultur, salt, konserveringsmiddel (kaliumsorbat), løpe (mikrobiell)',
    },
  ),
  chocolate: vetduat(
    '7622202257346',
    '7080000085941',
    'Freia Melkesjokolade 100g',
    n(550, 8.1, 55, 33, 54, 19, 2.2, 0.2),
    40,
    {
      brand: 'FREIA',
      ingredientList: 'Sukker, tørrmelk, kakaosmør, kakaomasse, emulgator (soyalecitin), aroma',
    },
  ),
  salad: item('salad', 'Blandet salat', n(20, 1.3, 2.5, 0.3, 2, 0, 1.5, 0), 100),
};

const images = new Map(Object.values(F).flatMap((i) => (i.image ? [[i.id, i.image] as const] : [])));

const ing = (i: Item, grams: number): Ingredient => ({
  foodId: i.id,
  name: i.name,
  brand: i.brand,
  source: i.source ?? 'custom',
  grams,
  per100: i.per100,
  image: i.image,
});

function recipes(): Food[] {
  return [
    buildRecipeFood({
      id: 'recipe:demo-taco',
      name: 'Taco',
      servings: 4,
      ingredients: [ing(F.mince, 500), ing(F.wrap, 320), ing(F.sourcream, 150), ing(F.salad, 200), ing(F.cheese, 100)],
    }),
    buildRecipeFood({
      id: 'recipe:demo-bolognese',
      name: 'Spagetti bolognese',
      servings: 4,
      cookedGrams: 1500,
      ingredients: [ing(F.mince, 400), ing(F.pasta, 800), ing(F.sauce, 400)],
    }),
  ].map((r) => ({ ...r, updatedAt: 0 }));
}

function shoppingList(): ShoppingItem[] {
  const product = ({ id, name, brand, ean, image }: Item) => ({ id, foodId: id, name, brand, ean, image });
  return [
    { ...product(F.milk), amount: '2 stk' },
    product(F.oats),
    { id: 'demo-carrots', name: 'Gulrøtter', amount: '1 kg' },
    { id: 'demo-paper', name: 'Dopapir' },
    { ...product(F.cheese), done: true },
  ];
}

function diary(today: string, days: number, seed: number, appetite: number): Entry[] {
  const rnd = random(seed);
  const [taco, bolognese] = recipes();
  const out: Entry[] = [];
  const startMs = fromISODate(addDays(today, -days)).getTime();

  for (let ago = days - 1; ago >= 0; ago--) {
    const date = addDays(today, -ago);
    const dow = fromISODate(date).getDay();
    const weekend = dow === 0 || dow === 6;
    // Skip a day now and then and most of the holiday, but never in the last two weeks.
    const away = days > 120 && onHoliday(ago);
    if (ago > 14 && rnd() < (away ? 0.7 : 0.09)) continue;
    let at = startMs + (days - ago) * 86_400_000;
    const amount = (i: Item) => {
      if (i.unit) return i.grams;
      return Math.max(5, Math.round((i.grams * appetite * (away ? 1.25 : 1) * (0.85 + rnd() * 0.3)) / 5) * 5);
    };
    const add = (meal: string, items: Item[]) => {
      for (const i of items) {
        const grams = amount(i);
        out.push({
          date,
          meal,
          foodId: i.id,
          name: i.name,
          brand: i.brand,
          source: i.source ?? 'custom',
          grams,
          ...(i.unit ? { quantity: grams / i.unit.grams, unitLabel: i.unit.label, unitGrams: i.unit.grams } : {}),
          per100: i.per100,
          createdAt: at++,
        });
      }
    };

    // "det vanlige" needs mostly the same breakfast.
    const b = rnd();
    add(
      'breakfast',
      b < 0.62 ? [F.oats, F.milk, F.banana] : b < 0.86 ? [F.bread, F.cheese, F.ham, F.egg] : [F.yoghurt, F.muesli],
    );
    // Today isn't over yet.
    if (ago === 0) {
      add('lunch', [F.chicken, F.rice, F.broccoli]);
      continue;
    }

    const l = rnd();
    add(
      'lunch',
      l < 0.4 ? [F.bread, F.cheese, F.ham] : l < 0.75 ? [F.chicken, F.rice, F.broccoli] : [F.cottage, F.apple, F.bread],
    );

    const d = rnd();
    if (weekend && d < 0.3) add('dinner', [F.pizza]);
    else if (d < 0.22)
      out.push(
        ...recipeEntries(taco, (taco.portions![0].grams * (weekend ? 1.5 : 1)) | 0, {
          date,
          meal: 'dinner',
          createdAt: (at += 10),
        }),
      );
    else if (d < 0.4)
      out.push(
        ...recipeEntries(bolognese, bolognese.portions![0].grams, { date, meal: 'dinner', createdAt: (at += 10) }),
      );
    else if (d < 0.7) add('dinner', [F.salmon, F.potato, F.broccoli]);
    else add('dinner', [F.chicken, F.rice, F.salad]);
    at += 10;

    const s = rnd();
    if (s < 0.55) add('snacks', [F.shake]);
    if (s > 0.35) add('snacks', [rnd() < 0.5 ? F.apple : F.nuts]);
    if (weekend ? rnd() < 0.7 : rnd() < 0.15) add('snacks', [F.chocolate]);
  }
  return out;
}

function weighIns(today: string, days: number): BodyEntry[] {
  const rnd = random(77);
  const out: BodyEntry[] = [];
  const first = weightAt(0);
  const lost = (kg: number) => (first - kg) / (first - weightAt(1));
  for (let ago = days - 1; ago >= 0; ago--) {
    const back = ago === HOLIDAY.to - 1; // the first morning home
    if (onHoliday(ago) || (ago > 0 && !back && rnd() < 0.35)) continue;
    const kg = weightAt((days - 1 - ago) / (days - 1));
    const e: BodyEntry = {
      date: addDays(today, -ago),
      weight: Math.round((kg + (rnd() - 0.5) * 0.9) * 10) / 10,
      updatedAt: 1,
    };
    if (ago % 7 === 3) {
      e.waist = Math.round((101.5 - 8 * lost(kg)) * 2) / 2;
      e.hips = Math.round((106 - 4 * lost(kg)) * 2) / 2;
      e.fat = Math.round((26 - 4.2 * lost(kg)) * 10) / 10;
    }
    if (back) e.note = 'Tilbake fra ferie';
    out.push(e);
  }
  return out;
}

function friend(
  today: string,
  feed: string,
  name: string,
  goals: Goals,
  seed: number,
  appetite: number,
  minutesAgo: number,
  shared: Food[],
): { friend: Friend; slots: FriendSlot[] } {
  const entries = diary(today, SHARED_DAYS, seed, appetite);
  const now = Date.now();
  const slots: FriendSlot[] = [];
  for (let ago = 0; ago < SHARED_DAYS; ago++) {
    const date = addDays(today, -ago);
    const list = entries.filter((e) => e.date === date);
    if (list.length)
      slots.push({
        feed,
        date,
        updated: now - (minutesAgo + ago * 24 * 60) * 60_000,
        day: buildSharedDay(name, goals, DEFAULT_MEALS, list, images),
      });
  }
  slots.push({
    feed,
    date: RECIPES_SLOT,
    updated: now - minutesAgo * 60_000,
    recipes: shared.map(({ id: _id, ...rest }) => rest),
  });
  // Friends have logged every day.
  slots.push({
    feed,
    date: LOGGED_SLOT,
    updated: now - minutesAgo * 60_000,
    logged: Array.from({ length: DEMO_DAYS }, (_, i) => addDays(today, -i)).reverse(),
  });
  return { friend: { feed, key: 'demo', name }, slots };
}

export interface DemoData {
  settings: Settings;
  foods: Food[];
  entries: Entry[];
  body: BodyEntry[];
  friendSlots: FriendSlot[];
}

export function buildDemo(today = todayISO()): DemoData {
  const goals: Goals = { kcal: 2100, protein: 140, carbs: 0, fat: 70, carbsAuto: true, fiber: 30, sugar: 60 };
  const foods: Food[] = [
    ...Object.values(F).map((i) => ({
      id: i.id,
      source: i.source ?? ('custom' as const),
      name: i.name,
      brand: i.brand,
      ean: i.ean,
      image: i.image,
      ingredientList: i.ingredientList,
      per100: i.per100,
      portions: i.unit ? [{ label: i.unit.label, grams: i.unit.grams }] : undefined,
      updatedAt: 0,
    })),
    ...recipes(),
  ];
  const curry = buildRecipeFood({
    id: 'recipe:demo-curry',
    name: 'Kyllingcurry',
    servings: 4,
    ingredients: [ing(F.chicken, 600), ing(F.rice, 800), ing(F.broccoli, 300), ing(F.sourcream, 150)],
  });
  const bowl = buildRecipeFood({
    id: 'recipe:demo-bowl',
    name: 'Laksebowl',
    servings: 2,
    ingredients: [ing(F.salmon, 300), ing(F.rice, 400), ing(F.salad, 150)],
  });
  const kari = friend(
    today,
    'd'.repeat(31) + '1',
    'Kari',
    { kcal: 1800, protein: 110, carbs: 190, fat: 60 },
    31,
    1.1,
    12,
    [curry],
  );
  const jonas = friend(
    today,
    'd'.repeat(31) + '2',
    'Jonas',
    { kcal: 2700, protein: 170, carbs: 300, fat: 85 },
    57,
    1.7,
    95,
    [bowl],
  );
  return {
    settings: {
      id: 'app',
      goals: resolveGoals(goals),
      body: { goalWeight: 80, goalStart: 91.8, height: 180 },
      friends: [kari.friend, jonas.friend],
      shopping: shoppingList(),
    },
    foods,
    entries: diary(today, DEMO_DAYS, 20261, 1.3),
    body: weighIns(today, DEMO_DAYS),
    friendSlots: [...kari.slots, ...jonas.slots],
  };
}

export async function seedDemo(): Promise<void> {
  if (await db.entries.count()) return;
  const demo = buildDemo();
  await db.transaction('rw', [db.settings, db.foods, db.entries, db.body, db.friendDays], async () => {
    await db.settings.put({ ...demo.settings, goals: { ...demo.settings.goals, carbsAuto: true } });
    await db.foods.bulkPut(demo.foods);
    await db.entries.bulkAdd(demo.entries);
    await db.body.bulkPut(demo.body);
    await db.friendDays.bulkPut(demo.friendSlots);
  });
}
