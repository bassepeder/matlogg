import { useEffect, useState, type FormEvent } from 'react';

import { countMealEntries, removeMeal, restoreMeal, saveMeals } from '../lib/db';
import { t } from '../lib/i18n';
import { moved, useReorder } from '../lib/reorder';
import { builtInMealLabel, isBuiltInMeal, mealLabel, type Meal, type MealId } from '../lib/types';
import { Icon } from './Icon';

type RemovedMeal = { meal: Meal; index: number; entryIds: number[]; text: string };

export function MealsSettings({ meals }: { meals: Meal[] }) {
  const [drafts, setDrafts] = useState<Record<MealId, string>>({});
  const [newName, setNewName] = useState('');
  const [removing, setRemoving] = useState<{ id: MealId; count: number; moveTo: MealId } | null>(null);
  const [saved, setSaved] = useState<MealId | null>(null);
  const [undo, setUndo] = useState<RemovedMeal | null>(null);
  const { sorting, row, grip } = useReorder(meals.length, (from, to) => saveMeals(moved(meals, from, to)));
  const label = (id: MealId) => mealLabel(id, meals);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), 1600);
    return () => clearTimeout(timer);
  }, [saved]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  async function rename(m: Meal) {
    const draft = drafts[m.id];
    if (draft == null) return;
    setDrafts(({ [m.id]: _, ...rest }) => rest);
    const name = draft.trim();
    // Clearing a built-in meal, or typing its default name, puts it back on the translated default.
    const next = isBuiltInMeal(m.id) && (!name || name === builtInMealLabel(m.id)) ? undefined : name || m.name;
    if (next === m.name) return;
    await saveMeals(meals.map((x) => (x.id === m.id ? (next ? { id: x.id, name: next } : { id: x.id }) : x)));
    setSaved(m.id);
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    await saveMeals([...meals, { id: `custom-${Date.now().toString(36)}`, name }]);
    setNewName('');
  }

  async function startRemove(m: Meal) {
    const count = await countMealEntries(m.id);
    if (!count) {
      const text = t('settings.mealRemoved', { meal: label(m.id) });
      await removeMeal(m.id);
      setUndo({ meal: m, index: meals.indexOf(m), entryIds: [], text });
      return;
    }
    setRemoving({ id: m.id, count, moveTo: meals.find((x) => x.id !== m.id)!.id });
  }

  async function confirmRemove() {
    if (!removing) return;
    const { id, count, moveTo } = removing;
    const index = meals.findIndex((m) => m.id === id);
    const text = t('settings.mealRemovedMoved', { meal: label(id), count, target: label(moveTo) });
    const entryIds = await removeMeal(id, moveTo);
    setRemoving(null);
    setUndo({ meal: meals[index], index, entryIds, text });
  }

  async function restore() {
    if (!undo) return;
    await restoreMeal(undo.meal, undo.index, undo.entryIds);
    setUndo(null);
  }

  return (
    <section className="card form">
      <p className="hint">{t('settings.mealsHint')}</p>
      <ul className={`meal-list${sorting ? ' sorting' : ''}`}>
        {meals.map((m, i) => (
          <li key={m.id} {...row(i)}>
            <div className="meal-row">
              <button
                className="icon-btn grip"
                disabled={meals.length === 1 || !!removing}
                aria-label={t('settings.mealMove', { meal: label(m.id) })}
                {...grip(i)}
              >
                <Icon name="grip" size={18} />
              </button>
              <span className="meal-name">
                <input
                  className="input"
                  value={drafts[m.id] ?? label(m.id)}
                  placeholder={isBuiltInMeal(m.id) ? builtInMealLabel(m.id) : undefined}
                  onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.currentTarget.value }))}
                  onBlur={() => rename(m)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  aria-label={t('settings.mealNameAria', { meal: label(m.id) })}
                />
                {saved === m.id ? (
                  <span className="meal-saved" role="status">
                    <Icon name="check" size={16} /> {t('settings.mealSaved')}
                  </span>
                ) : (
                  <span className="meal-edit" aria-hidden="true">
                    <Icon name="edit" size={16} />
                  </span>
                )}
              </span>
              <button
                className="icon-btn danger-text"
                disabled={meals.length === 1 || removing?.id === m.id}
                onClick={() => startRemove(m)}
                aria-label={t('settings.mealRemove', { meal: label(m.id) })}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            {removing?.id === m.id && (
              <div className="meal-remove">
                <label htmlFor={`move-${m.id}`}>
                  {t('settings.mealMoveEntries', { meal: label(m.id), count: removing.count })}
                </label>
                <select
                  id={`move-${m.id}`}
                  className="input"
                  value={removing.moveTo}
                  onChange={(e) => setRemoving({ ...removing, moveTo: e.currentTarget.value })}
                >
                  {meals
                    .filter((x) => x.id !== m.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {label(x.id)}
                      </option>
                    ))}
                </select>
                <div className="button-row">
                  <button className="btn secondary" onClick={() => setRemoving(null)}>
                    {t('common.cancel')}
                  </button>
                  <button className="btn primary" onClick={confirmRemove}>
                    {t('settings.mealMoveAndRemove')}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <form className="meal-add" onSubmit={add}>
        <input
          className="input"
          value={newName}
          onChange={(e) => setNewName(e.currentTarget.value)}
          placeholder={t('settings.mealNewPlaceholder')}
          aria-label={t('settings.mealNewPlaceholder')}
        />
        <button className="btn secondary" type="submit" disabled={!newName.trim()}>
          {t('settings.mealAdd')}
        </button>
      </form>
      {undo && (
        <div className="snackbar low" role="status">
          <span>{undo.text}</span>
          <button onClick={restore}>{t('diary.undo')}</button>
        </div>
      )}
    </section>
  );
}
