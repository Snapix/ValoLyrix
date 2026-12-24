/** Compute normalized peak buckets (0.04..1) from mono PCM samples. */
export function computeWaveformPeaks(samples: Float32Array | number[], buckets = 96): number[] {
  const count = Math.max(8, Math.min(512, Math.floor(buckets)));
  if (!samples || samples.length === 0) return Array.from({ length: count }, () => 0.12);

  const blockSize = Math.max(1, Math.floor(samples.length / count));
  const raw: number[] = [];
  let maxPeak = 0;

  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = i === count - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(samples[j] || 0);
      if (abs > peak) peak = abs;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  const norm = maxPeak > 0.0001 ? maxPeak : 1;
  return raw.map((p) => Number(Math.max(0.05, Math.min(1, p / norm)).toFixed(3)));
}

/** Decode an audio File/Blob or URL in the browser and extract normalized waveform peaks. */
export async function decodeAudioWaveform(source: Blob | string, buckets = 96): Promise<{ peaks: number[]; duration: number }> {
  if (typeof AudioContext === 'undefined') {
    return { peaks: computeWaveformPeaks([], buckets), duration: 0 };
  }
  const arrayBuffer =
    typeof source === 'string' ? await (await fetch(source)).arrayBuffer() : await source.arrayBuffer();
  const audioCtx = new AudioContext();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const channelData = decoded.getChannelData(0);
    return {
      peaks: computeWaveformPeaks(channelData, buckets),
      duration: decoded.duration,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
