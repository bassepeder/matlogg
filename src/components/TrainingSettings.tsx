import { useState } from 'react';

import { saveGoals } from '../lib/db';
import { locale, t } from '../lib/i18n';
import { fmtKcal, parseNum, resolveGoals, toInput } from '../lib/nutrition';
import { splits, trainingSplit, type Training } from '../lib/training';
import type { Goals } from '../lib/types';

const DEFAULT_DIFF = 300;

function weekdays(): string[] {
  const f = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 1 + i)));
}

export function TrainingSettings({ goals }: { goals: Goals }) {
  const training = goals.training;
  const [draft, setDraft] = useState<string | null>(null);
  const save = (next: Training | undefined) => saveGoals({ ...goals, training: next });

  const toggleDay = (day: number) => {
    if (!training) return;
    const days = training.days.includes(day) ? training.days.filter((d) => d !== day) : [...training.days, day];
    void save({ ...training, days: days.sort() });
  };
  const commitDiff = () => {
    const n = parseNum(draft ?? '');
    if (training && n != null && n >= 0 && n !== training.diff) void save({ ...training, diff: n });
    setDraft(null);
  };

  const split = splits(training) ? trainingSplit(resolveGoals(goals).kcal, training) : null;
  return (
    <section className="card form">
      <label className="switch-row">
        <span>
          {t('training.title')}
          <small className="muted">{t('training.hint')}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!training}
          onChange={(e) => save(e.currentTarget.checked ? { days: [], diff: DEFAULT_DIFF } : undefined)}
        />
      </label>
      {training && (
        <>
          <div className="training-days" role="group" aria-label={t('training.days')}>
            {weekdays().map((name, day) => (
              <button
                key={day}
                type="button"
                className={`chip${training.days.includes(day) ? ' on' : ''}`}
                aria-pressed={training.days.includes(day)}
                onClick={() => toggleDay(day)}
              >
                {name}
              </button>
            ))}
          </div>
          <label className="inline-field">
            <span>{t('training.diff')}</span>
            <input
              className="input"
              inputMode="decimal"
              value={draft ?? toInput(training.diff)}
              onChange={(e) => setDraft(e.currentTarget.value)}
              onBlur={commitDiff}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </label>
          <p className="hint" role="status">
            {split
              ? t('training.preview', {
                  training: fmtKcal(split.training),
                  rest: fmtKcal(split.rest),
                  kcal: fmtKcal(resolveGoals(goals).kcal),
                })
              : t('training.pick')}
          </p>
        </>
      )}
    </section>
  );
}
