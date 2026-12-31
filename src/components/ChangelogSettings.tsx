import { fromISODate } from '../lib/dates';
import { locale } from '../lib/i18n';
import { NEWS } from '../lib/news';
import { push } from '../lib/router';
import { NewsEntry } from './WhatsNew';

export function ChangelogSettings({ demo }: { demo: boolean }) {
  const format = new Intl.DateTimeFormat(locale(), { dateStyle: 'long' });
  const dates = [...new Set(NEWS.map((item) => item.date))];
  return dates.map((date) => (
    <section key={date}>
      <h2 className="section-title">{format.format(fromISODate(date))}</h2>
      <div className="card changelog">
        {NEWS.filter((item) => item.date === date).map((item) => (
          <NewsEntry key={item.title.en} item={item} onLink={demo ? undefined : push} />
        ))}
      </div>
    </section>
  ));
}
