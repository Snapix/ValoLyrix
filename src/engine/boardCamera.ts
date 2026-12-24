/**
 * ValoLyrix Board camera coordinate model
 *
 * World space is the flat board measured in board units with scene center origins.
 * A camera is stored as { x, y, zoom, rotation } (legacy `scale` is kept in sync
 * for backward compatibility with existing saved projects and unit tests).
 * `x`/`y` are the world point at the center of the exported video frame.
 */
import type { BoardCameraKeyframe, AspectRatio, BoardScene } from '../types/project';
import { ASPECT_DIMENSIONS } from '../types/project';
import { EASING_FUNCTIONS } from '../constants/easings';

export interface CameraViewport { width: number; height: number; }
export interface CameraViewTransform { zoom: number; pan: { x: number; y: number }; }
export interface BoardCameraPose { x: number; y: number; zoom: number; scale: number; rotation: number; }

export function screenDeltaToWorldDelta(dx: number, dy: number, zoom: number, rotationDegrees = 0): { x: number; y: number } {
  const safeZoom = Number.isFinite(zoom) ? Math.max(0.045, zoom) : 1;
  const angle = (Number.isFinite(rotationDegrees) ? rotationDegrees : 0) * Math.PI / 180;
  return {
    x: (dx * Math.cos(angle) + dy * Math.sin(angle)) / safeZoom,
    y: (-dx * Math.sin(angle) + dy * Math.cos(angle)) / safeZoom,
  };
}

export function clampCameraZoom(value: number): number {
  return Number.isFinite(value) ? Math.max(0.2, Math.min(3.5, value)) : 1;
}

export function readCameraZoom(camera: Pick<BoardCameraKeyframe, 'scale' | 'zoom'>): number {
  return clampCameraZoom(Number.isFinite(camera.zoom) ? (camera.zoom as number) : camera.scale);
}

export function toCameraState(camera: Pick<BoardCameraKeyframe, 'x' | 'y' | 'scale' | 'zoom' | 'rotation'>): BoardCameraPose {
  const zoom = readCameraZoom(camera);
  return {
    x: Number.isFinite(camera.x) ? camera.x : 0,
    y: Number.isFinite(camera.y) ? camera.y : 0,
    zoom,
    scale: zoom,
    rotation: Number.isFinite(camera.rotation) ? camera.rotation : 0,
  };
}

export function interpolateBoardCamera(keys: BoardCameraKeyframe[], time: number): BoardCameraKeyframe {
  const valid = keys
    .filter((key) =>
      Number.isFinite(key.time) &&
      Number.isFinite(key.x) &&
      Number.isFinite(key.y) &&
      (Number.isFinite(key.zoom) || Number.isFinite(key.scale)) &&
      Number.isFinite(key.rotation)
    )
    .map((key) => {
      const z = readCameraZoom(key);
      return { ...key, scale: z, zoom: z };
    });
  if (!valid.length) return { id: 'camera-default', time, x: 0, y: 0, scale: 1, zoom: 1, rotation: 0, easing: 'ease-in-out' };
  const sorted = [...valid].sort((a, b) => a.time - b.time);
  const before = [...sorted].reverse().find((key) => key.time <= time);
  const after = sorted.find((key) => key.time > time);
  if (!before) return sorted[0];
  if (!after) return before;
  const raw = Math.max(0, Math.min(1, (time - before.time) / Math.max(0.0001, after.time - before.time)));
  const easing = before.easing && before.easing !== 'custom'
    ? EASING_FUNCTIONS[before.easing as keyof typeof EASING_FUNCTIONS]
    : EASING_FUNCTIONS['ease-in-out'];
  const t = easing ? easing(raw) : raw;
  const z = clampCameraZoom(readCameraZoom(before) + (readCameraZoom(after) - readCameraZoom(before)) * t);
  return {
    ...before,
    x: before.x + (after.x - before.x) * t,
    y: before.y + (after.y - before.y) * t,
    scale: z,
    zoom: z,
    rotation: before.rotation + (after.rotation - before.rotation) * t,
  };
}

export function cameraViewForViewport(
  camera: Pick<BoardCameraKeyframe, 'x' | 'y' | 'scale' | 'zoom' | 'rotation'>,
  viewport: CameraViewport,
  aspect: AspectRatio | { width: number; height: number },
): CameraViewTransform {
  const dimensions = typeof aspect === 'string' ? ASPECT_DIMENSIONS[aspect] : aspect;
  const camZoom = readCameraZoom(camera);
  const frameWidth = dimensions.width / camZoom;
  const frameHeight = dimensions.height / camZoom;
  const safeWidth = Math.max(1, viewport.width);
  const safeHeight = Math.max(1, viewport.height);
  const zoom = Math.max(0.045, Math.min(0.65, Math.min(safeWidth / frameWidth, safeHeight / frameHeight) * 0.92));
  return { zoom, pan: { x: -camera.x * zoom, y: -camera.y * zoom } };
}

/** Auto-spread photos along a spacious horizontal S-curve path in world coordinates. */
export function computeSpreadPhotoPosition(index: number, sceneWidth = 720, sceneHeight = 960): { x: number; y: number } {
  if (index <= 0) return { x: 0, y: 0 };
  const stepX = Math.max(1080, Math.round(sceneWidth * 1.65));
  const waveY = Math.max(360, Math.round(sceneHeight * 0.48));
  const x = index * stepX;
  const y = Math.round(Math.sin(index * 1.15) * waveY);
  return { x, y };
}

/** Transform a word's normalized scene percent (0..100) into board world coordinates. */
export function computeWordWorldPosition(
  scene: Pick<BoardScene, 'x' | 'y' | 'width' | 'height' | 'scale' | 'rotation'>,
  wordPercentX: number,
  wordPercentY: number,
): { x: number; y: number } {
  const localX = ((wordPercentX - 50) / 100) * scene.width * scene.scale;
  const localY = ((wordPercentY - 50) / 100) * scene.height * scene.scale;
  const rad = (scene.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: scene.x + localX * cos - localY * sin,
    y: scene.y + localX * sin + localY * cos,
  };
}

/** Check whether a world-space point is visible inside the camera's export viewport. */
export function isPointInBoardCamera(
  point: { x: number; y: number },
  camera: Pick<BoardCameraKeyframe, 'x' | 'y' | 'scale' | 'zoom' | 'rotation'>,
  aspect: AspectRatio | { width: number; height: number },
  marginRatio = 0.04,
): boolean {
  const dimensions = typeof aspect === 'string' ? ASPECT_DIMENSIONS[aspect] : aspect;
  const camZoom = readCameraZoom(camera);
  const dx = point.x - camera.x;
  const dy = point.y - camera.y;
  const rad = (-camera.rotation * Math.PI) / 180;
  const localX = (dx * Math.cos(rad) - dy * Math.sin(rad)) * camZoom;
  const localY = (dx * Math.sin(rad) + dy * Math.cos(rad)) * camZoom;
  const halfW = (dimensions.width / 2) * (1 - marginRatio);
  const halfH = (dimensions.height / 2) * (1 - marginRatio);
  return Math.abs(localX) <= halfW && Math.abs(localY) <= halfH;
}
