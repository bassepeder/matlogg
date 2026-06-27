import { describe, expect, it } from 'vitest';

import { isPhoto, squareCrop } from './image';

describe('squareCrop', () => {
  it('crops the centered square', () => {
    expect(squareCrop(4000, 3000)).toEqual({ x: 500, y: 0, size: 3000 });
    expect(squareCrop(3000, 4000)).toEqual({ x: 0, y: 500, size: 3000 });
    expect(squareCrop(800, 800)).toEqual({ x: 0, y: 0, size: 800 });
  });
});

describe('isPhoto', () => {
  it('detects data URLs', () => {
    expect(isPhoto('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(isPhoto('https://images.openfoodfacts.org/x.jpg')).toBe(false);
    expect(isPhoto(undefined)).toBe(false);
  });
});
