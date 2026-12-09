import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useState } from 'react';

import { EditedChip, ProcessingChip, imageCors } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { MacroCells, NutrientGrid, Segmented, TopBar } from '../components/Layout';
import { fillMissing } from '../lib/barcode';
import { mealForTime } from '../lib/dates';
import { db, lastLogged } from '../lib/db';
import { foodEmoji } from '../lib/foodEmoji';
import { useMeals, useOnce } from '../lib/hooks';
import { getLang, t } from '../lib/i18n';
import { isPhoto } from '../lib/image';
import { apiUrl } from '../lib/lookup';
import { getFood } from '../lib/matvaretabellen';
import { fmt, fmtKcal, parseNum, scale, toInput } from '../lib/nutrition';
import { processing } from '../lib/processing';
import { recipeEntries } from '../lib/recipe';
import { backToDiary, push } from '../lib/router';
import {
  mealInSentence,
  mealOptions,
  sourceLabel,
  type Entry,
  type Food,
  type FoodSource,
  type MealId,
} from '../lib/types';
import { defaultQuantity, isNutrientUnit, unitOptionLabel, unitsFor } from '../lib/units';
import { QuickAddView } from './QuickAddView';

// Stands in for a food that no longer exists.
export function foodFromEntry(e: Entry): Food {
  const portions =
    e.unitLabel && e.unitGrams && e.unitGrams > 0 ? [{ label: e.unitLabel, grams: e.unitGrams }] : undefined;
  return {
    id: e.foodId,
    source: e.source === 'quick' ? 'custom' : e.source,
    name: e.name,
    brand: e.brand,
    per100: e.per100,
    portions,
  };
}

export function per100Values(food: Food) {
  const n = food.per100;
  return [
    { label: t('nutr.energy'), value: `${fmtKcal(n.kcal)} kcal` },
    { label: t('nutr.protein'), value: `${fmt(n.protein)} g` },
    { label: t('nutr.carbs'), value: `${fmt(n.carbs)} g` },
    { label: t('nutr.sugar'), value: n.sugar != null ? `${fmt(n.sugar)} g` : '–' },
    { label: t('nutr.fat'), value: `${fmt(n.fat)} g` },
    { label: t('nutr.satFat'), value: n.satFat != null ? `${fmt(n.satFat)} g` : '–' },
    { label: t('nutr.fiber'), value: n.fiber != null ? `${fmt(n.fiber)} g` : '–' },
    { label: t('nutr.salt'), value: n.salt != null ? `${fmt(n.salt)} g` : '–' },
  ];
}

interface Props {
  date?: string;
  meal?: MealId;
  foodId?: string;
  entryId?: number;
  preset?: { n?: number; u?: string };
}

// Some products have no picture or ingredient list anywhere.
const lookedUp = new Set<string>();

