import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';

import { PersonHead } from '../components/FriendDay';
import { Icon } from '../components/Icon';
import { BottomNav, MealPicker } from '../components/Layout';
import { PeopleRow, usePeople, type PersonChip } from '../components/People';
import { Bar } from '../components/Summary';
import { fmtDelta, fmtMetric, trendAt, weightTrend } from '../lib/body';
import { addDays, dayLabel, fromISODate, weekdayNames } from '../lib/dates';
import { db, DEFAULT_SETTINGS } from '../lib/db';
import { toEntries } from '../lib/friends';
import { useSettingsState, useToday } from '../lib/hooks';
import { locale, t } from '../lib/i18n';
import { entryNutrients, fmt, fmtKcal, resolveGoals, sum } from '../lib/nutrition';
import { push, replace } from '../lib/router';
import type { Entry } from '../lib/types';
import { isoWeek, periodStats, weekDays, weekStart, weekStats, type DayStats } from '../lib/week';

const isOver = (kcal: number, goal: number) => goal > 0 && kcal > goal * 1.02;

// These must match .week-bar-area and .week-day in the CSS.
const PLOT_H = 150;
const LABEL_H = 34;

type Mode = 'week' | 'month' | 'quarter';
const MODES: Mode[] = ['week', 'month', 'quarter'];
const WEEKS: Record<Mode, number> = { week: 1, month: 4, quarter: 13 };
const MODE_KEY = 'matlogg.weekMode';

function readMode(): Mode {
  try {
    const v = localStorage.getItem(MODE_KEY) as Mode | null;
    return v && MODES.includes(v) ? v : 'week';
  } catch {
    return 'week';
  }
}

export function WeekView({ date }: { date: string }) {
  const today = useToday();
  const [mode, setModeState] = useState<Mode>(readMode);
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };
  const settings = useSettingsState();
  const ownGoals = resolveGoals((settings ?? DEFAULT_SETTINGS).goals);
  const start = weekStart(date);
  const days = weekDays(start);
  const own = useLiveQuery(() => db.entries.where('date').between(days[0], days[6], true, true).toArray(), [start]);

  const friends = settings?.friends ?? [];
  const { friend, slots } = usePeople(friends);
  const theirs = friend ? slots.filter((s) => s.feed === friend.feed && s.day) : [];
  const entries = friend ? theirs.filter((s) => days.includes(s.date)).flatMap((s) => toEntries(s.day, s.date)) : own;
  const theirGoals = theirs.map((s) => s.day!.goals).pop();
  const goals = friend && theirGoals ? { ...ownGoals, ...theirGoals } : ownGoals;
  const stats = weekStats(entries ?? [], start, today);
  const average = (list: { date: string; kcal: number }[], goal: number) => {
    const done = list.filter((d) => d.date < today && d.kcal > 0);
    return done.length && goal > 0 ? done.reduce((s, d) => s + d.kcal, 0) / done.length / goal : undefined;
  };
  const kcalByDay = (list: Entry[]) =>
    days.map((day) => ({ date: day, kcal: sum(list.filter((e) => e.date === day).map(entryNutrients)).kcal }));
  const chips: PersonChip[] = [
    { feed: null, name: '', progress: average(kcalByDay(own ?? []), ownGoals.kcal) },
    ...friends.map((f) => {
      const mine = slots.filter((s) => s.feed === f.feed && s.day);
      const list = mine.filter((s) => days.includes(s.date)).flatMap((s) => toEntries(s.day, s.date));
      return {
        feed: f.feed,
        name: f.name,
        progress: average(kcalByDay(list), mine.map((s) => s.day!.goals.kcal).pop() ?? 0),
      };
    }),
  ];
  const isCurrent = start === weekStart(today);

  const firstDay = addDays(start, -7 * (WEEKS[mode] - 1));
  const range = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).formatRange(
    fromISODate(firstDay),
    fromISODate(days[6]),
  );
  const go = (weeks: number) => {
    const next = addDays(start, weeks * 7);
    replace(next === weekStart(today) ? '/week' : `/week/${next}`);
  };

  return (
    <>
      <header className="topbar">
        <button className="icon-btn" aria-label={t('week.prev')} onClick={() => go(-1)}>
          <Icon name="prev" />
        </button>
        <div className="topbar-title week-title">
          {mode !== 'week'
            ? t('week.weeks', { n: WEEKS[mode] })
            : isCurrent
              ? t('week.this')
              : t('week.number', { n: isoWeek(start) })}
          <small>{range}</small>
        </div>
        <button className="icon-btn" aria-label={t('week.next')} onClick={() => go(1)} disabled={isCurrent}>
          <Icon name="next" />
        </button>
      </header>

      <main className="page with-nav" style={own && settings ? undefined : { visibility: 'hidden' }}>
        <div className="week-mode">
          <MealPicker
            label={t('week.modeAria')}
            value={mode}
            onChange={setMode}
            options={MODES.map((m) => ({ id: m, label: t(`week.mode.${m}`) }))}
          />
        </div>
        {mode === 'week' ? (
          <>
            {friends.length > 0 && <PeopleRow people={chips} active={friend?.feed ?? null} />}
            <AverageCard
              stats={stats}
              goals={goals}
              past={!stats.days.some((d) => d.open)}
              header={
                friend ? (
                  <PersonHead friend={friend} updated={Math.max(0, ...theirs.map((s) => s.updated)) || undefined} />
                ) : undefined
              }
            />
            <WeekChart days={stats.days} goal={goals.kcal} />
            <DayList days={stats.days} goal={goals.kcal} />
          </>
        ) : (
          <Period
            key={`${mode}-${start}`}
            lastStart={start}
            weeks={WEEKS[mode]}
            today={today}
            goals={ownGoals}
            onPickWeek={(weekOf) => {
              setMode('week');
              replace(weekOf === weekStart(today) ? '/week' : `/week/${weekOf}`);
            }}
          />
        )}
      </main>
      <BottomNav active="week" />
    </>
  );
}

