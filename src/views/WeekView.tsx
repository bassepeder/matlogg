import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';

import { PersonHead } from '../components/FriendDay';
import { Icon } from '../components/Icon';
import { BottomNav, Segmented } from '../components/Layout';
import { PeopleRow, usePeople, type PersonChip } from '../components/People';
import { Bar } from '../components/Summary';
import { fmtDelta, fmtMetric, trendAt, weightTrend } from '../lib/body';
import { addDays, capitalize, dayLabel, fromISODate, weekdayNames } from '../lib/dates';
import { db, DEFAULT_SETTINGS } from '../lib/db';
import { toEntries } from '../lib/friends';
import { useSettingsState, useToday } from '../lib/hooks';
import { locale, t } from '../lib/i18n';
import { entryNutrients, fmt, fmtKcal, goalsOn, sum } from '../lib/nutrition';
import { push, replace } from '../lib/router';
import { store, stored } from '../lib/storage';
import type { Entry, Goals } from '../lib/types';
import { averageGoals, isoWeek, periodStats, weekDays, weekStart, weekStats, type DayStats } from '../lib/week';

const isOver = (kcal: number, goal: number) => goal > 0 && kcal > goal * 1.02;

// must match .week-bar-area and .week-day in the CSS
const PLOT_H = 150;
const LABEL_H = 34;

type Mode = 'week' | 'month' | 'quarter';
const MODES: Mode[] = ['week', 'month', 'quarter'];
const WEEKS: Record<Mode, number> = { week: 1, month: 4, quarter: 13 };
const MODE_KEY = 'matlogg.weekMode';

