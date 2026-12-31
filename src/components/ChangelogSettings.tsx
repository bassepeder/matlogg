import { fromISODate } from '../lib/dates';
import { locale } from '../lib/i18n';
import { NEWS } from '../lib/news';
import { push } from '../lib/router';
import { NewsEntry } from './WhatsNew';

export function ChangelogSettings({ demo }: { demo: boolean }) {
  const format = new Intl.DateTimeFormat(locale(), { dateStyle: 'long' });
  return (
    <div className="card changelog">
      {NEWS.map((item) => (
        <NewsEntry
          key={item.id}
          item={item}
          date={format.format(fromISODate(item.date))}
          onLink={demo ? undefined : push}
        />
      ))}
    </div>
  );
}
