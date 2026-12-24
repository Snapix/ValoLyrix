/**
 * ValoLyrix 3D Board Camera Model
 *
 * Coordinate system: Right-handed Three.js world space (units ≈ meters).
 *   +X = right, +Y = up, +Z = toward the viewer (out of the screen).
 *
 * Photos:
 *   Pure HD flat planes centered at {x, y, z} with Euler rotation
 *   {rotX, rotY, rotZ} in degrees (YXZ order) and uniform `scale` where
 *   scale = 1 maps to BOARD3D_PHOTO_BASE_WIDTH along the photo width
 *   (preserving exact source aspect ratio). Default frameStyle is 'none'
 *   with zero tilt, border, or shadow.
 *
 * Camera:
 *   Perspective camera with vertical FOV = BOARD3D_FOV (50°), positioned at
 *   {x, y, z} and oriented by Euler(tilt, yaw, roll) in degrees ('YXZ' order):
 *     - yaw  (Y): left/right turn (0 faces straight down -Z)
 *     - tilt (X): pitch up (+)/down (-)
 *     - roll (Z): tilt sideways / horizon bank
 *
 * Camera spots & motion:
 *   Spots store {time, x, y, z, roll, tilt, yaw, smoothness, easing}.
 *   Smoothness maps to: 'smooth' -> ease-in-out, 'quick' -> ease-out, 'even' -> linear.
 *   Between spots, positions follow a smooth Catmull-Rom spline; angles use
 *   shortest-arc blending. Before the first spot hold the first; after the last
 *   hold the last.
 *
 * Lyrics:
 *   Lyrics are true 3D WebGL text objects (troika-three-text) placed in world
 *   space inside Board3DRenderer. By default each line sits directly in front
 *   of the camera as it will be at that line's start time, and users can move,
 *   rotate, and resize it with the Move handles.
 */
import {
  ASPECT_DIMENSIONS,
  type AspectRatio,
  type Board2DLyricLine,
  type Board3DAutoCameraConfig,
  type Board3DCameraPose,
  type Board3DCameraStop,
  type Board3DPhoto,
  type BoardLayoutStyle,
  type BoardSmoothness,
  type EasingName,
} from '../types/project';
import { evaluateEasing } from '../constants/easings';

export const BOARD3D_FOV = 50;
export const BOARD3D_NEAR = 0.1;
export const BOARD3D_FAR = 200;
export const BOARD3D_PHOTO_BASE_WIDTH = 3.2;

export const BOARD3D_DEFAULT_CAMERA: Board3DCameraPose = {
  x: 0,
  y: 0,
  z: 6.8,
  roll: 0,
  tilt: 0,
  yaw: 0,
};

export interface CameraSample3D extends Board3DCameraPose {
  time: number;
}

const DEG2RAD = Math.PI / 180;

export function smoothnessToEasing(smoothness?: BoardSmoothness): EasingName {
  if (smoothness === 'quick') return 'ease-out';
  if (smoothness === 'even') return 'linear';
  return 'ease-in-out';
}

export function easingToSmoothness(easing?: EasingName): BoardSmoothness {
  if (easing === 'linear') return 'even';
  if (easing === 'ease-out' || easing === 'expo-in-out') return 'quick';
  return 'smooth';
}

export function getPhotoWorldSize(photo: Pick<Board3DPhoto, 'width' | 'height' | 'scale'>): { width: number; height: number } {
  const srcW = Math.max(1, Number.isFinite(photo.width) ? photo.width : 1080);
  const srcH = Math.max(1, Number.isFinite(photo.height) ? photo.height : 1080);
  const aspect = srcW / srcH;
  const scale = Number.isFinite(photo.scale) ? Math.max(0.15, Math.min(6, photo.scale)) : 1;
  const width = BOARD3D_PHOTO_BASE_WIDTH * scale;
  const height = width / aspect;
  return { width, height };
}

/** Normalize angle delta to [-180, 180] for shortest-arc rotation blending. */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let delta = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (delta < -180) delta += 360;
  return delta;
}

export function clampAngleStep(fromDeg: number, toDeg: number, maxStepDeg = 65): number {
  const delta = shortestAngleDelta(fromDeg, toDeg);
  return fromDeg + Math.max(-maxStepDeg, Math.min(maxStepDeg, delta));
}