export function LogView(props: Props) {
  const editing = props.entryId != null;
  const loaded = useLiveQuery(
    // Dexie refuses to look up an id that isn't a number.
    async () => ({
      entry: Number.isInteger(props.entryId) ? await db.entries.get(props.entryId!) : undefined,
      last: props.foodId && props.foodId !== 'quick' ? await lastLogged(props.foodId) : undefined,
    }),
    [props.entryId, props.foodId],
  );
  const entry = loaded?.entry;
  const last = loaded?.last;
  const foodId = props.foodId ?? entry?.foodId;

  // The picture and ingredient list can be filled in after this opens.
  const food = useLiveQuery<Food | null | undefined>(
    () =>
      foodId === 'quick' || (!foodId && editing)
        ? undefined
        : !foodId
          ? null
          : getFood(foodId).then(
              (f) => f ?? null,
              () => null,
            ),
    [foodId, editing],
  );

  const current: Food | undefined = entry
    ? { ...(food ?? foodFromEntry(entry)), name: entry.name, brand: entry.brand, per100: entry.per100 }
    : (food ?? undefined);

  useEffect(() => {
    if (!food?.ean || food.source === 'custom' || lookedUp.has(food.id)) return;
    lookedUp.add(food.id);
    void fillMissing(food, apiUrl());
  }, [food]);
  const units = current ? unitsFor(current) : [];

  const [qty, setQty] = useState('');
  const [brokenImage, setBrokenImage] = useState<string>();
  const [unitIdx, setUnitIdx] = useState(0);
  const meals = useMeals();
  const once = useOnce();
  const [meal, setMeal] = useState<MealId>(props.meal ?? mealForTime(new Date(), meals));
  const [ready, setReady] = useState(false);
  // The amount as it was when opened.
  const [opened, setOpened] = useState<{ qty: string; unitIdx: number } | null>(null);

  useLayoutEffect(() => {
    // An ingredient from a shared recipe has no food id.
    if (ready || !current || (food === undefined && !!foodId) || !loaded) return;
    const pick = (label: string | undefined, grams?: number) =>
      units.findIndex((u) => u.label === label && (grams == null || Math.abs(u.grams - grams) < 0.01));
    // Matched by label alone, -1 when the unit is gone.
    const lastIdx = last?.unitLabel && last.quantity != null ? pick(last.unitLabel) : 0;
    if (entry) {
      setMeal(entry.meal);
      const i = entry.unitLabel ? pick(entry.unitLabel, entry.unitGrams) : -1;
      const shown =
        i > 0 && entry.quantity != null
          ? { qty: toInput(entry.quantity), unitIdx: i }
          : { qty: toInput(entry.grams), unitIdx: 0 };
      setUnitIdx(shown.unitIdx);
      setQty(shown.qty);
      setOpened(shown);
    } else if (props.preset?.n != null && pick(props.preset.u) >= 0) {
      setUnitIdx(pick(props.preset.u));
      setQty(toInput(props.preset.n));
    } else if (last && lastIdx >= 0) {
      setUnitIdx(lastIdx);
      setQty(toInput(lastIdx > 0 ? last.quantity! : last.grams));
    } else if (units.length > 1 && units[1].label !== 'package' && !isNutrientUnit(units[1].label)) {
      setUnitIdx(1);
      setQty('1');
    } else {
      setQty('100');
    }
    setReady(true);
    // `ready` makes this run once, when the data has loaded.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, current, food, foodId, loaded, entry, last, units, props.preset]);

  if (editing && loaded && !entry) {
    return (
      <>
        <TopBar title={t('log.entry')} />
        <main className="page">
          <p className="empty">{t('log.entryGone')}</p>
        </main>
      </>
    );
  }
  if (entry?.source === 'quick') return <QuickAddView entry={entry} />;

  if (!current) {
    return (
      <>
        <TopBar title={editing ? t('log.edit') : t('log.addFood')} />
        <main className="page">
          <p className="empty">{food === null ? t('log.foodGone') : t('common.loading')}</p>
        </main>
      </>
    );
  }

  const unit = units[unitIdx] ?? units[0];
  // The field shows a rounded amount.
  const untouched = !!entry && !!opened && qty === opened.qty && unitIdx === opened.unitIdx;
  const quantity = untouched && entry.quantity != null && unit.label !== 'g' ? entry.quantity : parseNum(qty);
  const grams = untouched ? entry.grams : quantity != null && quantity > 0 ? quantity * unit.grams : 0;
  const nutrients = scale(current.per100, grams);
  const emoji = foodEmoji(current.name, current.id);
  const verdict = processing(current.ingredientList);
  const date = entry?.date ?? props.date!;
  const canEditFood = current.source !== 'matvaretabellen' && food != null;

  async function save() {
    if (!current || grams <= 0) return;
    const isGrams = unit.label === 'g';
    const record: Entry = {
      date,
      meal,
      foodId: current.id,
      name: current.name,
      brand: current.brand,
      source: current.source,
      grams,
      quantity: isGrams ? undefined : quantity,
      unitLabel: isGrams ? undefined : unit.label,
      unitGrams: isGrams ? undefined : unit.grams,
      per100: current.per100,
      createdAt: entry?.createdAt ?? Date.now(),
    };
    if (entry?.id != null) {
      await db.entries.put({ ...entry, ...record, id: entry.id });
    } else if (current.ingredients?.length) {
      const sources = new Map<string, FoodSource>();
      for (const ing of current.ingredients) {
        if (ing.source || sources.has(ing.foodId)) continue;
        const f = await getFood(ing.foodId).catch(() => undefined);
        if (f) sources.set(ing.foodId, f.source);
      }
      await db.entries.bulkAdd(recipeEntries(current, grams, record, (id) => sources.get(id)));
    } else {
      await db.entries.add(record);
    }
    backToDiary(date);
  }

  async function remove() {
    if (entry?.id == null) return;
    await db.entries.delete(entry.id);
    backToDiary(date);
  }

  return (
    <>
      <TopBar
        title={editing ? t('log.edit') : t('log.addTo', { meal: mealInSentence(meal, meals) })}
        right={
          canEditFood && (
            <button
              className="icon-btn"
              aria-label={t('log.editFood')}
              onClick={() => push(`/food/${encodeURIComponent(current.id)}`)}
            >
              <Icon name="edit" />
            </button>
          )
        }
      />
      <main className="page with-action">
        <section className="food-head">
          {current.image && current.image !== brokenImage ? (
            <img
              src={current.image}
              crossOrigin={imageCors(current.image)}
              alt=""
              className={isPhoto(current.image) ? 'food-image photo' : 'food-image'}
              onError={() => setBrokenImage(current.image)}
            />
          ) : !current.image && emoji ? (
            <span className="food-image emoji" aria-hidden="true">
              {emoji}
            </span>
          ) : (
            (current.image || current.ean) && (
              <span className="food-image missing" aria-hidden="true">
                <Icon name="picture" size={30} />
              </span>
            )
          )}
          <div>
            <h1>{current.name}</h1>
            <p className="muted">
              {[current.brand, getLang() === 'en' ? current.altName : null, sourceLabel(current.source)]
                .filter(Boolean)
                .join(' · ')}
              <span className="chips">
                {!editing && <EditedChip food={current} />}
                <ProcessingChip food={current} />
              </span>
            </p>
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
                setUnitIdx(i);
                setQty(defaultQuantity(units[i].label, grams, current));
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

        <section className="card">
          <h3 className="section-title inline">{t('log.per100')}</h3>
          <NutrientGrid values={per100Values(current)} />
        </section>

        {verdict && (
          <section className="card">
            <h3 className="section-title inline">{t('log.ingredients')}</h3>
            <p className="ingredient-list">{current.ingredientList}</p>
            <p className="hint">
              {verdict.ultra ? t('log.ultraBecause', { markers: verdict.markers.join(', ') }) : t('log.notUltra')}
            </p>
          </section>
        )}

        {editing && (
          <button className="btn danger-text wide" onClick={() => once(remove)}>
            {t('log.delete')}
          </button>
        )}
      </main>

      <div className="action-bar">
        <button className="btn primary wide" disabled={grams <= 0} onClick={() => once(save)}>
          {editing
            ? t('common.save')
            : t('log.addButton', { kcal: fmtKcal(nutrients.kcal), meal: mealInSentence(meal, meals) })}
        </button>
      </div>
    </>
  );
}
