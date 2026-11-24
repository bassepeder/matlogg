import { collectBackup, importBackup, parseBackup, type Backup } from './backup';
import { db, getSettings, saveSettings } from './db';
import { isDemo } from './demo';
import { decryptBytes, deleteFeed, encryptBytes, getSealed, putSealed, randomBytes, toBase64Url } from './friends';
import { t } from './i18n';
import { isPhoto } from './image';
import { apiUrl } from './lookup';
import type { Food, Settings } from './types';

// Everything on the device is gzipped and encrypted with a key derived from the recovery
// code before it's uploaded. The server only ever sees ciphertext.

const SLOT = 'backup';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O or U to mix up
const CODE_CHARS = 32; // 160 bits

export function newCode(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

// Spacing and case don't matter. Returns null if it isn't a recovery code.
export function normalizeCode(text: string | null | undefined): string | null {
  const s = (text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === CODE_CHARS && [...s].every((c) => ALPHABET.includes(c)) ? s : null;
}

export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

async function derive(code: string, purpose: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`matlogg-backup:${purpose}:${code}`)),
  );
}

export async function identityOf(code: string): Promise<{ feed: string; key: string; writeKey: string }> {
  const [feed, key, write] = await Promise.all([derive(code, 'feed'), derive(code, 'key'), derive(code, 'write')]);
  return {
    feed: [...feed.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join(''),
    key: toBase64Url(key),
    writeKey: toBase64Url(write),
  };
}

async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function seal(key: string, backup: Backup): Promise<string> {
  const json = new Uint8Array(new TextEncoder().encode(JSON.stringify(backup)));
  return encryptBytes(key, await pipe(json, new CompressionStream('gzip')));
}

export async function open(key: string, sealed: string): Promise<Backup | null> {
  const packed = await decryptBytes(key, sealed);
  if (!packed) return null;
  try {
    return parseBackup(new TextDecoder().decode(await pipe(packed, new DecompressionStream('gzip'))));
  } catch {
    return null;
  }
}

// Photos the user took are too big to back up, so they stay on the device. If a photo
// replaced a product picture, the product picture is what gets backed up.
export function withoutPhotos(backup: Backup): Backup {
  return {
    ...backup,
    foods: backup.foods.map((f) => (isPhoto(f.image) ? { ...f, image: f.productImage, productImage: undefined } : f)),
  };
}

// The backup has no photos, so keep the ones already on this device.
export function keepPhotos(backup: Backup, local: Food[]): Backup {
  const mine = new Map(local.filter((f) => isPhoto(f.image)).map((f) => [f.id, f]));
  return {
    ...backup,
    foods: backup.foods.map((f) => {
      const here = mine.get(f.id);
      return here ? { ...f, image: here.image, productImage: here.productImage ?? f.image } : f;
    }),
  };
}

// State on this device

const AT_KEY = 'matlogg.backupAt';
const HASH_KEY = 'matlogg.backupHash';
const listeners = new Set<() => void>();
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
  for (const l of listeners) l();
};

// In milliseconds, or 0 if it has never backed up.
export function lastBackupAt(): number {
  return Number(read(AT_KEY)) || 0;
}

export function subscribeBackup(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function hash(text: string): string {
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = ((a << 5) + a + c) | 0;
    b = ((b << 5) + b) ^ c;
  }
  return `${text.length}:${a}:${b | 0}`;
}

// Backing up

let running: Promise<'done' | 'unchanged' | 'off'> | null = null;

// Does nothing if nothing has changed. Throws if the upload fails.
export function backupNow(): Promise<'done' | 'unchanged' | 'off'> {
  if (isDemo()) return Promise.resolve('off'); // example data is never backed up
  running ??= (async () => {
    try {
      const settings = await getSettings();
      const proxy = apiUrl();
      if (!settings.backup || !proxy) return 'off';
      const backup = withoutPhotos(await collectBackup());
      const fingerprint = hash(JSON.stringify({ ...backup, exportedAt: '' }));
      if (fingerprint === read(HASH_KEY)) return 'unchanged';
      const id = await identityOf(settings.backup.code);
      await putSealed(proxy, id, SLOT, await seal(id.key, backup));
      write(HASH_KEY, fingerprint);
      write(AT_KEY, String(Date.now()));
      return 'done';
    } finally {
      running = null;
    }
  })();
  return running;
}

