import { useMemo, useState } from 'react';

import { Thumb, imageCors } from '../components/FoodRow';
import { NutrientGrid, TopBar } from '../components/Layout';
import { portionLabel, t } from '../lib/i18n';
import { fmt, fmtKcal, scale } from '../lib/nutrition';
import { replace } from '../lib/router';
import { decodeFood, saveSharedFood } from '../lib/share';
import type { Food } from '../lib/types';
import { per100Values } from './LogView';

export function ImportView({ data }: { data: string }) {
  const food = useMemo(() => decodeFood(data), [data]);
  const [saving, setSaving] = useState(false);
  const withImages = !!food?.ingredients?.some((i) => i.image);

  async function save() {
    if (!food) return;
    setSaving(true);
    const saved = await saveSharedFood(food);
    replace(`/food/${encodeURIComponent(saved.id)}`);
  }

  return (
    <>
      <TopBar title={t('import.title')} onBack={() => replace('/')} />
      <main className="page with-action">
        {food ? (
          <>
            <p className="notice">{t('import.intro')}</p>
            <section className="food-head">
              {food.image && (
                <img
                  className="food-image"
                  src={food.image}
                  crossOrigin={imageCors(food.image)}
                  alt=""
                  referrerPolicy="no-referrer"
                />
              )}
              <div>
                <h1>{food.name}</h1>
                {food.brand && <p className="muted">{food.brand}</p>}
              </div>
            </section>
            <section className="card">
              <h3 className="section-title inline">{t('log.per100')}</h3>
              <NutrientGrid values={per100Values({ ...food, id: '' } as Food)} />
            </section>
            {food.ingredients && food.ingredients.length > 0 && (
              <>
                <h3 className="section-title">{t('recipe.ingredients')}</h3>
                <ul className="list card">
                  {food.ingredients.map((ing, i) => (
                    <li key={i}>
                      <div className="row">
                        {withImages && <Thumb src={ing.image} />}
                        <span className="row-main">
                          <span className="row-title">{ing.name}</span>
                          <span className="row-sub">
                            {[
                              ing.brand,
                              ing.unitLabel && ing.quantity != null
                                ? `${fmt(ing.quantity)} ${portionLabel(ing.unitLabel)} · ${fmt(ing.grams)} g`
                                : `${fmt(ing.grams)} g`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className="row-value">{fmtKcal(scale(ing.per100, ing.grams).kcal)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p className="notice error">{t('import.invalid')}</p>
        )}
      </main>
      {food && (
        <div className="action-bar">
          <button className="btn primary wide" disabled={saving} onClick={save}>
            {t('import.save')}
          </button>
        </div>
      )}
    </>
  );
}
