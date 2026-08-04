import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';

import { Thumb } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/Layout';
import { useFriendRecipes } from '../components/People';
import { db, recipeUsage } from '../lib/db';
import { adoptRecipe } from '../lib/friends';
import { useMeals } from '../lib/hooks';
import { t } from '../lib/i18n';
import { fmtKcal } from '../lib/nutrition';
import { push } from '../lib/router';
import { buildIndex, searchFoods } from '../lib/search';
import { mealInSentence, type Food, type MealId } from '../lib/types';
import { logPath } from './AddView';

export function RecipesView({ date, meal }: { date: string; meal: MealId }) {
  const meals = useMeals();
  const recipes = useLiveQuery(() => db.foods.filter((f) => f.source === 'recipe').toArray(), []);
  const usage = useLiveQuery(() => recipeUsage(), []);
  const [q, setQ] = useState('');
  const index = useMemo(() => buildIndex(recipes ?? []), [recipes]);
  const shown = useMemo(() => {
    if (q.trim()) return searchFoods(index, q, { limit: 200 });
    const used = (r: Food) => usage?.get(r.id) ?? 0;
    return [...(recipes ?? [])].sort((a, b) => used(b) - used(a) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }, [recipes, usage, index, q]);
  const newRecipe = () => push(`/recipe/new?${new URLSearchParams({ date, meal })}`);

  const shared = useFriendRecipes();
  const sharedShown = useMemo(() => {
    const hits = q.trim()
      ? new Set(searchFoods(buildIndex(shared.map((r) => r.food)), q, { limit: 200 }).map((f) => f.id))
      : null;
    const byFriend = new Map<string, Food[]>();
    for (const r of shared)
      if (!hits || hits.has(r.food.id)) byFriend.set(r.from, [...(byFriend.get(r.from) ?? []), r.food]);
    return [...byFriend];
  }, [shared, q]);
  const logShared = async (recipe: Food) => push(logPath(date, meal, (await adoptRecipe(recipe)).id));
  const fromFriends = sharedShown.map(([from, list]) => (
    <section key={from}>
      <h3 className="section-title">{t('friends.recipesFrom', { name: from })}</h3>
      <ul className="list card">
        {list.map((r) => (
          <RecipeRow key={r.id} recipe={r} onClick={() => logShared(r)} />
        ))}
      </ul>
    </section>
  ));

  return (
    <>
      <TopBar title={t('recipes.title', { meal: mealInSentence(meal, meals) })} />
      <main className="page" style={recipes ? undefined : { visibility: 'hidden' }}>
        {recipes?.length ? (
          <>
            {recipes.length + shared.length > 6 && (
              <div className="search-box">
                <Icon name="search" size={18} />
                <input
                  type="search"
                  placeholder={t('foods.filter')}
                  value={q}
                  onChange={(e) => setQ(e.currentTarget.value)}
                  aria-label={t('foods.filter')}
                />
              </div>
            )}
            {shown.length ? (
              <ul className="list card">
                {shown.map((r) => (
                  <RecipeRow
                    key={r.id}
                    recipe={r}
                    thumb={shown.some((x) => x.image)}
                    onClick={() => push(logPath(date, meal, r.id))}
                  />
                ))}
              </ul>
            ) : (
              sharedShown.length === 0 && <p className="empty">{t('foods.noMatches')}</p>
            )}
            <button className="add-link" onClick={newRecipe}>
              <Icon name="plus" size={18} /> {t('recipe.new')}
            </button>
            {fromFriends}
          </>
        ) : (
          <>
            <p className="empty">{t('recipes.empty')}</p>
            <button className="btn primary wide" onClick={newRecipe}>
              <Icon name="recipe" /> {t('recipe.new')}
            </button>
            {fromFriends}
          </>
        )}
      </main>
    </>
  );
}

function RecipeRow({ recipe, thumb, onClick }: { recipe: Food; thumb?: boolean; onClick: () => void }) {
  const serving = recipe.portions?.[0];
  const perServing = serving?.label === 'serving';
  const grams = serving?.grams ?? 100;
  const ingredients = (recipe.ingredients ?? []).map((i) => i.name).join(', ');
  return (
    <li>
      <button className="row" onClick={onClick}>
        {thumb && <Thumb src={recipe.image} />}
        <span className="row-main">
          <span className="row-title">{recipe.name}</span>
          {ingredients && <span className="row-sub">{ingredients}</span>}
        </span>
        <span className="row-value">
          {fmtKcal((recipe.per100.kcal * grams) / 100)}
          <small> {perServing ? t('unit.kcalPerServing') : t('unit.kcalPerRecipe')}</small>
        </span>
      </button>
    </li>
  );
}
