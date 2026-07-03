import { useLiveQuery } from 'dexie-react-hooks';
import { useLayoutEffect, useState } from 'react';

import { MacroCells, Segmented, TopBar } from '../components/Layout';
import { db } from '../lib/db';
import { useMeals } from '../lib/hooks';
import { t } from '../lib/i18n';
import { entryNutrients, fmt, parseNum, scale, sum, toInput } from '../lib/nutrition';
import { groupDishGrams, scaleGroup } from '../lib/recipe';
import { backToDiary } from '../lib/router';
import { mealOptions, type Food, type MealId } from '../lib/types';
import { isNutrientUnit, unitOptionLabel, unitsFor } from '../lib/units';

export function GroupView({ date, group }: { date: string; group: string }) {
  const meals = useMeals();
  const loaded = useLiveQuery(async () => {
    const entries = await db.entries
      .where('date')
      .equals(date)
      .filter((e) => e.group === group)
      .sortBy('createdAt');
    const recipeId = entries[0]?.recipeId;
    const recipe = recipeId ? await db.foods.get(recipeId) : undefined;
    return { entries, recipe };
  }, [date, group]);

  const entries = loaded?.entries ?? [];
  const recipe = loaded?.recipe;
  const name = entries[0]?.recipeName ?? '';
  const total = sum(entries.map(entryNutrients));
  const dishGrams = groupDishGrams(entries, recipe);
  // If the recipe has been deleted, build the dish from the logged lines.
  const food: Food = recipe ?? {
    id: group,
    source: 'recipe',
    name,
    per100: dishGrams > 0 ? scale(total, (100 * 100) / dishGrams) : total,
  };
  const units = unitsFor(food);

  const [qty, setQty] = useState('');
  const [unitIdx, setUnitIdx] = useState(0);
  const [meal, setMeal] = useState<MealId>('');
  const [ready, setReady] = useState(false);
  // The amount as it was when opened.
  const [opened, setOpened] = useState<{ qty: string; unitIdx: number } | null>(null);

  useLayoutEffect(() => {
    if (ready || !loaded || !entries.length) return;
    const serving = units.findIndex((u) => u.label === 'serving');
    const shown =
      serving > 0
        ? { qty: toInput(roundAmount(dishGrams / units[serving].grams, 'serving')), unitIdx: serving }
        : { qty: toInput(roundAmount(dishGrams, 'g')), unitIdx: 0 };
    setUnitIdx(shown.unitIdx);
    setQty(shown.qty);
    setOpened(shown);
    setMeal(entries[0].meal);
    setReady(true);
    // `ready` makes this run once, when the data has loaded.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loaded, entries, units, dishGrams]);

  if (loaded && !entries.length) {
    return (
      <>
        <TopBar title={t('group.title')} />
        <main className="page">
          <p className="empty">{t('log.entryGone')}</p>
        </main>
      </>
    );
  }
  if (!ready) return <TopBar title={t('group.title')} />;

  const unit = units[unitIdx] ?? units[0];
  const quantity = parseNum(qty);
  const grams = quantity != null && quantity > 0 ? quantity * unit.grams : 0;
  const untouched = !!opened && qty === opened.qty && unitIdx === opened.unitIdx;
  const factor = untouched ? 1 : dishGrams > 0 ? grams / dishGrams : 0;
  const nutrients = scale(total, factor * 100);

  async function save() {
    if (factor <= 0) return;
    await db.entries.bulkPut(scaleGroup(entries, factor, meal));
    backToDiary(date);
  }

  async function remove() {
    if (!confirm(t('group.confirmDelete', { name }))) return;
    await db.entries.bulkDelete(entries.map((e) => e.id).filter((id): id is number => id != null));
    backToDiary(date);
  }

  return (
    <>
      <TopBar title={t('group.title')} />
      <main className="page with-action">
        <section className="food-head">
          <div>
            <h1>{name}</h1>
            <p className="muted">{entries.map((e) => e.name).join(', ')}</p>
          </div>
        </section>

        <section className="card">
          <label className="field-label" htmlFor="qty">
            {t('log.amount')}
          </label>
          <div className="amount-row">
            <input
              id="qty"
              className="input"
              inputMode="decimal"
              value={qty}
              onChange={(e) => setQty(e.currentTarget.value)}
              onFocus={(e) => e.currentTarget.select()}
              aria-label={t('log.quantity')}
            />
            <select
              className="input"
              value={unitIdx}
              onChange={(e) => {
                const i = Number(e.currentTarget.value);
                const next = units[i];
                setUnitIdx(i);
                if (grams > 0) setQty(toInput(roundAmount(grams / next.grams, next.label)));
              }}
              aria-label={t('log.unit')}
            >
              {units.map((u, i) => (
                <option key={u.label} value={i}>
                  {unitOptionLabel(u)}
                </option>
              ))}
            </select>
          </div>
          {unit.label !== 'g' && <p className="hint">= {fmt(grams)} g</p>}
          <Segmented label={t('meal.label')} value={meal} onChange={setMeal} options={mealOptions(meals, meal)} />
        </section>

        <section className="card totals">
          <MacroCells n={nutrients} />
        </section>

        <p className="hint">{t('group.hint')}</p>

        <button className="btn danger-text wide" onClick={remove}>
          {t('group.delete')}
        </button>
      </main>

      <div className="action-bar">
        <button className="btn primary wide" disabled={factor <= 0} onClick={save}>
          {t('common.save')}
        </button>
      </div>
    </>
  );
}

function roundAmount(n: number, label: string): number {
  return label === 'g' || isNutrientUnit(label) ? Math.round(n) : Math.round(n * 100) / 100;
}
