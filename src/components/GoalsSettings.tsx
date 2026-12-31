import { useEffect, useRef, useState } from 'react';

import { fmtMetric } from '../lib/body';
import { saveGoals, saveSettings } from '../lib/db';
import { t } from '../lib/i18n';
import { carbsFromRest, fmt, kcalFromMacros, parseNum, toInput } from '../lib/nutrition';
import { push } from '../lib/router';
import { type Goals, type Settings } from '../lib/types';
import { Icon } from './Icon';
import { Segmented } from './Layout';
import { MenuRow } from './MenuRow';
import { TrainingSettings } from './TrainingSettings';

type GoalForm = { kcal: string; protein: string; carbs: string; fat: string; carbsAuto: boolean };

// An empty or invalid field goes back to the saved value.
function GoalsCard({ goals }: { goals: Goals }) {
  const [form, setForm] = useState<GoalForm | null>(null);
  const [saved, setSaved] = useState(false);
  const f: GoalForm = form ?? {
    kcal: toInput(goals.kcal),
    protein: toInput(goals.protein),
    carbs: toInput(goals.carbs),
    fat: toInput(goals.fat),
    carbsAuto: !!goals.carbsAuto,
  };
  const set = (patch: Partial<GoalForm>) => setForm({ ...f, ...patch });

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1600);
    return () => clearTimeout(timer);
  }, [saved]);

  const valid = (text: string, fallback: number) => {
    const n = parseNum(text);
    return n != null && n >= 0 ? n : fallback;
  };
  const toGoals = (x: GoalForm): Pick<Goals, 'kcal' | 'protein' | 'fat' | 'carbs' | 'carbsAuto'> => {
    const next = {
      kcal: valid(x.kcal, goals.kcal) || goals.kcal,
      protein: valid(x.protein, goals.protein),
      fat: valid(x.fat, goals.fat),
    };
    return {
      ...next,
      carbs: x.carbsAuto ? carbsFromRest(next) : valid(x.carbs, goals.carbs),
      carbsAuto: x.carbsAuto,
    };
  };

  async function commit(x: GoalForm) {
    const next = toGoals(x);
    const changed = (Object.keys(next) as (keyof typeof next)[]).some(
      (k) => next[k] !== (k === 'carbsAuto' ? !!goals.carbsAuto : goals[k]),
    );
    if (changed) await saveGoals(next);
    setForm(null);
    if (changed) setSaved(true);
  }

  // The page can be left with a field still focused.
  const pending = useRef<GoalForm | null>(null);
  pending.current = form;
  const toGoalsRef = useRef(toGoals);
  toGoalsRef.current = toGoals;
  useEffect(
    () => () => {
      if (pending.current) void saveGoals(toGoalsRef.current(pending.current));
    },
    [],
  );

  const kcal = valid(f.kcal, goals.kcal);
  const protein = valid(f.protein, 0);
  const fat = valid(f.fat, 0);
  const restCarbs = carbsFromRest({ kcal, protein, fat });
  const proteinKcal = Math.round(protein * 4);
  const fatKcal = Math.round(fat * 9);
  const macroKcal = Math.round(kcalFromMacros({ protein, carbs: parseNum(f.carbs), fat }));

  const field = (key: 'kcal' | 'protein' | 'carbs' | 'fat', label: string, disabled = false) => (
    <label className="inline-field">
      <span>{label}</span>
      <input
        className="input"
        inputMode="decimal"
        disabled={disabled}
        value={disabled ? String(restCarbs) : f[key]}
        onChange={(e) => set({ [key]: e.currentTarget.value })}
        onBlur={() => form && commit(form)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  );

  return (
    <section className="card form goals-card">
      {field('kcal', t('settings.goalKcal'))}
      {field('protein', t('settings.goalProtein'))}
      {field('fat', t('settings.goalFat'))}
      <div>
        <span className="field-label">{t('settings.carbsMode')}</span>
        <Segmented
          label={t('settings.carbsMode')}
          value={f.carbsAuto ? 'rest' : 'fixed'}
          onChange={(v) => commit({ ...f, carbsAuto: v === 'rest' })}
          options={[
            { id: 'rest', label: t('settings.carbsRest') },
            { id: 'fixed', label: t('settings.carbsFixed') },
          ]}
        />
      </div>
      {field('carbs', t('settings.goalCarbs'), f.carbsAuto)}
      <p className="hint">
        {f.carbsAuto
          ? kcal - proteinKcal - fatKcal < 0
            ? t('settings.carbsRestNegative', { kcal: fmt(proteinKcal + fatKcal) })
            : t('settings.carbsRestHint', {
                kcal: fmt(kcal),
                proteinKcal: fmt(proteinKcal),
                fatKcal: fmt(fatKcal),
                carbsKcal: fmt(kcal - proteinKcal - fatKcal),
                carbs: fmt(restCarbs),
              })
          : t('settings.macroSum', { kcal: fmt(macroKcal) })}
      </p>
      <p className="hint">{t('settings.goalsFrom')}</p>
      <p className="saved-note" role="status">
        {saved && (
          <>
            <Icon name="check" size={16} /> {t('settings.mealSaved')}
          </>
        )}
      </p>
    </section>
  );
}

