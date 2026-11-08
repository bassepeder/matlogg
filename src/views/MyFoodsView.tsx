import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';

import { FoodRow } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { BottomNav } from '../components/Layout';
import { myFoods } from '../lib/db';
import { t } from '../lib/i18n';
import { push } from '../lib/router';
import { buildIndex, searchFoods } from '../lib/search';
import type { Food } from '../lib/types';

const EMPTY: Food[] = [];

// Recipes come first because they're the hardest to find among everything scanned and logged.
type Kind = 'all' | 'recipes' | 'own' | 'products';
const KINDS: Kind[] = ['all', 'recipes', 'own', 'products'];
const kindOf = (f: Food): Exclude<Kind, 'all'> =>
  f.source === 'recipe' ? 'recipes' : f.source === 'custom' ? 'own' : 'products';
const KIND_KEY = 'matlogg.foodsKind';

function readKind(): Kind {
  try {
    const v = localStorage.getItem(KIND_KEY) as Kind | null;
    return v && KINDS.includes(v) ? v : 'all';
  } catch {
    return 'all';
  }
}

export function MyFoodsView() {
  const foods = useLiveQuery(myFoods, [], EMPTY);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Kind>(readKind);
  const counts = useMemo(() => {
    const c = { all: foods.length, recipes: 0, own: 0, products: 0 };
    for (const f of foods) c[kindOf(f)]++;
    return c;
  }, [foods]);
  // An empty kind gets no chip. If it was the remembered one, show everything.
  const kinds = KINDS.filter((k) => k === 'all' || counts[k] > 0);
  const kind = kinds.includes(picked) ? picked : 'all';
  const setKind = (k: Kind) => {
    setPicked(k);
    try {
      localStorage.setItem(KIND_KEY, k);
    } catch {}
  };
  const index = useMemo(() => buildIndex(foods), [foods]);
  const shown = useMemo(() => {
    const list = q.trim()
      ? searchFoods(index, q, { limit: 500 })
      : [...foods].sort((a, b) => a.name.localeCompare(b.name, 'nb'));
    return kind === 'all' ? list : list.filter((f) => kindOf(f) === kind);
  }, [q, index, foods, kind]);
  const withImages = shown.some((f) => f.image);

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">{t('foods.title')}</div>
      </header>
      <main className="page with-nav">
        <p className="hint">{t('foods.hint')}</p>
        <div className="quick-actions two">
          <button onClick={() => push('/food/new')}>
            <Icon name="edit" /> {t('foods.new')}
          </button>
          <button onClick={() => push('/recipe/new')}>
            <Icon name="recipe" /> {t('recipe.new')}
          </button>
        </div>
        {foods.length > 0 && (
          <div className="search-box">
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder={t('foods.filter')}
              value={q}
              onChange={(e) => setQ(e.currentTarget.value)}
              aria-label={t('foods.filter')}
            />
          </div>
        )}
        {kinds.length > 2 && (
          <div className="source-filter foods-filter" role="radiogroup" aria-label={t('foods.kindAria')}>
            {kinds.map((k) => (
              <button
                key={k}
                role="radio"
                aria-checked={k === kind}
                className={`chip${k === kind ? ' on' : ''}`}
                onClick={() => setKind(k)}
              >
                {t(`foods.kind.${k}`)}
                <span className="chip-count">{counts[k]}</span>
              </button>
            ))}
          </div>
        )}
        {shown.length ? (
          <ul className="list card">
            {shown.map((f) => (
              <FoodRow
                key={f.id}
                food={f}
                thumb={withImages}
                onClick={() => push(`/food/${encodeURIComponent(f.id)}`)}
              />
            ))}
          </ul>
        ) : (
          <p className="empty">{foods.length ? t('foods.noMatches') : t('foods.empty')}</p>
        )}
      </main>
      <BottomNav active="foods" />
    </>
  );
}
