import type { ExportOptions, Project } from '../types/project';
import { drawFrame, preloadProjectImages } from './drawFrame';
import { ensureFontFamiliesLoaded, projectFontFamilies } from '../constants/fonts';
import { prepareBoardRenderProject } from './boardBake';
import { loadAssetBlob, loadCutoutBlob } from './storage';

export interface ExportProgress {
  percent: number;
  currentFrame: number;
  totalFrames: number;
  etaSeconds: number | null;
  engine: 'webcodecs' | 'mediarecorder';
  status: string;
}

const PRESET_DIMS: Record<ExportOptions['preset'], { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};

export function supportsWebCodecsMp4(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof AudioEncoder !== 'undefined';
}

function sanitizeFileName(name: string): string {
  return (name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project';
}

async function hydrateProjectForExport(project: Project): Promise<{ hydrated: Project; revoke: () => void }> {
  const createdUrls: string[] = [];
  const hydrated: Project = structuredClone(project);

  for (const track of hydrated.tracks) {
    for (const clip of track.clips) {
      if (clip.type === 'media' && clip.assetKey && !clip.src) {
        const blob = await loadAssetBlob(clip.assetKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          clip.src = url;
        }
      } else if (clip.type === 'person' && clip.assetKey && !clip.src) {
        const blob = await loadCutoutBlob(clip.assetKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          clip.src = url;
        }
      }
    }
  }

  if (hydrated.board?.scenes?.length) {
    for (const scene of hydrated.board.scenes) {
      if (!scene.photoUrl && scene.assetKey) {
        const blob = await loadAssetBlob(scene.assetKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          scene.photoUrl = url;
        }
      }
      if (!scene.cutoutUrl && scene.cutoutAssetKey) {
        const blob = await loadCutoutBlob(scene.cutoutAssetKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          scene.cutoutUrl = url;
        }
      }
    }
  }

  if (hydrated.song && !hydrated.song.audioSrc && hydrated.song.audioAssetKey) {
    const audioBlob = await loadAssetBlob(hydrated.song.audioAssetKey);
    if (audioBlob) {
      const url = URL.createObjectURL(audioBlob);
      createdUrls.push(url);
      hydrated.song.audioSrc = url;
    }
  }

  return {
    hydrated,
    revoke: () => {
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}

export async function exportProjectVideo(
  project: Project,
  options: ExportOptions,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string; engine: 'webcodecs' | 'mediarecorder' }> {
  const { hydrated, revoke } = await hydrateProjectForExport(project);
  try {
    const renderProject = prepareBoardRenderProject(hydrated);
    await ensureFontFamiliesLoaded(projectFontFamilies(renderProject));
    await preloadProjectImages(renderProject);

    const dims = PRESET_DIMS[options.preset];
    const scale = options.quality === 'fast' ? 0.67 : 1;
    const width = Math.max(2, Math.floor((dims.width * scale) / 2) * 2);
    const height = Math.max(2, Math.floor((dims.height * scale) / 2) * 2);
    const fps = options.fps || project.fps || 30;
    const duration = Math.max(1, project.duration);
    const totalFrames = Math.ceil(duration * fps);
    const songSlug = sanitizeFileName(renderProject.song?.title || renderProject.name);

    if (supportsWebCodecsMp4()) {
      try {
        const blob = await exportWithWebCodecs(renderProject, width, height, fps, duration, totalFrames, options.quality, onProgress, signal);
        return { blob, filename: `valolyrix-${songSlug}.mp4`, engine: 'webcodecs' };
      } catch (err: any) {
        if (signal.aborted) throw new Error('Export cancelled');
        console.warn('[ValoLyrix Export] WebCodecs failed, falling back to MediaRecorder:', err);
      }
    }

    try {
      const blob = await exportWithMediaRecorder(renderProject, width, height, fps, duration, totalFrames, onProgress, signal);
      return { blob, filename: `valolyrix-${songSlug}.webm`, engine: 'mediarecorder' };
    } catch (err: any) {
      if (signal.aborted) throw new Error('Export cancelled');
      const isMemoryOrEncoder = /memory|allocation|encoder|codec|quota|size/i.test(err?.message || '');
      if (isMemoryOrEncoder && options.quality === 'high') {
        throw new Error('This device ran low on memory at High quality. Try Fast quality or a smaller format.');
      }
      throw err;
    }
  } finally {
    revoke();
  }
}

async function exportWithWebCodecs(
  project: Project,
  width: number,
  height: number,
  fps: number,
  duration: number,
  totalFrames: number,
  quality: 'fast' | 'high',
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<Blob> {
  const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, AudioBufferSource } = await import('mediabunny');

  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Could not initialize 2D export canvas');

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });

  const bitrate = quality === 'high' ? 8_000_000 : 3_500_000;
  const videoSource = new CanvasSource(canvas as HTMLCanvasElement, { codec: 'avc', bitrate });
  output.addVideoTrack(videoSource, { frameRate: fps });

  let audioBuffer: AudioBuffer | null = null;
  if (project.song?.audioSrc) {
    onProgress({ percent: 2, currentFrame: 0, totalFrames, etaSeconds: null, engine: 'webcodecs', status: 'Decoding audio track...' });
    const res = await fetch(project.song.audioSrc);
    const arrayBuf = await res.arrayBuffer();
    const audioCtx = new AudioContext();
    try {
      const decoded = await audioCtx.decodeAudioData(arrayBuf);
      const sampleRate = decoded.sampleRate;
      const reviewAudio = project.boardView === 'review' ? project.bakedBoard?.audio : null;
      const sourceStart = Math.max(0, Math.floor(((project.song?.trimStart || 0) + (reviewAudio?.offset ?? 0)) * sampleRate));
      const sourceEnd = project.song?.trimEnd != null ? Math.min(decoded.length, Math.floor(project.song.trimEnd * sampleRate)) : decoded.length;
      const targetFrames = Math.min(sourceEnd - sourceStart, Math.ceil(duration * sampleRate));
      const trimmed = audioCtx.createBuffer(decoded.numberOfChannels, Math.max(1, targetFrames), sampleRate);
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const gain = project.boardView === 'review' ? project.bakedBoard?.audio.volume ?? 1 : 1;
        const samples = decoded.getChannelData(ch).subarray(sourceStart, sourceStart + targetFrames);
        const adjusted = gain === 1 ? samples : Float32Array.from(samples, (sample) => Math.max(-1, Math.min(1, sample * gain)));
        trimmed.copyToChannel(adjusted, ch);
      }
      audioBuffer = trimmed;
    } finally {
      await audioCtx.close();
    }
  }

  let audioSource: InstanceType<typeof AudioBufferSource> | null = null;
  if (audioBuffer) {
    audioSource = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
    output.addAudioTrack(audioSource);
  }

  await output.start();

  const startedAt = performance.now();
  const frameDuration = 1 / fps;

  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      await output.cancel();
      throw new Error('Export cancelled');
    }
    const time = i * frameDuration;
    drawFrame(ctx, project, time, { width, height, showSafeGuides: false });
    await videoSource.add(time, frameDuration);

    if (i % 5 === 0 || i === totalFrames - 1) {
      const elapsedSec = (performance.now() - startedAt) / 1000;
      const rate = (i + 1) / Math.max(0.01, elapsedSec);
      const remaining = Math.max(0, (totalFrames - (i + 1)) / Math.max(0.1, rate));
      onProgress({
        percent: Math.min(95, Math.round(((i + 1) / totalFrames) * 95)),
        currentFrame: i + 1,
        totalFrames,
        etaSeconds: remaining,
        engine: 'webcodecs',
        status: `Rendering frame ${i + 1} / ${totalFrames}`,
      });
    }
  }

  if (audioSource && audioBuffer) {
    onProgress({ percent: 96, currentFrame: totalFrames, totalFrames, etaSeconds: 1, engine: 'webcodecs', status: 'Muxing AAC audio...' });
    await audioSource.add(audioBuffer);
  }

  await output.finalize();
  const buffer = target.buffer;
  if (!buffer) throw new Error('MP4 muxer returned an empty buffer');
  onProgress({ percent: 100, currentFrame: totalFrames, totalFrames, etaSeconds: 0, engine: 'webcodecs', status: 'Complete' });
  return new Blob([buffer], { type: 'video/mp4' });
}

