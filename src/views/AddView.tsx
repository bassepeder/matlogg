import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';

import { Thumb } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/Layout';
import { useFriendRecipes } from '../components/People';
import { SearchResults } from '../components/SearchResults';
import { SwipeRow } from '../components/SwipeRow';
import { db, myFoods, recentFoods, type RecentFood } from '../lib/db';
import { amountLabel, entryTitle } from '../lib/entries';
import { focusOnMount } from '../lib/focus';
import { hasPicture } from '../lib/foodEmoji';
import { adoptRecipe } from '../lib/friends';
import { useMatvaretabellen, useMeals, useOnce, useSettings } from '../lib/hooks';
import { t } from '../lib/i18n';
import type { LookupResult } from '../lib/lookup';
import { entryNutrients, fmt, fmtKcal, sum } from '../lib/nutrition';
import { backToDiary, push, replace } from '../lib/router';
import { deleteSavedMeal, logSavedMeal } from '../lib/savedMeals';
import { buildIndex, genericSearch, searchFoods } from '../lib/search';
import { mealLabel, mealOptions, type Entry, type Food, type MealId } from '../lib/types';
import { usualNames } from '../lib/usual';

export function logPath(date: string, meal: MealId, foodId: string, preset?: { n: number; u: string }) {
  const q = preset ? `?${new URLSearchParams({ n: String(preset.n), u: preset.u })}` : '';
  return `/log/${date}/${meal}/${encodeURIComponent(foodId)}${q}`;
}

export function newFoodPath(params: Record<string, string | number | undefined>) {
  const clean = Object.entries(params).filter(([, v]) => v != null && v !== '') as [string, string][];
  return `/food/new?${new URLSearchParams(clean.map(([k, v]) => [k, String(v)]))}`;
}

