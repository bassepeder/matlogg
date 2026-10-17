import { addDays } from '../lib/dates';
import { amountLabel, entryTitle, groupEntries } from '../lib/entries';
import { hasPicture } from '../lib/foodEmoji';
import {
  addCopies,
  agoLabel,
  matchMeal,
  SHARED_DAYS,
  sharedMealLabel,
  toEntries,
  type FriendEntry,
  type FriendSlot,
} from '../lib/friends';
import { useOnce } from '../lib/hooks';
import { t } from '../lib/i18n';
import { entryNutrients, fmt, fmtKcal, sum } from '../lib/nutrition';
import { mealInSentence, type Friend, type Meal } from '../lib/types';
import { Thumb } from './FoodRow';
import { Avatar } from './FriendsSettings';
import { Icon } from './Icon';

export function PersonHead({ friend, updated }: { friend: Friend; updated?: number }) {
  return (
    <div className="person-head">
      <Avatar name={friend.name} size={28} />
      <strong>{friend.name}</strong>
      {updated ? <span className="muted">{t('friends.updated', { when: agoLabel(updated) })}</span> : null}
    </div>
  );
}

export function FriendDay({
  friend,
  slot,
  date,
  today,
  myMeals,
  showImages,
  onCopied,
}: {
  friend: Friend;
  slot?: FriendSlot;
  date: string;
  today: string;
  myMeals: Meal[];
  showImages: boolean;
  onCopied: (ids: number[], meal: string) => void;
}) {
  const once = useOnce();
  const day = slot?.day;
  const entries = toEntries(day, date);

  if (!entries.length) {
    const text = friend.gone
      ? t('friends.goneNote', { name: friend.name })
      : date < addDays(today, -(SHARED_DAYS - 1))
        ? t('friends.notShared', { name: friend.name })
        : t('friends.nothingDay', { name: friend.name });
    return (
      <section className="card">
        <p className="empty">{text}</p>
      </section>
    );
  }

  const meals = day!.meals.filter((m) => entries.some((e) => e.meal === m.id));
  for (const e of entries) if (!meals.some((m) => m.id === e.meal)) meals.push({ id: e.meal, label: '' });

  async function copy(list: FriendEntry[], theirs: { id: string; label: string }) {
    const target = matchMeal(theirs, myMeals);
    const ids = await addCopies(list, date, target);
    onCopied(ids, mealInSentence(target, myMeals));
  }

  const plus = (list: FriendEntry[], meal: { id: string; label: string }, label: string) => (
    <button
      className="copy-btn"
      aria-label={t('friends.copyAria', { name: label })}
      onClick={() => once(() => copy(list, meal))}
    >
      <Icon name="plus" size={18} />
    </button>
  );

  return (
    <>
      {meals.map((meal) => {
        const list = entries.filter((e) => e.meal === meal.id);
        const totals = sum(list.map(entryNutrients));
        const withImages = showImages && list.some((e) => hasPicture(e.image, e.name, e.foodId));
        return (
          <section key={meal.id} className="card meal friend-meal">
            <div className="meal-head">
              <h2>{sharedMealLabel(meal)}</h2>
              <span className="muted">{fmtKcal(totals.kcal)} kcal</span>
            </div>
            <div className="meal-macros">
              {(['protein', 'carbs', 'fat'] as const).map((k) => (
                <span key={k} className={k}>
                  {fmt(totals[k])} g {t(`macro.${k}Short`)}
                </span>
              ))}
            </div>
            <ul className="list">
              {groupEntries(list).map((item) => {
                if (!Array.isArray(item))
                  return (
                    <FriendRow
                      key={item.id}
                      e={item}
                      thumb={withImages}
                      action={plus([item], meal, entryTitle(item))}
                    />
                  );
                const name = item[0].recipeName ?? '';
                return (
                  <li key={item[0].group} className="recipe-group">
                    <ul className="list">
                      <li>
                        <div className="row group-head">
                          <span className="row-main">
                            <span className="row-sub">{t('diary.fromRecipe', { name })}</span>
                          </span>
                          <span className="row-sub">{fmtKcal(sum(item.map(entryNutrients)).kcal)} kcal</span>
                          {plus(item, meal, name)}
                        </div>
                      </li>
                      {item.map((e) => (
                        <FriendRow key={e.id} e={e} thumb={withImages} inGroup />
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
            {list.length > 1 && (
              <button className="add-link secondary" onClick={() => once(() => copy(list, meal))}>
                <Icon name="copy" size={18} /> {t('friends.copyMeal')}
              </button>
            )}
          </section>
        );
      })}
    </>
  );
}

function FriendRow({
  e,
  inGroup,
  thumb,
  action,
}: {
  e: FriendEntry;
  inGroup?: boolean;
  thumb?: boolean;
  action?: React.ReactNode;
}) {
  const sub = [e.brand, amountLabel(e)].filter(Boolean).join(' · ');
  return (
    <li>
      <div className={inGroup ? 'row in-group' : 'row'}>
        {thumb && <Thumb src={e.image} name={e.name} id={e.foodId} />}
        <span className="row-main">
          <span className="row-title">{entryTitle(e)}</span>
          {sub && <span className="row-sub">{sub}</span>}
        </span>
        <span className="row-value">{fmtKcal(entryNutrients(e).kcal)}</span>
        {action}
      </div>
    </li>
  );
}
