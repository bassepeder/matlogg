import { useRef, useState, type ReactNode } from 'react';

import { t } from '../lib/i18n';
import { isPhoto, photoDataUrl } from '../lib/image';
import { imageCors } from './FoodRow';
import { Icon } from './Icon';

export function PhotoPicker({
  image,
  original,
  onChange,
  onError,
  children,
}: {
  image?: string;
  original?: string;
  onChange: (image: string | undefined) => void;
  onError: (message: string) => void;
  children: ReactNode;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const [broken, setBroken] = useState<string>();
  const shown = image && image !== broken ? image : undefined;
  const gallery = useRef<HTMLInputElement>(null);

  async function onFile(e: { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      onChange(await photoDataUrl(file));
      onError('');
    } catch {
      onError(t('recipe.photoFailed'));
    }
  }

  return (
    <>
      <div className="recipe-head">
        <button
          type="button"
          className={`recipe-photo${shown ? ' has' : ''}${shown && !isPhoto(shown) ? ' product' : ''}`}
          onClick={() => camera.current?.click()}
          aria-label={t('recipe.takePhoto')}
        >
          {shown ? (
            <img
              src={shown}
              crossOrigin={imageCors(shown)}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBroken(shown)}
            />
          ) : (
            <Icon name="camera" size={26} />
          )}
        </button>
        {/* Android's picker for image/* has no camera, so capture gets its own input. */}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={onFile} />
        {children}
      </div>
      <div className="recipe-photo-actions">
        <button type="button" className="link" onClick={() => camera.current?.click()}>
          {t('recipe.takePhoto')}
        </button>
        <button type="button" className="link" onClick={() => gallery.current?.click()}>
          {t('recipe.choosePhoto')}
        </button>
        {image && (
          <button type="button" className="link" onClick={() => onChange(undefined)}>
            {t('recipe.removePhoto')}
          </button>
        )}
        {original && original !== image && (
          <button type="button" className="link" onClick={() => onChange(original)}>
            {t('food.productPhoto')}
          </button>
        )}
      </div>
    </>
  );
}