/** Compute the camera's unit forward, right, and up vectors from {roll, tilt, yaw} in YXZ order. */
export function getCameraBasis(pose: Pick<Board3DCameraPose, 'roll' | 'tilt' | 'yaw'>): {
  forward: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  up: { x: number; y: number; z: number };
} {
  const rx = (pose.tilt || 0) * DEG2RAD;
  const ry = (pose.yaw || 0) * DEG2RAD;
  const rz = (pose.roll || 0) * DEG2RAD;

  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const right = {
    x: cy * cz + sy * sx * sz,
    y: cx * sz,
    z: -sy * cz + cy * sx * sz,
  };
  const up = {
    x: -cy * sz + sy * sx * cz,
    y: cx * cz,
    z: sy * sz + cy * sx * cz,
  };
  const forward = {
    x: -sy * cx,
    y: sx,
    z: -cy * cx,
  };
  return { forward, right, up };
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Sample the 3D camera pose at `time` along `stops`.
 * Holds first spot before range, last spot after range.
 */
export function sampleBoard3DCamera(stops: Board3DCameraStop[], time: number): Board3DCameraPose {
  if (!stops.length) return { ...BOARD3D_DEFAULT_CAMERA };
  const sorted = [...stops].sort((a, b) => a.time - b.time);
  const first = sorted[0];
  if (sorted.length === 1 || time <= first.time) {
    return { x: first.x, y: first.y, z: first.z, roll: first.roll, tilt: first.tilt, yaw: first.yaw };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return { x: last.x, y: last.y, z: last.z, roll: last.roll, tilt: last.tilt, yaw: last.yaw };
  }

  let i = 0;
  while (i < sorted.length - 2 && time > sorted[i + 1].time) i++;

  const p1 = sorted[i];
  const p2 = sorted[i + 1];
  const p0 = i > 0 ? sorted[i - 1] : p1;
  const p3 = i + 2 < sorted.length ? sorted[i + 2] : p2;

  const span = Math.max(0.0001, p2.time - p1.time);
  const raw = Math.max(0, Math.min(1, (time - p1.time) / span));
  const easing = p1.smoothness ? smoothnessToEasing(p1.smoothness) : p1.easing || 'ease-in-out';
  const t = evaluateEasing(raw, easing);

  const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
  const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
  const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);

  const roll = p1.roll + shortestAngleDelta(p1.roll, p2.roll) * t;
  const tilt = p1.tilt + shortestAngleDelta(p1.tilt, p2.tilt) * t;
  const yaw = p1.yaw + shortestAngleDelta(p1.yaw, p2.yaw) * t;

  return {
    x: Number.isFinite(x) ? x : p1.x,
    y: Number.isFinite(y) ? y : p1.y,
    z: Number.isFinite(z) ? z : p1.z,
    roll: Number.isFinite(roll) ? roll : p1.roll,
    tilt: Number.isFinite(tilt) ? tilt : p1.tilt,
    yaw: Number.isFinite(yaw) ? yaw : p1.yaw,
  };
}

/**
 * Compute a default 3D world pose for a lyric line directly in front of the
 * camera at `distance` world units, facing straight back toward the viewer.
 */
export function compute3DLyricPoseInFrontOfCamera(
  stops: Board3DCameraStop[],
  time: number,
  distance = 4.6,
  verticalOffset = -0.35,
): { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number } {
  const pose = sampleBoard3DCamera(stops, time);
  const basis = getCameraBasis(pose);
  return {
    x: Number((pose.x + basis.forward.x * distance + basis.up.x * verticalOffset).toFixed(3)),
    y: Number((pose.y + basis.forward.y * distance + basis.up.y * verticalOffset).toFixed(3)),
    z: Number((pose.z + basis.forward.z * distance + basis.up.z * verticalOffset).toFixed(3)),
    rotX: Number((pose.tilt || 0).toFixed(1)),
    rotY: Number((pose.yaw || 0).toFixed(1)),
    rotZ: Number((pose.roll || 0).toFixed(1)),
    scale: 1,
  };
}

