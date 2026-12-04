import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { BackupSettings } from '../components/BackupSettings';
import { ClaudeSettings } from '../components/ClaudeSettings';
import { FriendsSettings } from '../components/FriendsSettings';
import { Icon, type IconName } from '../components/Icon';
import { MealPicker, TopBar } from '../components/Layout';
import { TrainingSettings } from '../components/TrainingSettings';
import { lastBackupAt, subscribeBackup, turnOffBackup } from '../lib/autobackup';
import { downloadBlob, exportBackup, importBackup, parseBackup } from '../lib/backup';
import { fmtMetric } from '../lib/body';
import { disconnectClaude } from '../lib/claude';
import {
  countMealEntries,
  deleteAllData,
  removeMeal,
  restoreMeal,
  saveGoals,
  saveMeals,
  saveSettings,
} from '../lib/db';
import { db } from '../lib/db';
import { enterDemo, exitDemo, isDemo } from '../lib/demo';
import { emojiOn, setEmojiOn } from '../lib/foodEmoji';
import { agoLabel, stopSharing } from '../lib/friends';
import { mealsOf, useMatvaretabellen, useSettings } from '../lib/hooks';
import { detectLang, getLangSetting, setLangSetting, t, type LangSetting } from '../lib/i18n';
import { apiUrl } from '../lib/lookup';
import { countDays, importMfp, readMfpFiles } from '../lib/mfp';
import { carbsFromRest, fmt, kcalFromMacros, parseNum, resolveGoals, toInput } from '../lib/nutrition';
import { back, push } from '../lib/router';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import {
  builtInMealLabel,
  isBuiltInMeal,
  mealLabel,
  type Goals,
  type Meal,
  type MealId,
  type Settings,
} from '../lib/types';

const LANG_NAMES = { nb: 'Norsk', en: 'English' } as const;

type GoalForm = { kcal: string; protein: string; carbs: string; fat: string; carbsAuto: boolean };

type Card = 'data' | 'mfp';
type Message = { card: Card; text: string; error?: boolean };

function Notice({ message, card }: { message: Message | null; card: Card }) {
  if (message?.card !== card) return null;
  return (
    <p className={`notice${message.error ? ' error' : ''}`} role="status">
      {message.text}
    </p>
  );
}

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
        <MealPicker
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

type RemovedMeal = { meal: Meal; index: number; entryIds: number[]; text: string };

function MealsCard({ meals }: { meals: Meal[] }) {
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

type Page = 'goals' | 'meals' | 'friends' | 'integrations' | 'appearance' | 'data' | 'about';
const PAGES: Page[] = ['goals', 'meals', 'friends', 'integrations', 'appearance', 'data', 'about'];
const pageTitle = (page: Page) => t(page === 'friends' ? 'friends.title' : `settings.${page}`);

export function SettingsView({ page }: { page?: string }) {
  const settings = useSettings();
  const demo = isDemo();
  if (!PAGES.includes(page as Page)) return <Menu settings={settings} demo={demo} />;
  const which = page as Page;
  return (
    <>
      <TopBar title={pageTitle(which)} onBack={() => back('/settings')} />
      <main className="page">
        {which === 'goals' && <GoalsPage settings={settings} />}
        {which === 'meals' && <MealsCard meals={mealsOf(settings)} />}
        {which === 'friends' && <FriendsSettings settings={settings} available={!!apiUrl()} demo={demo} />}
        {which === 'integrations' && !demo && !!apiUrl() && <ClaudeSettings settings={settings} />}
        {which === 'appearance' && <AppearancePage settings={settings} />}
        {which === 'data' && <DataPage settings={settings} demo={demo} />}
        {which === 'about' && <AboutPage demo={demo} />}
      </main>
    </>
  );
}

function MenuRow({
  icon,
  title,
  sub,
  warn,
  onClick,
}: {
  icon?: IconName;
  title: string;
  sub: ReactNode;
  warn?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button className="row" onClick={onClick}>
        {icon && (
          <span className={warn ? 'menu-icon warn' : 'menu-icon'} aria-hidden="true">
            <Icon name={icon} size={20} />
          </span>
        )}
        <span className="row-main">
          <span className="row-title">{title}</span>
          <span className={warn ? 'row-sub warn' : 'row-sub'}>{sub}</span>
        </span>
        <Icon name="next" size={18} />
      </button>
    </li>
  );
}

function GoalsPage({ settings }: { settings: Settings }) {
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
      <TrainingSettings goals={settings.goals} />
    </>
  );
}

