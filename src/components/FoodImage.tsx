import { useState } from 'react';

import { focusOnMount } from '../lib/focus';
import { t } from '../lib/i18n';
import { isPhoto } from '../lib/image';
import { useBackToClose } from '../lib/router';
import { imageCors } from './FoodRow';
import { Icon } from './Icon';

interface Props {
  src: string;
  name: string;
  onError?: () => void;
}

export function FoodImage({ src, name, onError }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="food-image-open" aria-label={t('food.showImage')} onClick={() => setOpen(true)}>
        <img
          src={src}
          crossOrigin={imageCors(src)}
          alt=""
          className={isPhoto(src) ? 'food-image photo' : 'food-image'}
          referrerPolicy="no-referrer"
          onError={onError}
        />
      </button>
      {open && <LargeImage src={src} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

function LargeImage({ src, name, onClose }: Props & { onClose: () => void }) {
  useBackToClose(onClose);
  return (
    <div
      className="large-image"
      role="dialog"
      aria-modal="true"
      aria-label={name}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        // It may be open on top of a sheet that also closes on Escape.
        e.stopPropagation();
        onClose();
      }}
    >
      <button type="button" className="icon-btn" aria-label={t('common.close')} ref={focusOnMount}>
        <Icon name="close" />
      </button>
      <img
        src={src}
        crossOrigin={imageCors(src)}
        alt={name}
        className={isPhoto(src) ? 'photo' : undefined}
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