export function buildCameraPathPoints(stops: Board3DCameraStop[], samplesPerSegment = 14): Array<{ x: number; y: number; z: number }> {
  if (stops.length < 2) return stops.map((s) => ({ x: s.x, y: s.y, z: s.z }));
  const sorted = [...stops].sort((a, b) => a.time - b.time);
  const pts: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const steps = Math.max(4, samplesPerSegment);
    for (let s = 0; s < steps; s++) {
      const t = a.time + ((b.time - a.time) * s) / steps;
      const pose = sampleBoard3DCamera(sorted, t);
      pts.push({ x: pose.x, y: pose.y, z: pose.z });
    }
  }
  const end = sorted[sorted.length - 1];
  pts.push({ x: end.x, y: end.y, z: end.z });
  return pts;
}

function sampleErrorFromSegment(p: CameraSample3D, a: CameraSample3D, b: CameraSample3D): number {
  const span = b.time - a.time;
  const u = span > 0.0001 ? Math.max(0, Math.min(1, (p.time - a.time) / span)) : 0;
  const ix = a.x + (b.x - a.x) * u;
  const iy = a.y + (b.y - a.y) * u;
  const iz = a.z + (b.z - a.z) * u;
  const posDist = Math.hypot(p.x - ix, p.y - iy, p.z - iz);

  const iRoll = a.roll + shortestAngleDelta(a.roll, b.roll) * u;
  const iTilt = a.tilt + shortestAngleDelta(a.tilt, b.tilt) * u;
  const iYaw = a.yaw + shortestAngleDelta(a.yaw, b.yaw) * u;
  const angDist =
    Math.abs(shortestAngleDelta(p.roll, iRoll)) +
    Math.abs(shortestAngleDelta(p.tilt, iTilt)) +
    Math.abs(shortestAngleDelta(p.yaw, iYaw));

  return posDist + (angDist / 12) * 0.25;
}

export function simplifyRecordedPathRDP(
  samples: CameraSample3D[],
  epsilon = 0.22,
  maxStops = 28,
): Board3DCameraStop[] {
  if (!samples.length) return [];
  const sorted = [...samples].sort((a, b) => a.time - b.time);
  if (sorted.length <= 2) {
    return sorted.map((s, idx) => ({
      id: `spot-rec-${Date.now()}-${idx}`,
      time: Number(s.time.toFixed(2)),
      x: Number(s.x.toFixed(3)),
      y: Number(s.y.toFixed(3)),
      z: Number(s.z.toFixed(3)),
      roll: Number(s.roll.toFixed(2)),
      tilt: Number(s.tilt.toFixed(2)),
      yaw: Number(s.yaw.toFixed(2)),
      easing: 'ease-in-out',
      smoothness: 'smooth',
      targetType: 'manual',
    }));
  }

  const keep = new Set<number>([0, sorted.length - 1]);
  const rdp = (start: number, end: number, eps: number) => {
    if (end <= start + 1) return;
    let maxErr = -1;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const err = sampleErrorFromSegment(sorted[i], sorted[start], sorted[end]);
      if (err > maxErr) {
        maxErr = err;
        maxIdx = i;
      }
    }
    if (maxErr > eps && maxIdx !== -1) {
      keep.add(maxIdx);
      rdp(start, maxIdx, eps);
      rdp(maxIdx, end, eps);
    }
  };

  let activeEps = Math.max(0.05, epsilon);
  rdp(0, sorted.length - 1, activeEps);
  while (keep.size > maxStops && activeEps < 4.0) {
    keep.clear();
    keep.add(0);
    keep.add(sorted.length - 1);
    activeEps *= 1.45;
    rdp(0, sorted.length - 1, activeEps);
  }

  return Array.from(keep)
    .sort((a, b) => a - b)
    .map((idx, order) => {
      const s = sorted[idx];
      return {
        id: `spot-rec-${Date.now()}-${order}`,
        time: Number(s.time.toFixed(2)),
        x: Number(s.x.toFixed(3)),
        y: Number(s.y.toFixed(3)),
        z: Number(s.z.toFixed(3)),
        roll: Number(s.roll.toFixed(2)),
        tilt: Number(s.tilt.toFixed(2)),
        yaw: Number(s.yaw.toFixed(2)),
        easing: 'ease-in-out' as EasingName,
        smoothness: 'smooth' as BoardSmoothness,
        targetType: 'manual' as const,
      };
    });
}

