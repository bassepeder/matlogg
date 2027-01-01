import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { Thumb } from '../components/FoodRow';
import { Icon } from '../components/Icon';
import { BottomNav } from '../components/Layout';
import { SkeletonRows } from '../components/SearchResults';
import { SwipeRow } from '../components/SwipeRow';
import { relativeDay } from '../lib/body';
import { myFoods, recentFoods } from '../lib/db';
import { hasPicture } from '../lib/foodEmoji';
import { useEscape, useSettings } from '../lib/hooks';
import { locale, t } from '../lib/i18n';
import { useBackToClose } from '../lib/router';
import { buildIndex, searchFoods } from '../lib/search';
import {
  addToShopping,
  fromFood,
  fromIngredients,
  priceRange,
  productHits,
  refreshPrices,
  updateShopping,
  usualItems,
  withoutPrices,
  type NewItem,
} from '../lib/shopping';
import { shownSources } from '../lib/sources';
import { useStoreSearch } from '../lib/storeSearch';
import type { Food, ShoppingItem } from '../lib/types';

const EMPTY_FOODS: Food[] = [];
const detail = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

export function ShoppingView() {
  const { shopping: list = [] } = useSettings();
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string>();
  const [removed, setRemoved] = useState<ShoppingItem[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const missing = withoutPrices(list).join();
  useEffect(() => {
    if (!missing) return;
    // Several added in a row are fetched together.
    const timer = setTimeout(() => refreshPrices().catch(() => {}), 1000);
    return () => clearTimeout(timer);
  }, [missing]);

  useEffect(() => {
    if (!removed.length) return;
    const timer = setTimeout(() => setRemoved([]), 6000);
    return () => clearTimeout(timer);
  }, [removed]);

  function add(items: NewItem[]) {
    void addToShopping(items);
    setQ('');
    input.current?.focus();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (q.trim()) add([{ name: q.trim() }]);
  }

  function remove(items: ShoppingItem[]) {
    const ids = new Set(items.map((i) => i.id));
    void updateShopping((now) => now.filter((i) => !ids.has(i.id)));
    setRemoved(items);
  }

  const toggle = (item: ShoppingItem) =>
    updateShopping((now) => now.map((i) => (i.id === item.id ? { ...i, done: !i.done || undefined } : i)));

  const left = list.filter((i) => !i.done);
  const done = list.filter((i) => i.done);
  const open = list.find((i) => i.id === openId);
  const rows = (items: ShoppingItem[]) => (
    <ul className="list card">
      {items.map((item) => (
        <SwipeRow key={item.id} deleteLabel={t('shopping.remove')} onDelete={() => remove([item])}>
          <Row item={item} onToggle={() => toggle(item)} onOpen={() => setOpenId(item.id)} />
        </SwipeRow>
      ))}
    </ul>
  );

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">{t('shopping.title')}</div>
      </header>
      <main className="page with-nav">
        <form className="search-box" onSubmit={submit}>
          <Icon name="plus" size={18} />
          <input
            ref={input}
            type="search"
            placeholder={t('shopping.add')}
            aria-label={t('shopping.add')}
            value={q}
            enterKeyHint="done"
            autoComplete="off"
            onChange={(e) => setQ(e.currentTarget.value)}
          />
        </form>
        {q.trim() ? (
          <Results q={q.trim()} onAdd={add} />
        ) : (
          <>
            {left.length > 0 ? (
              rows(left)
            ) : (
              <section className="card shop-empty">
                <Icon name={done.length ? 'check' : 'cart'} size={30} />
                <h2>{t(done.length ? 'shopping.allDone' : 'shopping.empty')}</h2>
                {!done.length && <p>{t('shopping.emptyText')}</p>}
              </section>
            )}
            <Usual list={list} onAdd={(item) => addToShopping([item])} />
            {done.length > 0 && (
              <>
                <div className="shop-done-head">
                  <h3 className="section-title">{t('shopping.done', { n: done.length })}</h3>
                  <button className="link" onClick={() => remove(done)}>
                    {t('shopping.clear')}
                  </button>
                </div>
                {rows(done)}
              </>
            )}
          </>
        )}
      </main>

      {removed.length > 0 && (
        <div className="snackbar" role="status">
          <span>
            {removed.length === 1
              ? t('shopping.removed', { name: removed[0].name })
              : t('shopping.removedMany', { n: removed.length })}
          </span>
          <button
            onClick={() => {
              void updateShopping((now) => [...now, ...removed]);
              setRemoved([]);
            }}
          >
            {t('diary.undo')}
          </button>
        </div>
      )}
      <BottomNav active="shopping" />

      {open && (
        <ItemSheet
          item={open}
          onRemove={() => {
            setOpenId(undefined);
            remove([open]);
          }}
          onClose={() => setOpenId(undefined)}
        />
      )}
    </>
  );
}

function Row({ item, onToggle, onOpen }: { item: ShoppingItem; onToggle: () => void; onOpen: () => void }) {
  const stores = item.prices?.stores ?? [];
  const sub = detail(item.amount, item.brand);
  return (
    <div className={`shop-row${item.done ? ' done' : ''}`}>
      <button
        className="shop-tick"
        role="checkbox"
        aria-checked={!!item.done}
        aria-label={item.name}
        onClick={onToggle}
      >
        <span>{item.done && <Icon name="check" size={16} />}</span>
      </button>
      <button className="row" onClick={onOpen}>
        {hasPicture(item.image, item.name, item.foodId) && <Thumb src={item.image} name={item.name} id={item.foodId} />}
        <span className="row-main">
          <span className="row-title">{item.name}</span>
          {sub && <span className="row-sub">{sub}</span>}
        </span>
        {stores.length > 0 && !item.done && <span className="shop-price">{priceRange(stores)}</span>}
        <Icon name="next" size={18} />
      </button>
    </div>
  );
}

