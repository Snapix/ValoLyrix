/**
 * ValoLyrix Board camera coordinate model
 *
 * World space is the flat board measured in board units. A camera is stored as
 * { x, y, scale, rotation }; x/y are the world point at the center of the
 * exported video frame. The persisted field "scale" is camera zoom (1 means
 * the base export frame width). The editor viewport has its own view transform
 * and must never be baked into export coordinates. In Camera mode we fit the
 * export frame into the editor viewport and translate the world so camera x/y
 * sits at its center. Pointer deltas are converted to world units by dividing
 * by this editor view zoom.
 */
import type { BoardCameraKeyframe, AspectRatio } from '../types/project';
import { ASPECT_DIMENSIONS } from '../types/project';
import { EASING_FUNCTIONS } from '../constants/easings';

export interface CameraViewport { width: number; height: number; }
export interface CameraViewTransform { zoom: number; pan: { x: number; y: number }; }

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

export function interpolateBoardCamera(keys: BoardCameraKeyframe[], time: number): BoardCameraKeyframe {
  const valid = keys.filter((key) =>
    Number.isFinite(key.time) && Number.isFinite(key.x) && Number.isFinite(key.y) &&
    Number.isFinite(key.scale) && Number.isFinite(key.rotation)
  ).map((key) => ({ ...key, scale: clampCameraZoom(key.scale) }));
  if (!valid.length) return { id: 'camera-default', time, x: 0, y: 0, scale: 1, rotation: 0, easing: 'ease-in-out' };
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
  return {
    ...before,
    x: before.x + (after.x - before.x) * t,
    y: before.y + (after.y - before.y) * t,
    scale: clampCameraZoom(before.scale + (after.scale - before.scale) * t),
    rotation: before.rotation + (after.rotation - before.rotation) * t,
  };
}

export function cameraViewForViewport(
  camera: Pick<BoardCameraKeyframe, 'x' | 'y' | 'scale' | 'rotation'>,
  viewport: CameraViewport,
  aspect: AspectRatio | { width: number; height: number },
): CameraViewTransform {
  const dimensions = typeof aspect === 'string' ? ASPECT_DIMENSIONS[aspect] : aspect;
  const frameWidth = dimensions.width / clampCameraZoom(camera.scale);
  const frameHeight = dimensions.height / clampCameraZoom(camera.scale);
  const safeWidth = Math.max(1, viewport.width);
  const safeHeight = Math.max(1, viewport.height);
  const zoom = Math.max(0.045, Math.min(0.65, Math.min(safeWidth / frameWidth, safeHeight / frameHeight) * 0.92));
  return { zoom, pan: { x: -camera.x * zoom, y: -camera.y * zoom } };
}
