import { useEffect, useState } from 'react';

import { Avatar } from '../components/FriendsSettings';
import { TopBar } from '../components/Layout';
import { addFriend, parseFriendCode, previewFriend, sendLink, type FriendSlot } from '../lib/friends';
import { useSettings } from '../lib/hooks';
import { t } from '../lib/i18n';
import { replace } from '../lib/router';

type State =
  | { status: 'loading' }
  | { status: 'dead' }
  | { status: 'error'; text: string }
  | { status: 'found'; name: string; slots: FriendSlot[] }
  | { status: 'followed'; name: string };

export function FriendView({ code: raw }: { code: string }) {
  const settings = useSettings();
  const code = parseFriendCode(raw);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [copied, setCopied] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const already = code && settings.friends?.find((f) => f.feed === code.feed);
  const own = code && settings.share?.feed === code.feed;

  useEffect(() => {
    if (!code || own) return;
    let alive = true;
    previewFriend(code).then(
      (found) =>
        alive &&
        setState(
          found
            ? { status: 'found', name: found.name || t('friends.unnamed'), slots: found.slots }
            : { status: 'dead' },
        ),
      (e: Error) => alive && setState({ status: 'error', text: e.message }),
    );
    return () => {
      alive = false;
    };
    // `code` is a new object on every render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [code?.feed, own, attempt]);

  async function follow() {
    if (!code || state.status !== 'found') return;
    await addFriend(code, state.name, state.slots);
    setState({ status: 'followed', name: state.name });
  }

  const toDiary = () => replace('/');
  const name = state.status === 'found' || state.status === 'followed' ? state.name : '';

  return (
    <>
      <TopBar title={t('friends.followTitle')} onBack={toDiary} />
      <main className="page">
        {!code ? (
          <p className="notice error">{t('friends.badLink')}</p>
        ) : own ? (
          <p className="notice">{t('friends.ownLink')}</p>
        ) : state.status === 'loading' ? (
          <p className="empty">{t('friends.loading')}</p>
        ) : state.status === 'dead' ? (
          <p className="notice error">{t('friends.deadLink')}</p>
        ) : state.status === 'error' ? (
          <>
            <p className="notice error">{state.text}</p>
            <button
              className="btn secondary wide"
              onClick={() => {
                setState({ status: 'loading' });
                setAttempt(attempt + 1);
              }}
            >
              {t('search.retry')}
            </button>
          </>
        ) : (
          <section className="card follow-card">
            <Avatar name={name} size={72} />
            <h1>{name}</h1>
            {state.status === 'found' && !already ? (
              <>
                <p>{t('friends.followIntro', { name })}</p>
                <button className="btn primary wide" onClick={follow}>
                  {t('friends.follow', { name })}
                </button>
              </>
            ) : (
              <>
                <p className="follow-done">
                  ✓ {t(state.status === 'followed' ? 'friends.followed' : 'friends.alreadyFollowing', { name })}
                </p>
                {settings.share ? (
                  <>
                    <p className="hint">{t('friends.shareBackHint', { name })}</p>
                    <button
                      className="btn secondary wide"
                      onClick={async () => setCopied(await sendLink(settings.share!))}
                    >
                      {t('friends.shareBack')}
                    </button>
                    {copied && <p className="notice">{t('friends.linkCopied')}</p>}
                  </>
                ) : (
                  <>
                    <p className="hint">{t('friends.shareTooHint', { name })}</p>
                    <button className="btn secondary wide" onClick={() => replace('/settings/friends')}>
                      {t('friends.start')}
                    </button>
                  </>
                )}
                <button className="btn primary wide" onClick={toDiary}>
                  {t('friends.toDiary')}
                </button>
              </>
            )}
          </section>
        )}
      </main>
    </>
  );
}
