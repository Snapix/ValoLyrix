import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eye,
  Grid,
  HelpCircle,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  Move3d,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Square,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { TopBar } from '../editor/TopBar';
import { Board3DTimeline } from './Board3DTimeline';
import { BoardAutoCameraSheet } from './BoardAutoCameraSheet';
import { BoardSelectionToolbar } from './BoardSelectionToolbar';
import { useProjectStore } from '../../store/useProjectStore';
import {
  ASPECT_DIMENSIONS,
  DEFAULT_BOARD2D_LYRIC_STYLE,
  createDefaultBoard3DSettings,
  type AspectRatio,
  type Board2DLyricLine,
  type Board3DAutoCameraConfig,
  type Board3DCameraPose,
  type Board3DCameraStop,
  type Board3DPhoto,
  type BoardGizmoMode,
  type BoardLayoutStyle,
  type BoardSmoothness,
} from '../../types/project';
import {
  BOARD3D_DEFAULT_CAMERA,
  compute3DLyricPoseInFrontOfCamera,
  detectBeatTimes,
  generateAutoCameraStops,
  getCameraBasis,
  sampleBoard3DCamera,
  simplifyRecordedPathRDP,
  smoothnessToEasing,
  type CameraSample3D,
} from '../../engine/boardCamera3d';
import {
  Board3DRenderer,
  type BoardRenderView,
  type GizmoAxis,
  type OverviewViewState,
} from '../../engine/boardRenderer3d';
import { playbackClock } from '../../engine/playbackClock';
import { ensureFontFamiliesLoaded } from '../../constants/fonts';
import { isImageFile } from '../../engine/photoNormalize';

const LAYOUTS: Array<{ id: BoardLayoutStyle; label: string }> = [
  { id: 'path', label: 'Path' },
  { id: 'row', label: 'Row' },
  { id: 'grid', label: 'Grid' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'scatter', label: 'Scatter' },
];

const ASPECTS: AspectRatio[] = ['9:16', '4:5', '1:1', '4:3', '16:9', '21:9'];

function formatSpotTime(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

type SelectedEntity = { kind: 'photo' | 'lyric'; id: string } | null;
type SceneEntityRef = { kind: 'photo' | 'lyric'; id: string };

type ActiveGesture =
  | {
      kind: 'gizmo';
      axis: GizmoAxis;
      entity: SceneEntityRef;
      startX: number;
      startY: number;
      startPose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number };
      currentPose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number };
    }
  | {
      kind: 'entity';
      entity: SceneEntityRef;
      startX: number;
      startY: number;
      startPose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number };
      currentPose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number };
    }
  | {
      kind: 'overview-pan';
      startX: number;
      startY: number;
      startPanX: number;
      startPanY: number;
      startPanZ: number;
    }
  | {
      kind: 'fly-drag';
      startX: number;
      startY: number;
      startTarget: Board3DCameraPose;
    };

function getThemeBgHex(themeMode: string): number {
  if (themeMode === 'amoled') return 0x000000;
  if (themeMode === 'light') return 0xf7f2fa;
  return 0x0e0d11;
}

const TOUR_STEPS = [
  { key: 'photos', title: '1. Add photos', desc: 'Tap + to bring in your photos at full quality.' },
  { key: 'move', title: '2. Move camera', desc: 'Drag to look around, pinch to move closer / farther.' },
  { key: 'spot', title: '3. Save a camera spot', desc: 'Tap "Save camera spot" to remember this view.' },
  { key: 'play', title: '4. Press play', desc: 'Watch the camera glide smoothly between your spots.' },
];

