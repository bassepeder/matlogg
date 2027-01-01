import { useEffect, useRef, useState } from 'react';

import { t } from './i18n';
import { LookupError, searchKassal, searchOpenFoodFacts, searchVetduat, apiUrl, type LookupResult } from './lookup';
import type { Food } from './types';

const MIN_CHARS = 3;
// Kassalapp's free tier is 10 000 calls a month.
const DELAY: Record<RemoteSource, number> = { vetduat: 500, off: 1000, kassal: 1200 };
// After OFF refuses, leave it alone for a minute unless the user retries.
const OFF_BACKOFF_MS = 60_000;
let offBackoffUntil = 0;

export type RemoteSource = 'vetduat' | 'off' | 'kassal';
const SOURCES: RemoteSource[] = ['vetduat', 'off', 'kassal'];

const cache = new Map<string, LookupResult[]>();
const inflight = new Map<string, Promise<LookupResult[]>>();
const cacheKey = (source: RemoteSource, query: string) => `${source}:${query.toLowerCase()}`;

function fetchSource(source: RemoteSource, query: string, proxy: string | undefined): Promise<LookupResult[]> {
  const key = cacheKey(source, query);
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  if (source === 'off' && Date.now() < offBackoffUntil)
    return Promise.reject(new LookupError(t('lookup.offSearchBusy'), 'busy'));
  let p = inflight.get(key);
  if (!p) {
    p =
      source === 'vetduat'
        ? searchVetduat(query, proxy ?? '')
        : source === 'kassal'
          ? searchKassal(query, proxy ?? '')
          : searchOpenFoodFacts(query);
    if (source === 'off')
      p.catch((e) => {
        if (e instanceof LookupError && e.kind === 'busy') offBackoffUntil = Date.now() + OFF_BACKOFF_MS;
      });
    inflight.set(key, p);
    p.then((r) => cache.set(key, r))
      .catch(() => {})
      .finally(() => inflight.delete(key));
  }
  return p;
}

export type SourceView =
  | { status: 'disabled' }
  | { status: 'idle' | 'loading'; results: [] }
  | { status: 'done'; results: LookupResult[] }
  | { status: 'error'; results: []; error: string; soft: boolean };

type SourceState = { query: string } & (
  | { status: 'loading' }
  | { status: 'done'; results: LookupResult[] }
  | { status: 'error'; error: string; soft: boolean }
);

export function useStoreSearch(q: string, wanted: Record<RemoteSource, boolean>) {
  const query = q.trim();
  const proxy = apiUrl();
  const active: Record<RemoteSource, boolean> = {
    vetduat: wanted.vetduat && !!proxy,
    off: wanted.off,
    kassal: wanted.kassal && !!proxy,
  };
  const canSearch = query.length >= MIN_CHARS;
  const [state, setState] = useState<Partial<Record<RemoteSource, SourceState>>>({});
  const latest = useRef(query);

  useEffect(() => {
    latest.current = query;
  }, [query]);

  function run(source: RemoteSource, target: string) {
    const set = (entry: SourceState) => {
      if (latest.current === target) setState((s) => ({ ...s, [source]: entry }));
    };
    if (!cache.has(cacheKey(source, target))) set({ query: target, status: 'loading' });
    fetchSource(source, target, proxy).then(
      (results) => set({ query: target, status: 'done', results }),
      (e: Error) =>
        set({ query: target, status: 'error', error: e.message, soft: e instanceof LookupError && e.kind === 'busy' }),
    );
  }

  useEffect(() => {
    if (!canSearch) return;
    const ids = SOURCES.filter((s) => active[s]).map((s) => setTimeout(() => run(s, query), DELAY[s]));
    return () => ids.forEach(clearTimeout);
    // Only the three flags can actually change.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [canSearch, query, proxy, active.vetduat, active.off, active.kassal]);

  const view = (source: RemoteSource): SourceView => {
    if (!active[source]) return { status: 'disabled' };
    if (!canSearch) return { status: 'idle', results: [] };
    const e = state[source];
    // Going back restores the scroll only if the results are there on the first render.
    const cached = cache.get(cacheKey(source, query));
    if ((!e || e.query !== query) && cached) return { status: 'done', results: cached };
    if (!e || e.query !== query || e.status === 'loading') return { status: 'loading', results: [] };
    return e.status === 'done'
      ? { status: 'done', results: e.results }
      : { status: 'error', results: [], error: e.error, soft: e.soft };
  };

  return {
    canSearch,
    vetduat: view('vetduat'),
    off: view('off'),
    kassal: view('kassal'),
    retry: (source: RemoteSource) => {
      if (source === 'off') offBackoffUntil = 0;
      run(source, query);
    },
  };
}

// A later source skips what an earlier one already shows with nutrition.
export function withoutRepeats(
  order: RemoteSource[],
  found: Record<RemoteSource, LookupResult[]>,
  saved: Food[],
): Record<RemoteSource, LookupResult[]> {
  const out: Record<RemoteSource, LookupResult[]> = { vetduat: [], off: [], kassal: [] };
  let shown = saved;
  for (const id of order) {
    out[id] = withoutSaved(found[id], shown);
    shown = [...shown, ...out[id].flatMap((r) => (r.food ? [r.food] : []))];
  }
  return out;
}

export function withoutSaved(results: LookupResult[], saved: Food[]): LookupResult[] {
  const ids = new Set(saved.map((f) => f.id));
  const eans = new Set(saved.map((f) => f.ean).filter(Boolean));
  return results.filter((r) => {
    const ean = r.food?.ean ?? r.partial?.ean;
    return !(r.food && ids.has(r.food.id)) && !(ean && eans.has(ean));
  });
}