function seededSigned(index: number, salt: number): number {
  const x = Math.sin((index + 1) * 127.1 + salt * 311.7) * 43758.5453123;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Compute clean, flat, zero-tilt 3D position for photos so images render
 * exactly as imported with no unwanted tilt or distortion.
 */
export function computePhotoSlot(
  index: number,
  total: number,
  style: BoardLayoutStyle,
): { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number } {
  const count = Math.max(1, total);
  switch (style) {
    case 'row':
      return {
        x: Number(((index - (count - 1) / 2) * 4.4).toFixed(2)),
        y: 0,
        z: Number((-index * 0.4).toFixed(2)),
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      };
    case 'grid': {
      const cols = Math.max(2, Math.ceil(Math.sqrt(count)));
      const row = Math.floor(index / cols);
      const col = index % cols;
      const rows = Math.ceil(count / cols);
      return {
        x: Number(((col - (cols - 1) / 2) * 4.3).toFixed(2)),
        y: Number((((rows - 1) / 2 - row) * 4.8).toFixed(2)),
        z: Number((-((row + col) % 3) * 0.6).toFixed(2)),
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      };
    }
    case 'spiral': {
      const angle = index * 0.92;
      const radius = 1.6 + index * 1.15;
      return {
        x: Number((Math.cos(angle) * radius).toFixed(2)),
        y: Number((Math.sin(angle) * radius * 0.68).toFixed(2)),
        z: Number((-index * 1.5).toFixed(2)),
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      };
    }
    case 'scatter':
      return {
        x: Number((seededSigned(index, 10) * (4.2 + count * 0.65)).toFixed(2)),
        y: Number((seededSigned(index, 20) * (2.6 + count * 0.45)).toFixed(2)),
        z: Number((-index * 1.2 + seededSigned(index, 30) * 1.8).toFixed(2)),
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      };
    case 'path':
    default: {
      return {
        x: Number((index * 4.6).toFixed(2)),
        y: Number((Math.sin(index * 1.1) * 1.35).toFixed(2)),
        z: Number((-index * 1.9 + Math.cos(index * 1.35) * 0.55).toFixed(2)),
        rotX: 0,
        rotY: 0,
        rotZ: 0,
      };
    }
  }
}

export function applyBoard3DLayout(photos: Board3DPhoto[], style: BoardLayoutStyle): Board3DPhoto[] {
  return photos.map((photo, index) => ({
    ...photo,
    ...computePhotoSlot(index, photos.length, style),
  }));
}

export function spreadBoard3DPhotoDepths(photos: Board3DPhoto[], step = 1.8): Board3DPhoto[] {
  return photos.map((photo, index) => ({
    ...photo,
    z: Number((-index * step).toFixed(2)),
  }));
}

/** Simple energy-onset beat detector returning beat timestamps in seconds. */
export function detectBeatTimes(samples: Float32Array, sampleRate: number, duration: number): number[] {
  if (!samples.length || sampleRate <= 0) return [];
  const win = Math.max(256, Math.floor(sampleRate * 0.04)); // 40ms energy window
  const energies: number[] = [];
  for (let i = 0; i + win < samples.length; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j += 4) {
      const s = samples[j];
      sum += s * s;
    }
    energies.push(sum / (win / 4));
  }
  if (energies.length < 8) return [];
  const mean = energies.reduce((a, b) => a + b, 0) / energies.length;
  const threshold = mean * 1.6;
  const beats: number[] = [];
  const minGap = 0.65; // seconds between camera-friendly beats
  let lastBeat = -minGap;
  for (let i = 2; i < energies.length - 1; i++) {
    const e = energies[i];
    const t = (i * win) / sampleRate;
    if (t > duration) break;
    if (e > threshold && e > energies[i - 1] && e >= energies[i + 1] && t - lastBeat >= minGap) {
      beats.push(Number(t.toFixed(2)));
      lastBeat = t;
    }
  }
  return beats;
}

export function computeFramingDistance(
  boxW: number,
  boxH: number,
  aspect: AspectRatio,
  closeness = 0.55,
  fovDeg = BOARD3D_FOV,
): number {
  const dims = ASPECT_DIMENSIONS[aspect] || ASPECT_DIMENSIONS['9:16'];
  const viewAspect = dims.width / dims.height;
  const vFovRad = fovDeg * DEG2RAD;
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * viewAspect);

  const distForH = boxH / (2 * Math.tan(vFovRad / 2));
  const distForW = boxW / (2 * Math.tan(hFovRad / 2));
  const tightDist = Math.max(distForH, distForW, 1.2);

  // closeness 1.0 -> tight margin ~1.05x, closeness 0.0 -> wide margin ~2.2x
  const margin = 2.2 - Math.max(0, Math.min(1, closeness)) * 1.15;
  return Number(Math.max(1.5, tightDist * margin).toFixed(3));
}

