import type { Clip, Keyframe, Project, VzoomSettings } from '../types/project';

export function getLyricClips(project: Project): Clip[] {
  return project.tracks
    .filter((t) => t.type === 'text')
    .flatMap((t) => t.clips)
    .filter((c) => Boolean(c.lineId))
    .sort((a, b) => a.start - b.start);
}

const makeKfId = (prefix: string, i: number) => `${prefix}-${i}-${Math.random().toString(36).slice(2, 7)}`;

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
    const x = clip.transform.x;
    const y = clip.transform.y;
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
