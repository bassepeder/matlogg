import { useState, useSyncExternalStore, type FormEvent } from 'react';

import {
  formatCode,
  lastBackupAt,
  markCodeSaved,
  restoreFromCode,
  subscribeBackup,
  turnOffBackup,
  turnOnBackup,
} from '../lib/autobackup';
import { db } from '../lib/db';
import { agoLabel } from '../lib/friends';
import { t } from '../lib/i18n';
import { copyText } from '../lib/share';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

export function BackupSettings({ settings, available }: { settings: Settings; available: boolean }) {
  const code = settings.backup?.code;
  // The code stays on screen with a warning until the user confirms it's saved.
  const unsaved = !!settings.backup && !settings.backup.saved;
  const at = useSyncExternalStore(subscribeBackup, lastBackupAt);
  const [busy, setBusy] = useState<'on' | 'off' | 'restore' | null>(null);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [entered, setEntered] = useState('');
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  if (!available) return null;

  async function run(kind: 'on' | 'off' | 'restore', work: () => Promise<string | void>) {
    setBusy(kind);
    setNote(null);
    try {
      const text = await work();
      if (text) setNote({ text });
    } catch (e) {
      setNote({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  const turnOn = () =>
    run('on', async () => {
      await turnOnBackup();
      setShown(true); // the moment to save the code is now
    });

  const turnOff = () => {
    if (!confirm(t('backup.offConfirm'))) return;
    void run('off', async () => {
      await turnOffBackup();
      setShown(false);
    });
  };

  const restore = (e: FormEvent) => {
    e.preventDefault();
    void run('restore', async () => {
      if ((await db.entries.count()) > 0 && !confirm(t('backup.restoreConfirm'))) return;
      const r = await restoreFromCode(entered);
      setEntered('');
      return t('backup.restored', { date: r.exportedAt.slice(0, 10), added: r.added, skipped: r.skipped });
    });
  };

  async function copy() {
    if (!code) return;
    if (!(await copyText(formatCode(code)))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function send() {
    if (!code) return;
    try {
      if (navigator.share)
        return await navigator.share({ title: 'Matlogg', text: `${t('backup.sendText')}: ${formatCode(code)}` });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    await copy();
  }

  return (
    <section className="card form">
      {code ? (
        <>
          <div className="share-on">
            <span className="share-dot" aria-hidden="true" />
            <strong>{t('backup.on')}</strong>
          </div>
          <p className="hint">{at ? t('backup.last', { when: agoLabel(at) }) : t('backup.never')}</p>
          {shown || unsaved ? (
            <div className="recovery">
              <span className="field-label">{t('backup.codeTitle')}</span>
              <output className="recovery-code">{formatCode(code)}</output>
              {unsaved && (
                <p className="notice warn" role="status">
                  {t('backup.unsaved')}
                </p>
              )}
              <p className="hint">{t('backup.codeHint')}</p>
              <div className="button-row">
                <button className="btn primary" onClick={send}>
                  <Icon name="share" size={18} /> {t('backup.send')}
                </button>
                <button className="btn secondary" onClick={copy}>
                  <Icon name={copied ? 'check' : 'copy'} size={18} /> {copied ? t('backup.copied') : t('backup.copy')}
                </button>
              </div>
              {unsaved ? (
                <button
                  className="btn secondary wide"
                  onClick={async () => {
                    await markCodeSaved();
                    setShown(false);
                  }}
                >
                  <Icon name="check" size={18} /> {t('backup.savedConfirm')}
                </button>
              ) : (
                <button className="link" onClick={() => setShown(false)}>
                  {t('backup.hideCode')}
                </button>
              )}
            </div>
          ) : (
            <button className="btn secondary" onClick={() => setShown(true)}>
              {t('backup.showCode')}
            </button>
          )}
          <button className="btn danger-text" disabled={busy != null} onClick={turnOff}>
            {t('backup.turnOff')}
          </button>
        </>
      ) : (
        <>
          <strong>{t('backup.title')}</strong>
          <p className="hint">{t('backup.intro')}</p>
          <button className="btn primary wide" disabled={busy != null} onClick={turnOn}>
            {busy === 'on' ? t('backup.turningOn') : t('backup.turnOn')}
          </button>
        </>
      )}

      {!code && (
        <form className="form" onSubmit={restore}>
          <span className="field-label">{t('backup.restoreTitle')}</span>
          <div className="meal-add restore-row">
            <input
              className="input"
              value={entered}
              onChange={(e) => setEntered(e.currentTarget.value)}
              placeholder={t('backup.restorePlaceholder')}
              aria-label={t('backup.restorePlaceholder')}
              autoComplete="off"
              autoCapitalize="characters"
              spellcheck={false}
            />
            <button className="btn secondary" type="submit" disabled={busy != null || !entered.trim()}>
              {busy === 'restore' ? t('backup.restoring') : t('backup.restore')}
            </button>
          </div>
        </form>
      )}
      {note && (
        <p className={`notice${note.error ? ' error' : ''}`} role="status">
          {note.text}
        </p>
      )}
    </section>
  );
}
