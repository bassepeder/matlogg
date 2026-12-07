import { db } from '../lib/db';
import { enterDemo, exitDemo } from '../lib/demo';
import { useMatvaretabellen } from '../lib/hooks';
import { t } from '../lib/i18n';

export function AboutSettings({ demo }: { demo: boolean }) {
  const { table } = useMatvaretabellen();

  return (
    <>
      <section className="card about">
        <p>
          {t('settings.aboutMvt1')}
          <a href="https://www.matvaretabellen.no" target="_blank" rel="noreferrer">
            Matvaretabellen
          </a>
          {t('settings.aboutMvt2')}
          {table?.fetchedAt ? t('settings.downloaded', { date: table.fetchedAt }) : ''}.
        </p>
        <p>
          {t('settings.aboutProducts1')}
          <a href="https://vetduat.no" target="_blank" rel="noreferrer">
            VetDuAt
          </a>
          {', '}
          <a href="https://kassal.app" target="_blank" rel="noreferrer">
            Kassalapp
          </a>
          {t('settings.and')}
          <a href="https://openfoodfacts.org" target="_blank" rel="noreferrer">
            Open Food Facts
          </a>
          {t('settings.aboutProducts2')}
        </p>
        <p>{t('settings.aboutLocal')}</p>
        <p className="muted">
          Matlogg {__APP_VERSION__} ·{' '}
          <a href={`https://github.com/bassepeder/matlogg/commit/${__APP_COMMIT__}`} target="_blank" rel="noreferrer">
            {__APP_COMMIT__}
          </a>
        </p>
      </section>

      <h3 className="section-title">{t('demo.title')}</h3>
      <section className="card form">
        <p className="hint">{t(demo ? 'demo.inIntro' : 'demo.intro')}</p>
        {demo ? (
          <button className="btn primary wide" onClick={() => exitDemo(() => db.delete())}>
            {t('demo.exitLong')}
          </button>
        ) : (
          <button className="btn secondary wide" onClick={enterDemo}>
            {t('demo.enter')}
          </button>
        )}
      </section>
    </>
  );
}