const EXTRA_GOALS = [
  { key: 'sugar', label: 'settings.goalSugar' },
  { key: 'satFat', label: 'settings.goalSatFat' },
  { key: 'fiber', label: 'settings.goalFiber' },
  { key: 'salt', label: 'settings.goalSalt' },
] as const;
type ExtraGoal = (typeof EXTRA_GOALS)[number]['key'];

// An empty field means no goal.
function ExtraGoalsCard({ goals }: { goals: Goals }) {
  const [drafts, setDrafts] = useState<Partial<Record<ExtraGoal, string>>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 1600);
    return () => clearTimeout(timer);
  }, [saved]);

  async function commit(key: ExtraGoal) {
    const draft = drafts[key];
    if (draft == null) return;
    const n = parseNum(draft);
    const value = draft.trim() === '' || n === 0 ? undefined : n != null && n > 0 ? n : goals[key];
    setDrafts({ ...drafts, [key]: undefined });
    if (value === goals[key]) return;
    await saveGoals({ [key]: value });
    setSaved(true);
  }

  return (
    <section className="card form goals-card">
      <p className="hint">{t('settings.extraGoalsHint')}</p>
      {EXTRA_GOALS.map(({ key, label }) => (
        <label key={key} className="inline-field">
          <span>{t(label)}</span>
          <input
            className="input"
            inputMode="decimal"
            value={drafts[key] ?? toInput(goals[key])}
            onChange={(e) => setDrafts({ ...drafts, [key]: e.currentTarget.value })}
            onBlur={() => commit(key)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
      ))}
      <p className="saved-note" role="status">
        {saved && (
          <>
            <Icon name="check" size={16} /> {t('settings.mealSaved')}
          </>
        )}
      </p>
    </section>
  );
}

export function GoalsSettings({ settings }: { settings: Settings }) {
  const bodyGoals = [
    settings.body?.goalWeight != null ? `${fmtMetric('weight', settings.body.goalWeight)} kg` : '',
    settings.body?.height != null ? `${fmt(settings.body.height)} cm` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <GoalsCard goals={settings.goals} />
      <ul className="list card">
        <MenuRow
          title={t('settings.bodyGoals')}
          sub={bodyGoals || t('settings.bodyGoalsUnset')}
          onClick={() => push('/body?goal')}
        />
      </ul>
      <h3 className="section-title">{t('settings.extraGoals')}</h3>
      <ExtraGoalsCard goals={settings.goals} />
      <section className="card settings-row">
        <label htmlFor="pin-goals">
          {t('settings.pinGoals')}
          <small className="muted">{t('settings.pinGoalsHint')}</small>
        </label>
        <input
          id="pin-goals"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.pinGoals}
          onChange={(e) => saveSettings({ pinGoals: e.currentTarget.checked || undefined })}
        />
      </section>
      <h3 className="section-title">{t('training.days')}</h3>
      {settings.garmin?.energyFrom && <p className="hint">{t('garmin.replacesTraining')}</p>}
      <TrainingSettings goals={settings.goals} />
    </>
  );
}
