import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus } from 'lucide-react';
import { TopBar } from '../editor/TopBar';
import { ExportModal } from '../editor/ExportModal';
import { BoardControls } from './BoardControls';
import { BoardTimeline } from './BoardTimeline';
import { sanitizeLyricText } from '../../engine/lyricText';
import { ImportModal } from '../import/ImportModal';
import { useProjectStore } from '../../store/useProjectStore';
import { loadAssetBlob } from '../../engine/storage';
import { playbackClock } from '../../engine/playbackClock';
import { ASPECT_DIMENSIONS, type BoardCameraKeyframe, type BoardScene } from '../../types/project';
import {
  cameraViewForViewport,
  clampCameraZoom,
  computeWordWorldPosition,
  interpolateBoardCamera,
  isPointInBoardCamera,
  readCameraZoom,
} from '../../engine/boardCamera';

type EditMode = 'board' | 'camera';
type Point = { x: number; y: number };
type GesturePreview = {
  sceneId?: string;
  scenePatch?: Partial<BoardScene>;
  sceneStyle?: { dx: number; dy: number; width?: number; height?: number; rotation: number };
  wordId?: string;
  wordPatch?: { x: number; y: number };
  cameraPatch?: Partial<BoardCameraKeyframe>;
  view?: { pan: Point; zoom: number; rotation: number };
};
type DragState =
  | { kind: 'scene'; id: string; start: Point; origin: Point }
  | { kind: 'word'; id: string; sceneId: string; start: Point; origin: Point }
  | { kind: 'camera'; start: Point; origin: Point }
  | { kind: 'pan'; start: Point; origin: Point; placement: Point }
  | { kind: 'scale'; id: string; start: Point; originScale: number }
  | { kind: 'rotate'; id: string; start: Point; originRotation: number }
  | { kind: 'pinch'; target: 'view' | 'camera'; distance: number; angle: number; zoom: number; rotation: number; pan: Point };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const angleBetween = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const distanceBetween = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

