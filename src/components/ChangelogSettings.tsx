import { fromISODate } from '../lib/dates';
import { locale } from '../lib/i18n';
import { NEWS } from '../lib/news';
import { push } from '../lib/router';
import { NewsEntry } from './WhatsNew';

export function ChangelogSettings({ demo }: { demo: boolean }) {
  const format = new Intl.DateTimeFormat(locale(), { dateStyle: 'long' });
  return (
    <div className="card changelog">
      {NEWS.map((item, i) => (
        <NewsEntry
          key={item.title.en}
          item={item}
          date={item.id === NEWS[i - 1]?.id ? undefined : format.format(fromISODate(item.date))}
          onLink={demo ? undefined : push}
        />
      ))}
    </div>
  );
}
