import { useEffect, useRef, useState } from 'react';

import { turnOffBackup } from '../lib/autobackup';
import { downloadBlob, exportBackup, importBackup, parseBackup } from '../lib/backup';
import { disconnectClaude } from '../lib/claude';
import { deleteAllData } from '../lib/db';
import { stopSharing } from '../lib/friends';
import { t } from '../lib/i18n';
import { apiUrl } from '../lib/lookup';
import { countDays, importMfp, readMfpFiles } from '../lib/mfp';
import { type Settings } from '../lib/types';
import { BackupSettings } from './BackupSettings';

type Card = 'data' | 'mfp';
type Message = { card: Card; text: string; error?: boolean };

function Notice({ message, card }: { message: Message | null; card: Card }) {
  if (message?.card !== card) return null;
  return (
    <p className={`notice${message.error ? ' error' : ''}`} role="status">
      {message.text}
    </p>
  );
}

export function DataSettings({ settings, demo }: { settings: Settings; demo: boolean }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mfpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  async function doExport() {
    const { filename, blob } = await exportBackup();
    downloadBlob(filename, blob);
  }

  async function doImport(file: File) {
    try {
      const backup = parseBackup(await file.text());
      const ok = confirm(
        t('settings.importConfirm', {
          entries: backup.entries.length,
          foods: backup.foods.length,
          date: backup.exportedAt?.slice(0, 10) ?? '?',
        }),
      );
      if (!ok) return;
      const { added, skipped } = await importBackup(backup);
      setMessage({ card: 'data', text: t('settings.imported', { added, skipped }) });
    } catch (e) {
      setMessage({ card: 'data', text: (e as Error).message, error: true });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function doMfpImport(files: FileList) {
    try {
      const data = await readMfpFiles(files);
      const days = countDays(data.meals);
      const body = data.body.length;
      if (!days && !body) throw new Error(t('mfp.nothing'));
      const question = [t('mfp.confirm', { days, body })];
      if (body && data.unit === 'lb') question.push(t('mfp.confirmPounds'));
      if (body && !data.unit) question.push(t('mfp.confirmKg'));
      if (!confirm(question.join('\n\n'))) return;
      const result = await importMfp(data);
      const text = [
        t('mfp.imported', { days: result.days, body: result.body }),
        result.skipped === 1 ? t('mfp.skippedOne') : result.skipped ? t('mfp.skipped', { n: result.skipped }) : '',
        result.meals.length ? t('mfp.mealsAdded', { meals: result.meals.map((m) => m.name).join(', ') }) : '',
      ];
      setMessage({ card: 'mfp', text: text.filter(Boolean).join(' ') });
    } catch (e) {
      setMessage({ card: 'mfp', text: (e as Error).message, error: true });
    } finally {
      if (mfpRef.current) mfpRef.current.value = '';
    }
  }

  async function deleteAll() {
    if (!confirm(t('settings.deleteAllConfirm'))) return;
    setDeleting(true);
    // Also remove the shared days and the backup from the server, and carry on if it can't be reached.
    await stopSharing().catch(() => {});
    await turnOffBackup().catch(() => {});
    await disconnectClaude().catch(() => {});
    await deleteAllData();
    location.reload();
  }

  async function askPersist() {
    const ok = await navigator.storage?.persist?.();
    setPersisted(!!ok);
  }

  return (
    <>
      {demo && (
        <section className="card">
          <p className="hint">{t('demo.sharingOff')}</p>
        </section>
      )}
      <BackupSettings settings={settings} available={!demo && !!apiUrl()} />
      <section className="card form" hidden={demo}>
        <p className="hint">{t('settings.dataHint')}</p>
        <div className="button-row even">
          <button className="btn secondary" onClick={doExport}>
            {t('settings.export')}
          </button>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}>
            {t('settings.import')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => e.currentTarget.files?.[0] && doImport(e.currentTarget.files[0])}
          />
        </div>
        <Notice message={message} card="data" />
        {persisted === false && (
          <p className="hint">
            {t('settings.mayClear')}{' '}
            <button className="link" onClick={askPersist}>
              {t('settings.askKeep')}
            </button>
          </p>
        )}
        {persisted && <p className="hint">{t('settings.kept')}</p>}
      </section>

      {!demo && (
        <>
          <h3 className="section-title">{t('mfp.title')}</h3>
          <section className="card form">
            <p className="hint">{t('mfp.hint')}</p>
            <button className="btn secondary wide" onClick={() => mfpRef.current?.click()}>
              {t('mfp.import')}
            </button>
            <input
              ref={mfpRef}
              type="file"
              accept=".zip,.csv,application/zip,text/csv"
              multiple
              hidden
              onChange={(e) => e.currentTarget.files?.length && doMfpImport(e.currentTarget.files)}
            />
            <Notice message={message} card="mfp" />
          </section>
        </>
      )}

      {/* Kept at the very bottom, away from the export buttons. */}
      {!demo && (
        <button className="btn danger-text wide delete-all" disabled={deleting} onClick={deleteAll}>
          {t(deleting ? 'settings.deleting' : 'settings.deleteAll')}
        </button>
      )}
    </>
  );
}
