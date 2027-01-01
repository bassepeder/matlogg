import { expect, it } from 'vitest';

import { moved } from './reorder';
import { shownSources, sourcesOf } from './sources';
import type { Settings } from './types';

it('searches everything in the usual order until it is changed', () => {
  expect(shownSources({})).toEqual(['mvt', 'vetduat', 'kassal', 'off']);
});

it('keeps the chosen order and leaves out hidden sources', () => {
  const sources: Settings['sources'] = [
    { id: 'kassal' },
    { id: 'mvt', hidden: true },
    { id: 'vetduat' },
    { id: 'off' },
  ];
  expect(shownSources({ sources })).toEqual(['kassal', 'vetduat', 'off']);
  expect(sourcesOf({ sources })).toEqual(sources);
});

it('puts unknown sources aside and new ones last', () => {
  const sources = [{ id: 'gone' }, { id: 'off' }] as unknown as Settings['sources'];
  expect(shownSources({ sources })).toEqual(['off', 'mvt', 'vetduat', 'kassal']);
});

it('moves a row up and down', () => {
  expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
});
