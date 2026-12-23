import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, Check, ChevronDown, ChevronUp, ImagePlus, Map as MapIcon,
  Move, RotateCcw, RotateCw, Undo2, Redo2, ZoomIn, ZoomOut,
} from 'lucide-react';
import { TopBar } from '../editor/TopBar';
import { ExportModal } from '../editor/ExportModal';
import { BoardTimeline } from './BoardTimeline';
import { BoardControls } from './BoardControls';
import { sanitizeLyricText } from '../../engine/lyricText';
import { ImportModal } from '../import/ImportModal';
import { useProjectStore } from '../../store/useProjectStore';
import { loadAssetBlob } from '../../engine/storage';
import { playbackClock } from '../../engine/playbackClock';
import { ASPECT_DIMENSIONS, type BoardCameraKeyframe, type BoardScene, type TransitionType } from '../../types/project';
import { cameraViewForViewport, clampCameraZoom, interpolateBoardCamera } from '../../engine/boardCamera';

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
const angleBetween = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
const distanceBetween = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

const cameraAt = interpolateBoardCamera;

export function BoardWorkspace() {
  const project = useProjectStore((s) => s.project);
  const returnToModePicker = useProjectStore((s) => s.returnToModePicker);
  const addBoardPhotos = useProjectStore((s) => s.addBoardPhotos);
  const removeBoardScene = useProjectStore((s) => s.removeBoardScene);
  const setToast = useProjectStore((s) => s.setToast);
  const updateBoardScene = useProjectStore((s) => s.updateBoardScene);
  const updateBoardWordState = useProjectStore((s) => s.updateBoardWordState);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateBoardCamera = useProjectStore((s) => s.updateBoardCamera);
  const bakeBoard = useProjectStore((s) => s.bakeBoard);
  const setBoardView = useProjectStore((s) => s.setBoardView);
  const updateBakedScene = useProjectStore((s) => s.updateBakedScene);
  const updateBakedWord = useProjectStore((s) => s.updateBakedWord);
  const updateBakedAudio = useProjectStore((s) => s.updateBakedAudio);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);

  const [editMode, setEditMode] = useState<EditMode>('board');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewZoom, setViewZoom] = useState(0.16);
  const [viewRotation, setViewRotation] = useState(0);
  const [viewPan, setViewPan] = useState<Point>({ x: 0, y: 0 });
  const boardViewRef = useRef({ pan: { x: 0, y: 0 }, zoom: 0.16, rotation: 0 });
  const previousEditModeRef = useRef<EditMode>('board');
  const [viewport, setViewport] = useState({ width: 900, height: 600 });
  const [sceneStripOpen, setSceneStripOpen] = useState(true);
  const [miniMapOpen, setMiniMapOpen] = useState(true);
  const [displayTime, setDisplayTime] = useState(0);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const assetsRef = useRef<Record<string, string>>({});
  const [pendingPlacement, setPendingPlacement] = useState<Point | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const cameraFrameRef = useRef<HTMLDivElement>(null);
  const gesturePreviewRef = useRef<GesturePreview | null>(null);
  const gestureRafRef = useRef<number | null>(null);
  const pointersRef = useRef<globalThis.Map<number, Point>>(new globalThis.Map());
  const dragRef = useRef<DragState | null>(null);
  const spaceRef = useRef(false);
  const projectRef = useRef(project);
  projectRef.current = project;

  const board = project.board;
  const boardTextClips = useMemo(() => project.tracks.filter((track) => track.type === 'text').flatMap((track) => track.clips).sort((a, b) => a.start - b.start), [project.tracks]);
  const reviewMode = project.boardView === 'review' && project.bakedBoard !== null;
  const isBakeStale = Boolean(project.bakedBoard && project.bakedBoard.sourceFingerprint !== JSON.stringify({ scenes: board.scenes, cameraKeyframes: board.cameraKeyframes, wordStates: board.wordStates }));
  const selectedScene = board.scenes.find((scene) => scene.id === selectedId) ?? null;
  const camera = useMemo(() => cameraAt(board.cameraKeyframes, displayTime), [board.cameraKeyframes, displayTime]);
  const aspect = ASPECT_DIMENSIONS[project.aspect];
  const frameWidth = aspect.width / Math.max(0.2, camera.scale);
  const frameHeight = aspect.height / Math.max(0.2, camera.scale);
  const boardWidth = Math.max(4000, board.width * 3);
  const boardHeight = Math.max(3000, board.height * 3);
  const assetSignature = board.scenes.map((scene) => `${scene.id}:${scene.assetKey || ''}:${scene.thumbnailKey || ''}`).join('|');
  const viewAngle = viewRotation * Math.PI / 180;
  const panWorldX = -viewPan.x / viewZoom;
  const panWorldY = -viewPan.y / viewZoom;
  const viewCenter = { x: panWorldX * Math.cos(viewAngle) + panWorldY * Math.sin(viewAngle), y: -panWorldX * Math.sin(viewAngle) + panWorldY * Math.cos(viewAngle) };
  const visibleScenes = board.scenes.filter((scene) =>
    Math.abs(scene.x - viewCenter.x) < viewport.width / viewZoom / 2 + scene.width * 1.5 &&
    Math.abs(scene.y - viewCenter.y) < viewport.height / viewZoom / 2 + scene.height * 1.5
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewport({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    const activeKeys = new Set(board.scenes.flatMap((scene) => [scene.assetKey, scene.thumbnailKey].filter((key): key is string => Boolean(key))));
    for (const [key, url] of Object.entries(assetsRef.current)) {
      if (!activeKeys.has(key)) {
        URL.revokeObjectURL(url);
        delete assetsRef.current[key];
      }
    }
    const resolve = async () => {
      const jobs = board.scenes.flatMap((scene) => [scene.assetKey, scene.thumbnailKey]
        .filter((key): key is string => Boolean(key))
        .map(async (key) => {
          if (assetsRef.current[key]) return null;
          const blob = await loadAssetBlob(key);
          if (!blob) throw new Error('A saved photo asset could not be found. Your project is still safe.');
          const url = URL.createObjectURL(blob);
          try {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (!image.naturalWidth || !image.naturalHeight) throw new Error('The saved photo has no image dimensions.');
            return [key, url] as const;
          } catch {
            URL.revokeObjectURL(url);
            throw new Error('Could not decode a saved photo. Try replacing it with a JPG or PNG.');
          }
        }));
      const entries = await Promise.all(jobs);
      if (!active) {
        entries.forEach((entry) => { if (entry) URL.revokeObjectURL(entry[1]); });
        return;
      }
      for (const entry of entries) if (entry) assetsRef.current[entry[0]] = entry[1];
      setAssets({ ...assetsRef.current });
    };
    void resolve().catch((error) => {
      if (active) useProjectStore.setState({ toastMessage: error instanceof Error ? error.message : 'Could not load a saved photo.' });
    });
    return () => { active = false; };
  }, [assetSignature]);



  useEffect(() => {
    const id = window.setInterval(() => setDisplayTime(playbackClock.getTime()), 120);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault(); spaceRef.current = true; setSpaceDown(true);
      }
      if (event.key === 'Escape') { setSelectedId(null); dragRef.current = null; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
    };
    const up = (event: KeyboardEvent) => { if (event.code === 'Space') { spaceRef.current = false; setSpaceDown(false); } };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [redo, undo]);

  const worldPoint = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const dx = (clientX - rect.left - rect.width/2 - viewPan.x) / viewZoom;
    const dy = (clientY - rect.top - rect.height/2 - viewPan.y) / viewZoom;
    const angle = viewRotation * Math.PI / 180;
    return { x: dx * Math.cos(angle) + dy * Math.sin(angle), y: -dx * Math.sin(angle) + dy * Math.cos(angle) };
  }, [viewPan, viewZoom, viewRotation]);

  const cameraPatch = useCallback((patch: Partial<BoardCameraKeyframe>, history = false) => {
    updateBoardCamera(playbackClock.getTime(), patch, history);
  }, [updateBoardCamera]);

  const frameScene = (scene: BoardScene) => {
    const fit = Math.min(aspect.width / Math.max(1, scene.width * scene.scale), aspect.height / Math.max(1, scene.height * scene.scale));
    cameraPatch({ x: scene.x, y: scene.y, scale: clampCameraZoom(fit * 0.7), rotation: scene.rotation }, true);
    setSelectedId(scene.id);
  };

  const onAddPhotos = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    const center = pendingPlacement ?? (rect ? worldPoint(rect.left + rect.width/2, rect.top + rect.height/2) : { x: 0, y: 0 });
    await addBoardPhotos(list, center);
    const scenes = useProjectStore.getState().project.board.scenes;
    if (scenes.length) setSelectedId(scenes[scenes.length-1].id);
    setPendingPlacement(null);
  };

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reviewMode) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const point = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size === 2) {
      if (dragRef.current && dragRef.current.kind !== 'pinch') commitGesture();
      const [a,b] = Array.from(pointersRef.current.values());
      if (editMode === 'camera') beginGesture();
      dragRef.current = { kind: 'pinch', target: editMode === 'camera' ? 'camera' : 'view', distance: distanceBetween(a,b), angle: angleBetween(a,b), zoom: editMode === 'camera' ? camera.scale : viewZoom, rotation: editMode === 'camera' ? camera.rotation : viewRotation, pan: viewPan };
      return;
    }
    const wordTarget = (event.target as HTMLElement).closest('[data-word-id]') as HTMLElement | null;
    const wordId = wordTarget?.dataset.wordId;
    const wordState = wordId ? board.wordStates[wordId] : null;
    const wordScene = wordState?.sceneId ? board.scenes.find((item) => item.id === wordState.sceneId) : null;
    if (wordId && wordState && wordScene && editMode === 'board' && !spaceRef.current) {
      beginGesture(); setSelectedId(wordScene.id);
      dragRef.current = { kind: 'word', id: wordId, sceneId: wordScene.id, start: point, origin: { x: wordState.x, y: wordState.y } };
      return;
    }
    const target = (event.target as HTMLElement).closest('[data-scene-id]') as HTMLElement | null;
    const sceneId = target?.dataset.sceneId;
    const scene = sceneId ? board.scenes.find((item) => item.id === sceneId) : null;
    if (scene && editMode === 'board' && !spaceRef.current) {
      beginGesture();
      setSelectedId(scene.id);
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
      dragRef.current = { kind: 'pan', start: point, origin: viewPan, placement: worldPoint(event.clientX, event.clientY) };
    }
  };

  const scheduleGesturePaint = () => {
    if (gestureRafRef.current !== null) return;
    gestureRafRef.current = requestAnimationFrame(() => {
      gestureRafRef.current = null;
      const pending = gesturePreviewRef.current;
      if (!pending) return;
      if (pending.wordId && pending.wordPatch) {
        const element = viewportRef.current?.querySelector<HTMLElement>('[data-word-id="' + pending.wordId + '"]');
        if (element) { element.style.left = pending.wordPatch.x + '%'; element.style.top = pending.wordPatch.y + '%'; }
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
      if (pending.cameraPatch && worldRef.current) {
        const nextCamera = { ...camera, ...pending.cameraPatch };
        const fitted = cameraViewForViewport(nextCamera, viewport, aspect);
        worldRef.current.style.transform = `translate(-50%,-50%) translate3d(${fitted.pan.x}px,${fitted.pan.y}px,0) scale(${fitted.zoom}) rotate(${-nextCamera.rotation}deg)`;
        if (cameraFrameRef.current) {
          const width = aspect.width / Math.max(0.2, nextCamera.scale);
          const height = aspect.height / Math.max(0.2, nextCamera.scale);
          cameraFrameRef.current.style.left = `${boardWidth / 2 + nextCamera.x - width / 2}px`;
          cameraFrameRef.current.style.top = `${boardHeight / 2 + nextCamera.y - height / 2}px`;
          cameraFrameRef.current.style.width = `${width}px`;
          cameraFrameRef.current.style.height = `${height}px`;
          cameraFrameRef.current.style.transform = `rotate(${nextCamera.rotation}deg)`;
        }
      }
    });
  };

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const point = { x: event.clientX, y: event.clientY };
    if (pointersRef.current.has(event.pointerId)) pointersRef.current.set(event.pointerId, point);
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'pinch' && pointersRef.current.size >= 2) {
      const [a,b] = Array.from(pointersRef.current.values());
      const ratio = distanceBetween(a,b) / Math.max(1,drag.distance);
      if (drag.target === 'camera') {
        const nextZoom = clampCameraZoom(drag.zoom * ratio);
        gesturePreviewRef.current = { cameraPatch: { scale: nextZoom } };
      } else {
        const nextZoom = clamp(drag.zoom * ratio, 0.045, 0.65);
        gesturePreviewRef.current = { view: { pan: drag.pan, zoom: nextZoom, rotation: drag.rotation } };
      }
      scheduleGesturePaint();
      return;
    }
    if (!('start' in drag)) return;
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    const angle = viewRotation * Math.PI / 180;
    const worldDx = (dx * Math.cos(angle) + dy * Math.sin(angle)) / Math.max(0.045, viewZoom);
    const worldDy = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / Math.max(0.045, viewZoom);
    if (drag.kind === 'word') {
      const scene = board.scenes.find((item) => item.id === drag.sceneId);
      if (!scene) return;
      gesturePreviewRef.current = { wordId: drag.id, wordPatch: { x: drag.origin.x + worldDx / Math.max(1, scene.width) * 100, y: drag.origin.y + worldDy / Math.max(1, scene.height) * 100 } };
    } else if (drag.kind === 'scene') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      const patch = { x: drag.origin.x + worldDx, y: drag.origin.y + worldDy };
      gesturePreviewRef.current = { sceneId: drag.id, scenePatch: patch, sceneStyle: { dx: worldDx, dy: worldDy, rotation: scene.rotation } };
    } else if (drag.kind === 'scale') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      const scale = clamp(drag.originScale + (dx + dy) / 520, 0.25, 3.5);
      gesturePreviewRef.current = { sceneId: drag.id, scenePatch: { scale }, sceneStyle: { dx: 0, dy: 0, width: scene.width * scale, height: scene.height * scale, rotation: scene.rotation } };
    } else if (drag.kind === 'rotate') {
      const scene = board.scenes.find((item) => item.id === drag.id);
      if (!scene) return;
      const rotation = drag.originRotation + dx * 0.6;
      gesturePreviewRef.current = { sceneId: drag.id, scenePatch: { rotation }, sceneStyle: { dx: 0, dy: 0, rotation } };
    } else if (drag.kind === 'camera') {
      gesturePreviewRef.current = { cameraPatch: { x: drag.origin.x - worldDx, y: drag.origin.y - worldDy } };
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
      if (pending.sceneId || pending.wordId || pending.cameraPatch || (drag?.kind === 'pinch' && drag.target === 'camera')) commitGesture();
    }
    if (cancelled) setViewPan((current) => ({ ...current }));
    if (drag?.kind === 'pan' && !cancelled) {
      const moved = Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y);
      setPendingPlacement(moved < 6 ? drag.placement : null);
    }
    if (gestureRafRef.current !== null) cancelAnimationFrame(gestureRafRef.current);
    gestureRafRef.current = null;
    gesturePreviewRef.current = null;
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) dragRef.current = null;
  };

  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => finishGesture(event, false);
  const pointerCancel = (event: React.PointerEvent<HTMLDivElement>) => finishGesture(event, true);

  const miniMapMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reviewMode) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * boardWidth;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * boardHeight;
    cameraPatch({ x, y }, false);
  };

  const selectedLabel = selectedScene?.name ?? 'No scene selected';

  return (
    <div className="board-workspace relative flex h-[100dvh] w-full flex-col bg-bg-base text-text-primary">
      <TopBar boardMode />
      <div className="board-mode-toolbar flex min-h-12 shrink-0 items-center gap-2 border-b border-border-strong bg-black px-2 sm:px-3">
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => setEditMode('board')} disabled={reviewMode} aria-pressed={editMode==='board'} className={`min-h-11 border px-3 text-xs font-semibold ${editMode==='board'?'border-accent bg-bg-active text-white':'border-border-strong text-text-secondary'}`}><Move className="mr-1 inline h-4 w-4" />Edit Board</button>
          <button type="button" onClick={() => setEditMode('camera')} disabled={reviewMode} aria-pressed={editMode==='camera'} className={`min-h-11 border px-3 text-xs font-semibold ${editMode==='camera'?'border-accent bg-bg-active text-white':'border-border-strong text-text-secondary'}`}><Camera className="mr-1 inline h-4 w-4" />Edit Camera</button>
          {editMode === 'camera' && <button type="button" onClick={() => cameraPatch({ x: camera.x, y: camera.y, scale: clampCameraZoom(camera.scale), rotation: camera.rotation }, true)} className="min-h-11 border border-accent bg-accent px-3 text-xs font-semibold text-white">Set camera here</button>}
          {reviewMode ? <button type="button" onClick={() => { const now = playbackClock.getTime(); const baked = project.bakedBoard; const nearest = baked?.scenes.reduce<typeof baked.scenes[number] | null>((best, item) => best === null || Math.abs(item.start - now) < Math.abs(best.start - now) ? item : best, null); setSelectedId(nearest?.sceneId ?? null); setBoardView('edit'); }} className="min-h-11 border border-accent px-3 text-xs font-semibold">Edit in Board</button> : <button type="button" disabled={!project.bakedBoard} title={project.bakedBoard ? 'Open the baked result in Review' : 'Bake the Board before opening Review'} onClick={() => setBoardView('review')} className="min-h-11 border border-border-strong px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40">Open in Review</button>}
          <button type="button" onClick={() => { if (reviewMode && !window.confirm('Re-baking will discard Review trims, transitions and lyric timing edits. Continue?')) return; bakeBoard(); }} className="min-h-11 border border-border-strong px-3 text-xs">{project.bakedBoard ? 'Re-bake' : 'Bake Board'}</button>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button type="button" onClick={undo} disabled={!pastCount} title="Undo" aria-label="Undo" className="touch-target flex h-11 w-11 items-center justify-center border border-border-strong disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
          <button type="button" onClick={redo} disabled={!futureCount} title="Redo" aria-label="Redo" className="touch-target flex h-11 w-11 items-center justify-center border border-border-strong disabled:opacity-30"><Redo2 className="h-4 w-4" /></button>
          <button type="button" onClick={() => fileInputRef.current?.click()} className="board-add-photo inline-flex min-h-11 items-center gap-2 border border-accent bg-accent px-3 text-xs font-semibold text-white"><ImagePlus className="h-4 w-4" /><span className="sr-only">Add photo</span></button>
          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { if (event.target.files) void onAddPhotos(event.target.files); event.currentTarget.value=''; }} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div ref={viewportRef} className={`board-viewport relative min-h-0 flex-1 touch-none overflow-hidden bg-black ${spaceDown?'cursor-grab':''}`}
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}
            onPointerCancel={pointerCancel} onWheel={(event) => { event.preventDefault(); if (reviewMode) return; const factor = event.deltaY < 0 ? 1.1 : 0.9; if (editMode === 'camera') cameraPatch({ scale: clamp(camera.scale * factor, 0.2, 3.5) }, true); else setViewZoom((value) => clamp(value * factor,0.045,0.65)); }}
            onDoubleClick={() => { setViewZoom(0.16); setViewRotation(0); setViewPan({x:0,y:0}); }}>
            <div className="pointer-events-none absolute left-1/2 top-1/2 border border-[#1b1b1b] bg-[#070707]"
              ref={worldRef} style={{ width: boardWidth, height: boardHeight, transform: `translate(-50%,-50%) translate(${viewPan.x}px,${viewPan.y}px) scale(${viewZoom}) rotate(${viewRotation}deg)`, transformOrigin:'center' }}>
              {visibleScenes.map((scene) => {
                const photo = assets[scene.assetKey || ''] || scene.photoUrl;
                const width = scene.width * scene.scale;
                const height = scene.height * scene.scale;
                return <div key={scene.id} data-scene-id={scene.id} className={`absolute pointer-events-auto select-none ${selectedId===scene.id?'z-20':'z-10'}`}
                  style={{ left: boardWidth/2+scene.x-width/2, top: boardHeight/2+scene.y-height/2, width, height, transform:`rotate(${scene.rotation}deg)` }}>
                  <img loading="lazy" src={photo} alt={scene.name} draggable={false} onError={() => setToast("Could not load this photo. Try replacing it with a JPG or PNG.")} className="pointer-events-none h-full w-full object-cover" />
                  <div className="pointer-events-none absolute inset-0 border border-white/10" />
                  {boardTextClips.filter((word) => board.wordStates[word.id]?.enabled && board.wordStates[word.id]?.sceneId === scene.id).map((word) => {
                    const state = board.wordStates[word.id];
                    const text = sanitizeLyricText(word.text || word.name);
                    const style = state.style || word.style;
                    return <span key={word.id} data-word-id={word.id} className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-move whitespace-nowrap text-center" style={{ left: state.x + '%', top: state.y + '%', color: style?.color || '#fff', fontFamily: (style?.font || 'Inter') + ', Roboto, system-ui, "Noto Sans", "Noto Sans Devanagari", sans-serif', fontSize: Math.max(12, Number(style?.size || 34)) / Math.max(0.045, viewZoom), fontWeight: Number(style?.weight || 700), textShadow: '0 2px 6px rgba(0,0,0,.75)' }}>{text}</span>;
                  })}
                  {scene.cutoutUrl && <img src={scene.cutoutUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />}
                  {selectedId===scene.id && <div className="pointer-events-none absolute -inset-1 border-2 border-accent">
                    <span className="pointer-events-auto absolute -left-2 -top-2 h-4 w-4 border-2 border-white bg-accent" />
                    <span data-board-handle="rotate" className="pointer-events-auto absolute left-1/2 -top-5 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-accent" />
                    <span data-board-handle="scale" className="pointer-events-auto absolute -bottom-2 -right-2 h-4 w-4 border-2 border-white bg-accent" />
                    <span className="pointer-events-auto absolute -bottom-2 -left-2 h-4 w-4 border-2 border-white bg-accent" />
                  </div>}
                </div>;
              })}
              <div className="absolute border-2 border-accent bg-transparent shadow-[0_0_0_1px_#000]"
                style={{ left: boardWidth/2+camera.x-frameWidth/2, top: boardHeight/2+camera.y-frameHeight/2, width: frameWidth, height: frameHeight, transform:`rotate(${camera.rotation}deg)`, pointerEvents:'none' }}>
                <span className="absolute -top-6 left-0 bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">CAMERA</span>
              </div>
            </div>

            {board.scenes.length===0 && <div className="absolute inset-0 flex items-center justify-center p-6"><button type="button" onClick={() => fileInputRef.current?.click()} className="flex min-h-16 flex-col items-center justify-center gap-2 border border-border-strong bg-bg-surface px-6 py-5 text-center shadow-lg"><ImagePlus className="h-7 w-7 text-primary" /><span className="text-sm font-semibold">Add your first photo</span><span className="text-xs text-text-secondary">Then move the camera to frame it.</span></button></div>}

            <div className="board-legacy-zoom absolute left-3 top-3 flex gap-1" onPointerDown={(event)=>event.stopPropagation()} onPointerUp={(event)=>event.stopPropagation()}>
              <button type="button" onClick={() => setViewZoom((z)=>clamp(z/1.15,0.045,0.65))} aria-label="Zoom out" className="touch-target h-11 w-11 border border-border-strong bg-black/95"><ZoomOut className="mx-auto h-4 w-4" /></button>
              <button type="button" onClick={() => setViewZoom((z)=>clamp(z*1.15,0.045,0.65))} aria-label="Zoom in" className="touch-target h-11 w-11 border border-border-strong bg-black/95"><ZoomIn className="mx-auto h-4 w-4" /></button>
              <button type="button" onClick={() => editMode === 'camera' ? cameraPatch({ rotation: camera.rotation + 15 }, true) : setViewRotation((r)=>r+15)} aria-label="Rotate board view" className="touch-target h-11 w-11 border border-border-strong bg-black/95"><RotateCw className="mx-auto h-4 w-4" /></button>
              <button type="button" onClick={() => {setViewZoom(0.16);setViewRotation(0);setViewPan({x:0,y:0});}} aria-label="Reset board view" className="touch-target h-11 w-11 border border-border-strong bg-black/95"><RotateCcw className="mx-auto h-4 w-4" /></button>
            </div>

            <div className="board-legacy-hint absolute bottom-3 left-3 border border-border-strong bg-black/90 px-2 py-1 text-[10px] text-text-secondary">{editMode==='board'?'Drag photos · drag empty space to pan':'Drag to move camera frame'} · {Math.round(viewZoom*100)}%</div>

            <div className="board-legacy-map absolute right-3 top-3 z-30 w-36 sm:w-44" onPointerDown={(event)=>event.stopPropagation()} onPointerMove={(event)=>event.stopPropagation()} onPointerUp={(event)=>event.stopPropagation()}>
              <div className="mb-1 flex justify-end">
                <button type="button" onClick={()=>setMiniMapOpen((v)=>!v)} className="touch-target flex h-9 items-center gap-1 border border-border-strong bg-black px-2 text-[10px]"><MapIcon className="h-3.5 w-3.5" />Map {miniMapOpen?<ChevronUp className="h-3 w-3"/>:<ChevronDown className="h-3 w-3"/>}</button>
              </div>
              {miniMapOpen && <div className="relative aspect-[3/2] touch-none border border-border-strong bg-[#090909]"
                onPointerDown={(event)=>{beginGesture();event.currentTarget.setPointerCapture(event.pointerId);miniMapMove(event);}}
                onPointerMove={(event)=>{if(event.buttons) { updateBoardCamera(playbackClock.getTime(), { x: ((event.clientX-event.currentTarget.getBoundingClientRect().left)/event.currentTarget.getBoundingClientRect().width-0.5)*boardWidth, y: ((event.clientY-event.currentTarget.getBoundingClientRect().top)/event.currentTarget.getBoundingClientRect().height-0.5)*boardHeight }, false); }}}
                onPointerUp={()=>commitGesture()} onPointerCancel={()=>commitGesture()}>
                {board.scenes.map((scene)=><div key={scene.id} className="absolute border border-white/50 bg-white/20" style={{left:`${(scene.x/boardWidth+0.5)*100}%`,top:`${(scene.y/boardHeight+0.5)*100}%`,width:`${Math.max(3,scene.width/boardWidth*100)}%`,height:`${Math.max(3,scene.height/boardHeight*100)}%`}} />)}
                <div className="absolute border-2 border-accent" style={{left:`${(camera.x/boardWidth+0.5)*100}%`,top:`${(camera.y/boardHeight+0.5)*100}%`,width:`${Math.min(100,frameWidth/boardWidth*100)}%`,height:`${Math.min(100,frameHeight/boardHeight*100)}%`,transform:'translate(-50%,-50%)'}} />
              </div>}
            </div>
          </div>

          <div className="board-legacy-row flex min-h-11 shrink-0 items-center justify-between border-t border-border-strong bg-black px-3">
            <div className="min-w-0 truncate"><span className="text-xs text-text-secondary">{selectedLabel}</span>{selectedScene && <span className="ml-3 text-[10px] text-text-muted">Photo · Lyrics · {selectedScene.cutoutUrl?'Cutout':'Cutout optional'}</span>}</div>
            <button type="button" onClick={()=>setSceneStripOpen((v)=>!v)} className="touch-target inline-flex h-11 items-center gap-1 px-2 text-xs text-text-secondary">{sceneStripOpen?'Hide scenes':'Show scenes'} {sceneStripOpen?<ChevronDown className="h-3.5 w-3.5"/>:<ChevronUp className="h-3.5 w-3.5"/>}</button>
          </div>
          {sceneStripOpen && <div className="board-legacy-scenes flex h-[88px] shrink-0 gap-2 overflow-x-auto border-t border-border bg-bg-surface px-3 py-2">
            {board.scenes.map((scene,index)=><button key={scene.id} type="button" onClick={()=>reviewMode ? setSelectedId(scene.id) : frameScene(scene)} className={`flex h-full w-32 shrink-0 items-center gap-2 border p-1.5 text-left ${selectedId===scene.id?'border-accent bg-bg-active':'border-border-strong bg-bg-base'}`}>
              <img loading="lazy" src={assets[scene.assetKey||'']||scene.photoUrl} alt="" className="h-14 w-14 shrink-0 object-cover" />
              <span className="min-w-0"><span className="block text-[10px] text-text-muted">SCENE {index+1}</span><span className="block truncate text-xs font-medium">{scene.name}</span></span>
            </button>)}
            {board.scenes.length===0&&<div className="flex items-center px-2 text-xs text-text-muted">Your scenes will appear here.</div>}
          </div>}
        </main>

        <aside className="hidden w-60 shrink-0 flex-col border-l border-border-strong bg-bg-surface p-3 lg:flex">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">{reviewMode ? 'Review · baked output' : 'Scene properties'}</h2>
          {reviewMode && project.bakedBoard && <div className="mb-3 space-y-3 border-b border-border pb-3">
            <div className="text-[10px] text-text-muted">Review edits affect only the baked group. Scene and word positions are locked.</div>
            {project.bakedBoard.scenes.find((item) => item.sceneId === selectedId) && (() => { const item = project.bakedBoard.scenes.find((entry) => entry.sceneId === selectedId); if (!item) return null; return <div className="space-y-2 text-xs"><p className="font-semibold">{item.scene.name}</p><label className="block">Scene duration · {item.duration.toFixed(2)}s</label><div className="flex gap-1"><button type="button" onClick={() => updateBakedScene(item.id, { duration: item.duration - 0.25 })} className="min-h-11 flex-1 border border-border-strong">−0.25s</button><button type="button" onClick={() => updateBakedScene(item.id, { duration: item.duration + 0.25 })} className="min-h-11 flex-1 border border-border-strong">+0.25s</button></div><label className="block">Transition<select value={item.transition} onChange={(event) => { const options: TransitionType[] = ['cut', 'crossfade', 'slide', 'zoom', 'wipe']; const next = options.find((option) => option === event.target.value); if (next) updateBakedScene(item.id, { transition: next }); }} className="mt-1 min-h-11 w-full border border-border-strong bg-black px-2">{['cut', 'crossfade', 'slide', 'zoom', 'wipe'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label></div>; })()}
            <div className="space-y-1 text-xs"><label>Audio volume · {Math.round(project.bakedBoard.audio.volume * 100)}%</label><input aria-label="Review audio volume" type="range" min="0" max="1" step="0.01" value={project.bakedBoard.audio.volume} onChange={(event) => updateBakedAudio({ volume: Number(event.target.value) })} className="w-full accent-white" /><label className="block">Audio offset (seconds)<input aria-label="Review audio offset" type="number" step="0.05" value={project.bakedBoard.audio.offset} onChange={(event) => updateBakedAudio({ offset: Number(event.target.value) })} className="mt-1 min-h-11 w-full border border-border-strong bg-black px-2" /></label></div>
            <div className="space-y-1 text-xs"><p className="font-semibold">Baked lyrics</p>{project.bakedBoard.words.map((word) => <div key={word.id} className="flex items-center justify-between gap-1 border border-border px-2 py-1"><span className="min-w-0 truncate">{word.text}</span><div className="flex shrink-0 gap-1"><button type="button" aria-label={`Move ${word.text} earlier`} onClick={() => updateBakedWord(word.id, { start: word.start - 0.05, end: word.end - 0.05 })} className="min-h-9 min-w-9 border border-border-strong">−</button><button type="button" aria-label={`Move ${word.text} later`} onClick={() => updateBakedWord(word.id, { start: word.start + 0.05, end: word.end + 0.05 })} className="min-h-9 min-w-9 border border-border-strong">+</button></div></div>)}</div>
          </div>}
          {selectedScene ? <>
            <div className="mb-3 overflow-hidden border border-border"><img src={assets[selectedScene.assetKey||'']||selectedScene.photoUrl} alt="" className="aspect-video w-full object-cover" /></div>
            <p className="truncate text-sm font-semibold">{selectedScene.name}</p>
            <div className="mt-4 border-t border-border pt-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-text-muted">Layers · bottom to top</p>
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between border border-border px-2 py-2">Photo <Check className="h-3.5 w-3.5 text-success"/></div>
                <div className="flex items-center justify-between border border-border px-2 py-2">Lyrics <span className="text-text-muted">Placeholder</span></div>
                <div className="flex items-center justify-between border border-border px-2 py-2">Cutout <span className="text-text-muted">{selectedScene.cutoutUrl?'Available':'Optional'}</span></div>
              </div>
            </div>
            <div className="mt-4 border-t border-border pt-3 text-[11px] text-text-secondary">
              <p>X {Math.round(selectedScene.x)} · Y {Math.round(selectedScene.y)}</p>
              <p className="mt-1">Scale {selectedScene.scale.toFixed(2)} · Rotation {Math.round(selectedScene.rotation)}°</p>
            </div>
          </> : <p className="text-xs text-text-muted">Select a photo to inspect its layers and placement.</p>}
          <button type="button" onClick={()=>setShowExportModal(true)} className="mt-auto min-h-11 border border-border-strong px-3 text-xs font-semibold">Open export</button>
        </aside>
      </div>
      <BoardControls
        project={project}
        assets={assets}
        selectedScene={selectedScene}
        selectedId={selectedId}
        editMode={editMode}
        camera={camera}
        onSetMode={setEditMode}
        onSetCamera={cameraPatch}
        onFramePhoto={frameScene}
        onAddPhoto={() => fileInputRef.current?.click()}
        onRemovePhoto={(sceneId) => { removeBoardScene(sceneId); if (selectedId === sceneId) setSelectedId(null); }}
      />
      <div className="board-legacy-timeline"><BoardTimeline project={project} selectedSceneId={selectedId} onSelectScene={(scene) => reviewMode ? setSelectedId(scene.id) : frameScene(scene)} /></div>
      <ImportModal />
      <ExportModal />
    </div>
  );
}