async function exportWithMediaRecorder(
  project: Project,
  width: number,
  height: number,
  fps: number,
  duration: number,
  totalFrames: number,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser supports neither WebCodecs nor MediaRecorder video export.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize export canvas');

  const stream = canvas.captureStream(fps);
  let audioEl: HTMLAudioElement | null = null;
  let audioCtx: AudioContext | null = null;

  if (project.song?.audioSrc) {
    audioEl = new Audio(project.song.audioSrc);
    audioEl.crossOrigin = 'anonymous';
    audioCtx = new AudioContext();
    const srcNode = audioCtx.createMediaElementSource(audioEl);
    const dest = audioCtx.createMediaStreamDestination();
    const reviewAudio = project.boardView === 'review' ? project.bakedBoard?.audio : null;
    const gain = audioCtx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, reviewAudio?.volume ?? 1));
    srcNode.connect(gain);
    gain.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

  return new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('MediaRecorder export error'));
    recorder.onstop = () => {
      audioEl?.pause();
      void audioCtx?.close();
      if (signal.aborted) reject(new Error('Export cancelled'));
      else resolve(new Blob(chunks, { type: 'video/webm' }));
    };

    recorder.start(250);
    if (audioEl) { audioEl.currentTime = Math.max(0, (project.song?.trimStart || 0) + (project.boardView === 'review' ? project.bakedBoard?.audio.offset ?? 0 : 0)); void audioEl.play().catch(() => {}); }

    const startPerf = performance.now();
    const step = () => {
      if (signal.aborted) { recorder.stop(); return; }
      const t = (performance.now() - startPerf) / 1000;
      if (audioEl && project.song?.trimEnd != null && audioEl.currentTime >= project.song.trimEnd) { recorder.stop(); return; }
      if (t >= duration) {
        drawFrame(ctx, project, duration, { width, height, showSafeGuides: false });
        onProgress({ percent: 100, currentFrame: totalFrames, totalFrames, etaSeconds: 0, engine: 'mediarecorder', status: 'Finalizing WebM...' });
        recorder.stop();
        return;
      }
      drawFrame(ctx, project, t, { width, height, showSafeGuides: false });
      const frame = Math.min(totalFrames, Math.floor(t * fps));
      onProgress({
        percent: Math.min(99, Math.round((t / duration) * 100)),
        currentFrame: frame,
        totalFrames,
        etaSeconds: Math.max(0, duration - t),
        engine: 'mediarecorder',
        status: 'Recording real-time WebM fallback...',
      });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
