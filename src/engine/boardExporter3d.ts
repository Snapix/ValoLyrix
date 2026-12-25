import type { ExportOptions, Project } from '../types/project';
import { ASPECT_DIMENSIONS } from '../types/project';
import type { ExportProgress } from './exporter';
import {
  buildKineticWordLayout,
  createInitialKineticCamera,
  extractKineticWordsFromProject,
  resolveKineticConfig,
  stepKineticCameraState,
} from './kineticLyrics3d';
import { renderKineticFrame } from './kineticCanvasRenderer';
import { ensureKineticFontsLoaded } from '../constants/fonts';
import { loadAssetBlob } from './storage';

const PRESET_DIMS: Record<ExportOptions['preset'], { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};

function hasWebCodecsApi(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

function sanitizeFileName(name: string): string {
  return (name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project';
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function decodeTrimmedAudio(
  audioSrc: string,
  trimStart: number,
  trimEnd: number | null,
  duration: number,
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(audioSrc);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return null;
    const actx = new AudioContext();
    try {
      const decoded = await actx.decodeAudioData(buf);
      const sr = decoded.sampleRate;
      const startSample = Math.max(0, Math.min(decoded.length - 1, Math.floor(trimStart * sr)));
      const endSample =
        trimEnd != null ? Math.min(decoded.length, Math.floor(trimEnd * sr)) : decoded.length;
      const frames = Math.max(1, Math.min(endSample - startSample, Math.ceil(duration * sr)));
      if (frames <= 1) return null;
      const trimmed = actx.createBuffer(decoded.numberOfChannels, frames, sr);
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        trimmed.copyToChannel(decoded.getChannelData(ch).subarray(startSample, startSample + frames), ch);
      }
      return trimmed;
    } finally {
      await actx.close();
    }
  } catch (err) {
    console.warn('[Kinetic3D Export] Could not decode audio track, continuing without audio:', err);
    return null;
  }
}

async function canEncodeMp4H264(width: number, height: number, fps: number, bitrate: number): Promise<boolean> {
  if (!hasWebCodecsApi() || typeof VideoEncoder.isConfigSupported !== 'function') return false;
  const codecs = ['avc1.4d002a', 'avc1.42e01f', 'avc1.640028', 'avc1.42001f'];
  for (const codec of codecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) return true;
    } catch {
      // try next profile
    }
  }
  return false;
}

/**
 * Export a 3D Kinetic Flying Lyrics video frame-by-frame to crisp MP4 (WebCodecs H.264/AAC via mediabunny)
 * with smooth event-loop yielding and zero photo overhead. Falls back to WebM only when WebCodecs H.264
 * is unavailable on the device/browser.
 */