function Results({ q, onAdd }: { q: string; onAdd: (items: NewItem[]) => void }) {
  const foods = useLiveQuery(myFoods, [], EMPTY_FOODS);
  const index = useMemo(() => buildIndex(foods), [foods]);
  const mine = useMemo(() => searchFoods(index, q, { limit: 5 }), [index, q]);
  const order = shownSources(useSettings()).filter((id) => id === 'kassal' || id === 'vetduat');
  const store = useStoreSearch(q, {
    kassal: order.includes('kassal'),
    vetduat: order.includes('vetduat'),
    off: false,
  });
  const sources = order.map((id) => store[id]);
  const products = productHits(
    mine,
    sources.flatMap((s) => (s.status === 'done' ? s.results : [])),
  );
  const loading = sources.some((s) => s.status === 'loading');
  const failed = sources.find((s) => s.status === 'error');

  return (
    <>
      <ul className="list card">
        <ResultRow name={t('shopping.addText', { name: q })} onClick={() => onAdd([{ name: q }])} />
        {mine.map((f) => (
          <ResultRow
            key={f.id}
            name={f.name}
            sub={f.ingredients ? t('shopping.recipe', { n: f.ingredients.length }) : f.brand}
            thumb={<Thumb src={f.image} name={f.name} id={f.id} />}
            onClick={() => onAdd(f.ingredients ? fromIngredients(f.ingredients) : [fromFood(f)])}
          />
        ))}
      </ul>
      {products.length > 0 && (
        <>
          <h3 className="section-title">{t('shopping.products')}</h3>
          <ul className="list card rise-in">
            {products.map((p) => (
              <ResultRow
                key={p.ean}
                name={p.name}
                sub={p.brand}
                thumb={<Thumb src={p.image} name={p.name} id={p.foodId} />}
                onClick={() => onAdd([p])}
              />
            ))}
          </ul>
        </>
      )}
      {loading && <SkeletonRows />}
      {!loading && failed?.status === 'error' && !products.length && <p className="notice">{failed.error}</p>}
    </>
  );
}

function ResultRow({
  name,
  sub,
  thumb,
  onClick,
}: {
  name: string;
  sub?: string;
  thumb?: ReactNode;
  onClick: () => void;
}) {
  return (
    <li>
      <button className="row" onClick={onClick}>
        {thumb}
        <span className="row-main">
          <span className="row-title">{name}</span>
          {sub && <span className="row-sub">{sub}</span>}
        </span>
        <span className="shop-plus">
          <Icon name="plus" size={18} />
        </span>
      </button>
    </li>
  );
}

function Usual({ list, onAdd }: { list: ShoppingItem[]; onAdd: (item: NewItem) => void }) {
  const recent = useLiveQuery(() => recentFoods(), [], []);
  const items = usualItems(recent, list);
  if (!items.length) return null;
  return (
    <section>
      <h3 className="section-title">{t('shopping.usual')}</h3>
      <div className="shop-usual">
        {items.map((item) => (
          <button key={item.foodId} className="chip" onClick={() => onAdd(item)}>
            <Icon name="plus" size={14} />
            <span>{item.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ItemSheet({ item, onRemove, onClose }: { item: ShoppingItem; onRemove: () => void; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.amount ?? '');
  useBackToClose(onClose);
  useEscape(onClose);
  const stores = item.prices?.stores ?? [];
  // Cheapest first. Not a chip on every row when they all cost the same.
  const lowest = stores.at(-1)?.price === stores[0]?.price ? undefined : stores[0]?.price;
  const kr = new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function save(e: FormEvent) {
    e.preventDefault();
    const edited = { name: name.trim() || item.name, amount: amount.trim() || undefined };
    void updateShopping((now) => now.map((i) => (i.id === item.id ? { ...i, ...edited } : i)));
    onClose();
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={item.name} onClick={onClose}>
      <form className="sheet form body-sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <label>
          <span className="field-label">{t('shopping.name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.currentTarget.value)} />
        </label>
        <label>
          <span className="field-label">{t('shopping.amount')}</span>
          <input
            className="input"
            value={amount}
            placeholder={t('shopping.amountPlaceholder')}
            onChange={(e) => setAmount(e.currentTarget.value)}
          />
        </label>
        {item.prices && stores.length > 0 && (
          <div>
            <span className="field-label">{t('shopping.prices')}</span>
            <dl className="shop-prices">
              {stores.map((s) => (
                <div key={s.store}>
                  <dt>
                    {s.store}
                    {s.price === lowest && <span className="lowest-chip">{t('shopping.lowest')}</span>}
                  </dt>
                  <dd>{kr.format(s.price)} kr</dd>
                </div>
              ))}
            </dl>
            <p className="hint">{t('shopping.pricesHint', { when: relativeDay(item.prices.date) })}</p>
          </div>
        )}
        <div className="button-row">
          <button type="submit" className="btn primary">
            {t('common.save')}
          </button>
          <button type="button" className="btn secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn danger-text" onClick={onRemove}>
            {t('shopping.remove')}
          </button>
        </div>
      </form>
    </div>
  );
}