export function BoardWorkspace() {
  const project = useProjectStore((s) => s.project);
  const themeMode = useProjectStore((s) => s.themeMode);
  const setToast = useProjectStore((s) => s.setToast);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const setAspect = useProjectStore((s) => s.setAspect);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const autoSaveSpot = useProjectStore((s) => s.autoSaveSpot);
  const setAutoSaveSpot = useProjectStore((s) => s.setAutoSaveSpot);

  const addBoard3DPhotos = useProjectStore((s) => s.addBoard3DPhotos);
  const setBoard3DLayout = useProjectStore((s) => s.setBoard3DLayout);
  const spreadBoard3DDepths = useProjectStore((s) => s.spreadBoard3DDepths);
  const updateBoard3DPhoto = useProjectStore((s) => s.updateBoard3DPhoto);
  const duplicateBoard3DPhoto = useProjectStore((s) => s.duplicateBoard3DPhoto);
  const removeBoard3DPhoto = useProjectStore((s) => s.removeBoard3DPhoto);
  const upsertBoard3DCameraStop = useProjectStore((s) => s.upsertBoard3DCameraStop);
  const updateBoard3DCameraStop = useProjectStore((s) => s.updateBoard3DCameraStop);
  const duplicateBoard3DCameraStop = useProjectStore((s) => s.duplicateBoard3DCameraStop);
  const removeBoard3DCameraStop = useProjectStore((s) => s.removeBoard3DCameraStop);
  const replaceBoard3DCameraStops = useProjectStore((s) => s.replaceBoard3DCameraStops);
  const loadBoard3DLyricsFromTracks = useProjectStore((s) => s.loadBoard3DLyricsFromTracks);
  const showBoard3DLyricHere = useProjectStore((s) => s.showBoard3DLyricHere);
  const showAllBoard3DLyrics = useProjectStore((s) => s.showAllBoard3DLyrics);
  const addCustomBoard3DLyricRange = useProjectStore((s) => s.addCustomBoard3DLyricRange);
  const updateBoard3DLyricLine = useProjectStore((s) => s.updateBoard3DLyricLine);
  const deleteBoard3DLyricLine = useProjectStore((s) => s.deleteBoard3DLyricLine);
  const updateBoard3DLyricStyle = useProjectStore((s) => s.updateBoard3DLyricStyle);
  const setBoard3DGizmoOptions = useProjectStore((s) => s.setBoard3DGizmoOptions);
  const setBoard3DViewFlags = useProjectStore((s) => s.setBoard3DViewFlags);
  const dismissBoard3DHint = useProjectStore((s) => s.dismissBoard3DHint);
  const setBoard3DLastAutoCamera = useProjectStore((s) => s.setBoard3DLastAutoCamera);

  const board3d = project.board3d ?? createDefaultBoard3DSettings();
  const lyricLines = board3d.lyricLines ?? [];
  const lyricStyle = board3d.lyricStyle ?? DEFAULT_BOARD2D_LYRIC_STYLE;
  const hiddenLyricCount = useMemo(() => lyricLines.filter((l) => l.hidden).length, [lyricLines]);
  const textClipCount = useMemo(
    () => project.tracks.filter((t) => t.type === 'text').reduce((n, t) => n + t.clips.length, 0),
    [project.tracks]
  );

  // Minimal UI state (never updated during pointer drags!)
  const [viewMode, setViewMode] = useState<'fly' | 'overview'>('fly');
  const [overviewSubView, setOverviewSubView] = useState<'top' | 'side'>('top');
  const [selected, setSelected] = useState<SelectedEntity>(null);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<BoardGizmoMode>('translate');
  const [lyricScope, setLyricScope] = useState<'line' | 'all'>('all');
  const [isRecording, setIsRecording] = useState(false);
  const [showAutoCam, setShowAutoCam] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [beats, setBeats] = useState<number[]>([]);
  const [loopRange, setLoopRange] = useState<{ start: number; end: number; stopId: string } | null>(null);
  const [autoPreview, setAutoPreview] = useState<{
    config: Board3DAutoCameraConfig;
    mode: 'replace' | 'add';
    prevStops: Board3DCameraStop[];
    skipped: string[];
  } | null>(null);
  const [tourStep, setTourStep] = useState<number>(board3d.tourCompleted ? -1 : 0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [altWheelHintVisible, setAltWheelHintVisible] = useState(() => {
    try {
      return !window.localStorage.getItem('valolyrix_alt_wheel_hint_dismissed');
    } catch {
      return true;
    }
  });

  // Refs for smooth 60fps Three.js loop
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const rendererRef = useRef<Board3DRenderer | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const boardRef = useRef(board3d);
  boardRef.current = board3d;
  const projectRef = useRef(project);
  projectRef.current = project;
  const themeRef = useRef(themeMode);
  themeRef.current = themeMode;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const overviewSubRef = useRef(overviewSubView);
  overviewSubRef.current = overviewSubView;
  const selectedRef = useRef<SelectedEntity>(selected);
  selectedRef.current = selected;
  const gizmoModeRef = useRef(gizmoMode);
  gizmoModeRef.current = gizmoMode;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const autoSaveSpotRef = useRef(autoSaveSpot);
  autoSaveSpotRef.current = autoSaveSpot;
  const loopRangeRef = useRef(loopRange);
  loopRangeRef.current = loopRange;

  // Live camera & gesture refs
  const flyPoseRef = useRef<Board3DCameraPose>({ ...BOARD3D_DEFAULT_CAMERA });
  const flyTargetRef = useRef<Board3DCameraPose>({ ...BOARD3D_DEFAULT_CAMERA });
  const flyOverrideActiveRef = useRef(false);
  const overviewRef = useRef<OverviewViewState>({ panX: 0, panY: 0, panZ: -1, zoom: 0.72 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    angle: number;
    baseFly: Board3DCameraPose;
    baseZoom: number;
    baseScale: number;
    baseRotZ: number;
    entity: SceneEntityRef | null;
  } | null>(null);
  const activeGestureRef = useRef<ActiveGesture | null>(null);
  const activeGizmoAxisRef = useRef<GizmoAxis | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const recordedSamplesRef = useRef<CameraSample3D[]>([]);
  const lastRecordSampleAtRef = useRef(0);
  const needsRenderRef = useRef(true);

  const activeRenderView = (): BoardRenderView =>
    viewModeRef.current === 'fly'
      ? 'fly'
      : overviewSubRef.current === 'side'
        ? 'overview-side'
        : 'overview-top';

  // Preload lyric fonts (including Devanagari fallback) so 3D text refreshes cleanly
  useEffect(() => {
    const fonts = Array.from(
      new Set([
        'Plus Jakarta Sans',
        'Noto Sans',
        'Noto Sans Devanagari',
        lyricStyle.font,
        ...lyricLines.map((l) => l.styleOverride?.font).filter((f): f is string => Boolean(f)),
      ])
    );
    void ensureFontFamiliesLoaded(fonts).then(() => {
      needsRenderRef.current = true;
    });
  }, [lyricStyle.font, lyricLines.length]);

  useEffect(() => () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
  }, []);

  // Decode song audio -> waveform + beat detection (respects project.audioTrim)
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const audioSrc = project.song?.audioSrc || '';
    if (el.src !== audioSrc) {
      el.src = audioSrc;
      el.load();
    }
    const trimStart = project.audioTrim?.start ?? project.song?.trimStart ?? 0;
    const trimEnd = project.audioTrim?.end ?? project.song?.trimEnd ?? null;
    playbackClock.attachAudio(audioSrc ? el : null, trimStart, trimEnd);
    playbackClock.setFallbackDuration(project.duration);

    if (!audioSrc) {
      setWaveform([]);
      setBeats([]);
      return;
    }
    let cancelled = false;
    fetch(audioSrc)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const ctx = new AudioContext();
        return ctx.decodeAudioData(buf).finally(() => void ctx.close());
      })
      .then((decoded) => {
        if (cancelled) return;
        const data = decoded.getChannelData(0);
        const samples = 240;
        const block = Math.max(1, Math.floor(data.length / samples));
        const peaks: number[] = [];
        let max = 0.01;
        for (let i = 0; i < samples; i++) {
          let peak = 0;
          const start = i * block;
          const end = Math.min(data.length, start + block);
          for (let j = start; j < end; j += Math.max(1, Math.floor(block / 64))) {
            const v = Math.abs(data[j]);
            if (v > peak) peak = v;
          }
          peaks.push(peak);
          if (peak > max) max = peak;
        }
        setWaveform(peaks.map((p) => p / max));
        setBeats(detectBeatTimes(data, decoded.sampleRate, decoded.duration));
      })
      .catch(() => {
        if (!cancelled) {
          setWaveform([]);
          setBeats([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [project.song?.audioSrc, project.song?.trimStart, project.song?.trimEnd, project.audioTrim?.start, project.audioTrim?.end, project.duration]);

  // Initialize Three.js pure HD renderer
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'b3d-webgl-canvas';
    canvas.setAttribute('aria-label', 'Camera view');
    host.appendChild(canvas);

    const renderer = new Board3DRenderer({
      canvas,
      preserveDrawingBuffer: true, // enables instant spot thumbnail capture
      onAsyncLoad: () => {
        needsRenderRef.current = true;
      },
    });
    rendererRef.current = renderer;

    const handleResize = () => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        renderer.setSize(rect.width, rect.height);
        needsRenderRef.current = true;
      }
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(host);
    handleResize();

    renderer.syncBoard(boardRef.current);

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const playing = playbackClock.isPlaying();
      let t = playbackClock.getTime();
      const b = boardRef.current;
      const view = activeRenderView();

      // Preview-this-part loop playback
      const lr = loopRangeRef.current;
      if (playing && lr && t >= lr.end) {
        playbackClock.seek(lr.start);
        t = lr.start;
        needsRenderRef.current = true;
      }

      // Desktop WASD / Q / E camera movement in Fly mode
      if (view === 'fly' && keysRef.current.size > 0) {
        const speed = 5.6 * dt;
        const rollSpeed = 52 * dt;
        const basis = getCameraBasis(flyTargetRef.current);
        let moved = false;
        if (keysRef.current.has('KeyW')) {
          flyTargetRef.current.x += basis.forward.x * speed;
          flyTargetRef.current.y += basis.forward.y * speed;
          flyTargetRef.current.z += basis.forward.z * speed;
          moved = true;
        }
        if (keysRef.current.has('KeyS')) {
          flyTargetRef.current.x -= basis.forward.x * speed;
          flyTargetRef.current.y -= basis.forward.y * speed;
          flyTargetRef.current.z -= basis.forward.z * speed;
          moved = true;
        }
        if (keysRef.current.has('KeyA')) {
          flyTargetRef.current.x -= basis.right.x * speed;
          flyTargetRef.current.y -= basis.right.y * speed;
          flyTargetRef.current.z -= basis.right.z * speed;
          moved = true;
        }
        if (keysRef.current.has('KeyD')) {
          flyTargetRef.current.x += basis.right.x * speed;
          flyTargetRef.current.y += basis.right.y * speed;
          flyTargetRef.current.z += basis.right.z * speed;
          moved = true;
        }
        if (keysRef.current.has('KeyQ')) {
          flyTargetRef.current.roll -= rollSpeed;
          moved = true;
        }
        if (keysRef.current.has('KeyE')) {
          flyTargetRef.current.roll += rollSpeed;
          moved = true;
        }
        if (moved) {
          flyOverrideActiveRef.current = true;
          needsRenderRef.current = true;
        }
      }

      // Smooth damping for game-style glide
      if (flyOverrideActiveRef.current) {
        const alpha = 1 - Math.exp(-12 * dt);
        const cur = flyPoseRef.current;
        const tgt = flyTargetRef.current;
        const diff =
          Math.abs(tgt.x - cur.x) +
          Math.abs(tgt.y - cur.y) +
          Math.abs(tgt.z - cur.z) +
          Math.abs(tgt.roll - cur.roll) +
          Math.abs(tgt.tilt - cur.tilt) +
          Math.abs(tgt.yaw - cur.yaw);
        if (diff > 0.002) {
          cur.x += (tgt.x - cur.x) * alpha;
          cur.y += (tgt.y - cur.y) * alpha;
          cur.z += (tgt.z - cur.z) * alpha;
          cur.roll += (tgt.roll - cur.roll) * alpha;
          cur.tilt += (tgt.tilt - cur.tilt) * alpha;
          cur.yaw += (tgt.yaw - cur.yaw) * alpha;
          needsRenderRef.current = true;
        }
      } else {
        const sampled = sampleBoard3DCamera(b.stops, t);
        flyPoseRef.current = { ...sampled };
        flyTargetRef.current = { ...sampled };
      }

      // Record path samples while recording
      if (isRecordingRef.current && playing && now - lastRecordSampleAtRef.current >= 62) {
        lastRecordSampleAtRef.current = now;
        const p = flyPoseRef.current;
        recordedSamplesRef.current.push({
          time: t,
          x: p.x,
          y: p.y,
          z: p.z,
          roll: p.roll,
          tilt: p.tilt,
          yaw: p.yaw,
        });
      }

      if (playing || needsRenderRef.current) {
        needsRenderRef.current = false;
        const sel = selectedRef.current;
        renderer.renderFrame(b, {
          view,
          aspect: projectRef.current.aspect,
          time: t,
          overridePose: flyOverrideActiveRef.current ? flyPoseRef.current : undefined,
          overview: overviewRef.current,
          selectedId: sel ? sel.id : null,
          gizmoMode: gizmoModeRef.current,
          gizmoSpace: b.gizmoSpace,
          activeGizmoAxis: activeGizmoAxisRef.current,
          showHelpers: view !== 'fly',
          showGrid: b.showGrid !== false,
          themeBgHex: getThemeBgHex(themeRef.current),
        });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
      canvas.remove();
    };
  }, []);

  // Re-sync Three.js and 2D lyric overlay when data changes
  useEffect(() => {
    rendererRef.current?.syncBoard(board3d);
    needsRenderRef.current = true;
  }, [board3d, themeMode, project.aspect, viewMode, overviewSubView, selected, gizmoMode]);

  // Trigger re-render when time marker moves while paused
  useEffect(() => {
    return playbackClock.subscribe((_t, snap) => {
      if (snap.playing && !isRecordingRef.current) {
        flyOverrideActiveRef.current = false;
      }
      needsRenderRef.current = true;
    });
  }, []);

  const handleSeek = useCallback((t: number) => {
    const clamped = Math.max(0, Math.min(Math.max(0, projectRef.current.duration), t));
    flyOverrideActiveRef.current = false;
    playbackClock.seek(clamped);
    const sampled = sampleBoard3DCamera(boardRef.current.stops, clamped);
    flyPoseRef.current = { ...sampled };
    flyTargetRef.current = { ...sampled };
    needsRenderRef.current = true;
  }, []);

  const captureFreshThumb = useCallback((): string | undefined => {
    const renderer = rendererRef.current;
    if (!renderer) return undefined;
    renderer.renderFrame(boardRef.current, {
      view: 'fly',
      aspect: projectRef.current.aspect,
      time: playbackClock.getTime(),
      overridePose: flyOverrideActiveRef.current ? flyPoseRef.current : undefined,
      showHelpers: false,
      showGrid: false,
      themeBgHex: getThemeBgHex(themeRef.current),
    });
    const dataUrl = renderer.captureSpotThumbnail(128, 72);
    needsRenderRef.current = true;
    return dataUrl;
  }, []);

  const handleSaveSpot = useCallback(() => {
    const t = playbackClock.getTime();
    const p = flyTargetRef.current;
    flyPoseRef.current = { ...p };
    const thumbDataUrl = captureFreshThumb();
    const stopId = upsertBoard3DCameraStop(
      {
        time: t,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        roll: Number(p.roll.toFixed(2)),
        tilt: Number(p.tilt.toFixed(2)),
        yaw: Number(p.yaw.toFixed(2)),
        easing: 'ease-in-out',
        smoothness: 'smooth',
        thumbDataUrl,
        targetType: 'manual',
      },
      true,
      'Save camera spot'
    );
    setSelectedStopId(stopId);
    flyOverrideActiveRef.current = false;
    setTourStep((prev) => (prev === 2 ? 3 : prev));
    setToast(`Camera spot saved at ${formatSpotTime(t)}`);
  }, [captureFreshThumb, upsertBoard3DCameraStop, setToast]);

  const scheduleAutoSaveSpot = useCallback(() => {
    if (!autoSaveSpotRef.current || viewModeRef.current !== 'fly' || isRecordingRef.current) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (autoSaveSpotRef.current && viewModeRef.current === 'fly' && !playbackClock.isPlaying()) {
        handleSaveSpot();
      }
    }, 800);
  }, [handleSaveSpot]);

  const handleFitAll = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    overviewRef.current = renderer.computeFitAllOverview(boardRef.current.photos);
    setViewMode('overview');
    setOverviewSubView('top');
    needsRenderRef.current = true;
  }, []);

  // Keyboard shortcuts:
  // Space play/pause | K save spot | Delete remove selected | Ctrl+Z/Y undo/redo
  // Left/Right +/-0.1s (Shift +/-1s) | Home start | F fit all | ? Shortcuts dialog
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (playbackClock.isPlaying()) playbackClock.pause();
        else playbackClock.play();
        if (tourStep === 3) {
          setTourStep(-1);
          setBoard3DViewFlags({ tourCompleted: true });
        }
        return;
      }
      if (key === 'k' && !mod) {
        e.preventDefault();
        handleSaveSpot();
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        handleSeek(0);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        handleSeek(playbackClock.getTime() - step);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.1;
        handleSeek(playbackClock.getTime() + step);
        return;
      }
      if (key === 'f' && !mod && viewModeRef.current === 'overview') {
        e.preventDefault();
        handleFitAll();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const sel = selectedRef.current;
        if (sel) {
          e.preventDefault();
          if (sel.kind === 'photo') removeBoard3DPhoto(sel.id);
          else deleteBoard3DLyricLine(sel.id);
          setSelected(null);
          needsRenderRef.current = true;
          return;
        }
      }
      if (e.code === 'Escape') {
        setShowShortcuts(false);
        setSelected(null);
        setSelectedStopId(null);
        setLoopRange(null);
        return;
      }
      keysRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) {
        scheduleAutoSaveSpot();
      }
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    undo,
    redo,
    tourStep,
    setBoard3DViewFlags,
    handleSaveSpot,
    handleSeek,
    handleFitAll,
    removeBoard3DPhoto,
    deleteBoard3DLyricLine,
    scheduleAutoSaveSpot,
  ]);

  const handleAddFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => isImageFile(f));
      if (!files.length) {
        setToast('Pick one or more photo files.');
        return;
      }
      setIsImporting(true);
      try {
        const maxTex = rendererRef.current?.getMaxTextureSize() ?? 4096;
        const count = await addBoard3DPhotos(files, maxTex);
        if (count > 0 && tourStep === 0) setTourStep(1);
        needsRenderRef.current = true;
      } finally {
        setIsImporting(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [addBoard3DPhotos, setToast, tourStep]
  );



  const handleUpdateSpotView = (stopId: string) => {
    const p = flyPoseRef.current;
    const thumbDataUrl = captureFreshThumb();
    updateBoard3DCameraStop(
      stopId,
      {
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        roll: Number(p.roll.toFixed(2)),
        tilt: Number(p.tilt.toFixed(2)),
        yaw: Number(p.yaw.toFixed(2)),
        thumbDataUrl,
      },
      true,
      'Update camera spot'
    );
    flyOverrideActiveRef.current = false;
    setToast('Updated camera spot to current view');
  };

  const handleChangeSpotSmoothness = (stopId: string, smoothness: BoardSmoothness) => {
    updateBoard3DCameraStop(
      stopId,
      { smoothness, easing: smoothnessToEasing(smoothness) },
      true,
      `Change smoothness (${smoothness})`
    );
  };

  const handlePreviewPart = (stopId: string) => {
    const sorted = [...board3d.stops].sort((a, b) => a.time - b.time);
    const idx = sorted.findIndex((s) => s.id === stopId);
    if (idx < 0) return;
    const start = sorted[idx].time;
    const end = idx + 1 < sorted.length ? sorted[idx + 1].time : Math.min(project.duration, start + 2.5);
    setLoopRange({ start, end: Math.max(start + 0.4, end), stopId });
    flyOverrideActiveRef.current = false;
    setViewMode('fly');
    playbackClock.seek(start);
    playbackClock.play();
    setToast(`Looping ${start.toFixed(1)}–${Math.max(start + 0.4, end).toFixed(1)}s`);
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      setIsRecording(false);
      isRecordingRef.current = false;
      playbackClock.pause();
      const samples = recordedSamplesRef.current;
      recordedSamplesRef.current = [];
      if (samples.length < 2) {
        setToast('Move the camera while playing to record a path.');
        return;
      }
      const simplified = simplifyRecordedPathRDP(samples, 0.22, 26);
      replaceBoard3DCameraStops(simplified, true, 'Record camera path');
      flyOverrideActiveRef.current = false;
      setToast(`Saved ${simplified.length} camera spots`);
    } else {
      recordedSamplesRef.current = [];
      lastRecordSampleAtRef.current = 0;
      flyOverrideActiveRef.current = true;
      setViewMode('fly');
      setSelected(null);
      setIsRecording(true);
      isRecordingRef.current = true;
      if (!playbackClock.isPlaying()) playbackClock.play();
      setToast('Recording camera path — drag to fly, tap Stop when done');
    }
  };

  const runAutoCamera = (
    config: Board3DAutoCameraConfig,
    mode: 'replace' | 'add',
    prevStopsSnapshot: Board3DCameraStop[],
  ) => {
    const result = generateAutoCameraStops({
      photos: board3d.photos,
      lyrics: lyricLines,
      existingStops: prevStopsSnapshot,
      duration: project.duration,
      aspect: project.aspect,
      config,
      mode,
      beats,
    });
    replaceBoard3DCameraStops(result.stops, true, 'Auto camera path');
    setBoard3DLastAutoCamera(config);
    setAutoPreview({ config, mode, prevStops: prevStopsSnapshot, skipped: result.skipped });
    flyOverrideActiveRef.current = false;
    setViewMode('fly');
    playbackClock.seek(0);
    playbackClock.play();
  };

  const handleGenerateAutoCamera = (config: Board3DAutoCameraConfig, mode: 'replace' | 'add') => {
    runAutoCamera(config, mode, [...board3d.stops]);
  };

  const handleTryAnotherAuto = () => {
    if (!autoPreview) return;
    const nextConfig: Board3DAutoCameraConfig = {
      ...autoPreview.config,
      variationSeed: (autoPreview.config.variationSeed ?? 1) + 1,
    };
    runAutoCamera(nextConfig, autoPreview.mode, autoPreview.prevStops);
  };

  const handleUndoAutoPreview = () => {
    if (!autoPreview) return;
    replaceBoard3DCameraStops(autoPreview.prevStops, true, 'Undo auto camera path');
    setAutoPreview(null);
    flyOverrideActiveRef.current = false;
    setToast('Restored previous camera spots');
  };



  const handleResetCamera = () => {
    const sorted = [...board3d.stops].sort((a, b) => a.time - b.time);
    const first = sorted[0] ?? BOARD3D_DEFAULT_CAMERA;
    flyPoseRef.current = {
      x: first.x,
      y: first.y,
      z: first.z,
      roll: first.roll,
      tilt: first.tilt,
      yaw: first.yaw,
    };
    flyTargetRef.current = { ...flyPoseRef.current };
    flyOverrideActiveRef.current = sorted.length === 0;
    if (sorted.length > 0) playbackClock.seek(sorted[0].time);
    setViewMode('fly');
    needsRenderRef.current = true;
    setToast('Camera reset');
  };

  const handleLoadLyrics = () => {
    if (textClipCount === 0) {
      setShowImportModal(true);
      setToast('Add a song or lyrics first');
      return;
    }
    const count = loadBoard3DLyricsFromTracks();
    setToast(`Loaded ${count} lyric lines (hidden until you show them)`);
  };

  const handleShowLyricHere = () => {
    const t = playbackClock.getTime();
    const revealed = showBoard3DLyricHere(t);
    if (revealed) {
      setSelected({ kind: 'lyric', id: revealed.lineId });
      setToast(`Shown: "${revealed.text.slice(0, 26)}"`);
    } else if (lyricLines.length === 0) {
      setToast('Tap "Load lyrics" or drag on the Lyrics row to type lyrics.');
    } else {
      setToast('Every lyric line is already shown.');
    }
    needsRenderRef.current = true;
  };

  // --- Pointer & Multi-Touch Handlers (supports both Photos and 3D Lyrics) ---
  const getEntityPose = (entity: SceneEntityRef) => {
    if (entity.kind === 'photo') {
      const p = boardRef.current.photos.find((item) => item.id === entity.id);
      if (!p) return null;
      return { x: p.x, y: p.y, z: p.z, rotX: p.rotX, rotY: p.rotY, rotZ: p.rotZ, scale: p.scale };
    }
    const l = (boardRef.current.lyricLines ?? []).find((item) => item.lineId === entity.id);
    if (!l) return null;
    if (l.placed3d) {
      return {
        x: l.x ?? 0,
        y: l.y ?? 0,
        z: l.z ?? 0,
        rotX: l.rotX ?? 0,
        rotY: l.rotY ?? 0,
        rotZ: l.rotZ ?? 0,
        scale: l.scale ?? 1,
      };
    }
    return compute3DLyricPoseInFrontOfCamera(boardRef.current.stops, l.start);
  };

  const applyLiveEntityPose = (
    renderer: Board3DRenderer,
    entity: SceneEntityRef,
    pose: { x?: number; y?: number; z?: number; rotX?: number; rotY?: number; rotZ?: number; scale?: number },
  ) => {
    if (entity.kind === 'photo') renderer.applyLivePhotoPose(entity.id, pose);
    else renderer.applyLiveLyricPose(entity.id, pose);
  };

  const handleResetLyricInFrontOfCamera = (lineId: string) => {
    const pose = compute3DLyricPoseInFrontOfCamera(
      boardRef.current.stops,
      playbackClock.getTime(),
      4.6,
      -0.35,
    );
    updateBoard3DLyricLine(lineId, { placed3d: true, ...pose }, 'Reset lyric in front of camera');
    needsRenderRef.current = true;
    setToast('Moved lyric in front of camera');
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, [role="toolbar"], [role="dialog"], form')) return;

    const host = canvasHostRef.current;
    const renderer = rendererRef.current;
    if (!host || !renderer) return;

    host.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * (180 / Math.PI);
      const sel = selectedRef.current;
      const ent: SceneEntityRef | null = viewModeRef.current === 'overview' && sel ? sel : null;
      const pose = ent ? getEntityPose(ent) : null;
      activeGestureRef.current = null;
      activeGizmoAxisRef.current = null;
      pinchStartRef.current = {
        dist: Math.max(12, dist),
        angle,
        baseFly: { ...flyTargetRef.current },
        baseZoom: overviewRef.current.zoom,
        baseScale: pose?.scale ?? 1,
        baseRotZ: pose?.rotZ ?? 0,
        entity: ent,
      };
      return;
    }

    if (viewModeRef.current === 'fly') {
      flyOverrideActiveRef.current = true;
      activeGestureRef.current = {
        kind: 'fly-drag',
        startX: e.clientX,
        startY: e.clientY,
        startTarget: { ...flyTargetRef.current },
      };
      return;
    }

    // Overview: pick Move handles first so they win over photo/lyric dragging
    const rect = host.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const view = activeRenderView();
    const hit = renderer.pick(ndcX, ndcY, view);

    const sel = selectedRef.current;
    if (hit?.kind === 'gizmo' && sel) {
      const pose = getEntityPose(sel);
      if (pose) {
        activeGizmoAxisRef.current = hit.axis;
        activeGestureRef.current = {
          kind: 'gizmo',
          axis: hit.axis,
          entity: sel,
          startX: e.clientX,
          startY: e.clientY,
          startPose: { ...pose },
          currentPose: { ...pose },
        };
        needsRenderRef.current = true;
        return;
      }
    }

    if (hit?.kind === 'photo' || hit?.kind === 'lyric') {
      const entity: SceneEntityRef = { kind: hit.kind, id: hit.id };
      setSelected(entity);
      selectedRef.current = entity;
      const pose = getEntityPose(entity);
      if (pose) {
        activeGestureRef.current = {
          kind: 'entity',
          entity,
          startX: e.clientX,
          startY: e.clientY,
          startPose: { ...pose },
          currentPose: { ...pose },
        };
      }
      needsRenderRef.current = true;
      return;
    }

    setSelected(null);
    selectedRef.current = null;
    activeGestureRef.current = {
      kind: 'overview-pan',
      startX: e.clientX,
      startY: e.clientY,
      startPanX: overviewRef.current.panX,
      startPanY: overviewRef.current.panY,
      startPanZ: overviewRef.current.panZ,
    };
    needsRenderRef.current = true;
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const host = canvasHostRef.current;
    const renderer = rendererRef.current;
    if (!host || !renderer) return;
    const rect = host.getBoundingClientRect();

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * (180 / Math.PI);
      const ratio = dist / pinchStartRef.current.dist;
      const dAngle = angle - pinchStartRef.current.angle;

      if (viewModeRef.current === 'fly') {
        const move = (ratio - 1) * 7.5;
        const basis = getCameraBasis(pinchStartRef.current.baseFly);
        flyTargetRef.current = {
          ...pinchStartRef.current.baseFly,
          x: pinchStartRef.current.baseFly.x + basis.forward.x * move,
          y: pinchStartRef.current.baseFly.y + basis.forward.y * move,
          z: pinchStartRef.current.baseFly.z + basis.forward.z * move,
          roll: pinchStartRef.current.baseFly.roll + dAngle,
        };
        flyOverrideActiveRef.current = true;
      } else if (pinchStartRef.current.entity) {
        const ent = pinchStartRef.current.entity;
        const nextScale = Math.max(0.25, Math.min(4.5, pinchStartRef.current.baseScale * ratio));
        const nextRotZ = pinchStartRef.current.baseRotZ + dAngle;
        applyLiveEntityPose(renderer, ent, { scale: nextScale, rotZ: nextRotZ });
        const cur = getEntityPose(ent) ?? { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: nextRotZ, scale: nextScale };
        activeGestureRef.current = {
          kind: 'entity',
          entity: ent,
          startX: 0,
          startY: 0,
          startPose: { ...cur, rotZ: pinchStartRef.current.baseRotZ, scale: pinchStartRef.current.baseScale },
          currentPose: { ...cur, scale: nextScale, rotZ: nextRotZ },
        };
      } else {
        overviewRef.current.zoom = Math.max(0.16, Math.min(3.5, pinchStartRef.current.baseZoom * ratio));
      }
      needsRenderRef.current = true;
      return;
    }

    const gesture = activeGestureRef.current;
    if (!gesture) return;
    const dxPx = e.clientX - gesture.startX;
    const dyPx = e.clientY - gesture.startY;
    const worldUnitsPerPx = (18 / Math.max(0.1, overviewRef.current.zoom)) / Math.max(120, rect.height);

    if (gesture.kind === 'fly-drag') {
      const basis = getCameraBasis(gesture.startTarget);
      const speed = 0.018;
      flyTargetRef.current = {
        ...gesture.startTarget,
        x: gesture.startTarget.x - basis.right.x * dxPx * speed + basis.up.x * dyPx * speed,
        y: gesture.startTarget.y - basis.right.y * dxPx * speed + basis.up.y * dyPx * speed,
        z: gesture.startTarget.z - basis.right.z * dxPx * speed + basis.up.z * dyPx * speed,
      };
      needsRenderRef.current = true;
      return;
    }

    if (gesture.kind === 'overview-pan') {
      if (overviewSubRef.current === 'side') {
        overviewRef.current.panX = gesture.startPanX - dxPx * worldUnitsPerPx;
        overviewRef.current.panZ = gesture.startPanZ - dyPx * worldUnitsPerPx;
      } else {
        overviewRef.current.panX = gesture.startPanX - dxPx * worldUnitsPerPx;
        overviewRef.current.panY = gesture.startPanY + dyPx * worldUnitsPerPx;
      }
      needsRenderRef.current = true;
      return;
    }

    const snap = boardRef.current.gizmoSnap;
    const snapPos = (v: number) => (snap ? Math.round(v * 2) / 2 : Number(v.toFixed(3)));
    const snapDeg = (v: number) => (snap ? Math.round(v / 15) * 15 : Number(v.toFixed(1)));
    const isSide = overviewSubRef.current === 'side';

    if (gesture.kind === 'entity') {
      if (isSide) {
        gesture.currentPose.x = snapPos(gesture.startPose.x + dxPx * worldUnitsPerPx);
        gesture.currentPose.z = snapPos(gesture.startPose.z + dyPx * worldUnitsPerPx);
      } else {
        gesture.currentPose.x = snapPos(gesture.startPose.x + dxPx * worldUnitsPerPx);
        gesture.currentPose.y = snapPos(gesture.startPose.y - dyPx * worldUnitsPerPx);
      }
    } else if (gesture.kind === 'gizmo') {
      const mode = gizmoModeRef.current;
      const axis = gesture.axis;
      if (mode === 'translate') {
        if (axis === 'x') gesture.currentPose.x = snapPos(gesture.startPose.x + dxPx * worldUnitsPerPx);
        else if (axis === 'y') gesture.currentPose.y = snapPos(gesture.startPose.y - dyPx * worldUnitsPerPx);
        else if (axis === 'z') gesture.currentPose.z = snapPos(gesture.startPose.z + dyPx * worldUnitsPerPx);
        else if (isSide) {
          gesture.currentPose.x = snapPos(gesture.startPose.x + dxPx * worldUnitsPerPx);
          gesture.currentPose.z = snapPos(gesture.startPose.z + dyPx * worldUnitsPerPx);
        } else {
          gesture.currentPose.x = snapPos(gesture.startPose.x + dxPx * worldUnitsPerPx);
          gesture.currentPose.y = snapPos(gesture.startPose.y - dyPx * worldUnitsPerPx);
        }
      } else if (mode === 'rotate') {
        if (axis === 'x') gesture.currentPose.rotX = snapDeg(gesture.startPose.rotX + dyPx * 0.6);
        else if (axis === 'y') gesture.currentPose.rotY = snapDeg(gesture.startPose.rotY + dxPx * 0.6);
        else gesture.currentPose.rotZ = snapDeg(gesture.startPose.rotZ - dxPx * 0.6);
      } else if (mode === 'scale') {
        const delta = (dxPx - dyPx) * 0.008;
        gesture.currentPose.scale = Number(Math.max(0.25, Math.min(4.5, gesture.startPose.scale + delta)).toFixed(3));
      }
    }

    applyLiveEntityPose(renderer, gesture.entity, gesture.currentPose);
    needsRenderRef.current = true;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    const renderer = rendererRef.current;

    if (activeGestureRef.current?.kind === 'fly-drag') {
      if (tourStep === 1) setTourStep(2);
      scheduleAutoSaveSpot();
    }

    if (pointersRef.current.size < 2) {
      if (pinchStartRef.current?.entity && activeGestureRef.current?.kind === 'entity') {
        const g = activeGestureRef.current;
        if (g.entity.kind === 'photo') {
          renderer?.resetLivePhotoScale(g.entity.id);
          updateBoard3DPhoto(g.entity.id, { scale: g.currentPose.scale, rotZ: g.currentPose.rotZ }, true, 'Resize photo');
        } else {
          renderer?.resetLiveLyricScale(g.entity.id);
          updateBoard3DLyricLine(g.entity.id, { placed3d: true, scale: g.currentPose.scale, rotZ: g.currentPose.rotZ }, 'Resize lyric');
        }
      }
      pinchStartRef.current = null;
    }

    const gesture = activeGestureRef.current;
    if (gesture && (gesture.kind === 'entity' || gesture.kind === 'gizmo')) {
      const p = gesture.currentPose;
      if (gesture.entity.kind === 'photo') {
        renderer?.resetLivePhotoScale(gesture.entity.id);
        updateBoard3DPhoto(
          gesture.entity.id,
          { x: p.x, y: p.y, z: p.z, rotX: p.rotX, rotY: p.rotY, rotZ: p.rotZ, scale: p.scale },
          true,
          gesture.kind === 'gizmo' ? 'Adjust photo' : 'Move photo'
        );
      } else {
        renderer?.resetLiveLyricScale(gesture.entity.id);
        updateBoard3DLyricLine(
          gesture.entity.id,
          { placed3d: true, x: p.x, y: p.y, z: p.z, rotX: p.rotX, rotY: p.rotY, rotZ: p.rotZ, scale: p.scale },
          gesture.kind === 'gizmo' ? 'Adjust 3D lyric' : 'Move 3D lyric'
        );
      }
    }

    activeGestureRef.current = null;
    activeGizmoAxisRef.current = null;
    needsRenderRef.current = true;
  };

  // Non-passive wheel handler on the preview stage:
  // - Plain wheel dollies closer/farther (Fly) or zooms (Overview)
  // - Alt + wheel tilts the camera sideways (roll)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (viewModeRef.current === 'fly') {
        if (e.altKey) {
          const dRoll = Math.sign(e.deltaY) * Math.min(8, Math.max(1.5, Math.abs(e.deltaY) * 0.08));
          flyTargetRef.current = {
            ...flyTargetRef.current,
            roll: Number((flyTargetRef.current.roll + dRoll).toFixed(2)),
          };
          flyOverrideActiveRef.current = true;
          needsRenderRef.current = true;
          scheduleAutoSaveSpot();
          return;
        }
        const basis = getCameraBasis(flyTargetRef.current);
        const step = -Math.sign(e.deltaY) * Math.min(2.2, Math.abs(e.deltaY) * 0.014);
        flyTargetRef.current = {
          ...flyTargetRef.current,
          x: flyTargetRef.current.x + basis.forward.x * step,
          y: flyTargetRef.current.y + basis.forward.y * step,
          z: flyTargetRef.current.z + basis.forward.z * step,
        };
        flyOverrideActiveRef.current = true;
        scheduleAutoSaveSpot();
      } else {
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        overviewRef.current.zoom = Math.max(0.16, Math.min(3.5, overviewRef.current.zoom * factor));
      }
      needsRenderRef.current = true;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [scheduleAutoSaveSpot]);

  const aspectDims = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
  const selectedPhoto: Board3DPhoto | null =
    selected?.kind === 'photo' ? board3d.photos.find((p) => p.id === selected.id) ?? null : null;
  const selectedLyric: Board2DLyricLine | null =
    selected?.kind === 'lyric' ? lyricLines.find((l) => l.lineId === selected.id) ?? null : null;

  const showSaveHint = !board3d.hintsDismissed?.saveSpot && board3d.photos.length > 0 && board3d.stops.length === 0;
  const showLyricsHint = !board3d.hintsDismissed?.lyrics && lyricLines.length > 0 && hiddenLyricCount === lyricLines.length;

  return (
    <div
      className="b3d-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer?.files?.length) void handleAddFiles(e.dataTransfer.files);
      }}
    >
      <audio ref={audioRef} preload="auto" crossOrigin="anonymous" className="hidden" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        data-testid="board-photo-input"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleAddFiles(e.target.files);
        }}
      />

      <TopBar
        boardMode
        extraMenuItems={(closeMenu) => (
          <>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                setShowAutoCam(true);
              }}
              className="b3d-menu-item"
            >
              <Sparkles className="h-4 w-4 text-[var(--m3-primary)]" />
              <span>Auto camera path</span>
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                handleFitAll();
              }}
              className="b3d-menu-item"
            >
              <Maximize2 className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <span>Fit all photos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                handleResetCamera();
              }}
              className="b3d-menu-item"
            >
              <RotateCcw className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <span>Reset camera</span>
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                spreadBoard3DDepths();
              }}
              className="b3d-menu-item"
            >
              <Move3d className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <span>Spread closer / farther</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBoard3DViewFlags({ showSafeGuides: !board3d.showSafeGuides });
                closeMenu();
              }}
              className="b3d-menu-item"
            >
              <Shield className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <span>{board3d.showSafeGuides ? 'Hide safe area guides' : 'Show safe area guides'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBoard3DViewFlags({ showGrid: !(board3d.showGrid !== false) });
                closeMenu();
              }}
              className="b3d-menu-item"
            >
              <Grid className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <span>{board3d.showGrid !== false ? 'Hide grid' : 'Show grid'}</span>
            </button>

            <div className="px-2 pt-2 pb-1">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]">
                <LayoutGrid className="h-3.5 w-3.5" /> Photo layout
              </div>
              <div className="grid grid-cols-3 gap-1">
                {LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setBoard3DLayout(l.id);
                      closeMenu();
                    }}
                    className={`m3-chip min-h-[36px] px-1 text-[11px] ${board3d.layoutStyle === l.id ? 'is-active' : ''}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-2 pt-2 pb-1">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]">
                Video shape
              </div>
              <div className="grid grid-cols-3 gap-1">
                {ASPECTS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setAspect(a);
                      closeMenu();
                    }}
                    className={`m3-chip min-h-[36px] px-1 text-[11px] ${project.aspect === a ? 'is-active' : ''}`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      />

      {/* Main pure HD camera viewport */}
      <main className="b3d-main">
        <div
          ref={stageRef}
          className="b3d-stage"
          style={{ aspectRatio: `${aspectDims.width} / ${aspectDims.height}` }}
        >
          <div
            ref={canvasHostRef}
            className="b3d-canvas-host"
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
          />

          {/* Floating top-left mode toggle: Fly | Overview (+ Top | Side, Fit all, Reset) */}
          <div className="b3d-float-tl">
            <div className="b3d-seg">
              <button
                type="button"
                onClick={() => {
                  setViewMode('fly');
                  setSelected(null);
                  needsRenderRef.current = true;
                }}
                data-testid="board3d-mode-fly"
                className={`b3d-seg-btn ${viewMode === 'fly' ? 'is-active' : ''}`}
              >
                Fly
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('overview');
                  needsRenderRef.current = true;
                }}
                data-testid="board3d-mode-overview"
                className={`b3d-seg-btn ${viewMode === 'overview' ? 'is-active' : ''}`}
              >
                Overview
              </button>
            </div>

            {viewMode === 'overview' && (
              <>
                <div className="b3d-seg">
                  <button
                    type="button"
                    onClick={() => {
                      setOverviewSubView('top');
                      needsRenderRef.current = true;
                    }}
                    className={`b3d-seg-btn ${overviewSubView === 'top' ? 'is-active' : ''}`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOverviewSubView('side');
                      needsRenderRef.current = true;
                    }}
                    className={`b3d-seg-btn ${overviewSubView === 'side' ? 'is-active' : ''}`}
                  >
                    Top
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleFitAll}
                  className="b3d-mini-btn"
                  title="Fit all photos"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Fit all</span>
                </button>
              </>
            )}
          </div>

          {/* Floating top-right lyrics quick buttons */}
          <div className="b3d-float-tr">
            {lyricLines.length === 0 ? (
              <button
                type="button"
                onClick={handleLoadLyrics}
                className="b3d-mini-btn"
                data-testid="board3d-load-lyrics"
              >
                <Type className="h-3.5 w-3.5" />
                <span>Load lyrics</span>
              </button>
            ) : (
              <>
                {hiddenLyricCount > 0 && (
                  <button
                    type="button"
                    onClick={handleShowLyricHere}
                    className="b3d-mini-btn"
                    data-testid="board3d-show-lyric-here"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Show lyric here</span>
                  </button>
                )}
                {hiddenLyricCount > 1 && (
                  <button
                    type="button"
                    onClick={showAllBoard3DLyrics}
                    className="b3d-mini-btn"
                    data-testid="board3d-show-all-lyrics"
                  >
                    <span>Show all</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Guided first-time 4-step tour */}
          {tourStep >= 0 && tourStep < TOUR_STEPS.length && (
            <div className="b3d-tour-card" role="status">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--m3-primary)]">
                    {TOUR_STEPS[tourStep].title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--m3-on-surface)]">
                    {TOUR_STEPS[tourStep].desc}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Skip guide"
                  onClick={() => {
                    setTourStep(-1);
                    setBoard3DViewFlags({ tourCompleted: true });
                  }}
                  className="b3d-tour-close"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[10px] text-[var(--m3-outline)]">
                  Step {tourStep + 1} of {TOUR_STEPS.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (tourStep + 1 >= TOUR_STEPS.length) {
                      setTourStep(-1);
                      setBoard3DViewFlags({ tourCompleted: true });
                    } else {
                      setTourStep(tourStep + 1);
                    }
                  }}
                  className="b3d-toast-btn"
                >
                  {tourStep + 1 >= TOUR_STEPS.length ? 'Done' : 'Next'}
                </button>
              </div>
            </div>
          )}

          {/* Auto camera path preview bar: Keep | Try another | Undo */}
          {autoPreview && (
            <div className="b3d-auto-bar" role="status">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoPreview(null)}
                  className="b3d-toast-btn is-primary"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Keep</span>
                </button>
                <button type="button" onClick={handleTryAnotherAuto} className="b3d-toast-btn">
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Try another</span>
                </button>
                <button type="button" onClick={handleUndoAutoPreview} className="b3d-toast-btn">
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Undo</span>
                </button>
              </div>
              {autoPreview.skipped.length > 0 && (
                <div className="mt-1 text-[11px] text-[var(--m3-on-surface-variant)]">
                  Skipped: {autoPreview.skipped.slice(0, 3).join(', ')}
                </div>
              )}
            </div>
          )}

          {/* Empty state */}
          {board3d.photos.length === 0 && (
            <div className="b3d-empty-overlay">
              <button
                type="button"
                data-testid="board3d-empty-add"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="b3d-empty-cta"
              >
                <ImagePlus className="h-7 w-7 text-[var(--m3-primary)]" />
                <span className="font-display text-sm font-bold">
                  {isImporting ? 'Opening photos...' : 'Add photos'}
                </span>
                <span className="text-xs text-[var(--m3-on-surface-variant)]">
                  Full original quality, no filters or borders
                </span>
              </button>
            </div>
          )}

          {isDragOver && (
            <div className="b3d-drop-overlay">
              <ImagePlus className="h-8 w-8 text-[var(--m3-primary)]" />
              <span className="text-sm font-bold">Drop photos here</span>
            </div>
          )}

        </div>

        {/* Reserved action dock BELOW the preview (zero overlap with video/lyrics) */}
        <div className="b3d-action-dock" role="region" aria-label="Camera controls">
          {(showSaveHint || showLyricsHint || altWheelHintVisible) && (
            <div className="b3d-hint-row">
              {showSaveHint ? (
                <div className="b3d-hint-line">
                  <span>Move the camera, then tap Save camera spot (K).</span>
                  <button type="button" onClick={() => dismissBoard3DHint('saveSpot')} aria-label="Dismiss hint">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : showLyricsHint ? (
                <div className="b3d-hint-line">
                  <span>Tap "Show lyric here" to place lines at the time marker.</span>
                  <button type="button" onClick={() => dismissBoard3DHint('lyrics')} aria-label="Dismiss hint">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="b3d-hint-line">
                  <span>Scroll to move closer/farther · Alt + scroll to tilt sideways.</span>
                  <button
                    type="button"
                    aria-label="Dismiss hint"
                    onClick={() => {
                      setAltWheelHintVisible(false);
                      try {
                        window.localStorage.setItem('valolyrix_alt_wheel_hint_dismissed', '1');
                      } catch {}
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="b3d-action-dock-row">
            <button
              type="button"
              onClick={handleSaveSpot}
              data-testid="board3d-add-stop"
              title="Save camera spot (K)"
              className="b3d-primary-save-btn"
            >
              <Camera className="h-5 w-5" />
              <span>Save camera spot</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAutoCam(true)}
              data-testid="board3d-auto-cam"
              className="b3d-action-chip"
              title="Auto camera path"
            >
              <Sparkles className="h-4 w-4" />
              <span className="hidden sm:inline">Auto path</span>
            </button>

            <button
              type="button"
              onClick={handleToggleRecord}
              aria-label={isRecording ? 'Stop recording' : 'Record camera path'}
              aria-pressed={isRecording}
              data-testid="board3d-record-btn"
              className={`b3d-rec-btn ${isRecording ? 'is-recording' : ''}`}
              title="Record camera path"
            >
              {isRecording ? <Square className="h-4 w-4 fill-current" /> : <span className="b3d-rec-dot" />}
            </button>

            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Add photos"
              data-testid="board3d-add-photos"
              className="b3d-fab-plus"
              title="Add photos"
            >
              <Plus className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              aria-label="Shortcuts"
              title="Shortcuts (?)"
              data-testid="board3d-shortcuts-btn"
              className="b3d-action-chip b3d-help-btn"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>

          <label className="b3d-autosave-toggle">
            <input
              type="checkbox"
              checked={autoSaveSpot}
              onChange={(e) => setAutoSaveSpot(e.target.checked)}
              data-testid="board3d-autosave-toggle"
            />
            <span>Auto-save spot when I stop moving</span>
          </label>
        </div>

        {/* Selection toolbar for selected photo OR selected 3D lyric line */}
        {(selectedPhoto || selectedLyric) && (
          <BoardSelectionToolbar
            selectedPhoto={selectedPhoto}
            selectedLyric={selectedLyric}
            baseLyricStyle={lyricStyle}
            gizmoMode={gizmoMode}
            gizmoSnap={board3d.gizmoSnap}
            lyricScope={lyricScope}
            onSetGizmoMode={setGizmoMode}
            onToggleSnap={() => setBoard3DGizmoOptions({ gizmoSnap: !board3d.gizmoSnap })}
            onSetLyricScope={setLyricScope}
            onUpdatePhoto={(id, patch, rec, label) => updateBoard3DPhoto(id, patch, rec, label)}
            onDuplicatePhoto={duplicateBoard3DPhoto}
            onDeletePhoto={(id) => {
              removeBoard3DPhoto(id);
              setSelected(null);
            }}
            onUpdateLyricLine={(id, patch, label) => updateBoard3DLyricLine(id, patch, label)}
            onResetLyricInFrontOfCamera={handleResetLyricInFrontOfCamera}
            onDeleteLyricLine={(id) => {
              deleteBoard3DLyricLine(id);
              setSelected(null);
            }}
            onUpdateLyricStyle={(patch, scope, lineId, rec) =>
              updateBoard3DLyricStyle(patch, scope, lineId, rec)
            }
            onClose={() => setSelected(null)}
          />
        )}
      </main>

      {/* Bottom timeline with numbered spot thumbnail chips + Lyrics drag-to-type + Audio waveform */}
      <Board3DTimeline
        duration={project.duration}
        stops={board3d.stops}
        lyrics={lyricLines}
        waveform={waveform}
        selectedStopId={selectedStopId}
        selectedLyricId={selected?.kind === 'lyric' ? selected.id : null}
        loopRange={loopRange}
        onSelectStop={setSelectedStopId}
        onUpdateStopView={handleUpdateSpotView}
        onMoveStop={(id, time) => updateBoard3DCameraStop(id, { time }, true, 'Move camera spot')}
        onChangeStopSmoothness={handleChangeSpotSmoothness}
        onDuplicateStop={duplicateBoard3DCameraStop}
        onDeleteStop={(id) => {
          removeBoard3DCameraStop(id);
          if (selectedStopId === id) setSelectedStopId(null);
          if (loopRange?.stopId === id) setLoopRange(null);
        }}
        onPreviewPart={handlePreviewPart}
        onClearLoop={() => setLoopRange(null)}
        onSelectLyric={(lineId) => setSelected({ kind: 'lyric', id: lineId })}
        onTypeLyricsRange={(start, end, text) => {
          const id = addCustomBoard3DLyricRange(start, end, text);
          if (id) setSelected({ kind: 'lyric', id });
        }}
        onSeek={handleSeek}
      />

      {/* Plain-word Auto camera path sheet */}
      <BoardAutoCameraSheet
        open={showAutoCam}
        onClose={() => setShowAutoCam(false)}
        initialConfig={board3d.lastAutoCamera}
        existingSpotCount={board3d.stops.length}
        photos={board3d.photos}
        lyricCount={lyricLines.length}
        hasBeats={beats.length >= 2}
        onGenerate={handleGenerateAutoCamera}
      />

      {/* Shortcuts dialog (?) */}
      {showShortcuts && (
        <div
          className="b3d-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Shortcuts"
          onClick={() => setShowShortcuts(false)}
        >
          <div className="b3d-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="b3d-sheet-head">
              <h2 className="font-display text-base font-bold">Shortcuts</h2>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setShowShortcuts(false)}
                className="b3d-icon-btn"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="b3d-sheet-body">
              <div className="b3d-shortcuts-grid">
                {[
                  ['Space', 'Play or pause'],
                  ['K', 'Save camera spot'],
                  ['Delete', 'Remove selected photo or lyric'],
                  ['Ctrl + Z', 'Undo'],
                  ['Ctrl + Shift + Z', 'Redo'],
                  ['← / →', 'Move time marker 0.1s'],
                  ['Shift + ← / →', 'Move time marker 1s'],
                  ['Home', 'Jump to start'],
                  ['F', 'Fit all photos (Overview)'],
                  ['W A S D', 'Move camera'],
                  ['Q / E', 'Tilt sideways'],
                  ['Wheel', 'Closer / farther (preview) or move marker (timeline)'],
                  ['Alt + Wheel', 'Tilt sideways over preview'],
                  ['Ctrl + Wheel', 'Zoom timeline'],
                  ['?', 'Open this list'],
                ].map(([keys, desc]) => (
                  <div key={keys} className="b3d-shortcut-row">
                    <kbd className="b3d-kbd">{keys}</kbd>
                    <span className="text-xs text-[var(--m3-on-surface-variant)]">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
