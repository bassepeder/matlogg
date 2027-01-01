import { getLang, t } from './i18n';

export type MealId = string;

// Built-in meals have no name until renamed.
export interface Meal {
  id: MealId;
  name?: string;
}

const BUILT_IN = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
type BuiltInMeal = (typeof BUILT_IN)[number];

export const DEFAULT_MEALS: Meal[] = BUILT_IN.map((id) => ({ id }));

export function mealsOf(settings: Settings): Meal[] {
  return settings.meals?.length ? settings.meals : DEFAULT_MEALS;
}

export function isBuiltInMeal(id: MealId): id is BuiltInMeal {
  return (BUILT_IN as readonly string[]).includes(id);
}

export function builtInMealLabel(id: BuiltInMeal): string {
  return t(`meal.${id}`);
}

export function mealLabel(id: MealId, meals: Meal[]): string {
  const name = meals.find((m) => m.id === id)?.name?.trim();
  if (name) return name;
  return isBuiltInMeal(id) ? builtInMealLabel(id) : t('meal.removed');
}

// Built-in names are lowercased mid-sentence in Norwegian.
export function mealInSentence(id: MealId, meals: Meal[]): string {
  const label = mealLabel(id, meals);
  const custom = !!meals.find((m) => m.id === id)?.name?.trim() || !isBuiltInMeal(id);
  return getLang() === 'nb' && !custom ? label.toLocaleLowerCase('nb') : label;
}

export function mealOptions(meals: Meal[], current?: MealId): { id: MealId; label: string }[] {
  const list = current && !meals.some((m) => m.id === current) ? [...meals, { id: current }] : meals;
  return list.map((m) => ({ id: m.id, label: mealLabel(m.id, meals) }));
}

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar?: number;
  fiber?: number;
  satFat?: number;
  salt?: number;
}

export type FoodSource = 'matvaretabellen' | 'openfoodfacts' | 'vetduat' | 'kassalapp' | 'custom' | 'recipe';

export function sourceLabel(source: FoodSource | 'quick'): string {
  return t(`source.${source}`);
}

export interface Portion {
  label: string;
  grams: number;
}

export interface Ingredient {
  foodId: string;
  name: string;
  brand?: string;
  source?: FoodSource;
  grams: number;
  quantity?: number;
  unitLabel?: string;
  unitGrams?: number;
  per100: Nutrients;
  // Copied from the food the ingredient was added from.
  image?: string;
}

export interface Food {
  id: string;
  source: FoodSource;
  name: string;
  altName?: string;
  brand?: string;
  ean?: string;
  per100: Nutrients;
  portions?: Portion[];
  packageGrams?: number;
  image?: string;
  // The original product picture, kept when `image` was replaced or removed.
  productImage?: string;
  keywords?: string;
  updatedAt?: number;
  // recipes only, products have `ingredientList`
  ingredients?: Ingredient[];
  ingredientList?: string;
  servings?: number;
  cookedGrams?: number;
  scanned?: boolean;
  edited?: boolean;
}

export interface Entry {
  id?: number;
  date: string;
  meal: MealId;
  foodId: string;
  name: string;
  brand?: string;
  source: FoodSource | 'quick';
  grams: number;
  quantity?: number;
  unitLabel?: string;
  unitGrams?: number;
  per100: Nutrients;
  createdAt: number;
  // `group` ties the lines of one logging together.
  group?: string;
  recipeId?: string;
  recipeName?: string;
}

export interface Goals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  carbsAuto?: boolean;
  // Fiber is a minimum, the other three are maximums.
  sugar?: number;
  satFat?: number;
  fiber?: number;
  salt?: number;
  training?: { days: number[]; diff: number };
}

export interface BodySettings {
  goalWeight?: number;
  // The trend weight when the goal was set.
  goalStart?: number;
  height?: number;
  // the year
  born?: number;
  sex?: 'female' | 'male';
  activity?: Activity;
}

export type Activity = 'low' | 'some' | 'high';

export interface ShareIdentity {
  feed: string;
  key: string;
  writeKey: string;
  name: string;
}

export interface Friend {
  feed: string;
  key: string;
  name: string;
  gone?: boolean;
}

// Where the food search looks. `off` is Open Food Facts.
export type SourceId = 'mvt' | 'vetduat' | 'kassal' | 'off';

// A meal to log again in one go.
export interface SavedMeal {
  id: string;
  name: string;
  entries: Omit<Entry, 'id' | 'date' | 'meal' | 'createdAt'>[];
}

export interface StorePrice {
  store: string;
  price: number;
}

export interface ShoppingItem {
  id: string;
  name: string;
  brand?: string;
  foodId?: string;
  ean?: string;
  image?: string;
  // as written, like "2 pk" or "400 g"
  amount?: string;
  done?: boolean;
  // Kept so they show in a shop without coverage.
  prices?: { date: string; stores: StorePrice[] };
}

export interface Settings {
  id: 'app';
  goals: Goals;
  // Oldest first, each applied up to and including `until`.
  pastGoals?: { until: string; goals: Goals }[];
  flippedDays?: string[];
  body?: BodySettings;
  share?: ShareIdentity;
  // kept after sharing stops
  shareName?: string;
  claude?: { token: string; foods?: boolean };
  garmin?: {
    key: string;
    synced?: string;
    // The days already taken from Garmin.
    weighed?: string[];
    trained?: string[];
    // The first day the calorie goal follows energy use.
    energyFrom?: string;
    // Active kcal at the last sync, with `usual` averaged over `days` days.
    burn?: { date: string; kcal: number; usual: number; days: number };
    rejected?: boolean;
  };
  // kcal burned over or under the usual, by date
  energyDiffs?: Record<string, number>;
  friends?: Friend[];
  shopping?: ShoppingItem[];
  shoppingTab?: boolean;
  savedMeals?: SavedMeal[];
  diaryImages?: boolean;
  searchProcessing?: boolean;
  // In the chosen order. Missing until it's changed.
  sources?: { id: SourceId; hidden?: boolean }[];
  // Show nutrients that have a goal without opening the rest of the summary.
  pinGoals?: boolean;
  // `saved` is set once the user confirms the recovery code is stored somewhere else.
  backup?: { code: string; created: number; saved?: boolean };
  meals?: Meal[];
}
