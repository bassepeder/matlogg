import { useEffect, useRef, type ReactNode } from 'react';

import { useSettings } from '../lib/hooks';
import { t } from '../lib/i18n';
import { fmt, fmtKcal } from '../lib/nutrition';
import { back, replace } from '../lib/router';
import type { Nutrients, Settings } from '../lib/types';
import { Icon, type IconName } from './Icon';

export function TopBar({ title, onBack, right }: { title: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="topbar">
      <button className="icon-btn" aria-label={t('common.back')} onClick={onBack ?? (() => back())}>
        <Icon name="back" />
      </button>
      <div className="topbar-title">{title}</div>
      <div className="topbar-right">{right}</div>
    </header>
  );
}

type Tab = 'diary' | 'week' | 'body' | 'shopping' | 'foods';

const TABS: { id: Tab; path: string; icon: IconName }[] = [
  { id: 'diary', path: '/', icon: 'diary' },
  { id: 'week', path: '/week', icon: 'week' },
  { id: 'body', path: '/body', icon: 'body' },
  { id: 'shopping', path: '/shopping', icon: 'cart' },
  { id: 'foods', path: '/foods', icon: 'foods' },
];

export const shownTabs = ({ shoppingTab }: Pick<Settings, 'shoppingTab'>) =>
  TABS.filter((tab) => tab.id !== 'shopping' || shoppingTab);

export function BottomNav({ active }: { active: Tab }) {
  const settings = useSettings();
  return (
    <nav className="bottom-nav" aria-label={t('nav.main')}>
      {shownTabs(settings).map((tab) => (
        <button
          key={tab.id}
          className={tab.id === active ? 'active' : ''}
          aria-current={tab.id === active ? 'page' : undefined}
          onClick={() => replace(tab.path)}
        >
          <Icon name={tab.icon} />
          <span>{t(`nav.${tab.id}`)}</span>
        </button>
      ))}
    </nav>
  );
}

export function NutrientGrid({ values }: { values: { label: string; value: string }[] }) {
  return (
    <dl className="nutrient-grid">
      {values.map((v) => (
        <div key={v.label}>
          <dt>{v.label}</dt>
          <dd>{v.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MacroCells({ n }: { n: Nutrients }) {
  return (
    <>
      <div>
        <strong>{fmtKcal(n.kcal)}</strong>
        <span>{t('macro.kcalShort')}</span>
      </div>
      <div className="protein">
        <strong>{fmt(n.protein)}</strong>
        <span>{t('macro.proteinShort')}</span>
      </div>
      <div className="carbs">
        <strong>{fmt(n.carbs)}</strong>
        <span>{t('macro.carbsShort')}</span>
      </div>
      <div className="fat">
        <strong>{fmt(n.fat)}</strong>
        <span>{t('macro.fatShort')}</span>
      </div>
    </>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = ref.current?.querySelector('.on');
    if (!ref.current || !on) return;
    const box = ref.current.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    if (r.right > box.right) ref.current.scrollLeft += r.right - box.right;
    else if (r.left < box.left) ref.current.scrollLeft -= box.left - r.left;
  }, [value]);
  return (
    <div className="segmented" role="radiogroup" aria-label={label} ref={ref}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'on' : ''}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
