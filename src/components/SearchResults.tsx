import { useState } from 'react';

import type { FriendRecipe } from '../lib/friends';
import { t } from '../lib/i18n';
import { apiUrl, type LookupResult } from '../lib/lookup';
import type { GenericHits } from '../lib/search';
import { useStoreSearch, withoutSaved, type RemoteSource, type SourceView } from '../lib/storeSearch';
import type { Food } from '../lib/types';
import { FoodRow, Thumb } from './FoodRow';

type GroupId = 'mine' | 'mvt' | RemoteSource;
type Filter = 'all' | GroupId;

const PREVIEW = 5;

interface Group {
  id: GroupId;
  title: string;
  chip: string;
  status: 'loading' | 'done' | 'error' | 'off';
  error?: string;
  soft?: boolean;
  count: number;
}

interface Props {
  q: string;
  results: Food[];
  tableLoaded: boolean;
  onPickFood: (food: Food) => void;
  onPickStore: (result: LookupResult) => void;
  // Whether products without nutrition can be picked, to be filled in from the label.
  allowPartial: boolean;
  generic?: GenericHits | null;
  shared?: { recipes: FriendRecipe[]; onPick: (recipe: Food) => void };
}

function remoteStatus(view: SourceView): Pick<Group, 'status' | 'error' | 'soft'> {
  if (view.status === 'error') return { status: 'error', error: view.error, soft: view.soft };
  if (view.status === 'loading') return { status: 'loading' };
  if (view.status === 'done') return { status: 'done' };
  return { status: 'off' };
}

function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="list card skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="row">
          <span className="sk sk-thumb" />
          <span className="row-main">
            <span className="sk sk-line" style={{ width: `${55 + ((i * 17) % 35)}%` }} />
            <span className="sk sk-line short" />
          </span>
          <span className="sk sk-value" />
        </li>
      ))}
    </ul>
  );
}

