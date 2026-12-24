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

export function isImageFile(file: Blob): boolean {
  if (file.type && file.type.toLowerCase().startsWith('image/')) return true;
  const name = (file as File).name || '';
  return /\.(jpe?g|png|webp|gif|avif|bmp|svg|hei[cf])$/i.test(name);
}

async function canvasToBlob(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(source, 0, 0, width, height);
        const result = await canvas.convertToBlob({ type: 'image/png' });
        if (result.size > 0) return result;
      }
    } catch {
      // Fall through to HTMLCanvasElement
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize photo processing.');
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result && result.size > 0 ? resolve(result) : reject(new Error('Could not prepare this photo for the board.'))),
      'image/png'
    );
  });
}

function loadViaImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('HTMLImageElement decode failed'));
    };
    img.src = url;
  });
}

function createAssetKey(): string {
  const randomId = globalThis.crypto?.randomUUID?.();
  return randomId ? 'photo-' + randomId : 'photo-' + Date.now() + '-' + Math.random().toString(36).slice(2);
}

export async function normalizePhoto(file: Blob): Promise<NormalizedPhoto> {
  if (!isImageFile(file)) {
    throw new Error('Choose a JPG, PNG, WebP, or GIF photo.');
  }
  const assetKey = createAssetKey();
  let source: ImageBitmap | HTMLImageElement;
  let naturalWidth = 0;
  let naturalHeight = 0;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    source = bitmap;
    naturalWidth = bitmap.width;
    naturalHeight = bitmap.height;
  } catch {
    try {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      naturalWidth = bitmap.width;
      naturalHeight = bitmap.height;
    } catch {
      try {
        const img = await loadViaImageElement(file);
        source = img;
        naturalWidth = img.naturalWidth || img.width;
        naturalHeight = img.naturalHeight || img.height;
      } catch {
        const isHeic = /heic|heif/i.test(file.type) || /\.hei[cf]$/i.test((file as File).name || '');
        throw new Error(
          isHeic
            ? 'HEIC photos are not supported by this browser yet. Convert the photo to JPG or PNG and try again.'
            : 'Could not decode this photo. Try a JPG, PNG, or WebP image.'
        );
      }
    }
  }

  try {
    const dimensions = normalizedPhotoDimensions(naturalWidth, naturalHeight);
    const blob = await canvasToBlob(source, dimensions.width, dimensions.height);
    if (!blob.size) throw new Error('Could not prepare this photo for the board.');
    return { blob, url: URL.createObjectURL(blob), width: dimensions.width, height: dimensions.height, assetKey };
  } finally {
    if ('close' in source && typeof source.close === 'function') {
      source.close();
    }
  }
}

export async function createPhotoThumbnail(blob: Blob, width: number, height: number, assetKey: string): Promise<{ blob: Blob; key: string }> {
  const dimensions = normalizedPhotoDimensions(width, height, 512);
  if (dimensions.width === width && dimensions.height === height) return { blob, key: assetKey };
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const thumbnail = await canvasToBlob(bitmap, dimensions.width, dimensions.height);
      return { blob: thumbnail, key: assetKey + '-thumb' };
    } finally {
      bitmap.close();
    }
  } catch {
    const img = await loadViaImageElement(blob);
    const thumbnail = await canvasToBlob(img, dimensions.width, dimensions.height);
    return { blob: thumbnail, key: assetKey + '-thumb' };
  }
}
