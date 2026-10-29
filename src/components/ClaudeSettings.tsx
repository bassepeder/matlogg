import { useState } from 'react';

import { connectClaude, connectorUrl, disconnectClaude, shareFoods } from '../lib/claude';
import { t } from '../lib/i18n';
import { copyText } from '../lib/share';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

const POINTS = [
  { icon: 'check', text: 'claude.feature1' },
  { icon: 'check', text: 'claude.feature2' },
  { icon: 'check', text: 'claude.feature3' },
  { icon: 'shield', text: 'claude.private' },
  { icon: 'shield', text: 'claude.cleanup' },
] as const;

export function ClaudeSettings({ settings }: { settings: Settings }) {
  const token = settings.claude?.token;
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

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

  async function copy() {
    if (!token) return;
    if (!(await copyText(connectorUrl(token)))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="card form">
      {token ? (
        <>
          <div className="share-on">
            <span className="share-dot" aria-hidden="true" />
            <strong>{t('claude.on')}</strong>
          </div>
          <div className="recovery">
            <span className="field-label">{t('claude.urlTitle')}</span>
            <output className="recovery-code connector-url">{connectorUrl(token)}</output>
            <p className="hint">{t('claude.urlHint')}</p>
            <button className="btn primary" onClick={copy}>
              <Icon name={copied ? 'check' : 'copy'} size={18} /> {copied ? t('backup.copied') : t('backup.copy')}
            </button>
          </div>
        </>
      ) : (
        <>
          <strong>{t('claude.title')}</strong>
          <p className="hint">{t('claude.intro')}</p>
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
      {token && (
        <div className="settings-row">
          <label htmlFor="claude-foods">
            {t('claude.foods')}
            <small className="muted">{t('claude.foodsHint')}</small>
          </label>
          <input
            id="claude-foods"
            type="checkbox"
            role="switch"
            className="switch"
            checked={!!settings.claude?.foods}
            disabled={busy}
            onChange={(e) => run(() => shareFoods(e.currentTarget.checked))}
          />
        </div>
      )}
      {token ? (
        <button
          className="btn danger-text"
          disabled={busy}
          onClick={() => confirm(t('claude.offConfirm')) && run(disconnectClaude)}
        >
          {t('claude.disconnect')}
        </button>
      ) : (
        <button className="btn primary wide" disabled={busy} onClick={() => run(connectClaude)}>
          {busy ? t('claude.connecting') : t('claude.connect')}
        </button>
      )}
      {error && (
        <p className="notice error" role="status">
          {error}
        </p>
      )}
    </section>
  );
}
