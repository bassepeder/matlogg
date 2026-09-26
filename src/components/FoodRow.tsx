import { useState } from 'react';

import { foodEmoji } from '../lib/foodEmoji';
import { useSettings } from '../lib/hooks';
import { getLang, t } from '../lib/i18n';
import { isPhoto } from '../lib/image';
import { fmtKcal } from '../lib/nutrition';
import { processing } from '../lib/processing';
import { sourceLabel, type Food } from '../lib/types';
import { Icon } from './Icon';

// An opaque response counts as several MB against the storage quota.
export function imageCors(src?: string): 'anonymous' | undefined {
  return src?.includes('/api/images/') ? 'anonymous' : undefined;
}

// Without `name`, a missing picture gets a plain mark.
export function Thumb({ src, name, id }: { src?: string; name?: string; id?: string }) {
  const [broken, setBroken] = useState<string>();
  const picture = src && src !== broken ? src : undefined;
  const emoji = !src && name ? foodEmoji(name, id) : undefined;
  const missing = !picture && !emoji && (!!src || !!id?.startsWith('ean:'));
  return (
    <span className={emoji ? 'thumb emoji' : missing ? 'thumb missing' : 'thumb'}>
      {emoji}
      {missing && <Icon name="picture" size={20} />}
      {picture && (
        <img
          src={picture}
          className={isPhoto(src) ? 'photo' : undefined}
          crossOrigin={imageCors(src)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(src)}
        />
      )}
    </span>
  );
}

export function EditedChip({ food }: { food: Food }) {
  if (!food.edited || food.source === 'custom' || food.source === 'recipe') return null;
  return <span className="edited-chip">{t('food.edited')}</span>;
}

export function ProcessingChip({ food }: { food: Food }) {
  const verdict = processing(food.ingredientList);
  if (!verdict) return null;
  return (
    <span className={verdict.ultra ? 'processing-chip ultra' : 'processing-chip'}>
      {t(verdict.ultra ? 'food.ultra' : 'food.notUltra')}
    </span>
  );
}

export function FoodRow({
  food,
  sub,
  thumb,
  onClick,
}: {
  food: Food;
  sub?: string;
  thumb?: boolean;
  onClick: () => void;
}) {
  const verdict = useSettings().searchProcessing && !!food.ingredientList;
  const detail =
    sub ??
    [
      food.brand,
      getLang() === 'en' ? food.altName : null,
      food.source !== 'matvaretabellen' && food.source !== 'vetduat' ? sourceLabel(food.source) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <li>
      <button className="row" onClick={onClick}>
        {thumb && <Thumb src={food.image} name={food.name} id={food.id} />}
        <span className="row-main">
          <span className="row-title">{food.name}</span>
          {(detail || food.edited) && (
            <span className="row-sub with-chip">
              {detail && <span>{detail}</span>}
              <EditedChip food={food} />
            </span>
          )}
        </span>
        <span className={verdict ? 'row-value with-chip' : 'row-value'}>
          <span>
            {fmtKcal(food.per100.kcal)}
            <small> {t('unit.kcalPer100')}</small>
          </span>
          {verdict && <ProcessingChip food={food} />}
        </span>
      </button>
    </li>
  );
}
