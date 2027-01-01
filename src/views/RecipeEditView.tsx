import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';

import { Thumb } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { IngredientPicker } from '../components/IngredientPicker';
import { MacroCells, TopBar } from '../components/Layout';
import { PhotoPicker } from '../components/PhotoPicker';
import { db, newId } from '../lib/db';
import { quantityLabel } from '../lib/entries';
import { focusOnMount } from '../lib/focus';
import { hasPicture } from '../lib/foodEmoji';
import { useOnce, useSettings } from '../lib/hooks';
import { t } from '../lib/i18n';
import { fmt, fmtKcal, parseNum, scale, toInput } from '../lib/nutrition';
import { buildRecipeFood, rawWeight, recipeTotals, recipeWeight } from '../lib/recipe';
import { back, replace, useConfirmLeave } from '../lib/router';
import { shareFood } from '../lib/share';
import { addToShopping, fromIngredients } from '../lib/shopping';
import type { Ingredient } from '../lib/types';
import { logPath } from './AddView';

type Picker = { mode: 'add' } | { mode: 'edit'; index: number } | null;

export function RecipeEditView({ id, query }: { id?: string; query: URLSearchParams }) {
  const loaded = useLiveQuery(async () => ({ food: id ? await db.foods.get(id) : undefined }), [id]);
  const existing = loaded?.food;

  const [ready, setReady] = useState(!id);
  const [name, setName] = useState('');
  const [servings, setServings] = useState('1');
  const [cooked, setCooked] = useState('');
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [image, setImage] = useState<string>();
  const [picker, setPicker] = useState<Picker>(null);
  const [error, setError] = useState('');
  const once = useOnce();
  const [info, setInfo] = useState('');
  const [onList, setOnList] = useState(false);
  const { shoppingTab } = useSettings();

  useEffect(() => {
    if (ready || !existing) return;
    setName(existing.name);
    setServings(String(existing.servings ?? 1));
    setCooked(toInput(existing.cookedGrams));
    setIngredients(existing.ingredients ?? []);
    setImage(existing.image);
    setReady(true);
  }, [ready, existing]);

  const snapshot = JSON.stringify([name, servings, cooked, ingredients, image]);
  const initial = useRef<string>(undefined);
  if (ready && initial.current === undefined) initial.current = snapshot;
  const release = useConfirmLeave(ready && snapshot !== initial.current, t('common.discard'));

  if (id && loaded && !existing) {
    return (
      <>
        <TopBar title={t('recipe.edit')} />
        <main className="page">
          <p className="empty">{t('food.gone')}</p>
        </main>
      </>
    );
  }
  if (!ready) return <TopBar title={t('recipe.edit')} />;

  const withImages = ingredients.some((ing) => hasPicture(ing.image, ing.name, ing.foodId));
  const servingCount = Math.max(1, Math.round(parseNum(servings) ?? 1));
  const cookedGrams = parseNum(cooked);
  const weight = recipeWeight(ingredients, cookedGrams);
  const total = recipeTotals(ingredients);
  const date = query.get('date');
  const meal = query.get('meal') ?? undefined;

  async function save() {
    if (!name.trim()) return setError(t('food.errName'));
    if (!ingredients.length) return setError(t('recipe.errIngredients'));
    const built = buildRecipeFood({
      id: existing?.id ?? `recipe:${newId()}`,
      name: name.trim(),
      ingredients,
      servings: servingCount,
      cookedGrams,
    });
    const food = image ? { ...built, image } : built;
    await db.foods.put(food);
    release();
    if (!existing && date && meal) replace(logPath(date, meal, food.id));
    else back('/foods');
  }

  async function remove() {
    if (!existing || !confirm(t('food.confirmDelete', { name: existing.name }))) return;
    await db.foods.delete(existing.id);
    release();
    back('/foods');
  }

  async function share() {
    if (!existing) return;
    const copied = await shareFood(existing);
    if (copied) setInfo(t('share.copied'));
  }

  return (
    <>
      <TopBar
        title={existing ? t('recipe.edit') : t('recipe.new')}
        right={
          existing && (
            <button className="icon-btn" aria-label={t('share.button')} onClick={share}>
              <Icon name="share" />
            </button>
          )
        }
      />
      <main className="page with-action">
        {info && <p className="notice">{info}</p>}

        <section className="card form">
          <PhotoPicker image={image} onChange={setImage} onError={setError}>
            <label>
              <span className="field-label">{t('food.name')}</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.currentTarget.value)}
                placeholder={t('recipe.namePlaceholder')}
                ref={existing ? undefined : focusOnMount}
              />
            </label>
          </PhotoPicker>
          <div className="grid2">
            <label>
              <span className="field-label">{t('recipe.servings')}</span>
              <input
                className="input"
                inputMode="numeric"
                value={servings}
                onChange={(e) => setServings(e.currentTarget.value)}
              />
            </label>
            <label>
              <span className="field-label">{t('recipe.cookedGrams')}</span>
              <input
                className="input"
                inputMode="decimal"
                value={cooked}
                onChange={(e) => setCooked(e.currentTarget.value)}
                placeholder={ingredients.length ? fmt(rawWeight(ingredients)) : ''}
              />
            </label>
          </div>
          {ingredients.length > 0 && (
            <p className="hint">{t('recipe.cookedHint', { grams: fmt(rawWeight(ingredients)) })}</p>
          )}
        </section>

        <h3 className="section-title">{t('recipe.ingredients')}</h3>
        <section className="card meal">
          {ingredients.length ? (
            <ul className="list">
              {ingredients.map((ing, i) => (
                <li key={`${ing.foodId}-${i}`}>
                  <button className="row" onClick={() => setPicker({ mode: 'edit', index: i })}>
                    {withImages && <Thumb src={ing.image} name={ing.name} id={ing.foodId} />}
                    <span className="row-main">
                      <span className="row-title">{ing.name}</span>
                      <span className="row-sub">{quantityLabel(ing)}</span>
                    </span>
                    <span className="row-value">{fmtKcal(scale(ing.per100, ing.grams).kcal)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint ingredient-empty">{t('recipe.noIngredients')}</p>
          )}
          <button className="add-link" onClick={() => setPicker({ mode: 'add' })}>
            <Icon name="plus" size={18} /> {t('recipe.addIngredient')}
          </button>
          {shoppingTab && ingredients.length > 0 && (
            <button
              className="add-link secondary"
              disabled={onList}
              onClick={() => addToShopping(fromIngredients(ingredients)).then(() => setOnList(true))}
            >
              <Icon name={onList ? 'check' : 'cart'} size={18} />
              {t(onList ? 'shopping.fromRecipeDone' : 'shopping.fromRecipe')}
            </button>
          )}
        </section>

        {ingredients.length > 0 && weight > 0 && (
          <>
            {servingCount > 1 && (
              <>
                <h3 className="section-title">{t('recipe.perServing', { grams: fmt(weight / servingCount) })}</h3>
                <section className="card">
                  <div className="totals">
                    <MacroCells n={scale(total, 100 / servingCount)} />
                  </div>
                </section>
              </>
            )}
            <h3 className="section-title">{t('recipe.whole', { grams: fmt(weight) })}</h3>
            <section className="card">
              <div className="totals">
                <MacroCells n={total} />
              </div>
            </section>
          </>
        )}

        {existing && (
          <button className="btn danger-text wide" onClick={remove}>
            {t('recipe.delete')}
          </button>
        )}
      </main>

      <div className="action-bar">
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary wide" onClick={() => once(save)}>
          {existing ? t('common.save') : date ? t('food.saveContinue') : t('recipe.save')}
        </button>
      </div>

      {picker && (
        <IngredientPicker
          excludeId={existing?.id}
          editing={picker.mode === 'edit' ? ingredients[picker.index] : undefined}
          onClose={() => setPicker(null)}
          onRemove={
            picker.mode === 'edit'
              ? () => {
                  setIngredients(ingredients.filter((_, i) => i !== picker.index));
                  setPicker(null);
                }
              : undefined
          }
          onDone={(ing) => {
            setIngredients(
              picker.mode === 'edit'
                ? ingredients.map((x, i) => (i === picker.index ? ing : x))
                : [...ingredients, ing],
            );
            setPicker(null);
            setError('');
          }}
        />
      )}
    </>
  );
}
