export function squareCrop(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: Math.round((width - size) / 2), y: Math.round((height - size) / 2), size };
}

// Phone photos are several MB. A 400 px square is about 30 KB, which is plenty for how
// they're shown. Throws if the browser can't decode the file.
export async function photoDataUrl(file: Blob, side = 400, quality = 0.8): Promise<string> {
  const image = await createImageBitmap(file);
  try {
    const crop = squareCrop(image.width, image.height);
    const out = Math.min(side, crop.size);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, out, out);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    image.close();
  }
}

export const isPhoto = (src: string | undefined) => !!src?.startsWith('data:image/');
