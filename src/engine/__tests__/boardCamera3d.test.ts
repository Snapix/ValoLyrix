import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD3D_DEFAULT_CAMERA,
  applyBoard3DLayout,
  detectBeatTimes,
  easingToSmoothness,
  generateAutoCameraStops,
  sampleBoard3DCamera,
  shortestAngleDelta,
  simplifyRecordedPathRDP,
  smoothnessToEasing,
  spreadBoard3DPhotoDepths,
  type CameraSample3D,
} from '../boardCamera3d';
import {
  buildLyricLinesFromTracks,
  getActiveBoard2DLyricLine,
  splitLineIntoEstimatedWords,
} from '../boardLyricsMath';
import type { Board2DLyricLine, Board3DCameraStop, Board3DPhoto, Clip } from '../../types/project';
import { DEFAULT_TRANSFORM, DEFAULT_TRANSITION } from '../../types/project';

function makePhoto(id: string, x = 0, y = 0, z = 0): Board3DPhoto {
  return {
    id,
    name: `Photo ${id}`,
    assetKey: `asset-${id}`,
    width: 1080,
    height: 1350,
    x,
    y,
    z,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scale: 1,
    frameStyle: 'none',
  };
}

function makeLyric(id: string, text: string, start: number, end: number, hidden = false): Board2DLyricLine {
  return {
    lineId: id,
    text,
    words: splitLineIntoEstimatedWords(text, start, end),
    start,
    end,
    hidden,
    estimatedTiming: true,
  };
}

function makeTextClip(id: string, lineId: string, text: string, start: number, duration: number): Clip {
  return {
    id,
    type: 'text',
    name: text,
    text,
    lineId,
    start,
    duration,
    visible: true,
    locked: false,
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    transitionIn: { ...DEFAULT_TRANSITION },
    motionPreset: 'none',
  };
}

test('sampleBoard3DCamera holds first and last stops outside range and blends shortest arc', () => {
  assert.deepEqual(sampleBoard3DCamera([], 5), BOARD3D_DEFAULT_CAMERA);

  const stops: Board3DCameraStop[] = [
    { id: 's1', time: 2, x: 0, y: 0, z: 6, roll: 170, tilt: 0, yaw: 0, easing: 'linear' },
    { id: 's2', time: 6, x: 8, y: 2, z: -2, roll: -170, tilt: 10, yaw: -20, easing: 'linear' },
  ];

  const before = sampleBoard3DCamera(stops, 0);
  assert.equal(before.x, 0);
  assert.equal(before.z, 6);

  const after = sampleBoard3DCamera(stops, 12);
  assert.equal(after.x, 8);
  assert.equal(after.z, -2);

  const mid = sampleBoard3DCamera(stops, 4);
  assert.ok(Math.abs(mid.x - 4) < 0.05);
  assert.ok(Math.abs(shortestAngleDelta(mid.roll, 180)) < 1);
});

test('smoothness mapping converts cleanly between Smooth / Quick / Even and easing names', () => {
  assert.equal(smoothnessToEasing('smooth'), 'ease-in-out');
  assert.equal(smoothnessToEasing('quick'), 'ease-out');
  assert.equal(smoothnessToEasing('even'), 'linear');
  assert.equal(easingToSmoothness('ease-in-out'), 'smooth');
  assert.equal(easingToSmoothness('ease-out'), 'quick');
  assert.equal(easingToSmoothness('linear'), 'even');
});

test('simplifyRecordedPathRDP collapses collinear samples while preserving turns', () => {
  const samples: CameraSample3D[] = [];
  for (let i = 0; i <= 10; i++) {
    samples.push({ time: i * 0.2, x: i, y: 0, z: 0, roll: 0, tilt: 0, yaw: 0 });
  }
  for (let i = 1; i <= 10; i++) {
    samples.push({ time: 2 + i * 0.2, x: 10, y: i * 0.6, z: -i * 0.5, roll: 0, tilt: 0, yaw: 0 });
  }

  const stops = simplifyRecordedPathRDP(samples, 0.2, 20);
  assert.ok(stops.length >= 3 && stops.length <= 5, `expected compact stops, got ${stops.length}`);
  assert.equal(stops[0].time, 0);
  assert.equal(stops[stops.length - 1].time, 4);
});