function Menu({ settings, demo }: { settings: Settings; demo: boolean }) {
  const backedUpAt = useSyncExternalStore(subscribeBackup, lastBackupAt);
  const meals = mealsOf(settings);
  const g = resolveGoals(settings.goals);
  const goals = `${fmt(g.kcal)} kcal · ${fmt(g.protein)} g ${t('macro.proteinShort')}`;

  const following = settings.friends?.length ?? 0;
  const friends =
    [settings.share ? t('settings.menuSharing') : '', following ? t('settings.menuFollowing', { n: following }) : '']
      .filter(Boolean)
      .join(' · ') || t('settings.menuUnused');
  const lang = getLangSetting();
  const theme = getTheme();
  const appearance = [
    lang === 'auto' ? LANG_NAMES[detectLang()] : LANG_NAMES[lang],
    t(theme === 'light' ? 'settings.themeLight' : theme === 'dark' ? 'settings.themeDark' : 'settings.themeAuto'),
  ].join(' · ');
  const backup = demo ? undefined : settings.backup;
  const unsaved = !!backup && !backup.saved;
  const backupStatus = !backup
    ? t('settings.menuBackupOff')
    : unsaved
      ? t('settings.menuCodeUnsaved')
      : backedUpAt
        ? t('backup.last', { when: agoLabel(backedUpAt) })
        : t('backup.on');

  return (
    <>
      <TopBar title={t('settings.title')} />
      <main className="page">
        <ul className="list card settings-menu">
          <MenuRow icon="flag" title={pageTitle('goals')} sub={goals} onClick={() => push('/settings/goals')} />
          <MenuRow
            icon="recipe"
            title={pageTitle('meals')}
            sub={meals.map((m) => mealLabel(m.id, meals)).join(', ')}
            onClick={() => push('/settings/meals')}
          />
        </ul>
        <ul className="list card settings-menu">
          <MenuRow icon="people" title={pageTitle('friends')} sub={friends} onClick={() => push('/settings/friends')} />
          <MenuRow
            icon="shield"
            title={pageTitle('data')}
            sub={backupStatus}
            warn={unsaved}
            onClick={() => push('/settings/data')}
          />
          {!demo && !!apiUrl() && (
            <MenuRow
              icon="plug"
              title={pageTitle('integrations')}
              sub={t(settings.claude ? 'claude.title' : 'settings.menuUnused')}
              onClick={() => push('/settings/integrations')}
            />
          )}
        </ul>
        <ul className="list card settings-menu">
          <MenuRow
            icon="sun"
            title={pageTitle('appearance')}
            sub={appearance}
            onClick={() => push('/settings/appearance')}
          />
          <MenuRow
            icon="info"
            title={pageTitle('about')}
            sub={t('settings.menuAbout')}
            onClick={() => push('/settings/about')}
          />
        </ul>
      </main>
    </>
  );
}

