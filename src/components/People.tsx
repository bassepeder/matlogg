import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import { db, getSettings } from '../lib/db';
import {
  friendRecipes,
  getPerson,
  initials,
  RECIPES_SLOT,
  refreshFriends,
  setPerson,
  subscribePerson,
  type FriendRecipe,
  type FriendSlot,
} from '../lib/friends';
import { t } from '../lib/i18n';
import type { Friend } from '../lib/types';

export function usePeople(friends: Friend[]) {
  const selected = useSyncExternalStore(subscribePerson, getPerson);
  const slots = useLiveQuery(() => db.friendDays.toArray(), []);
  const friend = friends.find((f) => f.feed === selected);
  useEffect(() => {
    if (selected && !friend) setPerson(null);
  }, [selected, friend]);
  useEffect(() => {
    if (friends.length) void refreshFriends();
  }, [friends.length, selected]);
  return { friend, slots: slots ?? EMPTY, index: friend ? friends.indexOf(friend) + 1 : 0 };
}
const EMPTY: FriendSlot[] = [];

export interface PersonChip {
  feed: string | null;
  name: string;
  // From 0 to 1 towards the calorie goal. Undefined when nothing is logged.
  progress?: number;
}

const R = 19;
const C = 2 * Math.PI * R;

export function PeopleRow({ people, active }: { people: PersonChip[]; active: string | null }) {
  return (
    <div className="people-row" role="radiogroup" aria-label={t('friends.peopleAria')}>
      {people.map((p) => {
        const on = p.feed === active;
        const progress = Math.min(1, Math.max(0, p.progress ?? 0));
        return (
          <button
            key={p.feed ?? 'me'}
            role="radio"
            aria-checked={on}
            className={`person${on ? ' on' : ''}`}
            onClick={() => setPerson(p.feed)}
          >
            <span className="person-ring">
              <svg viewBox="0 0 44 44" aria-hidden="true">
                <circle className="track" cx="22" cy="22" r={R} />
                {p.progress != null && (
                  <circle
                    className="fill"
                    cx="22"
                    cy="22"
                    r={R}
                    strokeDasharray={`${Math.max(progress, 0.03) * C} ${C}`}
                    transform="rotate(-90 22 22)"
                  />
                )}
              </svg>
              <span className="person-initials">{p.feed ? initials(p.name) : t('friends.you')}</span>
            </span>
            <span className="person-name">{p.feed ? p.name.trim().split(/\s+/)[0] : t('friends.you')}</span>
          </button>
        );
      })}
    </div>
  );
}

// Swiping selects a person, and selecting a person scrolls to them, so the two always agree.
export function PeopleSwipe({
  index,
  feeds,
  children,
}: {
  index: number;
  feeds: (string | null)[];
  children: ReactNode[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const first = useRef(true);
  const heights = useRef<number[]>([]);

  // The cards differ in height, since a friend's has a name line and maybe a streak. The height
  // follows the scroll position, so the content below moves with the swipe and not after it.
  function fit() {
    const el = ref.current;
    const h = heights.current;
    if (!el || !el.clientWidth || !h.length) return;
    const at = Math.min(h.length - 1, Math.max(0, el.scrollLeft / el.clientWidth));
    const i = Math.floor(at);
    const next = h[Math.min(i + 1, h.length - 1)];
    el.style.height = `${h[i] + (next - h[i]) * (at - i) + 4}px`;
  }

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = index * el.clientWidth;
    if (Math.abs(el.scrollLeft - target) > 2)
      el.scrollTo({ left: target, behavior: first.current ? 'instant' : 'smooth' });
    first.current = false;
    fit();
  }, [index]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cards = [...el.children].flatMap((page) => (page.firstElementChild ? [page.firstElementChild] : []));
    const measure = () => {
      heights.current = cards.map((card) => card.getBoundingClientRect().height);
      fit();
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const card of cards) ro.observe(card);
    return () => ro.disconnect();
  }, [children.length]);

  function onScroll() {
    fit();
    clearTimeout(settle.current);
    // Wait until the swipe has settled, so swiping past a page doesn't select it.
    settle.current = setTimeout(() => {
      const el = ref.current;
      if (!el || !el.clientWidth) return;
      const page = Math.round(el.scrollLeft / el.clientWidth);
      if (page !== index && page < feeds.length) setPerson(feeds[page]);
    }, 90);
  }

  return (
    <div className="people-swipe" ref={ref} onScroll={onScroll}>
      {children.map((child, i) => (
        <div key={feeds[i] ?? 'me'} className="people-page" aria-hidden={i !== index} inert={i !== index}>
          {child}
        </div>
      ))}
    </div>
  );
}

export function useFriendRecipes(): FriendRecipe[] {
  const found = useLiveQuery(async () => {
    const friends = (await getSettings()).friends ?? [];
    if (!friends.length) return [];
    const slots = await db.friendDays.filter((s) => s.date === RECIPES_SLOT).toArray();
    const mine = new Set(
      (await db.foods.filter((f) => f.source === 'recipe').toArray()).map((f) => f.name.trim().toLocaleLowerCase()),
    );
    return friendRecipes(slots, friends).filter((r) => !mine.has(r.food.name.trim().toLocaleLowerCase()));
  }, []);
  return found ?? NO_RECIPES;
}
const NO_RECIPES: FriendRecipe[] = [];
