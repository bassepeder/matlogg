import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';

import { Calendar } from '../components/Calendar';
import { Thumb } from '../components/FoodRow';
import { FriendDay, PersonHead } from '../components/FriendDay';
import { Icon } from '../components/Icon';
import { BottomNav } from '../components/Layout';
import { PeopleRow, PeopleSwipe, usePeople, type PersonChip } from '../components/People';
import { SaveMealSheet } from '../components/SaveMealSheet';
import { Summary } from '../components/Summary';
import { SwipeRow } from '../components/SwipeRow';
import { TrainingDay } from '../components/TrainingDay';
import { backupNudge, nudgeDue } from '../lib/autobackup';
import { addDays, dayLabel, mealForTime, todayISO } from '../lib/dates';
import { copyEntries, DEFAULT_SETTINGS, db, notYetCopied } from '../lib/db';
import { enterDemo, isDemo } from '../lib/demo';
import { amountLabel, entryTitle, groupEntries } from '../lib/entries';
import { hasPicture } from '../lib/foodEmoji';
import { LOGGED_DAYS, loggedDates, setPerson, sharedStreak, sharedWindow, toEntries } from '../lib/friends';
import { useOnce, useSettingsState, useToday } from '../lib/hooks';
import { t } from '../lib/i18n';
import { apiUrl } from '../lib/lookup';
import { MFP_FOOD_ID } from '../lib/mfp';
import { entryNutrients, fmt, fmtKcal, goalsOn, sum } from '../lib/nutrition';
import { closeAndReplace, push, replace } from '../lib/router';
import { findSaved } from '../lib/savedMeals';
import { mealLabel, mealsOf, type Entry, type MealId } from '../lib/types';
import { mealSignature, usualMeal, usualNames } from '../lib/usual';

// imported MyFitnessPal meals are only totals
const canLogAgain = (e: Entry) => e.foodId !== MFP_FOOD_ID;

const PUT_OFF_KEY = 'matlogg.backupNudge';
type PutOff = { on: boolean; code: number; at: number };
function readPutOff(): PutOff {
  try {
    const saved = JSON.parse(localStorage.getItem(PUT_OFF_KEY) ?? 'null') as Partial<PutOff> | null;
    return { on: !!saved?.on, code: Number(saved?.code) || 0, at: Number(saved?.at) || 0 };
  } catch {
    return { on: true, code: 2, at: 0 };
  }
}