function AppearancePage({ settings }: { settings: Settings }) {
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [emoji, setEmoji] = useState(emojiOn);
  return (
    <section className="card settings-rows">
      <div className="settings-row">
        <label htmlFor="lang">{t('settings.language')}</label>
        <div className="select-wrap">
          <select
            id="lang"
            value={getLangSetting()}
            onChange={(e) => setLangSetting(e.currentTarget.value as LangSetting)}
          >
            <option value="auto">
              {t('settings.langAuto')} ({LANG_NAMES[detectLang()]})
            </option>
            <option value="nb">{LANG_NAMES.nb}</option>
            <option value="en">{LANG_NAMES.en}</option>
          </select>
          <Icon name="next" size={18} />
        </div>
      </div>
      <div className="settings-row">
        <label>{t('settings.theme')}</label>
        <MealPicker
          label={t('settings.theme')}
          value={theme}
          onChange={(v) => {
            setTheme(v);
            setThemeState(v);
          }}
          options={[
            { id: 'auto', label: t('settings.themeAuto') },
            { id: 'light', label: t('settings.themeLight') },
            { id: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="diary-images">
          {t('settings.diaryImages')}
          <small className="muted">{t('settings.diaryImagesHint')}</small>
        </label>
        <input
          id="diary-images"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.diaryImages}
          onChange={(e) => saveSettings({ diaryImages: e.currentTarget.checked })}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="search-processing">
          {t('settings.searchProcessing')}
          <small className="muted">{t('settings.searchProcessingHint')}</small>
        </label>
        <input
          id="search-processing"
          type="checkbox"
          role="switch"
          className="switch"
          checked={!!settings.searchProcessing}
          onChange={(e) => saveSettings({ searchProcessing: e.currentTarget.checked })}
        />
      </div>
      <div className="settings-row">
        <label htmlFor="food-emoji">
          {t('settings.foodEmoji')}
          <small className="muted">{t('settings.foodEmojiHint')}</small>
        </label>
        <input
          id="food-emoji"
          type="checkbox"
          role="switch"
          className="switch"
          checked={emoji}
          onChange={(e) => {
            setEmojiOn(e.currentTarget.checked);
            setEmoji(e.currentTarget.checked);
          }}
        />
      </div>
    </section>
  );
}

function DataPage({ settings, demo }: { settings: Settings; demo: boolean }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mfpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  async function doExport() {
    const { filename, blob } = await exportBackup();
    downloadBlob(filename, blob);
  }

  async function doImport(file: File) {
    try {
      const backup = parseBackup(await file.text());
      const ok = confirm(
        t('settings.importConfirm', {
          entries: backup.entries.length,
          foods: backup.foods.length,
          date: backup.exportedAt?.slice(0, 10) ?? '?',
        }),
      );
      if (!ok) return;
      const { added, skipped } = await importBackup(backup);
      setMessage({ card: 'data', text: t('settings.imported', { added, skipped }) });
    } catch (e) {
      setMessage({ card: 'data', text: (e as Error).message, error: true });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function doMfpImport(files: FileList) {
    try {
      const data = await readMfpFiles(files);
      const days = countDays(data.meals);
      const body = data.body.length;
      if (!days && !body) throw new Error(t('mfp.nothing'));
      const question = [t('mfp.confirm', { days, body })];
      if (body && data.unit === 'lb') question.push(t('mfp.confirmPounds'));
      if (body && !data.unit) question.push(t('mfp.confirmKg'));
      if (!confirm(question.join('\n\n'))) return;
      const result = await importMfp(data);
      const text = [
        t('mfp.imported', { days: result.days, body: result.body }),
        result.skipped === 1 ? t('mfp.skippedOne') : result.skipped ? t('mfp.skipped', { n: result.skipped }) : '',
        result.meals.length ? t('mfp.mealsAdded', { meals: result.meals.map((m) => m.name).join(', ') }) : '',
      ];
      setMessage({ card: 'mfp', text: text.filter(Boolean).join(' ') });
    } catch (e) {
      setMessage({ card: 'mfp', text: (e as Error).message, error: true });
    } finally {
      if (mfpRef.current) mfpRef.current.value = '';
    }
  }

  async function deleteAll() {
    if (!confirm(t('settings.deleteAllConfirm'))) return;
    setDeleting(true);
    // Also remove the shared days and the backup from the server, and carry on if it can't be reached.
    await stopSharing().catch(() => {});
    await turnOffBackup().catch(() => {});
    await disconnectClaude().catch(() => {});
    await deleteAllData();
    location.reload();
  }

  async function askPersist() {
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
  }

  return (
    <>
      {demo && (
        <section className="card">
          <p className="hint">{t('demo.sharingOff')}</p>
        </section>
      )}
      <BackupSettings settings={settings} available={!demo && !!apiUrl()} />
      <section className="card form" hidden={demo}>
        <p className="hint">{t('settings.dataHint')}</p>
        <div className="button-row even">
          <button className="btn secondary" onClick={doExport}>
            {t('settings.export')}
          </button>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}>
            {t('settings.import')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => e.currentTarget.files?.[0] && doImport(e.currentTarget.files[0])}
          />
        </div>
        <Notice message={message} card="data" />
        {persisted === false && (
          <p className="hint">
            {t('settings.mayClear')}{' '}
            <button className="link" onClick={askPersist}>
              {t('settings.askKeep')}
            </button>
          </p>
        )}
        {persisted && <p className="hint">{t('settings.kept')}</p>}
      </section>

      {!demo && (
        <>
          <h3 className="section-title">{t('mfp.title')}</h3>
          <section className="card form">
            <p className="hint">{t('mfp.hint')}</p>
            <button className="btn secondary wide" onClick={() => mfpRef.current?.click()}>
              {t('mfp.import')}
            </button>
            <input
              ref={mfpRef}
              type="file"
              accept=".zip,.csv,application/zip,text/csv"
              multiple
              hidden
              onChange={(e) => e.currentTarget.files?.length && doMfpImport(e.currentTarget.files)}
            />
            <Notice message={message} card="mfp" />
          </section>
        </>
      )}

      {/* Kept at the very bottom, away from the export buttons. */}
      {!demo && (
        <button className="btn danger-text wide delete-all" disabled={deleting} onClick={deleteAll}>
          {t(deleting ? 'settings.deleting' : 'settings.deleteAll')}
        </button>
      )}
    </>
  );
}

function AboutPage({ demo }: { demo: boolean }) {
  const { table } = useMatvaretabellen();

  return (
    <>
      <section className="card about">
        <p>
          {t('settings.aboutMvt1')}
          <a href="https://www.matvaretabellen.no" target="_blank" rel="noreferrer">
            Matvaretabellen
          </a>
          {t('settings.aboutMvt2')}
          {table?.fetchedAt ? t('settings.downloaded', { date: table.fetchedAt }) : ''}.
        </p>
        <p>
          {t('settings.aboutProducts1')}
          <a href="https://vetduat.no" target="_blank" rel="noreferrer">
            VetDuAt
          </a>
          {', '}
          <a href="https://kassal.app" target="_blank" rel="noreferrer">
            Kassalapp
          </a>
          {t('settings.and')}
          <a href="https://openfoodfacts.org" target="_blank" rel="noreferrer">
            Open Food Facts
          </a>
          {t('settings.aboutProducts2')}
        </p>
        <p>{t('settings.aboutLocal')}</p>
        <p className="muted">
          Matlogg {__APP_VERSION__} ·{' '}
          <a href={`https://github.com/bassepeder/matlogg/commit/${__APP_COMMIT__}`} target="_blank" rel="noreferrer">
            {__APP_COMMIT__}
          </a>
        </p>
      </section>

      <h3 className="section-title">{t('demo.title')}</h3>
      <section className="card form">
        <p className="hint">{t(demo ? 'demo.inIntro' : 'demo.intro')}</p>
        {demo ? (
          <button className="btn primary wide" onClick={() => exitDemo(() => db.delete())}>
            {t('demo.exitLong')}
          </button>
        ) : (
          <button className="btn secondary wide" onClick={enterDemo}>
            {t('demo.enter')}
          </button>
        )}
      </section>
    </>
  );
}
