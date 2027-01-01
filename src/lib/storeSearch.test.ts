import { describe, expect, it } from 'vitest';

import type { LookupResult } from './lookup';
import { withoutRepeats, withoutSaved } from './storeSearch';
import type { Food } from './types';

const food = (ean: string, name: string): Food => ({
  id: `ean:${ean}`,
  source: 'vetduat',
  ean,
  name,
  per100: { kcal: 46, protein: 6, carbs: 4.8, fat: 0.2 },
});

it('shows a product from the first source that has it', () => {
  const milk = { food: food('1', 'Lettmelk') };
  const cheese = { food: food('2', 'Norvegia') };
  const found = { vetduat: [milk], kassal: [milk, cheese], off: [cheese] };
  expect(withoutRepeats(['vetduat', 'kassal', 'off'], found, [])).toEqual({
    vetduat: [milk],
    kassal: [cheese],
    off: [],
  });
  expect(withoutRepeats(['kassal', 'vetduat'], found, [])).toEqual({ vetduat: [], kassal: [milk, cheese], off: [] });
  expect(withoutRepeats(['off', 'vetduat', 'kassal'], found, [milk.food]).kassal).toEqual([]);
});

describe('withoutSaved', () => {
  it('drops results that are already saved', () => {
    const kakao = food('7038010068157', 'Yt Proteinmelk Kakao');
    const fettfri = food('7038010068133', 'Yt Proteinmelk Fettfri');
    const results: LookupResult[] = [{ food: fettfri }, { food: kakao }];
    expect(withoutSaved(results, [kakao]).map((r) => r.food?.name)).toEqual(['Yt Proteinmelk Fettfri']);
  });

  it('matches partial results by barcode', () => {
    const saved = { ...food('123', 'Saved'), id: 'custom:abc' };
    expect(withoutSaved([{ partial: { ean: '123', name: 'Saved' } }], [saved])).toEqual([]);
  });
});