test('applyBoard3DLayout creates zero default tilt and supports all layouts', () => {
  const base = [makePhoto('1'), makePhoto('2'), makePhoto('3'), makePhoto('4')];
  for (const style of ['path', 'row', 'grid', 'spiral', 'scatter'] as const) {
    const laid = applyBoard3DLayout(base, style);
    assert.equal(laid.length, 4);
    assert.ok(laid.every((p) => p.rotX === 0 && p.rotY === 0 && p.rotZ === 0), `${style} should have zero default tilt`);
    const uniqueX = new Set(laid.map((p) => p.x.toFixed(2)));
    assert.ok(uniqueX.size >= 2, `layout ${style} should spread photos horizontally`);
  }

  const spread = spreadBoard3DPhotoDepths(base, 2.0);
  assert.deepEqual(
    spread.map((p) => p.z),
    [0, -2, -4, -6]
  );
});

test('boardLyrics2d loads song lyrics hidden by default and splits estimated word timings', () => {
  const words = splitLineIntoEstimatedWords('One two three', 2, 5);
  assert.equal(words.length, 3);
  assert.equal(words[0].start, 2);
  assert.equal(words[2].end, 5);
  assert.ok(words.every((w) => w.estimated));

  const clips: Clip[] = [
    makeTextClip('c1', 'line-1', 'Hello', 1.0, 0.5),
    makeTextClip('c2', 'line-1', 'world', 1.5, 0.5),
    makeTextClip('c3', 'line-2', 'Again', 3.0, 1.0),
  ];
  const lines = buildLyricLinesFromTracks(clips, [], 'word');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.hidden === true), 'newly loaded lyrics must start hidden');
  assert.equal(getActiveBoard2DLyricLine(lines, 1.2), null);

  const revealed = [{ ...lines[0], hidden: false }, lines[1]];
  assert.equal(getActiveBoard2DLyricLine(revealed, 1.2)?.lineId, 'line-1');
  assert.equal(getActiveBoard2DLyricLine(revealed, 3.2), null);
});

test('detectBeatTimes locates clear energy peaks', () => {
  const sampleRate = 8000;
  const duration = 6;
  const buf = new Float32Array(sampleRate * duration);
  for (const beatSec of [1.0, 2.5, 4.0]) {
    const start = Math.floor(beatSec * sampleRate);
    for (let i = 0; i < 800 && start + i < buf.length; i++) {
      buf[start + i] = 0.9;
    }
  }
  const beats = detectBeatTimes(buf, sampleRate, duration);
  assert.ok(beats.length >= 2, `expected >=2 beats, got ${beats.length}`);
});

test('generateAutoCameraStops respects selectedPhotoIds, variationSeed, beats, and reports hidden lyrics', () => {
  const photos = [makePhoto('p1', 0, 0, 0), makePhoto('p2', 6, 0, -4), makePhoto('p3', 12, 0, -8)];
  const lyrics = [
    makeLyric('l1', 'Visible line', 0.4, 2.0, false),
    makeLyric('l2', 'Hidden line', 3.0, 4.5, true),
  ];

  const run1 = generateAutoCameraStops({
    photos,
    lyrics,
    existingStops: [],
    duration: 10,
    aspect: '9:16',
    mode: 'replace',
    beats: [0.5, 2.2, 4.8],
    config: {
      target: 'both',
      photoTiming: 'beat',
      lyricLeadIn: 0.4,
      closeness: 0.6,
      style: 'swoop',
      speed: 'fast',
      selectedPhotoIds: ['p1', 'p3'],
      variationSeed: 1,
      minGap: 0.5,
    },
  });

  const run2 = generateAutoCameraStops({
    photos,
    lyrics,
    existingStops: [],
    duration: 10,
    aspect: '9:16',
    mode: 'replace',
    beats: [0.5, 2.2, 4.8],
    config: {
      target: 'both',
      photoTiming: 'beat',
      lyricLeadIn: 0.4,
      closeness: 0.6,
      style: 'swoop',
      speed: 'fast',
      selectedPhotoIds: ['p1', 'p3'],
      variationSeed: 5,
      minGap: 0.5,
    },
  });

  assert.ok(!run1.stops.some((s) => s.targetId === 'p2'), 'unselected photo p2 must be excluded');
  assert.ok(run1.skipped.some((s) => s.toLowerCase().includes('hidden')));
  assert.notEqual(run1.stops[0].x, run2.stops[0].x, 'different variationSeed should vary positions');
  assert.equal(run1.stops[0].smoothness, 'quick', 'fast speed should use quick smoothness');
});
