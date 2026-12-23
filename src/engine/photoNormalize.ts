export interface NormalizedPhoto {
  blob: Blob;
  url: string;
  thumbnailBlob: Blob;
  thumbnailKey: string;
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
    const thumbnailDimensions = normalizedPhotoDimensions(bitmap.width, bitmap.height, 512);
    const blob = await bitmapToBlob(bitmap, dimensions.width, dimensions.height);
    const thumbnailBlob = thumbnailDimensions.width === dimensions.width && thumbnailDimensions.height === dimensions.height
      ? blob
      : await bitmapToBlob(bitmap, thumbnailDimensions.width, thumbnailDimensions.height);
    if (!blob.size || !thumbnailBlob.size) throw new Error('Could not prepare this photo for the board.');
    const thumbnailKey = thumbnailBlob === blob ? assetKey : assetKey + '-thumb';
    return { blob, url: URL.createObjectURL(blob), thumbnailBlob, thumbnailKey, width: dimensions.width, height: dimensions.height, assetKey };
  } finally {
    bitmap.close();
  }
}
