import { useState, type FormEvent } from 'react';

import { focusOnMount } from '../lib/focus';
import { useEscape } from '../lib/hooks';
import { t } from '../lib/i18n';
import { entryNutrients, fmtKcal, sum } from '../lib/nutrition';
import { useBackToClose } from '../lib/router';
import { deleteSavedMeal, saveMeal } from '../lib/savedMeals';
import type { Entry, SavedMeal } from '../lib/types';
import { usualNames } from '../lib/usual';

export function SaveMealSheet({
  entries,
  saved,
  suggestion,
  onClose,
}: {
  entries: Entry[];
  saved?: SavedMeal;
  suggestion: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(saved?.name ?? '');
  useBackToClose(onClose);
  useEscape(onClose);
  const title = t(saved ? 'saved.edit' : 'saved.save');

  async function save(e: FormEvent) {
    e.preventDefault();
    await saveMeal(name.trim() || suggestion, entries);
    onClose();
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <form className="sheet form body-sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2 className="sheet-title">{title}</h2>
        <label>
          <span className="field-label">{t('saved.name')}</span>
          <input
            className="input"
            value={name}
            placeholder={suggestion}
            ref={focusOnMount}
            onChange={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <p className="hint">
          {usualNames(entries, 4)} · {fmtKcal(sum(entries.map(entryNutrients)).kcal)} kcal
        </p>
        <p className="hint">{t('saved.hint')}</p>
        <div className="button-row">
          <button type="submit" className="btn primary">
            {t('common.save')}
          </button>
          <button type="button" className="btn secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          {saved && (
            <button type="button" className="btn danger-text" onClick={() => deleteSavedMeal(saved.id).then(onClose)}>
              {t('saved.delete')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