// A native <select> is as wide as its longest option.
function MealSelect({ value, onChange }: { value: MealId; onChange: (m: MealId) => void }) {
  const meals = useMeals();
  return (
    <span className="meal-select">
      {mealLabel(value, meals)}
      <Icon name="next" size={16} />
      <select value={value} onChange={(e) => onChange(e.currentTarget.value as MealId)} aria-label={t('meal.label')}>
        {mealOptions(meals, value).map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
    </span>
  );
}

// An amount scaled from a recipe, like 66.7 g, is rounded.
export function recentAmount(e: Entry): Entry {
  if (!e.group) return e;
  if (e.unitLabel && e.quantity != null && e.quantity > 0) {
    const quantity = Math.max(0.5, Math.round(e.quantity * 2) / 2);
    if (Math.abs(quantity - e.quantity) <= e.quantity * 0.1) {
      return { ...e, quantity, grams: quantity * (e.unitGrams ?? e.grams / e.quantity) };
    }
  }
  return { ...e, unitLabel: undefined, quantity: undefined, grams: Math.max(5, Math.round(e.grams / 5) * 5) };
}

const EMPTY_FOODS: Food[] = [];
const EMPTY_RECENT: RecentFood[] = [];

export function AddView({ date, meal, initialQuery }: { date: string; meal: MealId; initialQuery: string }) {
  const { table, error: mvtError } = useMatvaretabellen();
  const mine = useLiveQuery(myFoods, [], EMPTY_FOODS);
  const recent = useLiveQuery(() => recentFoods(), [], EMPTY_RECENT);
  const [q, setQ] = useState(initialQuery);
  const once = useOnce();
  const words = q.trim().toLowerCase();
  const savedMeals = (useSettings().savedMeals ?? []).filter((m) => m.name.toLowerCase().includes(words));

  const mvtIndex = useMemo(() => (table ? buildIndex(table.foods) : []), [table]);
  const myIndex = useMemo(() => buildIndex(mine), [mine]);
  const usage = useMemo(() => new Map(recent.map((r) => [r.entry.foodId, r.count])), [recent]);
  const withImages = recent.some((r) => hasPicture(r.image, r.entry.name, r.entry.foodId));
  const results = useMemo(
    () =>
      q.trim()
        ? searchFoods([...myIndex, ...mvtIndex], q, {
            boost: (f) => (f.source === 'matvaretabellen' ? 0 : 15) + Math.min((usage.get(f.id) ?? 0) * 5, 30),
          })
        : [],
    [q, myIndex, mvtIndex, usage],
  );

  const generic = useMemo(() => (results.length ? null : genericSearch(mvtIndex, q)), [results, mvtIndex, q]);
  const friendsRecipes = useFriendRecipes();
  const sharedHits = useMemo(() => {
    if (!q.trim() || !friendsRecipes.length) return [];
    const hits = new Set(searchFoods(buildIndex(friendsRecipes.map((r) => r.food)), q, { limit: 5 }).map((f) => f.id));
    return friendsRecipes.filter((r) => hits.has(r.food.id));
  }, [friendsRecipes, q]);

  const here = (m: MealId, query: string) => `/add/${date}/${m}${query ? `?${new URLSearchParams({ q: query })}` : ''}`;

  function onQuery(value: string) {
    setQ(value);
    replace(here(meal, value));
  }

  async function pickStoreResult(r: LookupResult) {
    if (r.food) {
      const existing = await db.foods.get(r.food.id);
      if (!existing) await db.foods.put(r.food);
      else if (!existing.ingredientList && r.food.ingredientList) {
        await db.foods.update(existing.id, { ingredientList: r.food.ingredientList });
      }
      push(logPath(date, meal, r.food.id));
    } else {
      push(
        newFoodPath({
          date,
          meal,
          ean: r.partial?.ean,
          name: r.partial?.name,
          brand: r.partial?.brand,
          pkg: r.partial?.packageGrams,
          image: r.partial?.image,
          notice: 'nonutrition',
        }),
      );
    }
  }

  return (
    <>
      <TopBar
        title={
          <span className="add-title">
            {t('add.to')} <MealSelect value={meal} onChange={(m) => replace(here(m, q))} />
          </span>
        }
      />
      <main className="page">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder={t('add.search')}
            value={q}
            ref={initialQuery ? undefined : focusOnMount}
            enterKeyHint="search"
            autoComplete="off"
            onChange={(e) => onQuery(e.currentTarget.value)}
            // results already update while typing, Enter just closes the keyboard
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            aria-label={t('add.search')}
          />
        </div>

        <div className="quick-actions">
          <button onClick={() => push(`/scan/${date}/${meal}`)}>
            <Icon name="scan" /> {t('add.scan')}
          </button>
          <button onClick={() => push(newFoodPath({ date, meal, name: q.trim() || undefined }))}>
            <Icon name="edit" /> {t('add.create')}
          </button>
          <button onClick={() => push(`/recipes/${date}/${meal}`)}>
            <Icon name="recipe" /> {t('add.recipe')}
          </button>
          <button onClick={() => push(`/quick/${date}/${meal}`)}>
            <Icon name="bolt" /> {t('add.quick')}
          </button>
        </div>

        {mvtError && <p className="notice error">{mvtError}</p>}

        {savedMeals.length > 0 && (
          <section>
            <h3 className="section-title">{t('saved.title')}</h3>
            <ul className="list card">
              {savedMeals.map((m) => (
                <SwipeRow
                  key={m.id}
                  deleteLabel={t('diary.delete')}
                  onDelete={() => confirm(t('food.confirmDelete', { name: m.name })) && deleteSavedMeal(m.id)}
                >
                  <button
                    className="row"
                    onClick={() => once(() => logSavedMeal(m, date, meal).then(() => backToDiary(date)))}
                  >
                    <span className="row-main">
                      <span className="row-title">{m.name}</span>
                      <span className="row-sub">{usualNames(m.entries, 3)}</span>
                    </span>
                    <span className="row-value">
                      {fmtKcal(sum(m.entries.map(entryNutrients)).kcal)}
                      <small> kcal</small>
                    </span>
                  </button>
                </SwipeRow>
              ))}
            </ul>
          </section>
        )}

        {!q.trim() &&
          (recent.length ? (
            <section>
              <h3 className="section-title">{t('add.recent')}</h3>
              <ul className="list card">
                {recent.slice(0, 30).map(({ entry: logged, image }) => {
                  const entry = recentAmount(logged);
                  return (
                    <li key={entry.foodId}>
                      <button
                        className="row"
                        onClick={() =>
                          push(
                            logPath(date, meal, entry.foodId, {
                              n: entry.unitLabel && entry.quantity != null ? entry.quantity : entry.grams,
                              u: entry.unitLabel && entry.quantity != null ? entry.unitLabel : 'g',
                            }),
                          )
                        }
                      >
                        {withImages && <Thumb src={image} name={logged.name} id={logged.foodId} />}
                        <span className="row-main">
                          <span className="row-title">{entryTitle(entry)}</span>
                          <span className="row-sub">
                            {entry.brand ? `${entry.brand} · ` : ''}
                            {amountLabel(entry)}
                          </span>
                        </span>
                        <span className="row-value">
                          {fmt((entry.per100.kcal * entry.grams) / 100)}
                          <small> kcal</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <p className="empty">{table ? t('add.emptyCount', { count: fmt(table.foods.length) }) : t('add.empty')}</p>
          ))}

        {q.trim() && (
          <SearchResults
            q={q}
            results={results}
            tableLoaded={!!table}
            generic={generic}
            shared={{
              recipes: sharedHits,
              onPick: async (recipe) => push(logPath(date, meal, (await adoptRecipe(recipe)).id)),
            }}
            onPickFood={(food) => push(logPath(date, meal, food.id))}
            onPickStore={pickStoreResult}
            allowPartial
          />
        )}
      </main>
    </>
  );
}
