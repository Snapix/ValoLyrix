const PI = Math.PI;
const backInConstant = 1.70158;
const backOutConstant = backInConstant + 1;
const easeInOut = (time, power) => time < 0.5
  ? (2 * time) ** power / 2
  : 1 - (2 - 2 * time) ** power / 2;

export const EASES = {
  linear: (time) => time,
  'ease in': (time) => time ** 2,
  'ease out': (time) => 1 - (1 - time) ** 2,
  'ease in-out': (time) => easeInOut(time, 2),
  'cubic in': (time) => time ** 3,
  'cubic out': (time) => 1 - (1 - time) ** 3,
  'cubic in-out': (time) => easeInOut(time, 3),
  quart: (time) => easeInOut(time, 4),
  quint: (time) => easeInOut(time, 5),
  sine: (time) => (1 - Math.cos(PI * time)) / 2,
  expo: (time) => time <= 0 ? 0 : time >= 1 ? 1 : time < 0.5
    ? 2 ** (20 * time - 10) / 2
    : (2 - 2 ** (10 - 20 * time)) / 2,
  circ: (time) => time < 0.5
    ? (1 - Math.sqrt(1 - 4 * time ** 2)) / 2
    : (Math.sqrt(1 - (2 - 2 * time) ** 2) + 1) / 2,
  'back out': (time) => 1 + backOutConstant * (time - 1) ** 3 + backInConstant * (time - 1) ** 2,
  'back in': (time) => backOutConstant * time ** 3 - backInConstant * time ** 2,
  elastic: (time) => time <= 0 ? 0 : time >= 1 ? 1
    : 2 ** (-10 * time) * Math.sin((time * 10 - 0.75) * 2 * PI / 3) + 1,
  bounce: (time) => {
    const n = 7.5625;
    const d = 2.75;
    if (time < 1 / d) return n * time ** 2;
    if (time < 2 / d) return n * (time - 1.5 / d) ** 2 + 0.75;
    if (time < 2.5 / d) return n * (time - 2.25 / d) ** 2 + 0.9375;
    return n * (time - 2.625 / d) ** 2 + 0.984375;
  },
  smoothstep: (time) => time ** 2 * (3 - 2 * time),
  smootherstep: (time) => time ** 3 * (time * (time * 6 - 15) + 10),
  'snap (whip)': (time) => 1 - (1 - time) ** 6,
};

export const VZ = {
  on: false,
  zoom: 2.2,
  rot: 0,
  ease: 'cubic in-out',
  move: 0.35,
  outro: 0.8,
  words: {},
};

const FULL = { x: 50, y: 50, zoom: 1, rot: 0 };
const mix = (from, to, progress) => Object.fromEntries(
  Object.keys(FULL).map((key) => [key, from[key] + (to[key] - from[key]) * progress]),
);

export function vzoomWords(project) {
  return (project?.tracks || [])
    .filter((track) => track.type === 'lyrics' || track.type === 'text')
    .flatMap((track) => track.clips || [])
    .filter((clip) => clip.props?.lineId)
    .sort((a, b) => a.start - b.start);
}

export function vzoomAt(project, time) {
  const settings = { ...VZ, ...project?.vzoom };
  if (!settings.on) return null;

  const allWords = vzoomWords(project);
  let current = null;
  for (const word of allWords) {
    if (word.start > time) break;
    current = word;
  }
  if (!current || time >= current.start + current.duration) return { camera: FULL, words: new Map() };

  const lineId = (word) => word.props.lineId || word.id;
  const line = allWords.filter((word) => lineId(word) === lineId(current));
  const shots = line.map((word, index) => {
    const override = settings.words?.[word.id] || {};
    return {
      id: word.id,
      start: word.start,
      end: word.start + word.duration,
      ease: override.ease || settings.ease,
      // Camera focus follows the word's authored position; never move the word itself.
      x: override.x ?? Number(word.transform?.x ?? word.props?.transform?.x ?? word.props?.x ?? 50),
      y: override.y ?? Number(word.transform?.y ?? word.props?.transform?.y ?? word.props?.y ?? 53),
      zoom: override.zoom ?? settings.zoom,
      rot: override.rot ?? settings.rot,
    };
  });
  const index = line.indexOf(current);
  const shot = shots[index];
  const animate = (from, to, start, duration, easing) => {
    const progress = Math.max(0, Math.min(1, (time - start) / Math.max(0.05, duration)));
    return mix(from, to, (EASES[easing] || EASES.linear)(progress));
  };

  let camera = animate(
    shots[index - 1] || FULL,
    shot,
    shot.start,
    Math.min(settings.move, shot.end - shot.start),
    shot.ease,
  );
  if (index === shots.length - 1) {
    const outroStart = Math.max(
      shot.start + Math.min(settings.move, (shot.end - shot.start) / 2),
      shot.end - settings.outro,
    );
    if (time >= outroStart) {
      camera = animate(shot, FULL, outroStart, settings.outro, settings.ease);
    }
  }

  return {
    camera,
    words: new Map(shots.slice(0, index + 1).map((word) => [word.id, word])),
  };
}
