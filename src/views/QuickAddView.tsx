import { useState } from 'react';

import { Segmented, TopBar } from '../components/Layout';
import { mealForTime } from '../lib/dates';
import { db } from '../lib/db';
import { focusOnMount } from '../lib/focus';
import { useMeals } from '../lib/hooks';
import { t } from '../lib/i18n';
import { kcalFromMacros, parseNum, toInput } from '../lib/nutrition';
import { backToDiary } from '../lib/router';
import { mealInSentence, mealOptions, type Entry, type MealId } from '../lib/types';

export function QuickAddView(props: { date?: string; meal?: MealId; entry?: Entry }) {
  const e = props.entry;
  const [name, setName] = useState(e?.name ?? '');
  const [kcal, setKcal] = useState(toInput(e?.per100.kcal));
  const [protein, setProtein] = useState(e?.per100.protein ? toInput(e.per100.protein) : '');
  const [carbs, setCarbs] = useState(e?.per100.carbs ? toInput(e.per100.carbs) : '');
  const [fat, setFat] = useState(e?.per100.fat ? toInput(e.per100.fat) : '');
  const meals = useMeals();
  const [meal, setMeal] = useState<MealId>(e?.meal ?? props.meal ?? mealForTime(new Date(), meals));
  const date = e?.date ?? props.date!;

  const macros = { protein: parseNum(protein), carbs: parseNum(carbs), fat: parseNum(fat) };
  const hasMacros = Object.values(macros).some((v) => v != null);
  const kcalValue = parseNum(kcal) ?? (hasMacros ? Math.round(kcalFromMacros(macros)) : undefined);
  const negative = kcalValue != null && kcalValue < 0;

  async function save() {
    if (kcalValue == null || kcalValue < 0) return;
    const record: Entry = {
      date,
      meal,
      // keeps the mark on imported meals
      foodId: entry?.foodId || 'quick',
      name: name.trim(),
      source: 'quick',
      grams: 100,
      // Imported quick adds carry nutrients this form doesn't show.
      per100: {
        ...entry?.per100,
        kcal: kcalValue,
        protein: macros.protein ?? 0,
        carbs: macros.carbs ?? 0,
        fat: macros.fat ?? 0,
      },
      createdAt: entry?.createdAt ?? Date.now(),
    };
    if (entry?.id != null) await db.entries.put({ ...record, id: entry.id });
    else await db.entries.add(record);
    backToDiary(date);
  }

  async function remove() {
    if (entry?.id == null) return;
    await db.entries.delete(entry.id);
    backToDiary(date);
  }

  return (
    <>
      <TopBar title={entry ? t('quick.editTitle') : t('quick.title', { meal: mealInSentence(meal, meals) })} />
      <main className="page with-action">
        <section className="card form">
          <label>
            <span className="field-label">{t('quick.description')}</span>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              placeholder={t('quick.placeholder')}
            />
          </label>
          <label>
            <span className="field-label">{t('quick.kcal')}</span>
            <input
              className="input"
              inputMode="decimal"
              value={kcal}
              onChange={(e) => setKcal(e.currentTarget.value)}
              placeholder={hasMacros && kcalValue != null ? t('quick.fromMacros', { kcal: kcalValue }) : ''}
              ref={entry ? undefined : focusOnMount}
            />
          </label>
          <div className="grid3">
            <label>
              <span className="field-label">{t('field.protein')}</span>
              <input
                className="input"
                inputMode="decimal"
                value={protein}
                onChange={(e) => setProtein(e.currentTarget.value)}
              />
            </label>
            <label>
              <span className="field-label">{t('quick.carbs')}</span>
              <input
                className="input"
                inputMode="decimal"
                value={carbs}
                onChange={(e) => setCarbs(e.currentTarget.value)}
              />
            </label>
            <label>
              <span className="field-label">{t('field.fat')}</span>
              <input
                className="input"
                inputMode="decimal"
                value={fat}
                onChange={(e) => setFat(e.currentTarget.value)}
              />
            </label>
          </div>
          {negative && <p className="notice error">{t('quick.errNegative')}</p>}
          <Segmented label={t('meal.label')} value={meal} onChange={setMeal} options={mealOptions(meals, meal)} />
        </section>
        {entry && (
          <button className="btn danger-text wide" onClick={remove}>
            {t('log.delete')}
          </button>
        )}
      </main>
      <div className="action-bar">
        <button className="btn primary wide" disabled={kcalValue == null || negative} onClick={save}>
          {e ? t('common.save') : t('quick.add', { kcal: kcalValue ?? 0 })}
        </button>
      </div>
    </>
  );
}
