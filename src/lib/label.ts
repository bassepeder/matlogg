import { t } from './i18n';
import type { Nutrients } from './types';

const KEYS: (keyof Nutrients)[] = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'satFat', 'fiber', 'salt'];
const MAX_SIDE = 1600;
const TIMEOUT_MS = 45_000;

// A phone photo is 3-12 MB, and the table is readable at a fraction of that.
async function shrink(file: Blob): Promise<Blob> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ?? file;
  } catch {
    return file; // a format the browser can't decode: let the reader try the original
  }
}

export function cleanLabel(data: unknown): Partial<Nutrients> {
  const out: Partial<Nutrients> = {};
  if (!data || typeof data !== 'object') return out;
  for (const k of KEYS) {
    const v = (data as Record<string, unknown>)[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < (k === 'kcal' ? 1000 : 101)) out[k] = v;
  }
  return out;
}

export async function readLabel(photo: Blob, proxy: string): Promise<Partial<Nutrients>> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(`${proxy.replace(/\/+$/, '')}/label`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: await shrink(photo),
        signal: ctrl.signal,
      });
    } catch {
      throw new Error(t('label.unreachable'));
    }
    // A 501 means the worker has no AI binding.
    if (res.status === 501) throw new Error(t('label.unavailable'));
    if (res.status === 422) throw new Error(t('label.noTable'));
    if (!res.ok) throw new Error(t('label.failed'));
    const values = cleanLabel(((await res.json()) as { nutrition?: unknown }).nutrition);
    if (Object.keys(values).length < 3) throw new Error(t('label.noTable'));
    return values;
  } finally {
    clearTimeout(timer);
  }
}