export async function exportBoard3DVideo(
  project: Project,
  options: ExportOptions,
  onProgress: (progress: ExportProgress) => void,
  signal: AbortSignal,
): Promise<{ blob: Blob; filename: string; engine: 'webcodecs' | 'mediarecorder' }> {
  const createdUrls: string[] = [];
  let audioSrc = project.song?.audioSrc;

  try {
    if (!audioSrc && project.song?.audioAssetKey) {
      const blob = await loadAssetBlob(project.song.audioAssetKey);
      if (blob) {
        audioSrc = URL.createObjectURL(blob);
        createdUrls.push(audioSrc);
      }
    }

    const config = resolveKineticConfig(project.board3d?.kineticConfig);
    const overrides = project.board3d?.kineticWordOverrides ?? {};

    const fontSet = new Set<string>([config.font]);
    Object.values(overrides).forEach((ov) => {
      if (ov?.font) fontSet.add(ov.font);
    });
    const { words: rawWords } = extractKineticWordsFromProject(project);
    const hasDevanagari = rawWords.some((w) => /[\u0900-\u097F]/.test(w.text));
    if (hasDevanagari) fontSet.add('Noto Sans Devanagari');
    await ensureKineticFontsLoaded([...fontSet], config.fontWeight);

    const positionedWords = buildKineticWordLayout(rawWords, config, overrides);
    const aspectKey = options.aspect || project.aspect;
    const dims = PRESET_DIMS[options.preset] || ASPECT_DIMENSIONS[aspectKey];
    const scale = options.quality === 'fast' ? 0.67 : 1;
    const width = Math.max(2, Math.floor((dims.width * scale) / 2) * 2);
    const height = Math.max(2, Math.floor((dims.height * scale) / 2) * 2);
    const fps = Math.max(24, Math.min(60, options.fps || project.fps || 30));

    const trimStart = Math.max(0, project.audioTrim?.start ?? project.song?.trimStart ?? 0);
    const trimEnd = project.audioTrim?.end ?? project.song?.trimEnd ?? null;
    const duration = Math.max(
      1,
      trimEnd != null && trimEnd > trimStart ? trimEnd - trimStart : project.duration,
    );
    const totalFrames = Math.ceil(duration * fps);
    const songSlug = sanitizeFileName(project.song?.title || project.name);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not create video canvas.');

    const camState = createInitialKineticCamera(positionedWords, config);
    const frameDur = 1 / fps;

    const drawAt = (t: number, dtSec: number) => {
      stepKineticCameraState(camState, positionedWords, t, dtSec, true, config);
      renderKineticFrame(ctx, width, height, positionedWords, camState, t, config);
    };

    const targetBitrate = options.quality === 'high' ? 8_000_000 : 3_500_000;
    const canMp4 = hasWebCodecsApi() && (await canEncodeMp4H264(width, height, fps, targetBitrate));

    if (canMp4) {
      let lastError: unknown = null;
      const attempts: Array<{ bitrate: number; audio: boolean }> = [
        { bitrate: targetBitrate, audio: Boolean(audioSrc) },
        { bitrate: Math.min(targetBitrate, 3_000_000), audio: false },
      ];

      let audioBuffer: AudioBuffer | null = null;
      if (audioSrc && typeof AudioEncoder !== 'undefined') {
        onProgress({
          percent: 2,
          currentFrame: 0,
          totalFrames,
          etaSeconds: null,
          engine: 'webcodecs',
          status: 'Preparing audio...',
        });
        audioBuffer = await decodeTrimmedAudio(audioSrc, trimStart, trimEnd, duration);
      }

      for (const attempt of attempts) {
        if (signal.aborted) throw new Error('Export cancelled');
        try {
          // Reset camera cleanly for deterministic frame-by-frame render
          const freshCam = createInitialKineticCamera(positionedWords, config);
          Object.assign(camState, freshCam);

          const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, AudioBufferSource } = await import('mediabunny');
          const target = new BufferTarget();
          const output = new Output({ format: new Mp4OutputFormat(), target });
          const videoSource = new CanvasSource(canvas, {
            codec: 'avc',
            bitrate: attempt.bitrate,
          });
          output.addVideoTrack(videoSource, { frameRate: fps });

          let audioSource: InstanceType<typeof AudioBufferSource> | null = null;
          const includeAudio = attempt.audio && Boolean(audioBuffer) && typeof AudioEncoder !== 'undefined';
          if (includeAudio && audioBuffer) {
            audioSource = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
            output.addAudioTrack(audioSource);
          }

          await output.start();
          const startedAt = performance.now();

          for (let i = 0; i < totalFrames; i++) {
            if (signal.aborted) {
              await output.cancel();
              throw new Error('Export cancelled');
            }
            const t = i * frameDur;
            drawAt(t, frameDur);
            await videoSource.add(t, frameDur);

            if (i % 2 === 0 || i === totalFrames - 1) {
              const elapsed = (performance.now() - startedAt) / 1000;
              const rate = (i + 1) / Math.max(0.01, elapsed);
              const eta = Math.max(0, (totalFrames - (i + 1)) / Math.max(0.1, rate));
              onProgress({
                percent: Math.min(95, Math.round(((i + 1) / totalFrames) * 95)),
                currentFrame: i + 1,
                totalFrames,
                etaSeconds: eta,
                engine: 'webcodecs',
                status: `Rendering MP4 frame ${i + 1} / ${totalFrames}`,
              });
              await yieldToUi();
            }
          }

          if (audioSource && audioBuffer) {
            onProgress({
              percent: 96,
              currentFrame: totalFrames,
              totalFrames,
              etaSeconds: 1,
              engine: 'webcodecs',
              status: 'Adding song audio...',
            });
            await yieldToUi();
            try {
              await audioSource.add(audioBuffer);
            } catch (audioErr) {
              console.warn('[Kinetic3D Export] AAC mux failed, finalizing without audio:', audioErr);
            }
          }

          onProgress({
            percent: 98,
            currentFrame: totalFrames,
            totalFrames,
            etaSeconds: 0.5,
            engine: 'webcodecs',
            status: 'Finalizing MP4...',
          });
          await output.finalize();
          if (!target.buffer || target.buffer.byteLength === 0) {
            throw new Error('MP4 output was empty.');
          }
          onProgress({
            percent: 100,
            currentFrame: totalFrames,
            totalFrames,
            etaSeconds: 0,
            engine: 'webcodecs',
            status: 'MP4 Ready',
          });
          return {
            blob: new Blob([target.buffer], { type: 'video/mp4' }),
            filename: `valolyrix-3d-${songSlug}.mp4`,
            engine: 'webcodecs',
          };
        } catch (err) {
          if (signal.aborted) throw new Error('Export cancelled');
          lastError = err;
          console.warn('[Kinetic3D Export] MP4 attempt failed:', err);
        }
      }
      if (lastError) {
        console.warn('[Kinetic3D Export] Falling back to WebM after MP4 attempts failed:', lastError);
      }
    }

    // Fallback: Real-time MediaRecorder WebM
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot export video.');
    }
    const freshCam = createInitialKineticCamera(positionedWords, config);
    Object.assign(camState, freshCam);

    const stream = canvas.captureStream(fps);
    let audioEl: HTMLAudioElement | null = null;
    let audioCtx: AudioContext | null = null;
    if (audioSrc) {
      try {
        audioEl = new Audio(audioSrc);
        audioEl.crossOrigin = 'anonymous';
        audioCtx = new AudioContext();
        const node = audioCtx.createMediaElementSource(audioEl);
        const dest = audioCtx.createMediaStreamDestination();
        node.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      } catch {
        audioEl = null;
        void audioCtx?.close();
        audioCtx = null;
      }
    }
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: options.quality === 'high' ? 8_000_000 : 3_500_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    return await new Promise((resolve, reject) => {
      recorder.onerror = () => reject(new Error('Could not record video.'));
      recorder.onstop = () => {
        audioEl?.pause();
        void audioCtx?.close();
        if (signal.aborted) reject(new Error('Export cancelled'));
        else {
          resolve({
            blob: new Blob(chunks, { type: 'video/webm' }),
            filename: `valolyrix-3d-${songSlug}.webm`,
            engine: 'mediarecorder',
          });
        }
      };
      recorder.start(200);
      if (audioEl) {
        audioEl.currentTime = trimStart;
        void audioEl.play().catch(() => {});
      }
      const startPerf = performance.now();
      let lastT = 0;
      const step = () => {
        if (signal.aborted) {
          recorder.stop();
          return;
        }
        const t = (performance.now() - startPerf) / 1000;
        const dt = Math.min(0.05, Math.max(0.004, t - lastT));
        lastT = t;
        if (t >= duration) {
          drawAt(duration, dt);
          onProgress({
            percent: 100,
            currentFrame: totalFrames,
            totalFrames,
            etaSeconds: 0,
            engine: 'mediarecorder',
            status: 'Finishing...',
          });
          recorder.stop();
          return;
        }
        drawAt(t, dt);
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
    createdUrls.forEach((url) => URL.revokeObjectURL(url));
  }
}
