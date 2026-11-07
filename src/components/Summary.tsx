import { useState, type ReactNode } from 'react';

import { t } from '../lib/i18n';
import { fmt, fmtKcal, sum } from '../lib/nutrition';
import type { Goals, Nutrients } from '../lib/types';
import { Icon } from './Icon';

type Mode = 'left' | 'eaten';
const MODE_KEY = 'matlogg.summaryMode';
const MORE_KEY = 'matlogg.summaryMore';

const EXTRA = [
  { key: 'sugar', label: 'summary.sugar', floor: false },
  { key: 'satFat', label: 'summary.satFat', floor: false },
  { key: 'fiber', label: 'summary.fiber', floor: true },
  { key: 'salt', label: 'summary.salt', floor: false },
] as const;

function readMore(): boolean {
  try {
    return localStorage.getItem(MORE_KEY) === '1';
  } catch {
    return false;
  }
}

function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'eaten' ? 'eaten' : 'left';
  } catch {
    return 'left';
  }
}

// A floor is a goal to reach, so going past it isn't over.
export function Bar({ value, goal, kind, floor }: { value: number; goal: number; kind: string; floor?: boolean }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  const over = !floor && goal > 0 && value > goal * 1.02;
  return (
    <div className={`bar ${kind}${over ? ' over' : ''}`} role="presentation">
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Summary({
  parts,
  goals,
  pinGoals,
  header,
  footer,
}: {
  parts: Nutrients[];
  goals: Goals;
  pinGoals?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const [mode, setModeState] = useState<Mode>(readMode);
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const [more, setMoreState] = useState(readMore);
  const setMore = (on: boolean) => {
    setMoreState(on);
    try {
      localStorage.setItem(MORE_KEY, on ? '1' : '0');
    } catch {}
  };

  const totals = sum(parts);
  const left = goals.kcal - totals.kcal;
  const macros = [
    { key: 'protein', label: t('macro.protein'), value: totals.protein, goal: goals.protein },
    { key: 'carbs', label: t('macro.carbs'), value: totals.carbs, goal: goals.carbs },
    { key: 'fat', label: t('macro.fat'), value: totals.fat, goal: goals.fat },
  ];

  const macroText = (value: number, goal: number) => {
    if (mode === 'eaten') return `${fmt(value)} / ${fmt(goal)} g`;
    const rest = goal - value;
    return rest >= 0 ? t('summary.gLeft', { g: fmt(rest) }) : t('summary.gOver', { g: fmt(-rest) });
  };

  const pinned = EXTRA.filter((x) => pinGoals && goals[x.key] != null);
  const rest = EXTRA.filter((x) => !pinned.includes(x));
  const extraRow = ({ key, label, floor }: (typeof EXTRA)[number]) => {
    const value = totals[key];
    const goal = goals[key];
    // Foods without the value add nothing, so the total may be too low.
    const missing = parts.filter((p) => p[key] == null).length;
    return (
      <div key={key}>
        <dt>
          {t(label)}
          {missing > 0 && <span className="muted"> · {t('summary.missing', { n: missing })}</span>}
        </dt>
        <dd>{goal != null ? macroText(value ?? 0, goal) : value == null ? '–' : `${fmt(value)} g`}</dd>
        {goal != null && <Bar value={value ?? 0} goal={goal} kind="extra" floor={floor} />}
      </div>
    );
  };

  return (
    <section className="card summary" aria-label={t('summary.aria')}>
      {header}
      <div className="summary-kcal">
        <div>
          {mode === 'left' ? (
            <>
              <div className={`big-number${left < 0 ? ' over' : ''}`}>{fmtKcal(Math.abs(left))}</div>
              <div className="muted">{left < 0 ? t('summary.over') : t('summary.left')}</div>
            </>
          ) : (
            <>
              <div className={`big-number${left < 0 ? ' over' : ''}`}>{fmtKcal(totals.kcal)}</div>
              <div className="muted">{t('summary.eatenBig')}</div>
            </>
          )}
        </div>
        <div className="summary-side">
          <div className="mini-toggle" role="radiogroup" aria-label={t('summary.modeAria')}>
            {(['eaten', 'left'] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                className={mode === m ? 'on' : ''}
                onClick={() => setMode(m)}
              >
                {t(m === 'eaten' ? 'summary.modeEaten' : 'summary.modeLeft')}
              </button>
            ))}
          </div>
          <div className="muted">
            {mode === 'left' ? (
              <>
                <strong>{fmtKcal(totals.kcal)}</strong> {t('summary.eaten')}
              </>
            ) : (
              <>
                <strong>{fmtKcal(Math.max(0, left))}</strong> {t('summary.leftShort')}
              </>
            )}
            {' · '}
            <strong>{fmtKcal(goals.kcal)}</strong> {t('summary.goal')}
          </div>
        </div>
      </div>
      <Bar value={totals.kcal} goal={goals.kcal} kind="kcal" />
      <div className="macros">
        {macros.map((m) => (
          <div key={m.key} className="macro">
            <div className="macro-head">
              <span>{m.label}</span>
              <span className="muted">{macroText(m.value, m.goal)}</span>
            </div>
            <Bar value={m.value} goal={m.goal} kind={m.key} />
          </div>
        ))}
      </div>
      {pinned.length > 0 && <dl className="summary-extra pinned">{pinned.map(extraRow)}</dl>}
      {rest.length > 0 && (
        <button type="button" className="summary-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {t('summary.more')}
          <Icon name="next" size={16} />
        </button>
      )}
      {more && rest.length > 0 && <dl className="summary-extra">{rest.map(extraRow)}</dl>}
      {footer}
    </section>
  );
}
