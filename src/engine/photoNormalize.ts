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

async function bitmapToBlob(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize photo processing.');
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type: 'image/png' });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize photo processing.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not prepare this photo for the board.')), 'image/png');
  });
}

function createAssetKey(): string {
  const randomId = globalThis.crypto?.randomUUID?.();
  return randomId ? 'photo-' + randomId : 'photo-' + Date.now() + '-' + Math.random().toString(36).slice(2);
}

export async function normalizePhoto(file: Blob): Promise<NormalizedPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose a JPG, PNG, or WebP photo.');
  }
  const assetKey = createAssetKey();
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
    const blob = await bitmapToBlob(bitmap, dimensions.width, dimensions.height);
    if (!blob.size) throw new Error('Could not prepare this photo for the board.');
    return { blob, url: URL.createObjectURL(blob), width: dimensions.width, height: dimensions.height, assetKey };
  } finally {
    bitmap.close();
  }
}

export async function createPhotoThumbnail(blob: Blob, width: number, height: number, assetKey: string): Promise<{ blob: Blob; key: string }> {
  const dimensions = normalizedPhotoDimensions(width, height, 512);
  if (dimensions.width === width && dimensions.height === height) return { blob, key: assetKey };
  const bitmap = await createImageBitmap(blob);
  try {
    const thumbnail = await bitmapToBlob(bitmap, dimensions.width, dimensions.height);
    return { blob: thumbnail, key: assetKey + '-thumb' };
  } finally {
    bitmap.close();
  }
}
