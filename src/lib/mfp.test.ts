import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';

import { db, getSettings, saveSettings } from './db';
import { importMfp, mapMeals, MFP_FOOD_ID, parseCsv, parseMfp, readMfpFiles } from './mfp';
import { DEFAULT_MEALS, type Entry } from './types';

// Headers as they appear in real exports. The values are made up.
const NUTRITION_HEADER =
  'Date,Meal,Calories,Fat (g),Saturated Fat,Polyunsaturated Fat,Monounsaturated Fat,Trans Fat,Cholesterol,Sodium (mg),Potassium,Carbohydrates (g),Fiber,Sugar,Protein (g),Vitamin A,Vitamin C,Calcium,Iron,Note';
const NUTRITION_TIME_HEADER =
  'Date,Meal,Time,Calories,Fat (g),Saturated Fat,Polyunsaturated Fat,Monounsaturated Fat,Trans Fat,Cholesterol,Sodium (mg),Potassium,Carbohydrates (g),Fiber,Sugar,Protein (g),Vitamin A,Vitamin C,Calcium,Iron,Note';
const EXERCISE_KG = 'Date,Exercise,Type,Exercise Calories,Exercise Minutes,Sets,Reps Per Set,Kilograms,Steps,Note';
const EXERCISE_LB = 'Date,Exercise,Type,Exercise Calories,Exercise Minutes,Sets,Reps Per Set,Pounds,Steps,Note';

const csv = (...lines: string[]) => lines.join('\r\n') + '\r\n';
const nutrition = (...rows: string[]) => csv(NUTRITION_HEADER, ...rows);

describe('parseCsv', () => {
  it('handles quotes and line breaks in quoted fields', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi""\nthere",\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere', ''],
    ]);
  });

  it('ignores quotes inside a field', () => {
    expect(parseCsv('a,he said "no",c')).toEqual([['a', 'he said "no"', 'c']]);
  });
});

