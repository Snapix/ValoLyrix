export interface NormalizedPhoto {
  blob: Blob;
  url: string;
  width: number;
  height: number;
  assetKey: string;
}

export const MAX_PHOTO_LONG_EDGE = 2048;

export function normalizedPhotoDimensions(width: number, height: number, maxLongEdge = MAX_PHOTO_LONG_EDGE) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('This photo has invalid dimensions. Choose a valid JPG or PNG image.');
  }
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function hashBlob(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `photo-${blob.size}-${Date.now()}`;
}

export async function normalizePhoto(file: Blob): Promise<NormalizedPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose a JPG, PNG, or WebP photo.');
  }
  const assetKey = await hashBlob(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const isHeic = /heic|heif/i.test(file.type) || /\.hei[cf]$/i.test((file as File).name || '');
    throw new Error(isHeic
      ? 'HEIC photos are not supported by this browser yet. Convert the photo to JPG or PNG and try again.'
      : 'Could not decode this photo. Try a JPG or PNG image.');
  }

  try {
    const dimensions = normalizedPhotoDimensions(bitmap.width, bitmap.height);
    let blob: Blob;
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not initialize photo processing.');
      ctx.drawImage(bitmap, 0, 0, dimensions.width, dimensions.height);
      blob = await canvas.convertToBlob({ type: 'image/png' });
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not initialize photo processing.');
      ctx.drawImage(bitmap, 0, 0, dimensions.width, dimensions.height);
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not prepare this photo for the board.')), 'image/png');
      });
    }
    if (!blob.size) throw new Error('Could not prepare this photo for the board.');
    return { blob, url: URL.createObjectURL(blob), width: dimensions.width, height: dimensions.height, assetKey };
  } finally {
    bitmap.close();
  }
}