export function BoardWorkspace() {
  const project = useProjectStore((s) => s.project);
  const addBoardPhotos = useProjectStore((s) => s.addBoardPhotos);
  const removeBoardScene = useProjectStore((s) => s.removeBoardScene);
  const setToast = useProjectStore((s) => s.setToast);
  const updateBoardScene = useProjectStore((s) => s.updateBoardScene);
  const updateBoardWordState = useProjectStore((s) => s.updateBoardWordState);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateBoardCamera = useProjectStore((s) => s.updateBoardCamera);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);

  const [editMode, setEditMode] = useState<EditMode>('board');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);
  const [viewZoom, setViewZoom] = useState(0.16);
  const [viewRotation, setViewRotation] = useState(0);
  const [viewPan, setViewPan] = useState<Point>({ x: 0, y: 0 });
  const [viewport, setViewport] = useState({ width: 900, height: 600 });
  const [displayTime, setDisplayTime] = useState(playbackClock.getTime());
  const [assets, setAssets] = useState<Record<string, string>>({});
  const assetsRef = useRef<Record<string, string>>({});
  const [pendingPlacement, setPendingPlacement] = useState<Point | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const cameraFrameRef = useRef<HTMLDivElement>(null);
  const gesturePreviewRef = useRef<GesturePreview | null>(null);
  const gestureRafRef = useRef<number | null>(null);
  const pointersRef = useRef<globalThis.Map<number, Point>>(new globalThis.Map());
  const dragRef = useRef<DragState | null>(null);
  const spaceRef = useRef(false);
  const lastTimeEmitRef = useRef(0);

  const board = project.board;
  const boardTextClips = useMemo(
    () =>
      project.tracks
        .filter((track) => track.type === 'text')
        .flatMap((track) => track.clips)
        .sort((a, b) => a.start - b.start),
    [project.tracks]
  );
  const selectedScene = board.scenes.find((scene) => scene.id === selectedId) ?? null;
  const camera = useMemo(() => interpolateBoardCamera(board.cameraKeyframes, displayTime), [board.cameraKeyframes, displayTime]);
  const cameraZoom = readCameraZoom(camera);
  const aspect = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
  const frameWidth = aspect.width / cameraZoom;
  const frameHeight = aspect.height / cameraZoom;
  const boardWidth = Math.max(8000, board.width * 5);
  const boardHeight = Math.max(5000, board.height * 4);

  const assetSignature = board.scenes
    .map((scene) => `${scene.id}:${scene.assetKey || ''}:${scene.thumbnailKey || ''}:${Boolean(scene.photoUrl)}`)
    .join('|');

  const viewAngle = (viewRotation * Math.PI) / 180;
  const panWorldX = -viewPan.x / viewZoom;
  const panWorldY = -viewPan.y / viewZoom;
  const viewCenter = {
    x: panWorldX * Math.cos(viewAngle) + panWorldY * Math.sin(viewAngle),
    y: -panWorldX * Math.sin(viewAngle) + panWorldY * Math.cos(viewAngle),
  };

  // Frustum cull off-screen scenes for fast mobile rendering
  const visibleScenes = board.scenes.filter(
    (scene) =>
      Math.abs(scene.x - viewCenter.x) < viewport.width / viewZoom / 2 + scene.width * scene.scale * 1.4 &&
      Math.abs(scene.y - viewCenter.y) < viewport.height / viewZoom / 2 + scene.height * scene.scale * 1.4
  );

  // Detect any active lyric words positioned outside the current camera frame
  const outOfFrameWords = useMemo(() => {
    const warnings: string[] = [];
    for (const clip of boardTextClips) {
      const state = board.wordStates[clip.id];
      if (!state?.enabled || !state.sceneId) continue;
      if (displayTime < clip.start || displayTime >= clip.start + clip.duration) continue;
      const scene = board.scenes.find((s) => s.id === state.sceneId);
      if (!scene) continue;
      const pt = computeWordWorldPosition(scene, state.x, state.y);
      if (!isPointInBoardCamera(pt, camera, aspect, 0.02)) {
        warnings.push(sanitizeLyricText(clip.text || clip.name));
      }
    }
    return warnings;
  }, [boardTextClips, board.wordStates, board.scenes, displayTime, camera, aspect]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewport({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Hydrate missing board blobs only when not already attached to the scene
  useEffect(() => {
    let active = true;
    const activeKeys = new Set(
      board.scenes.flatMap((scene) => [scene.assetKey, scene.thumbnailKey].filter((k): k is string => Boolean(k)))
    );
    for (const [key, url] of Object.entries(assetsRef.current)) {
      if (!activeKeys.has(key)) {
        URL.revokeObjectURL(url);
        delete assetsRef.current[key];
      }
    }
    const resolve = async () => {
      const jobs = board.scenes.flatMap((scene) => {
        const keys: string[] = [];
        if (scene.assetKey && !scene.photoUrl && !assetsRef.current[scene.assetKey]) keys.push(scene.assetKey);
        if (scene.thumbnailKey && !scene.thumbUrl && !assetsRef.current[scene.thumbnailKey]) keys.push(scene.thumbnailKey);
        return keys.map(async (key) => {
          const blob = await loadAssetBlob(key);
          if (!blob) return null;
          return [key, URL.createObjectURL(blob)] as const;
        });
      });
      const entries = await Promise.all(jobs);
      if (!active) {
        entries.forEach((entry) => {
          if (entry) URL.revokeObjectURL(entry[1]);
        });
        return;
      }
      let changed = false;
      for (const entry of entries) {
        if (entry) {
          assetsRef.current[entry[0]] = entry[1];
          changed = true;
        }
      }
      if (changed) setAssets({ ...assetsRef.current });
    };
    void resolve();
    return () => {
      active = false;
    };
  }, [assetSignature]);

  // Attach master audio element so Board timeline playback plays the song
  useEffect(() => {
    const audio = audioRef.current;
    const sourceOffset = Math.max(0, project.song?.trimStart || 0);
    playbackClock.attachAudio(audio, sourceOffset, project.song?.trimEnd ?? null);
    return () => playbackClock.attachAudio(null);
  }, [project.song?.audioSrc, project.song?.trimStart, project.song?.trimEnd]);

  // Throttled playbackClock subscription (replaces setInterval spam)
  useEffect(() => {
    return playbackClock.subscribe((time, state) => {
      const now = performance.now();
      if (state.seeking || !state.playing || now - lastTimeEmitRef.current > 65) {
        lastTimeEmitRef.current = now;
        setDisplayTime(time);
      }
    });
  }, []);

  // Desktop zoom control events from BoardControls
  useEffect(() => {
    const onZoomEvent = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      const factor = detail > 0 ? 1.18 : 0.85;
      if (editMode === 'camera') {
        updateBoardCamera(playbackClock.getTime(), { zoom: clampCameraZoom(cameraZoom * factor) }, true);
      } else {
        setViewZoom((v) => clamp(v * factor, 0.045, 0.75));
      }
    };
    window.addEventListener('valolyrix-board-zoom', onZoomEvent);
    return () => window.removeEventListener('valolyrix-board-zoom', onZoomEvent);
  }, [editMode, cameraZoom, updateBoardCamera]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        spaceRef.current = true;
        setSpaceDown(true);
      }
      if (event.key === 'Escape') {
        setSelectedId(null);
        setSelectedWordId(null);
        dragRef.current = null;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [redo, undo]);

  const worldPoint = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const dx = (clientX - rect.left - rect.width / 2 - viewPan.x) / viewZoom;
      const dy = (clientY - rect.top - rect.height / 2 - viewPan.y) / viewZoom;
      const angle = (viewRotation * Math.PI) / 180;
      return {
        x: dx * Math.cos(angle) + dy * Math.sin(angle),
        y: -dx * Math.sin(angle) + dy * Math.cos(angle),
      };
    },
    [viewPan, viewZoom, viewRotation]
  );

  const cameraPatch = useCallback(
    (patch: Partial<BoardCameraKeyframe>, history = false) => {
      updateBoardCamera(playbackClock.getTime(), patch, history);
    },
    [updateBoardCamera]
  );

  const frameScene = (scene: BoardScene) => {
    const fit = Math.min(
      aspect.width / Math.max(1, scene.width * scene.scale),
      aspect.height / Math.max(1, scene.height * scene.scale)
    );
    const z = clampCameraZoom(fit * 0.72);
    cameraPatch({ x: scene.x, y: scene.y, scale: z, zoom: z, rotation: scene.rotation }, true);
    setSelectedId(scene.id);
  };

  const onAddPhotos = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    // Pass explicit placement only if user tapped a specific spot; otherwise auto-spread along spacious S-curve path
    await addBoardPhotos(list, pendingPlacement ?? undefined);
    const scenes = useProjectStore.getState().project.board.scenes;
    if (scenes.length) {
      const newest = scenes[scenes.length - 1];
      setSelectedId(newest.id);
      if (scenes.length === 1) {
        const fitted = cameraViewForViewport(
          interpolateBoardCamera(useProjectStore.getState().project.board.cameraKeyframes, 0),
          viewport,
          aspect
        );
        setViewZoom(fitted.zoom);
        setViewPan(fitted.pan);
      }
    }
    setPendingPlacement(null);
  };

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    // Never capture pointer events originating on buttons/inputs so their click handlers fire reliably
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea, label, [data-no-canvas-drag]')) {
      return;
    }
    const point = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (pointersRef.current.size === 2) {
      if (dragRef.current && dragRef.current.kind !== 'pinch') commitGesture();
      const [a, b] = Array.from(pointersRef.current.values());
      if (editMode === 'camera') beginGesture();
      dragRef.current = {
        kind: 'pinch',
        target: editMode === 'camera' ? 'camera' : 'view',
        distance: distanceBetween(a, b),
        angle: angleBetween(a, b),
        zoom: editMode === 'camera' ? cameraZoom : viewZoom,
        rotation: editMode === 'camera' ? camera.rotation : viewRotation,
        pan: viewPan,
      };
      return;
    }

    const wordTarget = (event.target as HTMLElement).closest('[data-word-id]') as HTMLElement | null;
    const wordId = wordTarget?.dataset.wordId;
    const wordState = wordId ? board.wordStates[wordId] : null;
    const wordScene = wordState?.sceneId ? board.scenes.find((item) => item.id === wordState.sceneId) : null;
    if (wordId && wordState && wordScene && editMode === 'board' && !spaceRef.current) {
      beginGesture();
      setSelectedId(wordScene.id);
      setSelectedWordId(wordId);
      dragRef.current = {
        kind: 'word',
        id: wordId,
        sceneId: wordScene.id,
        start: point,
        origin: { x: wordState.x, y: wordState.y },
      };
      return;
    }

    const target = (event.target as HTMLElement).closest('[data-scene-id]') as HTMLElement | null;
    const sceneId = target?.dataset.sceneId;
    const scene = sceneId ? board.scenes.find((item) => item.id === sceneId) : null;
    if (scene && editMode === 'board' && !spaceRef.current) {
      beginGesture();
      setSelectedId(scene.id);
      setSelectedWordId(null);
      const handle = (event.target as HTMLElement).closest('[data-board-handle]') as HTMLElement | null;
      if (handle?.dataset.boardHandle === 'scale') {
        dragRef.current = { kind: 'scale', id: scene.id, start: point, originScale: scene.scale };
      } else if (handle?.dataset.boardHandle === 'rotate') {
        dragRef.current = { kind: 'rotate', id: scene.id, start: point, originRotation: scene.rotation };
      } else {
        dragRef.current = { kind: 'scene', id: scene.id, start: point, origin: { x: scene.x, y: scene.y } };
      }
    } else if (editMode === 'camera' && !spaceRef.current) {
      beginGesture();
      dragRef.current = { kind: 'camera', start: point, origin: { x: camera.x, y: camera.y } };
    } else {
      dragRef.current = {
        kind: 'pan',
        start: point,
        origin: viewPan,
        placement: worldPoint(event.clientX, event.clientY),
      };
    }
  };

  const scheduleGesturePaint = () => {
    if (gestureRafRef.current !== null) return;
    gestureRafRef.current = requestAnimationFrame(() => {
      gestureRafRef.current = null;
      const pending = gesturePreviewRef.current;
      if (!pending) return;
      if (pending.wordId && pending.wordPatch) {
        const element = viewportRef.current?.querySelector<HTMLElement>(`[data-word-id="${pending.wordId}"]`);
        if (element) {
          element.style.left = `${pending.wordPatch.x}%`;
          element.style.top = `${pending.wordPatch.y}%`;
        }
      }
      if (pending.sceneId && pending.sceneStyle) {
        const element = viewportRef.current?.querySelector<HTMLElement>(`[data-scene-id="${pending.sceneId}"]`);
        if (element) {
          element.style.transform = `translate3d(${pending.sceneStyle.dx}px,${pending.sceneStyle.dy}px,0) rotate(${pending.sceneStyle.rotation}deg)`;
          if (pending.sceneStyle.width) element.style.width = `${pending.sceneStyle.width}px`;
          if (pending.sceneStyle.height) element.style.height = `${pending.sceneStyle.height}px`;
        }
      }
      if (pending.view && worldRef.current) {
        const { pan, zoom, rotation } = pending.view;
        worldRef.current.style.transform = `translate(-50%,-50%) translate3d(${pan.x}px,${pan.y}px,0) scale(${zoom}) rotate(${rotation}deg)`;
      }
      if (pending.cameraPatch && cameraFrameRef.current) {
        const nextCamera = { ...camera, ...pending.cameraPatch };
        const z = readCameraZoom(nextCamera);
        const w = aspect.width / z;
        const h = aspect.height / z;
        cameraFrameRef.current.style.left = `${boardWidth / 2 + nextCamera.x - w / 2}px`;
        cameraFrameRef.current.style.top = `${boardHeight / 2 + nextCamera.y - h / 2}px`;
        cameraFrameRef.current.style.width = `${w}px`;
        cameraFrameRef.current.style.height = `${h}px`;
        cameraFrameRef.current.style.transform = `rotate(${nextCamera.rotation}deg)`;
      }
    });
  };

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const point = { x: event.clientX, y: event.clientY };
    if (pointersRef.current.has(event.pointerId)) pointersRef.current.set(event.pointerId, point);
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pinch' && pointersRef.current.size >= 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      const ratio = distanceBetween(a, b) / Math.max(1, drag.distance);
      if (drag.target === 'camera') {
        const nextZoom = clampCameraZoom(drag.zoom * ratio);
        gesturePreviewRef.current = { cameraPatch: { scale: nextZoom, zoom: nextZoom } };
      } else {
        const nextZoom = clamp(drag.zoom * ratio, 0.045, 0.75);
        gesturePreviewRef.current = { view: { pan: drag.pan, zoom: nextZoom, rotation: drag.rotation } };
      }
      scheduleGesturePaint();
      return;
    }

    if (!('start' in drag)) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    const angle = (viewRotation * Math.PI) / 180;
    const worldDx = (dx * Math.cos(angle) + dy * Math.sin(angle)) / Math.max(0.045, viewZoom);
    const worldDy = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / Math.max(0.045, viewZoom);

    if (drag.kind === 'word') {
      const scene = board.scenes.find((item) => item.id === drag.sceneId);
      if (!scene) return;
      gesturePreviewRef.current = {
        wordId: drag.id,
        wordPatch: {
          x: drag.origin.x + (worldDx / Math.max(1, scene.width * scene.scale)) * 100,
          y: drag.origin.y + (worldDy / Math.max(1, scene.height * scene.scale)) * 100,
        },
      };
    } else if (drag.kind === 'scene') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      gesturePreviewRef.current = {
        sceneId: drag.id,
        scenePatch: { x: drag.origin.x + worldDx, y: drag.origin.y + worldDy },
        sceneStyle: { dx: worldDx, dy: worldDy, rotation: scene.rotation },
      };
    } else if (drag.kind === 'scale') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      const scale = clamp(drag.originScale + (dx + dy) / 520, 0.25, 3.5);
      gesturePreviewRef.current = {
        sceneId: drag.id,
        scenePatch: { scale },
        sceneStyle: { dx: 0, dy: 0, width: scene.width * scale, height: scene.height * scale, rotation: scene.rotation },
      };
    } else if (drag.kind === 'rotate') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      const rotation = drag.originRotation + dx * 0.6;
      gesturePreviewRef.current = {
        sceneId: drag.id,
        scenePatch: { rotation },
        sceneStyle: { dx: 0, dy: 0, rotation },
      };
    } else if (drag.kind === 'camera') {
      gesturePreviewRef.current = { cameraPatch: { x: drag.origin.x + worldDx, y: drag.origin.y + worldDy } };
    } else if (drag.kind === 'pan') {
      gesturePreviewRef.current = { view: { pan: { x: drag.origin.x + dx, y: drag.origin.y + dy }, zoom: viewZoom, rotation: viewRotation } };
    }
    scheduleGesturePaint();
  };

  const finishGesture = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragRef.current;
    const pending = gesturePreviewRef.current;
    if (!cancelled && pending) {
      if (pending.sceneId && pending.scenePatch) updateBoardScene(pending.sceneId, pending.scenePatch, false);
      if (pending.wordId && pending.wordPatch) updateBoardWordState(pending.wordId, pending.wordPatch, false);
      if (pending.cameraPatch) updateBoardCamera(playbackClock.getTime(), pending.cameraPatch, false);
      if (pending.view) {
        setViewPan(pending.view.pan);
        setViewZoom(pending.view.zoom);
        setViewRotation(pending.view.rotation);
      }
      if (pending.sceneId || pending.wordId || pending.cameraPatch || (drag?.kind === 'pinch' && drag.target === 'camera')) {
        commitGesture();
      }
    }
    if (cancelled) setViewPan((current) => ({ ...current }));
    if (drag?.kind === 'pan' && !cancelled) {
      const moved = Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y);
      if (moved < 6) {
        setSelectedWordId(null);
        setPendingPlacement(null);
      }
    }
    if (gestureRafRef.current !== null) cancelAnimationFrame(gestureRafRef.current);
    gestureRafRef.current = null;
    gesturePreviewRef.current = null;
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) dragRef.current = null;
  };

  const openFilePicker = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  return (
    <div className="board-workspace relative flex h-[100dvh] w-full flex-col bg-[var(--m3-surface-dim)] text-[var(--m3-on-surface)]">
      <TopBar boardMode />
      <audio ref={audioRef} src={project.song?.audioSrc} preload="auto" crossOrigin="anonymous" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        data-testid="board-photo-input"
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) void onAddPhotos(event.target.files);
          event.currentTarget.value = '';
        }}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main
          className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const files = Array.from(e.dataTransfer.files || []);
            if (files.length) void onAddPhotos(files);
          }}
        >
          <div
            ref={viewportRef}
            className={`board-viewport relative min-h-0 flex-1 touch-none overflow-hidden ${spaceDown ? 'cursor-grab' : ''} ${
              dragOver ? 'ring-2 ring-inset ring-[var(--m3-primary)]' : ''
            }`}
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={(e) => finishGesture(e, false)}
            onPointerCancel={(e) => finishGesture(e, true)}
            onWheel={(event) => {
              event.preventDefault();
              const factor = event.deltaY < 0 ? 1.1 : 0.9;
              if (editMode === 'camera') {
                const z = clampCameraZoom(cameraZoom * factor);
                cameraPatch({ scale: z, zoom: z }, true);
              } else {
                setViewZoom((value) => clamp(value * factor, 0.045, 0.75));
              }
            }}
            onDoubleClick={() => {
              setViewZoom(0.16);
              setViewRotation(0);
              setViewPan({ x: 0, y: 0 });
            }}
          >
            <div
              ref={worldRef}
              className="pointer-events-none absolute left-1/2 top-1/2"
              style={{
                width: boardWidth,
                height: boardHeight,
                transform: `translate(-50%,-50%) translate3d(${viewPan.x}px,${viewPan.y}px,0) scale(${viewZoom}) rotate(${viewRotation}deg)`,
                transformOrigin: 'center',
                willChange: 'transform',
              }}
            >
              {visibleScenes.map((scene) => {
                const photo = scene.photoUrl || assets[scene.assetKey || ''];
                const width = scene.width * scene.scale;
                const height = scene.height * scene.scale;
                const sceneWords = boardTextClips.filter(
                  (word) => board.wordStates[word.id]?.enabled && board.wordStates[word.id]?.sceneId === scene.id
                );
                const behindWords = sceneWords.filter((w) => board.wordStates[w.id]?.layerMode === 'behind');
                const frontWords = sceneWords.filter((w) => board.wordStates[w.id]?.layerMode !== 'behind');

                const renderWordEl = (word: typeof boardTextClips[number]) => {
                  const state = board.wordStates[word.id];
                  const text = sanitizeLyricText(word.text || word.name);
                  const style = state.style || word.style;
                  const isWordSelected = selectedWordId === word.id;
                  const scaleFactor = state.scale ?? 1;
                  const rotDeg = state.rotation ?? 0;
                  return (
                    <span
                      key={word.id}
                      data-word-id={word.id}
                      className={`pointer-events-auto absolute cursor-move whitespace-nowrap text-center select-none ${
                        isWordSelected ? 'outline outline-2 outline-offset-4 outline-[var(--m3-primary)] rounded-md' : ''
                      }`}
                      style={{
                        left: `${state.x}%`,
                        top: `${state.y}%`,
                        transform: `translate(-50%, -50%) scale(${scaleFactor}) rotate(${rotDeg}deg)`,
                        color: style?.color || '#fff',
                        fontFamily: `"${style?.font || 'Plus Jakarta Sans'}", "Noto Sans", "Noto Sans Devanagari", system-ui, sans-serif`,
                        fontSize: Math.max(16, Number(style?.size || 42) * 1.45),
                        fontWeight: Number(style?.weight || 800),
                        textShadow: '0 2px 10px rgba(0,0,0,0.72)',
                      }}
                    >
                      {text}
                    </span>
                  );
                };

                return (
                  <div
                    key={scene.id}
                    data-scene-id={scene.id}
                    className={`pointer-events-auto absolute select-none ${selectedId === scene.id ? 'z-20' : 'z-10'}`}
                    style={{
                      left: boardWidth / 2 + scene.x - width / 2,
                      top: boardHeight / 2 + scene.y - height / 2,
                      width,
                      height,
                      transform: `rotate(${scene.rotation}deg)`,
                      willChange: 'transform',
                    }}
                  >
                    {photo ? (
                      <img
                        loading="lazy"
                        src={photo}
                        alt={scene.name}
                        draggable={false}
                        onError={() => setToast('Could not load this photo. Try replacing it with a JPG or PNG.')}
                        className="pointer-events-none h-full w-full object-cover rounded-[8px]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center rounded-[8px] bg-[var(--m3-surface-container-high)] text-2xl font-bold text-[var(--m3-outline)]">
                        {scene.name}
                      </div>
                    )}

                    {behindWords.map(renderWordEl)}

                    {scene.cutoutUrl && (
                      <img
                        src={scene.cutoutUrl}
                        alt=""
                        draggable={false}
                        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      />
                    )}

                    {frontWords.map(renderWordEl)}

                    {selectedId === scene.id && (
                      <div className="pointer-events-none absolute -inset-2 rounded-[12px] border-[3px] border-[var(--m3-primary)]">
                        <span
                          data-board-handle="rotate"
                          title="Rotate photo"
                          className="pointer-events-auto absolute left-1/2 -top-10 h-7 w-7 -translate-x-1/2 rounded-full border-2 border-[var(--m3-on-primary)] bg-[var(--m3-primary)] cursor-grab"
                        />
                        <span
                          data-board-handle="scale"
                          title="Resize photo"
                          className="pointer-events-auto absolute -bottom-3 -right-3 h-7 w-7 rounded-[8px] border-2 border-[var(--m3-on-primary)] bg-[var(--m3-primary)] cursor-nwse-resize"
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              <div
                ref={cameraFrameRef}
                data-testid="board-camera-frame"
                className="pointer-events-none absolute z-30 rounded-[12px] border-[4px] border-[var(--m3-primary)]"
                style={{
                  left: boardWidth / 2 + camera.x - frameWidth / 2,
                  top: boardHeight / 2 + camera.y - frameHeight / 2,
                  width: frameWidth,
                  height: frameHeight,
                  transform: `rotate(${camera.rotation}deg)`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.24)',
                }}
              >
                <span className="absolute -top-9 left-0 rounded-full bg-[var(--m3-primary)] px-3 py-1 font-display text-xs font-bold tracking-wide text-[var(--m3-on-primary)]">
                  CAMERA · {Math.round(cameraZoom * 100)}%
                </span>
              </div>
            </div>

            {/* Out-of-frame warning indicator */}
            {outOfFrameWords.length > 0 && (
              <div
                data-testid="board-out-of-frame-warning"
                className="pointer-events-none fixed left-1/2 top-[70px] z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[var(--m3-tertiary-container)] px-3.5 py-1.5 text-xs font-semibold text-[var(--m3-on-tertiary-container)]"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Outside camera: {outOfFrameWords.slice(0, 2).join(', ')}</span>
              </div>
            )}

          </div>

          {/* Empty-state button sits outside viewportRef so pointer capture can never swallow clicks */}
          {board.scenes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
              <button
                type="button"
                data-testid="board-add-first-photo"
                onClick={openFilePicker}
                className="pointer-events-auto m3-card m3-card-elevated m3-card-interactive flex flex-col items-center justify-center gap-3 px-8 py-7 text-center"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                  <ImagePlus className="h-7 w-7" />
                </span>
                <span className="font-display text-base font-bold">Add your first photo</span>
                <span className="text-xs text-[var(--m3-on-surface-variant)]">
                  Tap to choose or drop images here. Multiple photos spread automatically.
                </span>
              </button>
            </div>
          )}

          {/* Drag-and-drop indicator */}
          {dragOver && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/45">
              <div className="rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)]">
                Drop images to add to board
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Interactive Board Timeline docked directly above the Photos / Words / Camera bar */}
      <BoardTimeline
        project={project}
        camera={camera}
        editMode={editMode}
        onSetMode={setEditMode}
        onSetCamera={cameraPatch}
        onAddPhoto={openFilePicker}
        onOpenImport={() => setShowImportModal(true)}
        onToast={setToast}
      />

      <BoardControls
        project={project}
        assets={assets}
        selectedScene={selectedScene}
        selectedId={selectedId}
        selectedWordId={selectedWordId}
        onSelectWord={setSelectedWordId}
        editMode={editMode}
        camera={camera}
        onSetMode={setEditMode}
        onSetCamera={cameraPatch}
        onFramePhoto={frameScene}
        onAddPhoto={openFilePicker}
        onRemovePhoto={(sceneId) => {
          removeBoardScene(sceneId);
          if (selectedId === sceneId) setSelectedId(null);
        }}
      />

      <ImportModal />
      <ExportModal />
    </div>
  );
}
