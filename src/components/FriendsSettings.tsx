import { useState, type FormEvent } from 'react';

import {
  addFriend,
  initials,
  parseFriendCode,
  previewFriend,
  removeFriend,
  sendLink,
  startSharing,
  stopSharing,
} from '../lib/friends';
import { t } from '../lib/i18n';
import type { Settings } from '../lib/types';
import { Icon } from './Icon';

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span
      className="avatar"
      style={{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.38}px` }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function FriendsSettings({
  settings,
  available,
  demo,
}: {
  settings: Settings;
  available: boolean;
  demo?: boolean;
}) {
  const share = settings.share;
  const friends = settings.friends ?? [];
  const [name, setName] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean; at: 'share' | 'friends' } | null>(null);
  const nameValue = name ?? share?.name ?? settings.shareName ?? '';

  if (!available && !demo) {
    return (
      <section className="card form">
        <p className="hint">{t('friends.unavailable')}</p>
      </section>
    );
  }

  async function run(at: 'share' | 'friends', work: () => Promise<string | void>) {
    setBusy(true);
    setNote(null);
    try {
      const text = await work();
      if (text) setNote({ text, at });
    } catch (e) {
      setNote({ text: (e as Error).message || t('friends.failed'), error: true, at });
    } finally {
      setBusy(false);
    }
  }

  const start = (e: FormEvent) => {
    e.preventDefault();
    if (!nameValue.trim()) return;
    void run('share', async () => {
      await startSharing(nameValue);
      setName(null);
    });
  };

  const rename = () => {
    const next = nameValue.trim();
    setName(null);
    if (share && next && next !== share.name) void run('share', async () => void (await startSharing(next)));
  };

  const send = () => share && run('share', async () => ((await sendLink(share)) ? t('friends.linkCopied') : undefined));

  const stop = () => {
    if (!confirm(t('friends.stopConfirm'))) return;
    void run('share', stopSharing);
  };

  const follow = (e: FormEvent) => {
    e.preventDefault();
    const code = parseFriendCode(link);
    if (!code) return setNote({ text: t('friends.badLink'), error: true, at: 'friends' });
    if (code.feed === share?.feed) return setNote({ text: t('friends.ownLink'), error: true, at: 'friends' });
    void run('friends', async () => {
      const found = await previewFriend(code);
      if (!found) throw new Error(t('friends.deadLink'));
      await addFriend(code, found.name, found.slots);
      setLink('');
      return t('friends.followed', { name: found.name || t('friends.unnamed') });
    });
  };

  const notice = (at: 'share' | 'friends') =>
    note?.at === at && (
      <p className={`notice${note.error ? ' error' : ''}`} role="status">
        {note.text}
      </p>
    );

  return (
    <>
      <section className="card form" hidden={demo}>
        {share ? (
          <>
            <div className="share-on">
              <span className="share-dot" aria-hidden="true" />
              <strong>{t('friends.sharingOn')}</strong>
            </div>
            <label>
              <span className="field-label">{t('friends.yourName')}</span>
              <input
                className="input"
                value={nameValue}
                maxLength={40}
                onChange={(e) => setName(e.currentTarget.value)}
                onBlur={rename}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </label>
            <button className="btn primary wide" disabled={busy} onClick={send}>
              <Icon name="share" size={20} /> {t('friends.sendLink')}
            </button>
            <p className="hint">{t('friends.sharingHint')}</p>
            {notice('share')}
            <button className="btn danger-text" disabled={busy} onClick={stop}>
              {t('friends.stop')}
            </button>
          </>
        ) : (
          <form className="form" onSubmit={start}>
            <p className="hint">{t('friends.intro')}</p>
            <label>
              <span className="field-label">{t('friends.yourName')}</span>
              <input
                className="input"
                value={nameValue}
                maxLength={40}
                onChange={(e) => setName(e.currentTarget.value)}
                placeholder={t('friends.namePlaceholder')}
                autoComplete="given-name"
              />
            </label>
            <button className="btn primary wide" type="submit" disabled={busy || !nameValue.trim()}>
              {busy ? t('friends.starting') : t('friends.start')}
            </button>
            <p className="hint">{t('friends.sharingHint')}</p>
            {notice('share')}
          </form>
        )}
      </section>

      <section className="card form">
        <span className="field-label">{t('friends.following')}</span>
        {friends.length ? (
          <ul className="friend-list">
            {friends.map((f) => (
              <li key={f.feed}>
                <Avatar name={f.name} />
                <span className="row-main">
                  <span className="row-title">{f.name}</span>
                  {f.gone && <span className="row-sub">{t('friends.gone')}</span>}
                </span>
                <button
                  className="icon-btn danger-text"
                  aria-label={t('friends.remove', { name: f.name })}
                  onClick={() => confirm(t('friends.removeConfirm', { name: f.name })) && removeFriend(f.feed)}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{t('friends.none')}</p>
        )}
        <form className="meal-add" onSubmit={follow} hidden={demo}>
          <input
            className="input"
            value={link}
            onChange={(e) => {
              setLink(e.currentTarget.value);
              if (note?.at === 'friends') setNote(null);
            }}
            placeholder={t('friends.pastePlaceholder')}
            aria-label={t('friends.pastePlaceholder')}
            autoComplete="off"
            spellcheck={false}
          />
          <button className="btn secondary" type="submit" disabled={busy || !link.trim()}>
            {t('friends.add')}
          </button>
        </form>
        {notice('friends')}
      </section>
    </>
  );
}
