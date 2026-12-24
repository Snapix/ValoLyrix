import type { Clip, Keyframe, Project, VzoomPreset, VzoomSettings } from '../types/project';
import { evaluateEasing } from '../constants/easings';

export const VZOOM_PRESETS: Record<VzoomPreset, Partial<VzoomSettings>> = {
  off: { preset: 'off', zoom: 1, rotation: 0 },
  low: { preset: 'low', zoom: 1.35, leadTime: 0.18, hold: 0.16, keepNeighborsVisible: true, rotation: 0 },
  medium: { preset: 'medium', zoom: 1.85, leadTime: 0.14, hold: 0.12, keepNeighborsVisible: true, rotation: 0 },
  high: { preset: 'high', zoom: 2.35, leadTime: 0.1, hold: 0.08, keepNeighborsVisible: false, rotation: 0 },
};

export function applyVzoomPresetToSettings(current: VzoomSettings, preset: VzoomPreset): VzoomSettings {
  return { ...current, ...VZOOM_PRESETS[preset], preset };
}

export function getLyricClips(project: Project): Clip[] {
  return project.tracks
    .filter((t) => t.type === 'text')
    .flatMap((t) => t.clips)
    .filter((c) => Boolean(c.lineId))
    .sort((a, b) => a.start - b.start);
}

const makeKfId = (prefix: string, i: number) => `${prefix}-${i}-${Math.random().toString(36).slice(2, 7)}`;

function getAnimatedPosition(clip: Clip, time: number): { x: number; y: number } {
  const frames = [...(clip.keyframes || [])].sort((a, b) => a.time - b.time);
  if (!frames.length) return { x: clip.transform.x, y: clip.transform.y };
  if (time <= frames[0].time) return { x: frames[0].x ?? clip.transform.x, y: frames[0].y ?? clip.transform.y };
  const last = frames[frames.length - 1];
  if (time >= last.time) return { x: last.x ?? clip.transform.x, y: last.y ?? clip.transform.y };
  const index = frames.findIndex((frame, i) => i < frames.length - 1 && time >= frame.time && time <= frames[i + 1].time);
  const a = frames[index], b = frames[index + 1];
  const raw = (time - a.time) / Math.max(0.001, b.time - a.time);
  const p = evaluateEasing(raw, a.easing || 'linear', a.cubicBezier);
  return {
    x: (a.x ?? clip.transform.x) + ((b.x ?? a.x ?? clip.transform.x) - (a.x ?? clip.transform.x)) * p,
    y: (a.y ?? clip.transform.y) + ((b.y ?? a.y ?? clip.transform.y) - (a.y ?? clip.transform.y)) * p,
  };
}

export function generateVzoomKeyframes(targetClips: Clip[], settings: VzoomSettings): Keyframe[] {
  const sorted = [...targetClips].sort((a, b) => a.start - b.start);
  if (!sorted.length) return [];

  const keyframes: Keyframe[] = [];
  const lead = Math.max(0.02, settings.leadTime);
  const hold = Math.max(0, settings.hold);
  const zoom = settings.keepNeighborsVisible ? Math.min(settings.zoom, 2.2) : Math.max(1.05, settings.zoom);

  const firstMoveStart = Math.max(0, sorted[0].start - lead);
  if (firstMoveStart > 0.01) {
    keyframes.push({ id: makeKfId('vz-in', 0), time: firstMoveStart, x: 50, y: 50, zoom: 1, rotation: 0, easing: settings.easing });
  }

  sorted.forEach((clip, idx) => {
    const arriveTime = Math.max(0, clip.start);
    // Aim the camera at the lyric's animated position, not its static base position.
    const { x, y } = getAnimatedPosition(clip, clip.start + Math.min(clip.duration * 0.5, Math.max(0.04, hold)));
    const rot = settings.rotation;

    keyframes.push({ id: makeKfId('vz-arr', idx), time: arriveTime, x, y, zoom, rotation: rot, easing: settings.easing });

    const nextClip = sorted[idx + 1];
    const clipEnd = clip.start + clip.duration;
    const nextMoveStart = nextClip ? Math.max(arriveTime + 0.04, nextClip.start - lead) : clipEnd;
    const holdTime = Math.min(nextMoveStart - 0.02, arriveTime + Math.max(hold, clip.duration * 0.5));
    if (holdTime > arriveTime + 0.03) {
      keyframes.push({ id: makeKfId('vz-hold', idx), time: holdTime, x, y, zoom, rotation: rot, easing: settings.easing });
    }
  });

  const last = sorted[sorted.length - 1];
  const outroEnd = last.start + last.duration + Math.max(0.35, lead * 2);
  keyframes.push({ id: makeKfId('vz-out', sorted.length), time: outroEnd, x: 50, y: 50, zoom: 1, rotation: 0, easing: settings.easing });

  keyframes.sort((a, b) => a.time - b.time);
  const deduped: Keyframe[] = [];
  for (const kf of keyframes) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.time - kf.time) < 0.01) deduped[deduped.length - 1] = kf;
    else deduped.push(kf);
  }
  return deduped;
}
