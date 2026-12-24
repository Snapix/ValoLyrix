import type { ExportOptions, Project } from '../types/project';
import { createDefaultBoard3DSettings } from '../types/project';
import type { ExportProgress } from './exporter';
import { ensureFontFamiliesLoaded } from '../constants/fonts';
import { Board3DRenderer } from './boardRenderer3d';
import { drawBoard2DLyrics } from './boardLyrics2d';
import { loadAssetBlob } from './storage';

const PRESET_DIMS: Record<ExportOptions['preset'], { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};

function supportsWebCodecsMp4(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof AudioEncoder !== 'undefined';
}

function sanitizeFileName(name: string): string {
  return (name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project';
}

/**
 * Export a 3D Board video frame-by-frame:
 * 1. Renders pure HD photos with the exact same Board3DRenderer & camera spots.
 * 2. Composites the 2D screen-layer lyrics with the exact same drawBoard2DLyrics.
 * 3. Muxes song audio into MP4 (WebCodecs) or WebM (MediaRecorder fallback).
 */
export async function exportBoard3DVideo(
  project: Project,
  options: ExportOptions,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; filename: string; engine: 'webcodecs' | 'mediarecorder' }> {
  const createdUrls: string[] = [];
  const board3d = structuredClone(project.board3d ?? createDefaultBoard3DSettings());
  let audioSrc = project.song?.audioSrc;

  try {
    // Hydrate original high-resolution photo Blobs from IndexedDB
    for (const photo of board3d.photos) {
      if (!photo.photoUrl && photo.assetKey) {
        const blob = await loadAssetBlob(photo.assetKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          photo.photoUrl = url;
        }
      }
    }
    if (!audioSrc && project.song?.audioAssetKey) {
      const blob = await loadAssetBlob(project.song.audioAssetKey);
      if (blob) {
        audioSrc = URL.createObjectURL(blob);
        createdUrls.push(audioSrc);
      }
    }

    // Load all fonts used by 2D screen lyrics before rendering (Latin + Devanagari fallback)
    const fontFamilies = Array.from(
      new Set([
        'Plus Jakarta Sans',
        'Noto Sans',
        'Noto Sans Devanagari',
        board3d.lyricStyle?.font || 'Plus Jakarta Sans',
        ...(board3d.lyricLines || []).map((l) => l.styleOverride?.font).filter((f): f is string => Boolean(f)),
      ])
    );
    await ensureFontFamiliesLoaded(fontFamilies);

    const dims = PRESET_DIMS[options.preset];
    const scale = options.quality === 'fast' ? 0.67 : 1;
    const width = Math.max(2, Math.floor((dims.width * scale) / 2) * 2);
    const height = Math.max(2, Math.floor((dims.height * scale) / 2) * 2);
    const fps = options.fps || project.fps || 30;
    const duration = Math.max(1, project.duration);
    const totalFrames = Math.ceil(duration * fps);
    const songSlug = sanitizeFileName(project.song?.title || project.name);

    const glCanvas = document.createElement('canvas');
    glCanvas.width = width;
    glCanvas.height = height;
    const renderer3d = new Board3DRenderer({ canvas: glCanvas, preserveDrawingBuffer: true });
    renderer3d.setSize(width, height);

    // Output 2D canvas composites 3D frame + fixed 2D screen-layer lyrics
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      renderer3d.dispose();
      throw new Error('Could not initialize video export canvas.');
    }

    const lyricLayerCanvas = document.createElement('canvas');
    lyricLayerCanvas.width = width;
    lyricLayerCanvas.height = height;
    const lyricCtx = lyricLayerCanvas.getContext('2d');

    try {
      await renderer3d.waitForAllTextures(board3d.photos);

      const drawAt = (t: number) => {
        renderer3d.renderFrame(board3d, {
          view: 'fly',
          aspect: project.aspect,
          time: t,
          showHelpers: false,
          showGrid: false,
          themeBgHex: 0x0e0d11,
        });
        outCtx.clearRect(0, 0, width, height);
        outCtx.drawImage(glCanvas, 0, 0, width, height);
        if (lyricCtx) {
          drawBoard2DLyrics(lyricCtx, width, height, board3d, t, { drawSafeGuides: false });
          outCtx.drawImage(lyricLayerCanvas, 0, 0, width, height);
        }
      };

      if (supportsWebCodecsMp4()) {
        try {
          const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, AudioBufferSource } = await import('mediabunny');
          const target = new BufferTarget();
          const output = new Output({ format: new Mp4OutputFormat(), target });
          const bitrate = options.quality === 'high' ? 10_000_000 : 4_000_000;
          const videoSource = new CanvasSource(outCanvas, { codec: 'avc', bitrate });
          output.addVideoTrack(videoSource, { frameRate: fps });

          let audioBuffer: AudioBuffer | null = null;
          if (audioSrc) {
            onProgress({ percent: 3, currentFrame: 0, totalFrames, etaSeconds: null, engine: 'webcodecs', status: 'Preparing audio...' });
            const res = await fetch(audioSrc);
            const buf = await res.arrayBuffer();
            const actx = new AudioContext();
            try {
              const decoded = await actx.decodeAudioData(buf);
              const sr = decoded.sampleRate;
              const startSample = Math.max(0, Math.floor((project.song?.trimStart || 0) * sr));
              const endSample = project.song?.trimEnd != null ? Math.min(decoded.length, Math.floor(project.song.trimEnd * sr)) : decoded.length;
              const frames = Math.max(1, Math.min(endSample - startSample, Math.ceil(duration * sr)));
              const trimmed = actx.createBuffer(decoded.numberOfChannels, frames, sr);
              for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
                trimmed.copyToChannel(decoded.getChannelData(ch).subarray(startSample, startSample + frames), ch);
              }
              audioBuffer = trimmed;
            } finally {
              await actx.close();
            }
          }

          let audioSource: InstanceType<typeof AudioBufferSource> | null = null;
          if (audioBuffer) {
            audioSource = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
            output.addAudioTrack(audioSource);
          }

          await output.start();
          const startedAt = performance.now();
          const frameDur = 1 / fps;

          for (let i = 0; i < totalFrames; i++) {
            if (signal.aborted) {
              await output.cancel();
              throw new Error('Export cancelled');
            }
            const t = i * frameDur;
            drawAt(t);
            await videoSource.add(t, frameDur);
            if (i % 4 === 0 || i === totalFrames - 1) {
              const elapsed = (performance.now() - startedAt) / 1000;
              const rate = (i + 1) / Math.max(0.01, elapsed);
              const eta = Math.max(0, (totalFrames - (i + 1)) / Math.max(0.1, rate));
              onProgress({
                percent: Math.min(95, Math.round(((i + 1) / totalFrames) * 95)),
                currentFrame: i + 1,
                totalFrames,
                etaSeconds: eta,
                engine: 'webcodecs',
                status: `Creating frame ${i + 1} / ${totalFrames}`,
              });
            }
          }

          if (audioSource && audioBuffer) {
            onProgress({ percent: 96, currentFrame: totalFrames, totalFrames, etaSeconds: 1, engine: 'webcodecs', status: 'Adding audio...' });
            await audioSource.add(audioBuffer);
          }

          await output.finalize();
          if (!target.buffer) throw new Error('Video output was empty.');
          onProgress({ percent: 100, currentFrame: totalFrames, totalFrames, etaSeconds: 0, engine: 'webcodecs', status: 'Done' });
          return { blob: new Blob([target.buffer], { type: 'video/mp4' }), filename: `valolyrix-3d-${songSlug}.mp4`, engine: 'webcodecs' };
        } catch (err: any) {
          if (signal.aborted) throw new Error('Export cancelled');
          console.warn('[Board3D Export] WebCodecs failed, falling back to WebM:', err);
        }
      }

      if (typeof MediaRecorder === 'undefined') {
        throw new Error('This browser cannot export video.');
      }
      const stream = outCanvas.captureStream(fps);
      let audioEl: HTMLAudioElement | null = null;
      let audioCtx: AudioContext | null = null;
      if (audioSrc) {
        audioEl = new Audio(audioSrc);
        audioEl.crossOrigin = 'anonymous';
        audioCtx = new AudioContext();
        const node = audioCtx.createMediaElementSource(audioEl);
        const dest = audioCtx.createMediaStreamDestination();
        node.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      }
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: options.quality === 'high' ? 8_000_000 : 3_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

      return await new Promise((resolve, reject) => {
        recorder.onerror = () => reject(new Error('Could not record video.'));
        recorder.onstop = () => {
          audioEl?.pause();
          void audioCtx?.close();
          if (signal.aborted) reject(new Error('Export cancelled'));
          else resolve({ blob: new Blob(chunks, { type: 'video/webm' }), filename: `valolyrix-3d-${songSlug}.webm`, engine: 'mediarecorder' });
        };
        recorder.start(250);
        if (audioEl) {
          audioEl.currentTime = Math.max(0, project.song?.trimStart || 0);
          void audioEl.play().catch(() => {});
        }
        const startPerf = performance.now();
        const step = () => {
          if (signal.aborted) { recorder.stop(); return; }
          const t = (performance.now() - startPerf) / 1000;
          if (t >= duration) {
            drawAt(duration);
            onProgress({ percent: 100, currentFrame: totalFrames, totalFrames, etaSeconds: 0, engine: 'mediarecorder', status: 'Finishing...' });
            recorder.stop();
            return;
          }
          drawAt(t);
          onProgress({
            percent: Math.min(99, Math.round((t / duration) * 100)),
            currentFrame: Math.min(totalFrames, Math.floor(t * fps)),
            totalFrames,
            etaSeconds: Math.max(0, duration - t),
            engine: 'mediarecorder',
            status: 'Saving video...',
          });
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    } finally {
      renderer3d.dispose();
    }
  } finally {
    createdUrls.forEach((url) => URL.revokeObjectURL(url));
  }
}
