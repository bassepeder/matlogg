import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { exportBackup } from './backup';
import { db, getSettings } from './db';
import { connectGarmin, readWeighIns, syncGarmin } from './garmin';

const TODAY = '2026-12-10'; // Thursday
const YESTERDAY = '2026-12-09';
const weighed = (date: string, weight: number, bodyFat?: number) => ({
  summaryDate: date,
  latestWeight: { weight, bodyFat },
});

let weights: unknown[];
let keyStatus: number;
const paths: string[] = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 10, 12) });
  vi.stubGlobal('location', { origin: 'http://localhost:5173' });
  weights = [];
  keyStatus = 200;
  paths.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = url.split('/garmin')[1];
      paths.push(path);
      if (path.endsWith('/token')) return new Response('jwt', { status: keyStatus });
      return Response.json({ dailyWeightSummaries: weights });
    }),
  );
  await db.body.clear();
  await db.settings.clear();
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
});

describe('syncing with Garmin', () => {
  it('fetches most of a year first, and after that from two weeks before the last sync', async () => {
    await connectGarmin('key');
    await syncGarmin(TODAY);
    await syncGarmin('2026-12-31');
    await syncGarmin('2028-01-01');
    expect(paths.filter((p) => p.startsWith('/weight'))).toEqual([
      '/weight-service/weight/range/2025-12-11/2026-12-10',
      '/weight-service/weight/range/2026-11-26/2026-12-10',
      '/weight-service/weight/range/2026-11-26/2026-12-31',
      '/weight-service/weight/range/2027-01-02/2028-01-01',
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