export function WeekView({ date }: { date: string }) {
  const today = useToday();
  const [mode, setModeState] = useState<Mode>(() => stored(MODE_KEY, MODES, 'week'));
  const setMode = (m: Mode) => {
    setModeState(m);
    store(MODE_KEY, m);
  };
  const settings = useSettingsState();
  const ownGoalsOn = (iso: string) => goalsOn(settings ?? DEFAULT_SETTINGS, iso);
  const start = weekStart(date);
  const days = weekDays(start);
  const own = useLiveQuery(() => db.entries.where('date').between(days[0], days[6], true, true).toArray(), [start]);

  const friends = settings?.friends ?? [];
  const { friend, slots } = usePeople(friends);
  const theirs = friend ? slots.filter((s) => s.feed === friend.feed && s.day) : [];
  const entries = friend ? theirs.filter((s) => days.includes(s.date)).flatMap((s) => toEntries(s.day, s.date)) : own;
  const theirGoals = theirs.map((s) => s.day!.goals).pop();
  const goalsFor = friend && theirGoals ? () => ({ ...ownGoalsOn(today), ...theirGoals }) : ownGoalsOn;
  const stats = weekStats(entries ?? [], start, today);
  const average = (list: { date: string; kcal: number }[], goal: number) => {
    const done = list.filter((d) => d.date < today && d.kcal > 0);
    return done.length && goal > 0 ? done.reduce((s, d) => s + d.kcal, 0) / done.length / goal : undefined;
  };
  const kcalByDay = (list: Entry[]) =>
    days.map((day) => ({ date: day, kcal: sum(list.filter((e) => e.date === day).map(entryNutrients)).kcal }));
  const chips: PersonChip[] = [
    {
      feed: null,
      name: '',
      progress: average(kcalByDay(own ?? []), averageGoals(weekStats(own ?? [], start, today).days, ownGoalsOn).kcal),
    },
    ...friends.map((f) => {
      const friendSlots = slots.filter((s) => s.feed === f.feed && s.day);
      const list = friendSlots.filter((s) => days.includes(s.date)).flatMap((s) => toEntries(s.day, s.date));
      return {
        feed: f.feed,
        name: f.name,
        progress: average(kcalByDay(list), friendSlots.map((s) => s.day!.goals.kcal).pop() ?? 0),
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
          <Segmented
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
              goals={averageGoals(stats.days, goalsFor)}
              empty={stats.days.some((d) => d.open) ? t('week.noAverage') : t('week.emptyWeek')}
              header={
                friend ? (
                  <PersonHead friend={friend} updated={Math.max(0, ...theirs.map((s) => s.updated)) || undefined} />
                ) : undefined
              }
            />
            <WeekChart days={stats.days} goalOn={(iso) => goalsFor(iso).kcal} />
            <DayList days={stats.days} goalOn={(iso) => goalsFor(iso).kcal} />
          </>
        ) : (
          <Period
            key={`${mode}-${start}`}
            lastStart={start}
            weeks={WEEKS[mode]}
            today={today}
            goalsFor={ownGoalsOn}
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

// Friends only share two weeks.
function Period({
  lastStart,
  weeks,
  today,
  goalsFor,
  onPickWeek,
}: {
  lastStart: string;
  weeks: number;
  today: string;
  goalsFor: (iso: string) => Goals;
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

  const stats = periodStats(entries, lastStart, weeks, today, goalsFor);
  const series = weightTrend(body);
  const end = last < today ? last : today;
  const from = series.length && series[0].date > first ? series[0].date : first;
  const w0 = trendAt(series, from);
  const w1 = trendAt(series, end);
  const max = Math.max(...stats.weeks.flatMap((w) => [w.goalKcal * 1.25, w.average?.kcal ?? 0]), 1);

  return (
    <>
      <AverageCard
        stats={{ days: [], average: stats.average, counted: stats.counted }}
        goals={stats.goals}
        empty={t('week.emptyPeriod')}
      />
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
          {w0 != null && w1 != null && from < end && series.some((p) => p.date >= from && p.date <= end) && (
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
          <GoalLines goals={stats.weeks.map((w) => w.goalKcal)} max={max} />
          {stats.weeks.map((w) => {
            const kcal = w.average?.kcal ?? 0;
            const over = isOver(kcal, w.goalKcal);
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
  empty,
  header,
}: {
  stats: ReturnType<typeof weekStats>;
  goals: Goals;
  empty: string;
  header?: ReactNode;
}) {
  const avg = stats.average;
  if (!avg) {
    return (
      <section className="card week-average">
        {header}
        <p className="empty">{empty}</p>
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

// One dashed line for each run of columns with the same goal.
function GoalLines({ goals, max }: { goals: number[]; max: number }) {
  const runs: { from: number; to: number; goal: number }[] = [];
  goals.forEach((goal, i) => {
    const last = runs.at(-1);
    if (last?.goal === goal) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, goal });
  });
  return (
    <>
      {runs.map((r, i) => (
        <div
          key={r.from}
          className="week-goal"
          style={{
            left: `${(r.from / goals.length) * 100}%`,
            right: `${(1 - r.to / goals.length) * 100}%`,
            bottom: `calc(${LABEL_H}px + ${(r.goal / max) * PLOT_H}px)`,
          }}
          aria-hidden="true"
        >
          {runs.length <= 2 && i === runs.length - 1 && <span>{t('week.goalLine', { kcal: fmtKcal(r.goal) })}</span>}
        </div>
      ))}
    </>
  );
}

// The list below has the exact numbers.
function WeekChart({ days, goalOn }: { days: DayStats[]; goalOn: (iso: string) => number }) {
  const max = Math.max(...days.flatMap((d) => [goalOn(d.iso) * 1.25, d.totals.kcal]), 1);
  const names = weekdayNames();
  return (
    <section className="card week-chart">
      <h3 className="section-title inline">{t('week.chartTitle')}</h3>
      <div className="week-plot" role="group">
        <GoalLines goals={days.map((d) => goalOn(d.iso))} max={max} />
        {days.map((d, i) => {
          const kcal = d.totals.kcal;
          const over = isOver(kcal, goalOn(d.iso));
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

function DayList({ days, goalOn }: { days: DayStats[]; goalOn: (iso: string) => number }) {
  return (
    <ul className="list card">
      {days.map((d) => {
        const n = d.totals;
        const over = d.logged && isOver(n.kcal, goalOn(d.iso));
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