export interface AutoCameraResult {
  stops: Board3DCameraStop[];
  skipped: string[];
}

/**
 * Auto camera path generator (plain-word options):
 * Supports Photos / Lyrics / Both, Spread evenly / Use my timing / Follow the beat,
 * Closeness (Wide/Medium/Close), Style (Glide/Swoop/Punch-in), Speed (Slow/Normal/Fast),
 * photo subset selection, and variationSeed for "Try another".
 * Never mutates photos or lyrics.
 */
export function generateAutoCameraStops(params: {
  photos: Board3DPhoto[];
  lyrics: Board2DLyricLine[];
  existingStops: Board3DCameraStop[];
  duration: number;
  aspect: AspectRatio;
  config: Board3DAutoCameraConfig;
  mode: 'replace' | 'add';
  beats?: number[];
}): AutoCameraResult {
  const { photos, lyrics, existingStops, duration, aspect, config, mode, beats = [] } = params;
  const safeDuration = Math.max(2, duration);
  const seed = config.variationSeed ?? 1;
  const speed = config.speed ?? 'normal';
  const smoothness: BoardSmoothness =
    config.style === 'punch-in' || speed === 'fast'
      ? 'quick'
      : config.style === 'glide' && speed === 'slow'
        ? 'smooth'
        : 'smooth';
  const easing = smoothnessToEasing(smoothness);

  const skipped: string[] = [];
  const generated: Board3DCameraStop[] = [];

  const wantPhotos = config.target === 'photos' || config.target === 'both';
  const wantLyrics = config.target === 'lyrics' || config.target === 'both';

  // Filter photos if user selected a subset
  const allowedIds = config.selectedPhotoIds?.length ? new Set(config.selectedPhotoIds) : null;
  const candidatePhotos = photos.filter((p) => {
    if (allowedIds && !allowedIds.has(p.id)) return false;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
      skipped.push(`Photo "${p.name}" (missing spot)`);
      return false;
    }
    return true;
  });

  // Variation helper
  const jitter = (idx: number, salt: number, amp: number) => seededSigned(idx + seed * 17, salt) * amp;

  // Build photo times honoring timing option & speed
  const speedFactor = speed === 'slow' ? 1.25 : speed === 'fast' ? 0.7 : 1;
  const usableSpan = Math.max(1, safeDuration * Math.min(0.95, 0.88 * (speed === 'fast' ? 0.85 : 1)));

  const pickPhotoTime = (idx: number, total: number, photo: Board3DPhoto): number => {
    if (config.photoTiming === 'custom' && typeof photo.startTime === 'number' && Number.isFinite(photo.startTime)) {
      return Math.max(0, Math.min(safeDuration, photo.startTime));
    }
    if (config.photoTiming === 'beat' && beats.length >= 2) {
      const stride = Math.max(1, Math.round((beats.length / Math.max(1, total)) * speedFactor));
      const bIdx = Math.min(beats.length - 1, idx * stride);
      return beats[bIdx];
    }
    if (total === 1) return 0;
    return (idx / (total - 1)) * usableSpan;
  };

  if (wantPhotos) {
    if (!candidatePhotos.length) {
      skipped.push('No photos selected');
    }
    candidatePhotos.forEach((photo, idx) => {
      const size = getPhotoWorldSize(photo);
      const dist = computeFramingDistance(size.width, size.height, aspect, config.closeness);
      const time = pickPhotoTime(idx, candidatePhotos.length, photo);

      const basis = getCameraBasis({ yaw: photo.rotY || 0, tilt: photo.rotX || 0, roll: 0 });
      const normalX = -basis.forward.x;
      const normalY = -basis.forward.y;
      const normalZ = -basis.forward.z;

      const styleAmp = config.style === 'swoop' ? 0.65 : config.style === 'punch-in' ? 0.25 : 0.3;
      const zoomMult = config.style === 'punch-in' ? 0.82 : 1;
      const d = dist * zoomMult * (1 + jitter(idx, 101, 0.08));

      generated.push({
        id: `auto-p-${Date.now()}-${seed}-${idx}`,
        time: Number(time.toFixed(2)),
        x: Number((photo.x + normalX * d + jitter(idx, 102, styleAmp)).toFixed(3)),
        y: Number((photo.y + normalY * d + jitter(idx, 103, styleAmp * 0.6)).toFixed(3)),
        z: Number((photo.z + normalZ * d).toFixed(3)),
        yaw: Number(((photo.rotY || 0) + jitter(idx, 104, config.style === 'swoop' ? 8 : 3)).toFixed(1)),
        tilt: Number(((photo.rotX || 0) + jitter(idx, 105, config.style === 'swoop' ? 4 : 2)).toFixed(1)),
        roll: Number((config.style === 'swoop' ? jitter(idx, 106, 5) : 0).toFixed(1)),
        easing,
        smoothness,
        label: photo.name,
        targetType: 'photo',
        targetId: photo.id,
      });
    });
  }

  // Build subtle camera spots synced to visible 2D lyric lines (without moving or placing lyrics in 3D!)
  if (wantLyrics) {
    const visibleLines = lyrics
      .filter((line) => {
        if (line.hidden) {
          skipped.push(`Lyric "${line.text.slice(0, 18)}" (hidden)`);
          return false;
        }
        return true;
      })
      .sort((a, b) => a.start - b.start);

    if (!visibleLines.length && !lyrics.some((l) => l.hidden)) {
      skipped.push('No visible lyrics yet');
    }

    const anchorPool = candidatePhotos.length > 0 ? candidatePhotos : photos;
    visibleLines.forEach((line, idx) => {
      const leadIn = Math.max(0, config.lyricLeadIn ?? 0.4);
      const time = Math.max(0, Math.min(safeDuration, line.start - leadIn));
      const anchor = anchorPool.length ? anchorPool[idx % anchorPool.length] : null;
      const basePos = anchor
        ? {
            x: anchor.x,
            y: anchor.y,
            z: anchor.z + computeFramingDistance(
              getPhotoWorldSize(anchor).width,
              getPhotoWorldSize(anchor).height,
              aspect,
              Math.min(0.95, config.closeness + 0.08)
            ),
          }
        : { ...BOARD3D_DEFAULT_CAMERA };

      generated.push({
        id: `auto-l-${Date.now()}-${seed}-${idx}`,
        time: Number(time.toFixed(2)),
        x: Number((basePos.x + jitter(idx, 201, 0.45)).toFixed(3)),
        y: Number((basePos.y + jitter(idx, 202, 0.25)).toFixed(3)),
        z: Number((basePos.z + jitter(idx, 203, 0.35)).toFixed(3)),
        yaw: Number(jitter(idx, 204, config.style === 'swoop' ? 6 : 2.5).toFixed(1)),
        tilt: Number(jitter(idx, 205, 2.5).toFixed(1)),
        roll: Number((config.style === 'swoop' ? jitter(idx, 206, 3.5) : 0).toFixed(1)),
        easing,
        smoothness,
        label: line.text.slice(0, 18),
        targetType: 'lyric',
        targetId: line.lineId,
      });
    });
  }

  // Merge respecting minGap (prefer lyric stops when both are close)
  const minGap = Math.max(0.2, config.minGap ?? 0.6);
  const combinedSource = mode === 'add' ? [...existingStops, ...generated] : generated;
  combinedSource.sort((a, b) => a.time - b.time);

  const merged: Board3DCameraStop[] = [];
  for (const stop of combinedSource) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(stop.time - prev.time) < minGap) {
      if (stop.targetType === 'lyric' && prev.targetType !== 'lyric') {
        merged[merged.length - 1] = stop;
      } else if (stop.targetType === 'manual' && prev.targetType !== 'lyric') {
        merged[merged.length - 1] = stop;
      }
      continue;
    }
    merged.push(stop);
  }

  // Clamp angle jumps so camera never spins wildly
  for (let i = 1; i < merged.length; i++) {
    const prev = merged[i - 1];
    const curr = merged[i];
    merged[i] = {
      ...curr,
      yaw: Number(clampAngleStep(prev.yaw, curr.yaw, 55).toFixed(1)),
      tilt: Number(clampAngleStep(prev.tilt, curr.tilt, 35).toFixed(1)),
      roll: Number(clampAngleStep(prev.roll, curr.roll, 25).toFixed(1)),
    };
  }

  return { stops: merged, skipped };
}
