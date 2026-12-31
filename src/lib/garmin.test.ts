import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { exportBackup } from './backup';
import { addDays } from './dates';
import { db, DEFAULT_SETTINGS, getSettings, saveSettings } from './db';
import {
  connectGarmin,
  disconnectGarmin,
  energyDiffs,
  followEnergy,
  readWeighIns,
  readWorkoutDays,
  syncGarmin,
} from './garmin';
import { goalsOn } from './nutrition';

const TODAY = '2026-12-10'; // Thursday
const YESTERDAY = '2026-12-09';
const weighed = (date: string, weight: number, bodyFat?: number) => ({
  summaryDate: date,
  latestWeight: { weight, bodyFat },
});
const activity = (date: string, typeKey = 'running', duration = 2400) => ({
  startTimeLocal: `${date} 17:01:18`,
  duration,
  activityType: { typeKey },
});

let weights: unknown[];
let activities: unknown[];
let active: Map<string, number>;
let keyStatus: number;
const paths: string[] = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 10, 12) });
  vi.stubGlobal('location', { origin: 'http://localhost:5173' });
  weights = [];
  activities = [];
  active = new Map();
  keyStatus = 200;
  paths.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = url.split('/garmin')[1];
      paths.push(path);
      if (path.endsWith('/token')) return new Response('jwt', { status: keyStatus });
      if (path.startsWith('/weight')) return Response.json({ dailyWeightSummaries: weights });
      if (path.startsWith('/activitylist')) return Response.json(activities);
      return Response.json({
        data: [...active].map(([calendarDate, burnedActive]) => ({ calendarDate, calories: { burnedActive } })),
      });
    }),
  );
  await db.body.clear();
  await db.settings.clear();
  // Monday and Wednesday
  await saveSettings({ goals: { ...DEFAULT_SETTINGS.goals, training: { days: [0, 2], diff: 300 } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('reading Garmin data', () => {
  it('takes kilos or grams and drops a missing body fat', () => {
    expect(
      readWeighIns({
        dailyWeightSummaries: [weighed('2026-12-01', 80.42), weighed('2026-12-02', 80100, 18.25), weighed('x', 80)],
      }),
    ).toEqual([
      { date: '2026-12-01', weight: 80.42 },
      { date: '2026-12-02', weight: 80.1, fat: 18.25 },
    ]);
    expect(readWeighIns(null)).toEqual([]);
  });

  it('counts each day once and leaves out walks and short activities', () => {
    expect(
      readWorkoutDays([
        activity(TODAY),
        activity(TODAY, 'strength_training'),
        activity(YESTERDAY, 'casual_walking'),
        activity('2026-12-08', 'breathwork', 300),
      ]),
    ).toEqual([TODAY]);
  });
});

const usually = (kcal: number, days = 28) =>
  new Map(Array.from({ length: days }, (_, i) => [addDays(TODAY, -1 - i), kcal] as const));

describe('energy use against the usual', () => {
  it('moves both ways on finished days, but only up today', () => {
    const burned = usually(500, 40);
    burned.set(YESTERDAY, 220);
    burned.set(TODAY, 100);
    expect(energyDiffs(burned, YESTERDAY, TODAY)).toEqual({ [YESTERDAY]: -280, [TODAY]: 0 });
    burned.set(YESTERDAY, 500);
    burned.set(TODAY, 804);
    expect(energyDiffs(burned, YESTERDAY, TODAY)).toEqual({ [YESTERDAY]: 0, [TODAY]: 300 });
  });

  it('leaves the goal alone without a worn watch or a week to compare with', () => {
    expect(energyDiffs(usually(500), TODAY, TODAY)).toEqual({ [TODAY]: 0 });
    expect(energyDiffs(usually(500).set(YESTERDAY, 0), YESTERDAY, YESTERDAY)).toEqual({ [YESTERDAY]: 0 });
    expect(energyDiffs(usually(500, 6).set(TODAY, 900), TODAY, TODAY)).toEqual({ [TODAY]: 0 });
  });
});

describe('a calorie goal that follows Garmin', () => {
  const kcalOn = async (date: string) => goalsOn(await getSettings(), date).kcal;

  it('is off until turned on, and then replaces the training day goal', async () => {
    active = usually(500).set(TODAY, 750);
    await connectGarmin('key');
    expect(paths.some((p) => p.includes('dailysummaries'))).toBe(false);
    expect(await kcalOn(TODAY)).toBe(1910); // rest day

    await followEnergy(true);
    expect(await kcalOn(TODAY)).toBe(2250);
    expect(goalsOn(await getSettings(), TODAY).training).toBeUndefined();
    expect(await kcalOn(YESTERDAY)).toBe(2210); // still a training day
    expect(await kcalOn('2026-12-14')).toBe(2000);
  });

  it('gives today its old goal back when turned off, and keeps the days before', async () => {
    active = usually(500).set(TODAY, 750);
    await connectGarmin('key');
    await followEnergy(true);
    vi.setSystemTime(new Date(2026, 11, 11, 12));
    active.set('2026-12-11', 900);
    await syncGarmin();
    expect(await kcalOn('2026-12-11')).toBeGreaterThan(2300);

    await disconnectGarmin();
    expect(await kcalOn('2026-12-11')).toBe(1910);
    expect(await kcalOn(TODAY)).toBe(2250);
  });

  it('fills in every day after weeks away', async () => {
    active = usually(500);
    await connectGarmin('key');
    await followEnergy(true);
    for (let i = 0; i <= 30; i++) active.set(addDays(TODAY, i), 500);
    active.set('2026-12-12', 800);
    vi.setSystemTime(new Date(2027, 0, 9, 12));
    await syncGarmin();
    expect(paths.at(-1)).toBe('/usersummary-service/v2/dailysummaries?startDate=2026-11-12&endDate=2027-01-09');
    expect(await kcalOn('2026-12-12')).toBe(2300);
    expect((await getSettings()).garmin?.burn).toMatchObject({ date: '2027-01-09', kcal: 500, days: 28 });
  });

  it('keeps the goal and says how many days are missing with a new watch', async () => {
    active = usually(500, 3).set(TODAY, 900);
    await connectGarmin('key');
    await followEnergy(true);
    expect(await kcalOn(TODAY)).toBe(2000);
    expect((await getSettings()).garmin?.burn?.days).toBe(3);
  });

  it('survives an account without any data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => new Response(url.endsWith('/token') ? 'jwt' : null)),
    );
    await connectGarmin('empty');
    await followEnergy(true);
    expect(await kcalOn(TODAY)).toBe(2000);
    expect(await db.body.count()).toBe(0);
  });

  it('never lowers the goal below 1200', () => {
    const goals = { ...DEFAULT_SETTINGS.goals, kcal: 1500 };
    expect(goalsOn({ goals, energyDiffs: { [TODAY]: -600 } }, TODAY).kcal).toBe(1200);
    expect(goalsOn({ goals: { ...goals, kcal: 1100 }, energyDiffs: { [TODAY]: -600 } }, TODAY).kcal).toBe(1100);
  });
});

describe('syncing with Garmin', () => {
  it('fetches most of a year first, and after that from two weeks before the last sync', async () => {
    await connectGarmin('key');
    await syncGarmin(TODAY);
    await syncGarmin('2026-12-31');
    await syncGarmin('2028-01-01');
    expect(paths.filter((p) => p.startsWith('/weight'))).toEqual([
      '/weight-service/weight/range/2026-01-08/2026-12-10',
      '/weight-service/weight/range/2026-11-26/2026-12-10',
      '/weight-service/weight/range/2026-11-26/2026-12-31',
      '/weight-service/weight/range/2027-01-30/2028-01-01',
    ]);
  });

  it('keeps what was typed by hand and does not bring back a deleted weigh-in', async () => {
    await db.body.put({ date: YESTERDAY, weight: 81, waist: 90, updatedAt: 1 });
    weights = [weighed(YESTERDAY, 80, 18), weighed(TODAY, 79.8)];
    await connectGarmin('key');
    expect(await db.body.toArray()).toMatchObject([
      { date: YESTERDAY, weight: 81, waist: 90, fat: 18 },
      { date: TODAY, weight: 79.8 },
    ]);
    await db.body.delete(TODAY);
    await syncGarmin(TODAY);
    expect(await db.body.get(TODAY)).toBeUndefined();
  });

  it('marks a workout as a training day once, from the day it was connected', async () => {
    activities = [activity(TODAY), activity('2026-12-08')];
    await connectGarmin('key');
    expect((await getSettings()).flippedDays).toEqual([TODAY]);

    await saveSettings({ flippedDays: [] });
    await syncGarmin(TODAY);
    expect((await getSettings()).flippedDays).toEqual([]);
  });

  it('leaves planned training days alone, with or without a workout', async () => {
    await connectGarmin('key');
    activities = [activity(YESTERDAY)];
    await syncGarmin(TODAY);
    expect((await getSettings()).flippedDays).toEqual([]);
  });

  it('asks for a new key when Garmin rejects it, and carries on where it was', async () => {
    weights = [weighed(TODAY, 80)];
    await connectGarmin('old');
    vi.setSystemTime(new Date(2026, 11, 12, 12));
    keyStatus = 401;
    await expect(syncGarmin(TODAY)).rejects.toThrow();
    expect((await getSettings()).garmin).toMatchObject({ key: 'old', rejected: true });

    keyStatus = 200;
    await connectGarmin('new');
    expect((await getSettings()).garmin).toMatchObject({ key: 'new', weighed: [TODAY], rejected: undefined });
  });

  it('does not save a key Garmin rejects', async () => {
    keyStatus = 401;
    await expect(connectGarmin('wrong')).rejects.toThrow();
    expect((await getSettings()).garmin).toBeUndefined();
  });

  it('leaves the key out of an exported file', async () => {
    await connectGarmin('secret-key');
    expect(await (await exportBackup()).blob.text()).not.toContain('secret-key');
  });
});
