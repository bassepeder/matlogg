import { useEffect, useState } from 'react';

import { focusOnMount } from '../lib/focus';
import { useEscape } from '../lib/hooks';
import { getLang, t } from '../lib/i18n';
import { markNewsSeen, unseenNews, type NewsItem } from '../lib/news';
import { closeAndPush, useBackToClose } from '../lib/router';
import { Icon } from './Icon';

export function NewsEntry({
  item: { icon, title, text, link },
  date,
  onLink,
}: {
  item: NewsItem;
  date?: string;
  onLink?: (path: string) => void;
}) {
  const lang = getLang();
  return (
    <section className="news-item">
      <span className="menu-icon" aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <div>
        {date && <small className="muted">{date}</small>}
        <h3>{title[lang]}</h3>
        <p>{text[lang]}</p>
        {link && onLink && (
          <button className="link" onClick={() => onLink(link.path)}>
            {link.text[lang]}
          </button>
        )}
      </div>
    </section>
  );
}

export function WhatsNew() {
  const [news, setNews] = useState<NewsItem[]>([]);
  useEffect(() => {
    unseenNews().then(setNews, () => {});
  }, []);
  const close = () => {
    markNewsSeen();
    setNews([]);
  };
  return news.length > 0 ? <NewsSheet news={news} onClose={close} /> : null;
}

function NewsSheet({ news, onClose }: { news: NewsItem[]; onClose: () => void }) {
  useBackToClose(onClose);
  useEscape(onClose);

  return (
    <div className="sheet-backdrop bottom" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="news-title"
        tabIndex={-1}
        ref={focusOnMount}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="news-title">{t('news.title')}</h2>
        {news.map((item) => (
          <NewsEntry key={item.title.en} item={item} onLink={closeAndPush} />
        ))}
        <button className="btn primary wide" onClick={onClose}>
          {t('news.close')}
        </button>
      </div>
    </div>
  );
}
