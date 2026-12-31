import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { foodEmoji } from './foodEmoji';

describe('foodEmoji', () => {
  it('goes by the first word of the name', () => {
    expect(foodEmoji('Banan, rå')).toBe('🍌');
    expect(foodEmoji('Kylling, filet, uten skinn, rå', 'mvt:03.205')).toBe('🍗');
    expect(foodEmoji('Gulrøtter')).toBe('🥕');
    expect(foodEmoji('Skyr, banan')).toBeUndefined();
    expect(foodEmoji('Gulrotkake')).toBeUndefined();
  });

  it('falls back to the food group', () => {
    expect(foodEmoji('Sei, rå', 'mvt:04.039')).toBe('🐟');
    expect(foodEmoji('Sei, rå')).toBeUndefined();
    expect(foodEmoji('Sei, rå', 'ean:7038010009457')).toBeUndefined();
  });

  it('covers all of Matvaretabellen', () => {
    const table = JSON.parse(readFileSync('public/data/matvaretabellen.json', 'utf8')) as {
      foods: { id: string; n: string }[];
    };
    expect(table.foods.filter((f) => !foodEmoji(f.n, `mvt:${f.id}`)).map((f) => f.n)).toEqual([]);
  });
});
