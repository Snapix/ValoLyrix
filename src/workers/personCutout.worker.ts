/// <reference lib="webworker" />

interface CutoutRequest { type: 'extract' | 'cancel'; id: string; blob?: Blob; }
const cancelledIds = new Set<string>();

async function hasPersonAlpha(blob: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(blob);
    const sampleW = Math.min(64, bmp.width);
    const sampleH = Math.min(64, bmp.height);
    const canvas = new OffscreenCanvas(sampleW, sampleH);
    const ctx = canvas.getContext('2d');
    if (!ctx) { bmp.close(); return true; }
    ctx.drawImage(bmp, 0, 0, sampleW, sampleH);
    bmp.close();
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
    let opaque = 0;
    let transparent = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 200) opaque++;
      else if (data[i] < 20) transparent++;
    }
    const total = sampleW * sampleH;
    return opaque / total > 0.01 && transparent / total > 0.01;
  } catch { return true; }
}

self.onmessage = async (event: MessageEvent<CutoutRequest>) => {
  const { type, id, blob } = event.data;
  if (type === 'cancel') {
    cancelledIds.add(id);
    self.postMessage({ id, stage: 'cancelled', progress: null });
    return;
  }
  if (!blob) return;

  const send = (stage: string, progress: number | null, extra?: Record<string, unknown>) => {
    self.postMessage({ id, stage, progress, ...extra });
  };

  try {
    if (cancelledIds.has(id)) return;
    send('downloading', 0);
    const { removeBackground } = await import('@imgly/background-removal');
    if (cancelledIds.has(id)) return;

    const resultBlob = await removeBackground(blob, {
      output: { format: 'image/png' },
      progress: (key: string, current: number, total: number) => {
        if (cancelledIds.has(id)) return;
        if (key.includes('fetch') || key.includes('download')) {
          send('downloading', total > 0 ? Math.round((current / total) * 100) : null);
        } else {
          send('processing', null);
        }
      },
    });

    if (cancelledIds.has(id)) { cancelledIds.delete(id); return; }

    const detected = await hasPersonAlpha(resultBlob);
    if (!detected) {
      send('no-person', 100, {
        person: resultBlob,
        message: 'No clear person detected. Use Refine to paint manually, or continue without a cutout.',
      });
      return;
    }

    send('complete', 100, { person: resultBlob });
  } catch (error: any) {
    if (cancelledIds.has(id)) return;
    send('error', null, { message: error?.message || 'Person cutout extraction failed.' });
  }
};
