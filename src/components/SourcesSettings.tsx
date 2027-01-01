import { saveSettings } from '../lib/db';
import { t } from '../lib/i18n';
import { moved, useReorder } from '../lib/reorder';
import { SOURCE_NAMES, sourcesOf } from '../lib/sources';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

export function SourcesSettings({ settings }: { settings: Settings }) {
  const sources = sourcesOf(settings);
  const { sorting, row, grip } = useReorder(sources.length, (from, to) =>
    saveSettings({ sources: moved(sources, from, to) }),
  );

  return (
    <section className="card form">
      <p className="hint">{t('settings.sourcesHint')}</p>
      <ul className={`meal-list${sorting ? ' sorting' : ''}`}>
        {sources.map(({ id, hidden }, i) => (
          <li key={id} {...row(i)}>
            <div className="meal-row">
              <button
                className="icon-btn grip"
                aria-label={t('settings.mealMove', { meal: SOURCE_NAMES[id] })}
                {...grip(i)}
              >
                <Icon name="grip" size={18} />
              </button>
              <label className="source-name" htmlFor={`source-${id}`}>
                {SOURCE_NAMES[id]}
                <small className="muted">{t(`settings.source.${id}`)}</small>
              </label>
              <input
                id={`source-${id}`}
                type="checkbox"
                role="switch"
                className="switch"
                checked={!hidden}
                onChange={(e) => {
                  const off = !e.currentTarget.checked;
                  void saveSettings({
                    sources: sources.map((s) => (s.id === id ? { id, hidden: off || undefined } : s)),
                  });
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">{t('settings.sourcesNote')}</p>
    </section>
  );
}
