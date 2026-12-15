import type { Clip, Project, Track, TrackType } from '../types/project';
import { DEFAULT_TRANSFORM, DEFAULT_TRANSITION } from '../types/project';

export const TRACK_ORDER: TrackType[] = ['camera', 'person', 'text', 'media', 'audio'];
export const clampTime = (value: number): number => Math.max(0, Number(value) || 0);

export const pointerToTime = (pointerX: number, trackLeft: number, scrollLeft: number, pixelsPerSecond: number): number =>
  clampTime((pointerX - trackLeft + scrollLeft) / Math.max(0.001, pixelsPerSecond));

export const timeToPixels = (start: number, pixelsPerSecond: number): number =>
  Math.max(0, Number(start) || 0) * pixelsPerSecond;

export interface DropItem { kind?: 'external' | 'clip'; mime?: string; type?: TrackType; }

export function acceptsDrop(trackType: TrackType, item: DropItem): boolean {
  if (trackType === 'media') return item.kind === 'external' ? String(item.mime || '').startsWith('image/') : item.type === 'media';
  if (trackType === 'audio') return item.kind === 'external' ? String(item.mime || '').startsWith('audio/') : item.type === 'audio';
  if (trackType === 'text') return item.type === 'text';
  if (trackType === 'person') return item.type === 'person';
  if (trackType === 'camera') return item.type === 'camera';
  return false;
}

export function overlaps(a: Pick<Clip, 'start' | 'duration' | 'transitionIn'>, b: Pick<Clip, 'start' | 'duration' | 'transitionIn'>): boolean {
  const aStart = Number(a.start) || 0;
  const aEnd = aStart + Math.max(0, Number(a.duration) || 0);
  const bStart = Number(b.start) || 0;
  const bEnd = bStart + Math.max(0, Number(b.duration) || 0);
  const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
  if (overlap <= 0) return false;
  const tDur = (spec?: { type?: string; duration?: number }) =>
    spec && spec.type && spec.type !== 'cut' ? Math.max(0, Number(spec.duration) || 0) : 0;
  const allowed = Math.max(tDur(a.transitionIn), tDur(b.transitionIn));
  return overlap > allowed + 0.001;
}

export function nearestFreeStart(
  trackClips: Pick<Clip, 'id' | 'start' | 'duration' | 'transitionIn'>[],
  desiredStart: number,
  duration: number,
  movingId: string | null = null,
  transitionDuration = 0
): number {
  const desired = clampTime(desiredStart);
  const span = Math.max(0.05, Number(duration) || 0.05);
  const others = trackClips.filter((c) => c.id !== movingId).slice().sort((a, b) => a.start - b.start);
  const tAllowance = Math.max(0, transitionDuration);
  const candidates = [
    desired,
    ...others.flatMap((c) => [Math.max(0, c.start - span), Math.max(0, c.start + c.duration - tAllowance)]),
  ].sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired));

  for (const candidate of candidates) {
    const probe = {
      start: candidate,
      duration: span,
      transitionIn: {
        type: tAllowance > 0 ? ('crossfade' as const) : ('cut' as const),
        duration: tAllowance,
        easing: 'linear' as const,
      },
    };
    if (!others.some((c) => overlaps(probe, c))) return candidate;
  }

  let cursor = desired;
  for (const clip of others) {
    if (cursor + span <= clip.start) return cursor;
    cursor = Math.max(cursor, clip.start + clip.duration);
  }
  return cursor;
}

export function snapTime(value: number, candidates: number[], pixelsPerSecond: number, thresholdPx = 8, disabled = false): number {
  if (disabled) return clampTime(value);
  let best = value;
  let bestDistance = thresholdPx;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - value) * pixelsPerSecond;
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return clampTime(best);
}

export function getDropStart(
  pointerX: number,
  trackLeft: number,
  scrollLeft: number,
  pixelsPerSecond: number,
  clipOffset = 0,
  candidates: number[] = [],
  disableSnap = false
): number {
  const raw = pointerToTime(pointerX, trackLeft, scrollLeft, pixelsPerSecond) - Math.max(0, Number(clipOffset) || 0);
  return snapTime(raw, candidates, pixelsPerSecond, 8, disableSnap);
}

export function hasTrackOverlaps(clips: Pick<Clip, 'id' | 'start' | 'duration' | 'transitionIn'>[], movingId: string | null = null): boolean {
  const ordered = clips.filter((clip) => clip.id !== movingId).slice().sort((a, b) => a.start - b.start);
  for (let i = 1; i < ordered.length; i++) {
    if (overlaps(ordered[i - 1], ordered[i])) return true;
  }
  return false;
}

export function isValidDropPosition(
  clips: Pick<Clip, 'id' | 'start' | 'duration' | 'transitionIn'>[],
  start: number,
  duration: number,
  movingId: string | null = null
): boolean {
  const candidate = { start: clampTime(start), duration: Math.max(0.05, Number(duration) || 0.05), transitionIn: DEFAULT_TRANSITION };
  return !clips.some((clip) => clip.id !== movingId && overlaps(candidate, clip));
}

export function placeExternalDrop(
  track: Track,
  file: { name: string; type: string; duration?: number },
  start: number,
  id: string,
  url: string,
  assetKey?: string
): { ok: true; clip: Clip } | { ok: false; reason: string } {
  if (!acceptsDrop(track.type, { kind: 'external', mime: file.type })) {
    const expected = track.type === 'media' ? 'photos' : track.type === 'audio' ? 'audio' : 'its own clip type';
    return { ok: false, reason: `This track only accepts ${expected}.` };
  }
  const duration = track.type === 'media' ? 5 : Math.max(0.1, Number(file.duration) || 30);
  const freeStart = nearestFreeStart(track.clips, clampTime(start), duration, null, 0);
  const clip: Clip = {
    id,
    type: track.type,
    name: file.name,
    start: freeStart,
    duration,
    src: url,
    assetKey,
    visible: true,
    locked: false,
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    transitionIn: { ...DEFAULT_TRANSITION },
    motionPreset: 'none',
    fitMode: 'cover',
  };
  return { ok: true, clip };
}

export function syncLinkedClips(project: Project, clipId: string): Project {
  const allClips = project.tracks.flatMap((t) => t.clips);
  const source = allClips.find((c) => c.id === clipId);
  if (!source) return project;
  return {
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((c) => {
        if (c.linkedTo === clipId) {
          return {
            ...c,
            start: source.start,
            duration: source.duration,
            transform: { ...source.transform },
            motionPreset: source.motionPreset,
            transitionIn: { ...source.transitionIn },
          };
        }
        return c;
      }),
    })),
  };
}