export function SearchResults({
  q,
  results,
  tableLoaded,
  onPickFood,
  onPickStore,
  allowPartial,
  generic,
  shared,
}: Props) {
  const hasProxy = !!apiUrl();
  const [filter, setFilter] = useState<Filter>('all');
  const wants = (id: GroupId) => filter === 'all' || filter === id;
  const store = useStoreSearch(q, { vetduat: wants('vetduat'), off: wants('off'), kassal: wants('kassal') });

  const mine = results.filter((f) => f.source !== 'matvaretabellen');
  const mvt = results.filter((f) => f.source === 'matvaretabellen');
  const vetduat = withoutSaved(store.vetduat.status === 'done' ? store.vetduat.results : [], results);
  const vetduatFoods = vetduat.flatMap((r) => (r.food ? [r.food] : []));
  const off = withoutSaved(store.off.status === 'done' ? store.off.results : [], [...results, ...vetduatFoods]);
  // Kassalapp overlaps a lot with the other two, so only list what they didn't find.
  const known = (list: LookupResult[]) =>
    list.flatMap((r) =>
      r.food ? [r.food] : r.partial?.ean ? [{ id: `ean:${r.partial.ean}`, ean: r.partial.ean } as Food] : [],
    );
  const kassal = withoutSaved(store.kassal.status === 'done' ? store.kassal.results : [], [
    ...results,
    ...known(vetduat),
    ...known(off),
  ]);
  const remote: Record<RemoteSource, LookupResult[]> = { vetduat, off, kassal };

  const groups: Group[] = [
    { id: 'mine', title: t('search.mine'), chip: t('search.mineShort'), status: 'done', count: mine.length },
    {
      id: 'mvt',
      title: 'Matvaretabellen',
      chip: 'Matvaretabellen',
      status: tableLoaded ? 'done' : 'loading',
      count: mvt.length,
    },
    ...(hasProxy
      ? [
          {
            id: 'vetduat' as const,
            title: t('search.vetduat'),
            chip: 'VetDuAt',
            ...remoteStatus(store.vetduat),
            count: vetduat.length,
          },
        ]
      : []),
    { id: 'off', title: 'Open Food Facts', chip: 'Open Food Facts', ...remoteStatus(store.off), count: off.length },
    // Don't show an empty Kassalapp group. Most searches are answered by the sources above.
    ...(hasProxy && (kassal.length > 0 || filter === 'kassal')
      ? [
          {
            id: 'kassal' as const,
            title: 'Kassalapp',
            chip: 'Kassalapp',
            ...remoteStatus(store.kassal),
            count: kassal.length,
          },
        ]
      : []),
  ];

  const shown = filter === 'all' ? groups : groups.filter((g) => g.id === filter);
  const anyBusy = shown.some((g) => g.status === 'loading' || g.status === 'error');
  const showGeneric = filter === 'all' && !!generic;
  const kassalPending = hasProxy && store.kassal.status === 'loading';
  const showShared = filter === 'all' && !!shared?.recipes.length;
  const nothing =
    filter === 'all' && !anyBusy && !kassalPending && !showGeneric && !showShared && groups.every((g) => g.count === 0);

  function items(id: GroupId, limit: number) {
    if (id === 'mine' || id === 'mvt') {
      const foods = id === 'mine' ? mine : mvt;
      const thumbs = foods.some((f) => f.image);
      return foods
        .slice(0, limit)
        .map((f) => <FoodRow key={f.id} food={f} thumb={thumbs} onClick={() => onPickFood(f)} />);
    }
    return remote[id].slice(0, limit).map((r, i) =>
      r.food ? (
        <FoodRow key={r.food.id} food={r.food} thumb onClick={() => onPickStore(r)} />
      ) : (
        <li key={r.partial?.ean ?? i}>
          {allowPartial ? (
            <button className="row" onClick={() => onPickStore(r)}>
              <Thumb src={r.partial?.image} />
              <span className="row-main">
                <span className="row-title">{r.partial?.name}</span>
                <span className="row-sub">{[r.partial?.brand, t('add.noNutrition')].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          ) : (
            <div className="row disabled">
              <Thumb src={r.partial?.image} />
              <span className="row-main">
                <span className="row-title">{r.partial?.name}</span>
                <span className="row-sub">{t('add.noNutrition')}</span>
              </span>
            </div>
          )}
        </li>
      ),
    );
  }

  return (
    <section className="search-results">
      <div className="source-filter" role="radiogroup" aria-label={t('search.filterAria')}>
        {[{ id: 'all' as const, chip: t('search.all') }, ...groups].map((c) => (
          <button
            key={c.id}
            role="radio"
            aria-checked={filter === c.id}
            className={`chip${filter === c.id ? ' on' : ''}`}
            onClick={() => setFilter(c.id)}
          >
            {c.chip}
            {'status' in c && c.status === 'loading' && <span className="chip-dot" aria-hidden="true" />}
            {'status' in c && c.status === 'done' && c.count > 0 && <span className="chip-count">{c.count}</span>}
          </button>
        ))}
      </div>

      {showShared && (
        <div className="result-group">
          <div className="group-head">
            <h3 className="section-title">{t('search.friends')}</h3>
            <span className="group-count">{shared.recipes.length}</span>
          </div>
          <ul className="list card">
            {shared.recipes.map((r) => (
              <FoodRow
                key={r.food.id}
                food={r.food}
                sub={t('friends.recipesFrom', { name: r.from })}
                onClick={() => shared.onPick(r.food)}
              />
            ))}
          </ul>
        </div>
      )}

      {shown.map((g) => {
        if (g.status === 'off') return null;
        if (g.status === 'done' && g.count === 0 && filter === 'all') return null;
        const limit = filter === 'all' ? PREVIEW : Infinity;
        return (
          <div key={g.id} className="result-group">
            <div className="group-head">
              <h3 className="section-title">{g.title}</h3>
              {g.status === 'done' && g.count > 0 && <span className="group-count">{g.count}</span>}
            </div>
            {g.status === 'loading' && (
              <>
                <p className="sr-only" role="status">
                  {t('search.searchingIn', { source: g.title })}
                </p>
                <SkeletonRows rows={g.id === 'mvt' ? 4 : 3} />
              </>
            )}
            {g.status === 'error' && (
              <div className={`notice group-error${g.soft ? '' : ' error'}`}>
                <span>{g.error}</span>
                <button className="link" onClick={() => store.retry(g.id as RemoteSource)}>
                  {t('search.retry')}
                </button>
              </div>
            )}
            {g.status === 'done' && g.count === 0 && <p className="empty">{t('search.noMatches')}</p>}
            {g.status === 'done' && g.count > 0 && (
              <ul className={`list card${g.id in remote ? ' rise-in' : ''}`}>
                {items(g.id, limit)}
                {g.count > limit && (
                  <li>
                    <button className="show-all" onClick={() => setFilter(g.id)}>
                      {t('search.showAll', { count: g.count })}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      })}

      {showGeneric && (
        <div className="result-group">
          <div className="group-head">
            <h3 className="section-title">{t('search.generic', { words: generic.words.join(' ') })}</h3>
          </div>
          <ul className="list card">
            {generic.foods.map((f) => (
              <FoodRow key={f.id} food={f} onClick={() => onPickFood(f)} />
            ))}
          </ul>
          <p className="hint generic-hint">{t('search.genericHint')}</p>
        </div>
      )}

      {nothing && <p className="empty">{t('search.noMatchesAnywhere')}</p>}
      {filter === 'all' && !hasProxy && <p className="hint">{t('add.keyHint')}</p>}
    </section>
  );
}
