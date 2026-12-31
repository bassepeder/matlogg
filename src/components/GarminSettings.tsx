import { useState, type FormEvent } from 'react';

import { connectGarmin, disconnectGarmin, GARMIN_KEY_URL } from '../lib/garmin';
import { t } from '../lib/i18n';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

const POINTS = [
  { icon: 'check', text: 'garmin.feature1' },
  { icon: 'check', text: 'garmin.feature2' },
  { icon: 'shield', text: 'garmin.private' },
] as const;

export function GarminSettings({ settings: { garmin } }: { settings: Settings }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const on = !!garmin && !garmin.rejected;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const connect = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await connectGarmin(key.trim());
      setKey('');
    });
  };

  const problem = error || (garmin?.rejected ? t('garmin.rejected') : '');
  return (
    <section className="card form">
      {on ? (
        <div className="share-on">
          <span className="share-dot" aria-hidden="true" />
          <strong>{t('garmin.on')}</strong>
        </div>
      ) : (
        <>
          <strong>{t('garmin.title')}</strong>
          <p className="hint">{t('garmin.intro')}</p>
        </>
      )}
      <ul className="feature-list">
        {POINTS.map((p) => (
          <li key={p.text}>
            <Icon name={p.icon} size={18} />
            {t(p.text)}
          </li>
        ))}
      </ul>
      {problem && (
        <p className="notice error" role="status">
          {problem}
        </p>
      )}
      {!on && (
        <form className="form" onSubmit={connect}>
          <p className="hint">
            <a href={GARMIN_KEY_URL} target="_blank" rel="noreferrer">
              {t('garmin.keyLink')}
            </a>{' '}
            {t('garmin.keyHint')}
          </p>
          <input
            className="input"
            value={key}
            onChange={(e) => setKey(e.currentTarget.value)}
            placeholder={t('garmin.key')}
            aria-label={t('garmin.key')}
            autoComplete="off"
            autoCapitalize="none"
            spellcheck={false}
          />
          <button className="btn primary wide" type="submit" disabled={busy || !key.trim()}>
            {busy ? t('garmin.connecting') : t('garmin.connect')}
          </button>
        </form>
      )}
      {garmin && (
        <button
          className="btn danger-text"
          disabled={busy}
          onClick={() => confirm(t('garmin.offConfirm')) && run(disconnectGarmin)}
        >
          {t('garmin.disconnect')}
        </button>
      )}
    </section>
  );
}
