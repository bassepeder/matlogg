import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';

import { countMealEntries, removeMeal, restoreMeal, saveMeals } from '../lib/db';
import { t } from '../lib/i18n';
import { builtInMealLabel, isBuiltInMeal, mealLabel, type Meal, type MealId } from '../lib/types';
import { Icon } from './Icon';

type RemovedMeal = { meal: Meal; index: number; entryIds: number[]; text: string };

export function MealsSettings({ meals }: { meals: Meal[] }) {
  const [drafts, setDrafts] = useState<Record<MealId, string>>({});
  const [newName, setNewName] = useState('');
  const [removing, setRemoving] = useState<{ id: MealId; count: number; moveTo: MealId } | null>(null);
  const [saved, setSaved] = useState<MealId | null>(null);
  const [undo, setUndo] = useState<RemovedMeal | null>(null);
  const [drag, setDrag] = useState<{ from: number; dy: number; step: number } | null>(null);
  const dragStart = useRef(0);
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

  async function move(from: number, to: number) {
    if (to < 0 || to >= meals.length || to === from) return;
    const next = [...meals];
    next.splice(to, 0, ...next.splice(from, 1));
    await saveMeals(next);
  }

  const dropIndex = (d: { from: number; dy: number; step: number }) =>
    Math.max(0, Math.min(meals.length - 1, d.from + Math.round(d.dy / d.step)));

  function onGripDown(e: PointerEvent<HTMLButtonElement>, i: number) {
    if (removing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const row = e.currentTarget.closest('li');
    if (!row) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = e.clientY;
    setDrag({ from: i, dy: 0, step: row.getBoundingClientRect().height + 8 }); // 8 = .meal-list gap
  }

  function onGripMove(e: PointerEvent<HTMLElement>) {
    if (drag) setDrag({ ...drag, dy: e.clientY - dragStart.current });
  }

  async function onGripUp() {
    if (!drag) return;
    const to = dropIndex(drag);
    // Released first, the row jumps back for a frame.
    await move(drag.from, to);
    setDrag(null);
  }

  function onGripKey(e: KeyboardEvent<HTMLElement>, i: number) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
  }

  function shift(i: number): number {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    const to = dropIndex(drag);
    if (drag.from < to && i > drag.from && i <= to) return -drag.step;
    if (drag.from > to && i < drag.from && i >= to) return drag.step;
    return 0;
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
      <ul className={`meal-list${drag ? ' sorting' : ''}`}>
        {meals.map((m, i) => (
          <li
            key={m.id}
            className={drag?.from === i ? 'dragging' : undefined}
            style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}
          >
            <div className="meal-row">
              <button
                className="icon-btn grip"
                disabled={meals.length === 1}
                onPointerDown={(e) => onGripDown(e, i)}
                onPointerMove={onGripMove}
                onPointerUp={onGripUp}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => onGripKey(e, i)}
                aria-label={t('settings.mealMove', { meal: label(m.id) })}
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