export async function turnOnBackup(): Promise<string> {
  const had = (await getSettings()).backup;
  const code = had?.code ?? newCode();
  await saveSettings({ backup: had ?? { code, created: Date.now() } });
  write(HASH_KEY, null);
  try {
    await backupNow();
  } catch (e) {
    await saveSettings({ backup: undefined });
    throw e;
  }
  return code;
}

export async function markCodeSaved(): Promise<void> {
  const backup = (await getSettings()).backup;
  if (backup && !backup.saved) await saveSettings({ backup: { ...backup, saved: true } });
}

export const NUDGE_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

// Returns 'on' after a week of logging without backup, and 'code' if backup has been on
// for three days without the code being confirmed as saved.
export function backupNudge(backup: Settings['backup'], loggedDays: number, now = Date.now()): 'on' | 'code' | null {
  if (!backup) return loggedDays >= NUDGE_AFTER_DAYS ? 'on' : null;
  return !backup.saved && now - backup.created >= 3 * DAY_MS ? 'code' : null;
}

export function nudgeDue(times: number, at: number, now = Date.now()): boolean {
  return times === 0 || (times === 1 && now - at >= 14 * DAY_MS);
}

export async function turnOffBackup(): Promise<void> {
  const settings = await getSettings();
  const proxy = apiUrl();
  if (!settings.backup) return;
  if (proxy) await deleteFeed(proxy, await identityOf(settings.backup.code));
  await saveSettings({ backup: undefined });
  write(HASH_KEY, null);
  write(AT_KEY, null);
}

export async function restoreFromCode(
  text: string,
): Promise<{ added: number; skipped: number; body: number; exportedAt: string }> {
  const code = normalizeCode(text);
  if (!code) throw new Error(t('backup.badCode'));
  const proxy = apiUrl();
  if (!proxy) throw new Error(t('friends.unavailable'));
  const id = await identityOf(code);
  const sealed = (await getSealed(proxy, id.feed))?.find((s) => s.date === SLOT);
  if (!sealed) throw new Error(t('backup.notFound'));
  const backup = await open(id.key, sealed.data);
  if (!backup) throw new Error(t('backup.notFound'));
  const result = await importBackup(keepPhotos(backup, await db.foods.toArray()));
  // The restored settings replaced ours, so turn backup back on under this code. The user
  // just typed the code, so we know they have it.
  await saveSettings({ backup: { code, created: Date.now(), saved: true } });
  write(HASH_KEY, null);
  return { ...result, exportedAt: backup.exportedAt };
}

// Keeping it going

const QUIET_MS = 20_000; // wait for a pause in changes
const MIN_GAP_MS = 5 * 60_000; // and don't upload more often than this while they keep coming
let started = false;

export async function startAutoBackup(): Promise<void> {
  if (started || isDemo()) return;
  started = true;
  const { liveQuery } = await import('dexie');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  const run = () => {
    clearTimeout(timer);
    pending = false;
    backupNow().catch(() => {
      pending = true; // offline or the server is down: tried again on the next change or wake
    });
  };
  liveQuery(async () => {
    const settings = await db.settings.get('app');
    if (!settings?.backup) return false;
    // Reading the tables here is what makes liveQuery run this again when they change.
    await Promise.all([db.entries.toArray(), db.foods.toArray(), db.body.toArray()]);
    return true;
  }).subscribe({
    next: (on) => {
      clearTimeout(timer);
      if (!on) return;
      pending = true;
      timer = setTimeout(run, Math.max(QUIET_MS, MIN_GAP_MS - (Date.now() - lastBackupAt())));
    },
    error: () => {},
  });
  // Hiding the app might be the last chance to upload, so flush then and retry when it's back.
  const flush = () => pending && run();
  document.addEventListener('visibilitychange', flush);
  window.addEventListener('online', flush);
}
