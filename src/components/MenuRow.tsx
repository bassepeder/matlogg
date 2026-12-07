import { type ReactNode } from 'react';

import { Icon, type IconName } from './Icon';

export function MenuRow({
  icon,
  title,
  sub,
  warn,
  onClick,
}: {
  icon?: IconName;
  title: string;
  sub: ReactNode;
  warn?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button className="row" onClick={onClick}>
        {icon && (
          <span className={warn ? 'menu-icon warn' : 'menu-icon'} aria-hidden="true">
            <Icon name={icon} size={20} />
          </span>
        )}
        <span className="row-main">
          <span className="row-title">{title}</span>
          <span className={warn ? 'row-sub warn' : 'row-sub'}>{sub}</span>
        </span>
        <Icon name="next" size={18} />
      </button>
    </li>
  );
}
