import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  Move,
  RotateCw,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { ASPECT_DIMENSIONS } from '../../types/project';
import { playbackClock } from '../../engine/playbackClock';
import {
  drawFrame,
  getCameraAt,
  getClipTransformAt,
  getDefaultImageCache,
  preloadProjectImages,
} from '../../engine/drawFrame';
import { EditableTimecode, formatTimecode } from '../ui/EditableTimecode';
import { ensureFontFamiliesLoaded, projectFontFamilies } from '../../constants/fonts';
import { prepareBoardRenderProject } from '../../engine/boardBake';

export function PreviewPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const showSafeGuides = useProjectStore((s) => s.showSafeGuides);
  const selectClip = useProjectStore((s) => s.selectClip);
  const updateClipTransform = useProjectStore((s) => s.updateClipTransform);
  const setCameraAtTime = useProjectStore((s) => s.setCameraAtTime);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const importPhotoFiles = useProjectStore((s) => s.importPhotoFiles);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const projectRef = useRef(project);
  const renderProject = useMemo(() => prepareBoardRenderProject(project), [project]);
  const renderAtRef = useRef<((time: number, isPlaying: boolean) => void) | null>(null);
  projectRef.current = renderProject;
  const [playing, setPlaying] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  const [canvasCssSize, setCanvasCssSize] = useState({ width: 320, height: 568 });
  const [dragOver, setDragOver] = useState(false);

  const dragStateRef = useRef<{
    mode: 'move' | 'scale' | 'rotate';
    startX: number;
    startY: number;
    initX: number;
    initY: number;
    initScale: number;
    initRot: number;
    isCamera: boolean;
    clipId: string;
  } | null>(null);

  const pinchRef = useRef<{
    dist: number;
    angle: number;
    initScale: number;
    initRot: number;
    isCamera: boolean;
    clipId: string;
  } | null>(null);

  // Attach master audio element to playback clock
  useEffect(() => {
    const audio = audioRef.current;
    const reviewAudio = project.boardView === 'review' ? project.bakedBoard?.audio : null;
    const sourceOffset = Math.max(0, (project.song?.trimStart || 0) + (reviewAudio?.offset ?? 0));
    if (audio) audio.volume = Math.max(0, Math.min(1, reviewAudio?.volume ?? 1));
    playbackClock.attachAudio(audio, sourceOffset, project.song?.trimEnd ?? null);
    return () => playbackClock.attachAudio(null);
  }, [project.song?.audioSrc, project.song?.trimStart, project.song?.trimEnd, project.boardView, project.bakedBoard?.audio.offset, project.bakedBoard?.audio.volume]);

  // Only preload when image assets change. Transform edits also update the project
  // object, but must not restart image decoding on every pointer movement.
  const imageSignature = project.tracks
    .flatMap((track) => track.clips)
    .filter((clip) => Boolean(clip.src))
    .map((clip) => `${clip.id}:${clip.assetKey || clip.src?.slice(0, 96) || ''}`)
    .join('|');

  const fontSignature = projectFontFamilies(project).join('|');

  useEffect(() => {
    let active = true;
    void Promise.all([
      preloadProjectImages(projectRef.current),
      ensureFontFamiliesLoaded(projectFontFamilies(projectRef.current)),
    ]).then(() => {
      if (active) renderAtRef.current?.(playbackClock.getTime(), playbackClock.isPlaying());
    });
    return () => { active = false; };
  }, [imageSignature, fontSignature]);

  // Fit canvas aspect ratio cleanly inside available viewport without overflow
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const base = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
    const ratio = base.width / base.height;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(120, rect.width - 24);
      const availH = Math.max(120, rect.height - 24);
      let w = availW;
      let h = w / ratio;
      if (h > availH) {
        h = availH;
        w = h * ratio;
      }
      setCanvasCssSize({ width: Math.floor(w), height: Math.floor(h) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [project.aspect]);

  // Single rAF / subscription draw loop: low-res during playback, full DPR-capped res when paused
  useEffect(() => {
    const cache = getDefaultImageCache();
    const renderAt = (time: number, isPlaying: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const resScale = isPlaying ? 0.65 : dpr;
      const targetW = Math.max(2, Math.round(canvasCssSize.width * resScale));
      const targetH = Math.max(2, Math.round(canvasCssSize.height * resScale));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawFrame(ctx, projectRef.current, time, {
        width: targetW,
        height: targetH,
        cache,
        showSafeGuides,
      });
    };

    renderAtRef.current = renderAt;
    cache.onLoad = () => renderAtRef.current?.(playbackClock.getTime(), playbackClock.isPlaying());
    renderAt(playbackClock.getTime(), playbackClock.isPlaying());

    let lastUiUpdate = 0;
    const unsub = playbackClock.subscribe((time, snap) => {
      renderAt(time, snap.playing);
      const now = performance.now();
      if (!snap.playing || now - lastUiUpdate > 66) {
        lastUiUpdate = now;
        setPlaying(snap.playing);
        setDisplayTime(time);
      }
    });
    return () => {
      unsub();
      cache.onLoad = undefined;
    };
  }, [canvasCssSize, showSafeGuides]);

  // Redraw the paused preview after edits without tearing down and recreating the
  // master-clock subscription. This keeps direct-manipulation drags responsive.
  useEffect(() => {
    renderAtRef.current?.(playbackClock.getTime(), playbackClock.isPlaying());
  }, [project]);

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;
  const isCameraSelected = selectedClip?.type === 'camera';
  const isMovableSelected =
    selectedClip &&
    (isCameraSelected || selectedClip.type === 'text' || selectedClip.type === 'media' || selectedClip.type === 'person');

  const getOverlayBox = () => {
    if (!selectedClip) return null;
    const t = playbackClock.getTime();
    if (isCameraSelected) {
      const cam = getCameraAt(project, t);
      return {
        x: cam.x,
        y: cam.y,
        scale: cam.zoom * 100,
        rotation: cam.rotation,
        boxW: Math.min(canvasCssSize.width * 0.85, (canvasCssSize.width * 0.7) / Math.max(0.4, cam.zoom)),
        boxH: Math.min(canvasCssSize.height * 0.85, (canvasCssSize.height * 0.7) / Math.max(0.4, cam.zoom)),
      };
    }
    const tr = getClipTransformAt(selectedClip, t);
    const w = selectedClip.type === 'text' ? Math.max(110, (selectedClip.text?.length || 4) * 14) : canvasCssSize.width * 0.65;
    const h = selectedClip.type === 'text' ? 46 : canvasCssSize.height * 0.55;
    return {
      x: tr.x,
      y: tr.y,
      scale: tr.scale,
      rotation: tr.rotation,
      boxW: w * (tr.scale / 100),
      boxH: h * (tr.scale / 100),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickY = ((e.clientY - rect.top) / rect.height) * 100;
    const t = playbackClock.getTime();

    // Hit test active text clips first so user can drag lyrics directly in world space
    const activeTexts = project.tracks
      .filter((tr) => tr.type === 'text' && tr.visible)
      .flatMap((tr) => tr.clips)
      .filter((c) => c.visible && t >= c.start && t < c.start + c.duration);

    let hit = activeTexts.find((c) => {
      const tr = getClipTransformAt(c, t);
      return Math.abs(tr.x - clickX) < 18 && Math.abs(tr.y - clickY) < 10;
    });

    if (!hit) {
      const activeVisual = project.tracks
        .filter((tr) => (tr.type === 'media' || tr.type === 'person') && tr.visible)
        .flatMap((tr) => tr.clips)
        .find((c) => c.visible && t >= c.start && t < c.start + c.duration);
      if (activeVisual) hit = activeVisual;
    }

    if (hit) {
      selectClip(hit.id);
      startHandleDrag(e, 'move', hit.id, false);
    }
  };

  const startHandleDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'scale' | 'rotate',
    clipId: string,
    isCamera: boolean
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const t = playbackClock.getTime();
    beginGesture();
    if (isCamera) {
      const cam = getCameraAt(project, t);
      dragStateRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        initX: cam.x,
        initY: cam.y,
        initScale: cam.zoom * 100,
        initRot: cam.rotation,
        isCamera: true,
        clipId,
      };
    } else {
      const clip = project.tracks.flatMap((tr) => tr.clips).find((c) => c.id === clipId);
      if (!clip) return;
      const tr = getClipTransformAt(clip, t);
      dragStateRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        initX: tr.x,
        initY: tr.y,
        initScale: tr.scale,
        initRot: tr.rotation,
        isCamera: false,
        clipId,
      };
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;
    const dxPct = ((e.clientX - st.startX) / Math.max(1, canvasCssSize.width)) * 100;
    const dyPct = ((e.clientY - st.startY) / Math.max(1, canvasCssSize.height)) * 100;
    const t = playbackClock.getTime();

    if (st.mode === 'move') {
      const nextX = Math.round((st.initX + dxPct) * 10) / 10;
      const nextY = Math.round((st.initY + dyPct) * 10) / 10;
      if (st.isCamera) setCameraAtTime(t, { x: nextX, y: nextY }, false, false);
      else updateClipTransform(st.clipId, { x: nextX, y: nextY }, t, false);
    } else if (st.mode === 'scale') {
      const delta = (e.clientX - st.startX - (e.clientY - st.startY)) * 0.5;
      const nextScale = Math.max(15, Math.min(400, Math.round(st.initScale + delta)));
      if (st.isCamera) setCameraAtTime(t, { zoom: Number((nextScale / 100).toFixed(2)) }, false, false);
      else updateClipTransform(st.clipId, { scale: nextScale }, t, false);
    } else if (st.mode === 'rotate') {
      const nextRot = Math.round(st.initRot + (e.clientX - st.startX) * 0.6);
      if (st.isCamera) setCameraAtTime(t, { rotation: nextRot }, false, false);
      else updateClipTransform(st.clipId, { rotation: nextRot }, t, false);
    }
  };

  const handleOverlayPointerUp = () => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      commitGesture();
    }
  };

  // Touch pinch-to-zoom & two-finger rotate gestures on mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && selectedClip && isMovableSelected) {
      // Finish an active one-finger drag before handing control to the pinch gesture.
      if (dragStateRef.current) commitGesture();
      dragStateRef.current = null;
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      const angle = (Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * 180) / Math.PI;
      const t = playbackClock.getTime();
      beginGesture();
      if (isCameraSelected) {
        const cam = getCameraAt(project, t);
        pinchRef.current = { dist, angle, initScale: cam.zoom * 100, initRot: cam.rotation, isCamera: true, clipId: selectedClip.id };
      } else {
        const tr = getClipTransformAt(selectedClip, t);
        pinchRef.current = { dist, angle, initScale: tr.scale, initRot: tr.rotation, isCamera: false, clipId: selectedClip.id };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const p = pinchRef.current;
    if (!p || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = [e.touches[0], e.touches[1]];
    const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const angle = (Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * 180) / Math.PI;
    const ratio = dist / Math.max(1, p.dist);
    const nextScale = Math.max(20, Math.min(400, Math.round(p.initScale * ratio)));
    const nextRot = Math.round(p.initRot + (angle - p.angle));
    const t = playbackClock.getTime();
    if (p.isCamera) setCameraAtTime(t, { zoom: Number((nextScale / 100).toFixed(2)), rotation: nextRot }, false, false);
    else updateClipTransform(p.clipId, { scale: nextScale, rotation: nextRot }, t, false);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    // Android fires touchend once per finger. Keep the pinch active until both
    // fingers are lifted; otherwise the second half of the gesture gets ignored.
    if (pinchRef.current && e.touches.length === 0) {
      pinchRef.current = null;
      commitGesture();
    }
  };

  const overlayBox = isMovableSelected ? getOverlayBox() : null;

  return (
    <section
      aria-label="Preview"
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg-base"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length) void importPhotoFiles(files);
      }}
    >
      {/* Hidden master audio element */}
      <audio ref={audioRef} src={project.song?.audioSrc} preload="auto" crossOrigin="anonymous" />

      {/* Canvas Stage */}
      <div
        ref={viewportRef}
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3 ${
          dragOver ? 'bg-bg-elevated' : ''
        }`}
      >
        <div
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleOverlayPointerMove}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ width: canvasCssSize.width, height: canvasCssSize.height }}
          className="relative shrink-0 touch-none overflow-hidden border border-border-strong bg-bg-surface"
        >
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            style={{ width: '100%', height: '100%', display: 'block' }}
          />

          {/* Interactive Transform Box & Handles */}
          {overlayBox && selectedClip && (
            <div
              style={{
                left: `${overlayBox.x}%`,
                top: `${overlayBox.y}%`,
                width: overlayBox.boxW,
                height: overlayBox.boxH,
                transform: `translate(-50%, -50%) rotate(${overlayBox.rotation}deg)`,
              }}
              onPointerDown={(e) => startHandleDrag(e, 'move', selectedClip.id, Boolean(isCameraSelected))}
              className="absolute cursor-move border border-accent"
            >
              <span className="absolute -top-5 left-0 rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-contrast">
                {isCameraSelected ? 'Camera' : selectedClip.name}
              </span>

              {/* Move handle */}
              <button
                type="button"
                aria-label="Move layer"
                onPointerDown={(e) => startHandleDrag(e, 'move', selectedClip.id, Boolean(isCameraSelected))}
                className="absolute -left-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-sm border border-text-primary bg-accent text-accent-contrast"
              >
                <Move className="h-3 w-3" />
              </button>

              {/* Rotate handle */}
              <button
                type="button"
                aria-label="Rotate layer"
                onPointerDown={(e) => startHandleDrag(e, 'rotate', selectedClip.id, Boolean(isCameraSelected))}
                className="absolute -right-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-sm border border-text-primary bg-bg-elevated text-text-primary"
              >
                <RotateCw className="h-3 w-3" />
              </button>

              {/* Scale handle */}
              <button
                type="button"
                aria-label="Scale layer"
                onPointerDown={(e) => startHandleDrag(e, 'scale', selectedClip.id, Boolean(isCameraSelected))}
                className="absolute -bottom-2.5 -right-2.5 flex h-5 w-5 cursor-nwse-resize items-center justify-center rounded-sm border border-text-primary bg-accent text-accent-contrast"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar (Circle reserved strictly for Play/Pause button) */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-border bg-bg-surface px-3">
        <div className="flex items-center gap-1">
          <EditableTimecode
            time={displayTime}
            duration={project.duration}
            fps={project.fps}
            onSeek={(t) => playbackClock.seek(t)}
          />
          <span className="text-xs text-text-muted">/</span>
          <span className="font-mono text-xs text-text-secondary">
            {formatTimecode(project.duration, project.fps)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => playbackClock.seek(0)}
            title="Jump to start"
            aria-label="Jump to start"
            className="touch-target flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => playbackClock.toggle()}
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={playing ? 'Pause' : 'Play'}
            data-testid="transport-play-btn"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-contrast hover:bg-accent-hover"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => playbackClock.seek(project.duration)}
            title="Jump to end"
            aria-label="Jump to end"
            className="touch-target flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="hidden items-center gap-1.5 text-[11px] text-text-muted sm:flex">
          <span>{project.aspect}</span>
          <span>·</span>
          <span>{project.fps}fps</span>
        </div>
      </div>
    </section>
  );
}