describe('parseMfp', () => {
  it('reads meal totals', () => {
    const data = parseMfp([
      nutrition(
        '2026-06-10,Breakfast,432.8,21.5,6.8,6.5,1.3,0.0,340.0,400.0,180.0,28.2,6.5,20.7,35.0,2.0,0.0,27.5,11.1,',
        '2026-06-10,Dinner,600.0,20.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,50.0,0.0,0.0,40.0,0.0,0.0,0.0,0.0,"Long day, ate late',
        'and a second line"',
      ),
    ])!;
    expect(data.meals).toEqual([
      {
        date: '2026-06-10',
        meal: 'Breakfast',
        per100: { kcal: 432.8, protein: 35, carbs: 28.2, fat: 21.5, sugar: 20.7, fiber: 6.5, satFat: 6.8, salt: 1 },
      },
      {
        date: '2026-06-10',
        meal: 'Dinner',
        per100: { kcal: 600, protein: 40, carbs: 50, fat: 20 },
      },
    ]);
  });

  it('adds up a meal logged at several times', () => {
    const data = parseMfp([
      csv(
        NUTRITION_TIME_HEADER,
        '2025-06-20,Breakfast,2:25 PM,100.0,1.0,0,0,0,0,0,0,0,10.0,0,0,5.0,0,0,0,0,',
        '2025-06-20,Breakfast,8:05 AM,200.0,2.0,0,0,0,0,0,0,0,20.0,0,0,10.0,0,0,0,0,',
        '2025-06-20,Lunch,,300.0,3.0,0,0,0,0,0,0,0,30.0,0,0,15.0,0,0,0,0,',
      ),
    ])!;
    expect(data.meals.map((m) => [m.meal, m.per100.kcal, m.per100.carbs])).toEqual([
      ['Breakfast', 300, 30],
      ['Lunch', 300, 30],
    ]);
  });

  it('converts kilojoules to kcal', () => {
    const header = NUTRITION_TIME_HEADER.replace('Calories', 'Kilojoules');
    const data = parseMfp([csv(header, '2021-07-19,Lunch,12:10 PM,1278.3,14.5,0,0,0,0,0,0,0,20.3,0,0,22.3,0,0,0,0,')])!;
    expect(data.meals[0].per100.kcal).toBe(305.5);
  });

  it('skips stray note lines and empty meals', () => {
    const data = parseMfp([
      nutrition(
        '2019-05-01,Breakfast,200.5,5.5,0,0,0,0,0,0,0,11.2,0,0,26.8,0,0,0,0,* Consistency is key',
        '* build habits, not diets',
        'One thought:',
        '2019-05-01,Snacks,0.0,0.0,0,0,0,0,0,0,0,0.0,0,0,0.0,0,0,0,0,',
      ),
    ])!;
    expect(data.meals.map((m) => m.meal)).toEqual(['Breakfast']);
  });

  it('counts a day once when two export files cover it', () => {
    const row = '2026-06-10,Dinner,600.0,20.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,50.0,0.0,0.0,40.0,0.0,0.0,0.0,0.0,';
    const weights = csv('Date,Weight', '2021-07-19,85.0');
    const data = parseMfp([nutrition(row), nutrition(row), weights, weights])!;
    expect(data.meals).toHaveLength(1);
    expect(data.body).toEqual([{ date: '2021-07-19', weight: 85 }]);
  });

  it('reads kg', () => {
    const data = parseMfp([csv('Date,Waist,Weight', '2021-07-19,,85.0', '2021-07-29,90,84.0'), csv(EXERCISE_KG)])!;
    expect(data.unit).toBe('kg');
    expect(data.body).toEqual([
      { date: '2021-07-19', weight: 85 },
      { date: '2021-07-29', waist: 90, weight: 84 },
    ]);
  });

  it('converts pounds and inches', () => {
    const data = parseMfp([
      csv(EXERCISE_LB),
      csv('Date,Fitbit body fat %,Hips,Neck,Waist,Weight', '2023-03-21,24.5,,15,40,257.6', '2023-03-22,,,,,'),
    ])!;
    expect(data.unit).toBe('lb');
    expect(data.body).toEqual([{ date: '2023-03-21', fat: 24.5, neck: 38.1, waist: 101.6, weight: 116.85 }]);
  });

  it('defaults to kg and drops impossible values', () => {
    const data = parseMfp([
      csv('Date,CycleTime,Weight,n_Body Fat', '2019-05-01,18.0,78.4,', '2019-05-02,19.0,7.9,22'),
    ])!;
    expect(data.unit).toBeUndefined();
    expect(data.body).toEqual([
      { date: '2019-05-01', weight: 78.4 },
      { date: '2019-05-02', fat: 22 },
    ]);
  });

  it('rejects other files', () => {
    expect(parseMfp([csv('Day,Time,Group,Food Name,Amount'), csv(EXERCISE_KG), 'not a csv'])).toBeNull();
  });
});

describe('mapMeals', () => {
  const ids = (i: number) => `custom-${i}`;

  it('matches built-in meals in English and Norwegian', () => {
    const { ids: map, added } = mapMeals(['Breakfast', 'Lunsj', 'dinner', 'Snacks'], DEFAULT_MEALS, ids);
    expect([...map.values()]).toEqual(['breakfast', 'lunch', 'dinner', 'snacks']);
    expect(added).toEqual([]);
  });

  it('matches by name and adds the rest', () => {
    const meals = [{ id: 'breakfast' }, { id: 'snacks', name: 'Kveldsmat' }, { id: 'custom-x', name: 'Pre Workout' }];
    const { ids: map, added } = mapMeals(
      ['Kveldsmat', 'pre workout', 'Snacks', 'Mid Morning Snack', 'Snacks'],
      meals,
      ids,
    );
    expect(Object.fromEntries(map)).toEqual({
      Kveldsmat: 'snacks',
      'pre workout': 'custom-x',
      // Renamed, so no longer the built-in Snacks.
      Snacks: 'custom-0',
      'Mid Morning Snack': 'custom-1',
    });
    expect(added).toEqual([
      { id: 'custom-0', name: 'Snacks' },
      { id: 'custom-1', name: 'Mid Morning Snack' },
    ]);
  });
});