export function DiaryView({ date }: { date: string }) {
  const settings = useSettingsState();
  const entries = useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date]);
  const loaded = settings !== undefined && entries !== undefined;
  const goals = goalsOn(settings ?? DEFAULT_SETTINGS, date);
  const trainingDay = <TrainingDay settings={settings ?? DEFAULT_SETTINGS} date={date} />;
  const meals = mealsOf(settings ?? DEFAULT_SETTINGS);
  // Entries under a meal that has since been removed still get a section.
  const orphanMeals = [...new Set((entries ?? []).map((e) => e.meal))].filter((id) => !meals.some((m) => m.id === id));
  const sections: MealId[] = [...meals.map((m) => m.id), ...orphanMeals];
  const parts = (entries ?? []).map(entryNutrients);
  const totals = sum(parts);
  const isToday = date === todayISO();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const once = useOnce();
  const yesterday = useLiveQuery(
    () => db.entries.where('date').equals(addDays(date, -1)).filter(canLogAgain).sortBy('createdAt'),
    [date],
  );
  const history = useLiveQuery(
    () => db.entries.where('date').between(addDays(date, -30), date, true, false).filter(canLogAgain).toArray(),
    [date],
  );

  const [undo, setUndo] = useState<{ entries: Entry[]; name: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  async function remove(list: Entry[], name: string) {
    const ids = list.map((e) => e.id).filter((id): id is number => id != null);
    if (!ids.length) return;
    await db.entries.bulkDelete(ids);
    setUndo({ entries: list, name });
  }

  async function restore() {
    if (!undo) return;
    await db.entries.bulkPut(undo.entries);
    setUndo(null);
  }

  // A recipe's own photo is never shown here.
  const showImages = !!settings?.diaryImages;
  const pinGoals = !!settings?.pinGoals;
  const images = useLiveQuery(async () => {
    const map = new Map<string, string>();
    if (!showImages) return map;
    const ids = [
      ...new Set((await db.entries.where('date').equals(date).toArray()).map((e) => e.foodId).filter(Boolean)),
    ];
    const foods = await db.foods.bulkGet(ids);
    for (const f of foods) if (f?.image && f.source !== 'recipe') map.set(f.id, f.image);
    return map;
  }, [date, showImages]);

  const friends = settings?.friends ?? [];
  const today = useToday();
  const { friend, slots, index } = usePeople(friends);
  const slotOf = (feed: string) => slots.find((s) => s.feed === feed && s.date === date);
  const shared = sharedWindow(today);
  const myDays = useLiveQuery(
    async () =>
      new Set(
        (await db.entries
          .where('date')
          .between(addDays(shared[0], -LOGGED_DAYS), shared[0], true, true)
          .uniqueKeys()) as string[],
      ),
    [shared[0]],
  );
  const chips: PersonChip[] = [
    { feed: null, name: '', progress: entries?.length && goals.kcal > 0 ? totals.kcal / goals.kcal : undefined },
    ...friends.map((f) => {
      const day = slotOf(f.feed)?.day;
      const kcal = sum(toEntries(day, date).map(entryNutrients)).kcal;
      return {
        feed: f.feed,
        name: f.name,
        progress: day?.entries.length && day.goals.kcal > 0 ? kcal / day.goals.kcal : undefined,
      };
    }),
  ];

  const empty = useLiveQuery(async () => (await db.entries.count()) === 0 && (await db.foods.count()) === 0, []);
  const [declined, setDeclined] = useState(() => {
    try {
      return localStorage.getItem('matlogg.demoOffer') === 'no';
    } catch {
      return true;
    }
  });
  const showOffer = !!empty && !declined && !isDemo();
  const dismissOffer = () => {
    setDeclined(true);
    try {
      localStorage.setItem('matlogg.demoOffer', 'no');
    } catch {}
  };

  const loggedDays = useLiveQuery(async () => (await db.entries.orderBy('date').uniqueKeys()).length, []);
  const [putOff, setPutOff] = useState(() => readPutOff());
  const wanted =
    isDemo() || !settings || !apiUrl() || loggedDays == null ? null : backupNudge(settings.backup, loggedDays);
  const nudge =
    wanted === 'on'
      ? putOff.on
        ? null
        : wanted
      : wanted === 'code'
        ? nudgeDue(putOff.code, putOff.at)
          ? wanted
          : null
        : null;
  const laterNudge = () => {
    const next = nudge === 'on' ? { ...putOff, on: true } : { ...putOff, code: putOff.code + 1, at: Date.now() };
    setPutOff(next);
    try {
      localStorage.setItem(PUT_OFF_KEY, JSON.stringify(next));
    } catch {}
  };

  const [saving, setSaving] = useState<MealId>();
  const [copied, setCopied] = useState<{ ids: number[]; meal: string } | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 6000);
    return () => clearTimeout(timer);
  }, [copied]);
  async function undoCopy() {
    if (!copied) return;
    await db.entries.bulkDelete(copied.ids);
    setCopied(null);
  }

  return (
    <>
      <header className="topbar">
        <span />
        <div className="date-nav">
          <button className="icon-btn" aria-label={t('day.prev')} onClick={() => replace(`/day/${addDays(date, -1)}`)}>
            <Icon name="prev" />
          </button>
          <button
            className="topbar-title date-title"
            onClick={() => setCalendarOpen(true)}
            aria-haspopup="dialog"
            aria-label={`${dayLabel(date)}, ${t('cal.open')}`}
          >
            {dayLabel(date)}
            <Icon name="calendar" size={16} />
          </button>
          <button className="icon-btn" aria-label={t('day.next')} onClick={() => replace(`/day/${addDays(date, 1)}`)}>
            <Icon name="next" />
          </button>
        </div>
        <button className="icon-btn" aria-label={t('nav.settings')} onClick={() => push('/settings')}>
          <Icon name="settings" />
        </button>
      </header>

      {calendarOpen && (
        <Calendar
          date={date}
          kcalGoalOn={(iso) => goalsOn(settings ?? DEFAULT_SETTINGS, iso).kcal}
          onClose={() => setCalendarOpen(false)}
          onPick={(iso) => closeAndReplace(iso === todayISO() ? '/' : `/day/${iso}`)}
        />
      )}

      <main className="page with-nav" style={loaded ? undefined : { visibility: 'hidden' }}>
        {friends.length > 0 ? (
          <>
            <PeopleRow people={chips} active={friend?.feed ?? null} />
            <PeopleSwipe index={index} feeds={[null, ...friends.map((f) => f.feed)]}>
              {[
                <Summary key="me" parts={parts} goals={goals} pinGoals={pinGoals} footer={trainingDay} />,
                ...friends.map((f) => {
                  if (f.gone) {
                    return (
                      <section key={f.feed} className="card summary">
                        <PersonHead friend={f} />
                      </section>
                    );
                  }
                  const theirs = slots.filter((s) => s.feed === f.feed);
                  const day = slotOf(f.feed)?.day;
                  const streak = myDays ? sharedStreak(myDays, loggedDates(theirs), today) : 0;
                  const updated = slotOf(f.feed)?.updated ?? Math.max(0, ...theirs.map((s) => s.updated));
                  return (
                    <Summary
                      key={f.feed}
                      parts={toEntries(day, date).map(entryNutrients)}
                      goals={
                        day?.goals ??
                        theirs
                          .map((s) => s.day?.goals)
                          .filter((g) => !!g)
                          .pop() ??
                        goals
                      }
                      pinGoals={pinGoals}
                      header={<PersonHead friend={f} updated={updated || undefined} />}
                      footer={
                        streak >= 2 ? <p className="streak">🔥 {t('friends.streak', { n: streak })}</p> : undefined
                      }
                    />
                  );
                }),
              ]}
            </PeopleSwipe>
          </>
        ) : (
          <Summary parts={parts} goals={goals} pinGoals={pinGoals} footer={trainingDay} />
        )}

        {nudge && !showOffer && (
          <section className="card demo-offer">
            <p>{nudge === 'on' ? t('backup.nudgeOn', { n: loggedDays ?? 0 }) : t('backup.nudgeCode')}</p>
            <div className="button-row">
              <button className="btn primary" onClick={() => push('/settings/data')}>
                {nudge === 'on' ? t('backup.nudgeOnAction') : t('backup.nudgeCodeAction')}
              </button>
              <button className="btn secondary" onClick={laterNudge}>
                {t('backup.nudgeLater')}
              </button>
            </div>
          </section>
        )}

        {showOffer && !friend && (
          <section className="card demo-offer">
            <p>{t('demo.offer')}</p>
            <div className="button-row">
              <button className="btn primary" onClick={enterDemo}>
                {t('demo.enter')}
              </button>
              <button className="btn secondary" onClick={dismissOffer}>
                {t('demo.offerDismiss')}
              </button>
            </div>
          </section>
        )}

        {friend && (
          <>
            <FriendDay
              friend={friend}
              slot={slotOf(friend.feed)}
              date={date}
              today={today}
              myMeals={meals}
              showImages={showImages}
              onCopied={(ids, meal) => setCopied({ ids, meal })}
            />
            <button className="add-link back-to-mine" onClick={() => setPerson(null)}>
              <Icon name="prev" size={18} /> {t('friends.backToMine')}
            </button>
          </>
        )}

        {!friend &&
          sections.map((meal) => {
            const list = (entries ?? []).filter((e) => e.meal === meal);
            const mealTotals = sum(list.map(entryNutrients));
            // Only what isn't logged today yet.
            const sameAsYesterday = notYetCopied(
              (yesterday ?? []).filter((e) => e.meal === meal),
              list,
            );
            const withImages = showImages && list.some((e) => hasPicture(images?.get(e.foodId), e.name, e.foodId));
            const thumb = (e: Entry) => (withImages ? { image: images?.get(e.foodId) } : undefined);
            // Don't offer the usual meal if yesterday's line already offers the same thing.
            const usual = list.length === 0 && history ? usualMeal(history, meal) : null;
            const again = list.filter(canLogAgain);
            const saved = findSaved(settings?.savedMeals ?? [], again);
            const showUsual = usual && mealSignature(usual.entries) !== mealSignature(sameAsYesterday);
            return (
              <section key={meal} className="card meal">
                <div className="meal-head">
                  <h2>{mealLabel(meal, meals)}</h2>
                  <span className="muted">{list.length ? `${fmtKcal(mealTotals.kcal)} kcal` : ''}</span>
                  {/* One food or recipe is just as quick to add from the search. */}
                  {groupEntries(again).length > 1 && (
                    <button
                      className={`meal-save${saved ? ' on' : ''}`}
                      aria-label={t(saved ? 'saved.edit' : 'saved.save')}
                      onClick={() => setSaving(meal)}
                    >
                      <Icon name="bookmark" size={19} />
                    </button>
                  )}
                </div>
                {saving === meal && (
                  <SaveMealSheet
                    entries={again}
                    saved={saved}
                    suggestion={mealLabel(meal, meals)}
                    onClose={() => setSaving(undefined)}
                  />
                )}
                {list.length > 0 && (
                  <div className="meal-macros">
                    {(['protein', 'carbs', 'fat'] as const).map((k) => (
                      <span key={k} className={k}>
                        {fmt(mealTotals[k])} g {t(`macro.${k}Short`)}
                      </span>
                    ))}
                  </div>
                )}
                {list.length > 0 && (
                  <ul className="list">
                    {groupEntries(list).map((item) => {
                      if (!Array.isArray(item))
                        return (
                          <EntryRow
                            key={item.id}
                            e={item}
                            thumb={thumb(item)}
                            onDelete={() => remove([item], entryTitle(item))}
                          />
                        );
                      const name = item[0].recipeName ?? '';
                      return (
                        <li key={item[0].group} className="recipe-group">
                          <ul className="list">
                            <SwipeRow
                              deleteLabel={t('diary.deleteRecipe', { name })}
                              onDelete={() => remove(item, name)}
                            >
                              <button
                                className="row group-head"
                                onClick={() => push(`/group/${date}/${encodeURIComponent(item[0].group!)}`)}
                                aria-label={t('group.open', { name })}
                              >
                                <span className="row-main">
                                  <span className="row-sub">{t('diary.fromRecipe', { name })}</span>
                                </span>
                                <span className="row-sub">
                                  {fmtKcal(sum(item.map(entryNutrients)).kcal)} kcal <Icon name="next" size={14} />
                                </span>
                              </button>
                            </SwipeRow>
                            {item.map((e) => (
                              <EntryRow
                                key={e.id}
                                e={e}
                                inGroup
                                thumb={thumb(e)}
                                onDelete={() => remove([e], entryTitle(e))}
                              />
                            ))}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button className="add-link" onClick={() => push(`/add/${date}/${meal}`)}>
                  <Icon name="plus" size={18} /> {t('diary.addFood')}
                </button>
                {showUsual && (
                  <button className="add-link secondary" onClick={() => once(() => copyEntries(usual.entries, date))}>
                    <Icon name="bolt" size={18} />{' '}
                    {t('diary.usual', {
                      names: usualNames(usual.entries),
                      kcal: fmtKcal(sum(usual.entries.map(entryNutrients)).kcal),
                    })}
                  </button>
                )}
                {sameAsYesterday.length > 0 && (
                  <button className="add-link secondary" onClick={() => once(() => copyEntries(sameAsYesterday, date))}>
                    <Icon name="copy" size={18} />{' '}
                    {t('diary.copyYesterday', {
                      count: sameAsYesterday.length,
                      kcal: fmtKcal(sum(sameAsYesterday.map(entryNutrients)).kcal),
                    })}
                  </button>
                )}
              </section>
            );
          })}
      </main>

      {copied && (
        <div className="snackbar" role="status">
          <span>{t('friends.copied', { meal: copied.meal })}</span>
          <button onClick={undoCopy}>{t('diary.undo')}</button>
        </div>
      )}

      {undo && (
        <div className="snackbar" role="status">
          <span>{t('diary.deleted', { name: undo.name })}</span>
          <button onClick={restore}>{t('diary.undo')}</button>
        </div>
      )}

      {!friend && (
        <button
          className="fab"
          aria-label={t('diary.addFood')}
          onClick={() => push(`/add/${date}/${isToday ? mealForTime(new Date(), meals) : meals[meals.length - 1].id}`)}
        >
          <Icon name="plus" size={28} />
        </button>
      )}
      <BottomNav active="diary" />
    </>
  );
}

function EntryRow({
  e,
  inGroup,
  thumb,
  onDelete,
}: {
  e: Entry;
  inGroup?: boolean;
  thumb?: { image?: string };
  onDelete: () => void;
}) {
  const sub = [e.brand, amountLabel(e)].filter(Boolean).join(' · ');
  return (
    <SwipeRow deleteLabel={t('diary.delete')} onDelete={onDelete}>
      <button className={inGroup ? 'row in-group' : 'row'} onClick={() => push(`/entry/${e.id}`)}>
        {thumb && <Thumb src={thumb.image} name={e.name} id={e.foodId} />}
        <span className="row-main">
          <span className="row-title">{entryTitle(e)}</span>
          {sub && <span className="row-sub">{sub}</span>}
        </span>
        <span className="row-value">{fmtKcal(entryNutrients(e).kcal)}</span>
      </button>
    </SwipeRow>
  );
}