// This is always your own data, since friends only share two weeks.
function Period({
  lastStart,
  weeks,
  today,
  goals,
  onPickWeek,
}: {
  lastStart: string;
  weeks: number;
  today: string;
  goals: ReturnType<typeof resolveGoals>;
  onPickWeek: (start: string) => void;
}) {
  const first = addDays(lastStart, -7 * (weeks - 1));
  const last = addDays(lastStart, 6);
  const entries = useLiveQuery(
    () => db.entries.where('date').between(first, last, true, true).toArray(),
    [first, last],
  );
  const body = useLiveQuery(() => db.body.toArray(), []);
  if (!entries || !body) return null;

  const stats = periodStats(entries, lastStart, weeks, today, goals.kcal);
  const series = weightTrend(body);
  const end = last < today ? last : today;
  const from = series.length && series[0].date > first ? series[0].date : first;
  const w0 = trendAt(series, from);
  const w1 = trendAt(series, end);
  const max = Math.max(goals.kcal * 1.25, ...stats.weeks.map((w) => w.average?.kcal ?? 0), 1);

  return (
    <>
      <AverageCard stats={{ days: [], average: stats.average, counted: stats.counted }} goals={goals} past />
      {stats.counted > 0 && (
        <ul className="list card">
          <li>
            <div className="row">
              <span className="row-main">
                <span className="row-title">{t('week.within')}</span>
              </span>
              <span className="row-value">{t('week.withinValue', { n: stats.within, total: stats.counted })}</span>
            </div>
          </li>
          {w0 != null && w1 != null && from < end && (
            <li>
              <div className="row">
                <span className="row-main">
                  <span className="row-title">{t('week.trendWeight')}</span>
                  <span className="row-sub">
                    {fmtMetric('weight', w0)} → {fmtMetric('weight', w1)} kg
                  </span>
                </span>
                <span className="row-value">
                  {fmtDelta('weight', w1 - w0)}
                  <small> kg</small>
                </span>
              </div>
            </li>
          )}
        </ul>
      )}
      <section className="card week-chart">
        <h3 className="section-title inline">{t('week.perWeekTitle')}</h3>
        <div className={`week-plot${weeks > 6 ? ' dense' : ''}`} role="group">
          <div
            className="week-goal"
            style={{ bottom: `calc(${LABEL_H}px + ${(goals.kcal / max) * PLOT_H}px)` }}
            aria-hidden="true"
          >
            <span>{t('week.goalLine', { kcal: fmtKcal(goals.kcal) })}</span>
          </div>
          {stats.weeks.map((w) => {
            const kcal = w.average?.kcal ?? 0;
            const over = isOver(kcal, goals.kcal);
            const n = isoWeek(w.start);
            return (
              <button
                key={w.start}
                className="week-col"
                onClick={() => onPickWeek(w.start)}
                aria-label={`${t('week.number', { n })}: ${w.average ? `${fmtKcal(kcal)} kcal` : t('week.nothing')}`}
              >
                <span className="week-bar-area">
                  {w.average && (
                    <span className={`week-bar${over ? ' over' : ''}`} style={{ height: `${(kcal / max) * 100}%` }} />
                  )}
                  <span className="week-tip" aria-hidden="true">
                    {w.average ? `${fmtKcal(kcal)} kcal` : '–'}
                  </span>
                </span>
                <span className="week-day" aria-hidden="true">
                  {n}
                  <small>
                    {new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'numeric' }).format(
                      fromISODate(w.start),
                    )}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
        <p className="hint">{t('week.perWeekHint')}</p>
      </section>
    </>
  );
}

function AverageCard({
  stats,
  goals,
  past,
  header,
}: {
  stats: ReturnType<typeof weekStats>;
  goals: ReturnType<typeof resolveGoals>;
  past: boolean;
  header?: ReactNode;
}) {
  const avg = stats.average;
  if (!avg) {
    return (
      <section className="card week-average">
        {header}
        <p className="empty">{past ? t('week.emptyWeek') : t('week.noAverage')}</p>
      </section>
    );
  }
  const diff = Math.round(avg.kcal - goals.kcal);
  const macros = [
    { key: 'protein', label: t('macro.protein'), value: avg.protein, goal: goals.protein },
    { key: 'carbs', label: t('macro.carbs'), value: avg.carbs, goal: goals.carbs },
    { key: 'fat', label: t('macro.fat'), value: avg.fat, goal: goals.fat },
  ];
  return (
    <section className="card summary week-average" aria-label={t('week.averageAria')}>
      {header}
      <div className="summary-kcal">
        <div>
          <div className={`big-number${isOver(avg.kcal, goals.kcal) ? ' over' : ''}`}>{fmtKcal(avg.kcal)}</div>
          <div className="muted">{t('week.kcalPerDay')}</div>
        </div>
        <div className="summary-side muted">
          <div>
            <strong>{fmtKcal(Math.abs(diff))}</strong> {diff > 0 ? t('week.overGoal') : t('week.underGoal')}
          </div>
          <div>
            <strong>{fmtKcal(goals.kcal)}</strong> {t('summary.goal')}
          </div>
        </div>
      </div>
      <Bar value={avg.kcal} goal={goals.kcal} kind="kcal" />
      <div className="macros">
        {macros.map((m) => (
          <div key={m.key} className="macro">
            <div className="macro-head">
              <span>{m.label}</span>
              <span className="muted">
                {fmt(m.value)} / {fmt(m.goal)} g
              </span>
            </div>
            <Bar value={m.value} goal={m.goal} kind={m.key} />
          </div>
        ))}
      </div>
      <p className="hint">
        {stats.counted === 1 ? t('week.averageHintOne') : t('week.averageHint', { n: stats.counted })}
      </p>
    </section>
  );
}

// There's only one series, so no legend. The list below has the exact numbers.
function WeekChart({ days, goal }: { days: DayStats[]; goal: number }) {
  const max = Math.max(goal * 1.25, ...days.map((d) => d.totals.kcal), 1);
  const names = weekdayNames();
  return (
    <section className="card week-chart">
      <h3 className="section-title inline">{t('week.chartTitle')}</h3>
      <div className="week-plot" role="group">
        <div
          className="week-goal"
          style={{ bottom: `calc(${LABEL_H}px + ${(goal / max) * PLOT_H}px)` }}
          aria-hidden="true"
        >
          <span>{t('week.goalLine', { kcal: fmtKcal(goal) })}</span>
        </div>
        {days.map((d, i) => {
          const kcal = d.totals.kcal;
          const over = isOver(kcal, goal);
          const label = `${dayLabel(d.iso)}: ${d.logged ? `${fmtKcal(kcal)} kcal${over ? `, ${t('cal.over').toLocaleLowerCase(locale())}` : ''}` : t('week.nothing')}`;
          return (
            <button
              key={d.iso}
              className={`week-col${d.open ? ' open' : ''}`}
              onClick={() => push(`/day/${d.iso}`)}
              aria-label={label}
            >
              <span className="week-bar-area">
                {d.logged && (
                  <span className={`week-bar${over ? ' over' : ''}`} style={{ height: `${(kcal / max) * 100}%` }} />
                )}
                <span className="week-tip" aria-hidden="true">
                  {d.logged ? `${fmtKcal(kcal)} kcal` : '–'}
                </span>
              </span>
              <span className="week-day" aria-hidden="true">
                {names[i]}
                <small>{fromISODate(d.iso).getDate()}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function DayList({ days, goal }: { days: DayStats[]; goal: number }) {
  return (
    <ul className="list card">
      {days.map((d) => {
        const n = d.totals;
        const over = d.logged && isOver(n.kcal, goal);
        return (
          <li key={d.iso}>
            <button className="row" onClick={() => push(`/day/${d.iso}`)}>
              <span className="row-main">
                <span className="row-title">{capitalize(dayLabel(d.iso))}</span>
                <span className="row-sub">
                  {d.logged
                    ? `${fmt(n.protein)} g ${t('macro.proteinShort')} · ${fmt(n.carbs)} g ${t('macro.carbsShort')} · ${fmt(n.fat)} g ${t('macro.fatShort')}`
                    : t('week.nothing')}
                </span>
              </span>
              {d.logged && (
                <span className="row-value">
                  {fmtKcal(n.kcal)}
                  <small> kcal</small>
                  {over && <span className="week-over-tag">{t('cal.over')}</span>}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);
}