describe('readMfpFiles', () => {
  const zip = (files: Record<string, string>) =>
    new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))]);

  it('reads the export zip', async () => {
    const folder = 'File-Export-2025-10-01-to-2025-10-04';
    const data = await readMfpFiles([
      zip({
        [`${folder}/Nutrition-Summary-2025-10-01-to-2025-10-04.csv`]: nutrition(
          '2025-10-01,Lunch,500,10,0,0,0,0,0,0,0,60,0,0,30,0,0,0,0,',
        ),
        [`${folder}/Measurement-Summary-2025-10-01-to-2025-10-04.csv`]: csv('Date,Weight', '2025-10-01,180.0'),
        [`${folder}/Exercise-Summary-2025-10-01-to-2025-10-04.csv`]: csv(EXERCISE_LB),
      }),
    ]);
    expect(data.meals).toHaveLength(1);
    expect(data.body).toEqual([{ date: '2025-10-01', weight: 81.65 }]);
  });

  it('reads loose CSV files', async () => {
    const data = await readMfpFiles([
      new Blob([nutrition('2025-10-01,Lunch,500,10,0,0,0,0,0,0,0,60,0,0,30,0,0,0,0,')]),
    ]);
    expect(data.meals).toHaveLength(1);
  });

  it('refuses anything else', async () => {
    await expect(readMfpFiles([new Blob(['{"app":"matlogg"}'])])).rejects.toThrow();
    await expect(readMfpFiles([zip({ 'notes.txt': 'hello' })])).rejects.toThrow();
  });
});

describe('importMfp', () => {
  beforeEach(async () => {
    await Promise.all([db.entries.clear(), db.body.clear(), db.settings.clear()]);
  });

  const data = parseMfp([
    nutrition(
      '2025-10-01,Breakfast,300,10,0,0,0,0,0,0,0,40,0,0,20,0,0,0,0,',
      '2025-10-01,Mid Morning Snack,150,5,0,0,0,0,0,0,0,10,0,0,15,0,0,0,0,',
      '2025-10-02,Dinner,700,30,0,0,0,0,0,0,0,60,0,0,50,0,0,0,0,',
    ),
    csv('Date,Weight', '2025-10-01,80.0', '2025-10-02,79.6'),
  ])!;

  it('adds quick adds and meals, and skips logged days', async () => {
    const mine: Entry = {
      date: '2025-10-02',
      meal: 'lunch',
      foodId: 'mvt:1',
      name: 'Brød',
      source: 'matvaretabellen',
      grams: 80,
      per100: { kcal: 250, protein: 9, carbs: 45, fat: 3 },
      createdAt: 1,
    };
    const id = await db.entries.add(mine);
    await db.body.put({ date: '2025-10-02', weight: 79.9, updatedAt: 1 });

    const result = await importMfp(data, 1_000);
    expect(result).toMatchObject({ days: 1, skipped: 1, body: 1 });
    expect(result.meals.map((m) => m.name)).toEqual(['Mid Morning Snack']);

    const snackId = result.meals[0].id;
    expect((await getSettings()).meals).toEqual([...DEFAULT_MEALS, { id: snackId, name: 'Mid Morning Snack' }]);
    const added = await db.entries.where('date').equals('2025-10-01').sortBy('createdAt');
    expect(added.map((e) => [e.meal, e.foodId, e.name, e.source, e.grams, e.per100.kcal])).toEqual([
      ['breakfast', MFP_FOOD_ID, 'MyFitnessPal', 'quick', 100, 300],
      [snackId, MFP_FOOD_ID, 'MyFitnessPal', 'quick', 100, 150],
    ]);
    expect(await db.entries.where('date').equals('2025-10-02').toArray()).toEqual([{ ...mine, id }]);
    expect(await db.body.get('2025-10-02')).toEqual({ date: '2025-10-02', weight: 79.9, updatedAt: 1 });
    expect(await db.body.get('2025-10-01')).toEqual({ date: '2025-10-01', weight: 80, updatedAt: 1_000 });
  });

  it('is idempotent', async () => {
    await saveSettings({ meals: DEFAULT_MEALS });
    await importMfp(data);
    const again = await importMfp(data);
    expect(again).toEqual({ days: 0, skipped: 2, body: 0, meals: [] });
    expect(await db.entries.count()).toBe(3);
    expect((await getSettings()).meals).toHaveLength(5);
  });
});
