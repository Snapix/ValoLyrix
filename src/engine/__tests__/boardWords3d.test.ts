import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD3D_MAX_FOV,
  BOARD3D_MIN_FOV,
  TILT_PRESETS,
  clampCameraFov,
  computeFocusPlanePlacement,
  computeSurfacePlacement,
  generateAutoCameraStops,
  levelCameraPose,
  sampleBoard3DCamera,
} from '../boardCamera3d';
import {
  buildLyricLinesFromTimedWords,
  buildLyricLinesFromTracks,
  countShownWords,
  ensureLineWordIds,
  filterVisibleWordWindow,
  flattenBoardWords,
  getActiveHiddenWordAtTime,
} from '../boardLyricsMath';
import type { Board2DLyricLine, Board3DCameraStop, Board3DPhoto, Clip } from '../../types/project';
import { DEFAULT_TRANSITION, DEFAULT_TRANSFORM } from '../../types/project';

function makePhoto(id: string, opts: Partial<Board3DPhoto> = {}): Board3DPhoto {
  return {
    id,
    name: `Photo ${id}`,
    assetKey: `asset-${id}`,
    width: 1080,
    height: 1920,
    x: 0,
    y: 0,
    z: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scale: 1,
    frameStyle: 'none',
    ...opts,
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

test('words start hidden by default with deterministic ids and preserve timing on Show/Hide checks', () => {
  const lines = buildLyricLinesFromTimedWords(
    [
      { text: 'Sky', start: 1.0, end: 1.5, lineId: 'l1' },
      { text: 'falls', start: 1.5, end: 2.2, lineId: 'l1' },
      { text: 'नया', start: 3.0, end: 3.8, lineId: 'l2' },
    ],
    'word',
  );
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.hidden === true));
  const flat = flattenBoardWords(lines);
  assert.equal(flat.length, 3);
  assert.ok(flat.every((w) => w.shown === false));
  assert.deepEqual(countShownWords(lines), { shown: 0, total: 3 });

  const fromTracks = buildLyricLinesFromTracks(
    [
      makeTextClip('c1', 'l1', 'Sky', 1.0, 0.5),
      makeTextClip('c2', 'l1', 'falls', 1.5, 0.7),
    ],
    [],
    'word',
  );
  const ensured = ensureLineWordIds(fromTracks);
  assert.equal(ensured[0].words[0].id, 'l1:w:0');
  assert.equal(ensured[0].words[0].shown, false);
});

test('filterVisibleWordWindow virtualizes timeline words cleanly and getActiveHiddenWordAtTime advances', () => {
  const lines = buildLyricLinesFromTimedWords(
    [
      { text: 'One', start: 1, end: 2, lineId: 'l1' },
      { text: 'Two', start: 2, end: 3, lineId: 'l1' },
      { text: 'Far', start: 42, end: 43, lineId: 'l2' },
    ],
    'word',
  );
  const flat = flattenBoardWords(lines);
  const windowWords = filterVisibleWordWindow(flat, 0, 5);
  assert.deepEqual(
    windowWords.map((w) => w.text),
    ['One', 'Two'],
  );

  const active = getActiveHiddenWordAtTime(lines, 1.4, false);
  assert.equal(active?.text, 'One');

  // After showing 'One', consecutive T advances inside the line or forward via fallbackNext
  lines[0].words[0].shown = true;
  const next = getActiveHiddenWordAtTime(lines, 1.4, true);
  assert.equal(next?.text, 'Two');
});

test('computeSurfacePlacement places text in front of tilted photo surface and computeFocusPlanePlacement faces camera', () => {
  const tiltedPhoto = makePhoto('p1', { x: 2, y: 0, z: -2, rotX: -12, rotY: 28, rotZ: 5 });
  const surface = computeSurfacePlacement(
    { x: 2, y: 0, z: -2 },
    tiltedPhoto,
    { x: 4, y: 0, z: 6 },
    0.045,
  );
  assert.equal(surface.rotX, -12);
  assert.equal(surface.rotY, 28);
  assert.equal(surface.rotZ, 5);
  // Offset must move slightly toward +Z / camera normal
  assert.ok(surface.z > -2 && surface.x > 2, `expected normal offset toward camera, got (${surface.x}, ${surface.z})`);

  const focus = computeFocusPlanePlacement(
    { x: 0, y: 1, z: 6, roll: -4, tilt: 8, yaw: 15, fov: 50 },
    { x: 0, y: 1, z: 6 },
    { x: -0.2, y: 0, z: -0.98 },
    5,
  );
  assert.equal(focus.rotX, 8);
  assert.equal(focus.rotY, 15);
  assert.equal(focus.rotZ, -4);
  assert.ok(focus.z < 6, 'focus point must be in front of camera');
});

test('sampleBoard3DCamera uses Quaternion slerp without snaps and clamps/interpolates FOV lens', () => {
  assert.equal(clampCameraFov(10), BOARD3D_MIN_FOV);
  assert.equal(clampCameraFov(120), BOARD3D_MAX_FOV);

  const stops: Board3DCameraStop[] = [
    { id: 'a', time: 0, x: 0, y: 0, z: 6, roll: -15, tilt: 10, yaw: 170, fov: 35, easing: 'linear' },
    { id: 'b', time: 4, x: 4, y: 0, z: 2, roll: 15, tilt: -10, yaw: -170, fov: 75, easing: 'linear' },
  ];

  const mid = sampleBoard3DCamera(stops, 2);
  assert.equal(mid.fov, 55);
  assert.ok(Math.abs(mid.roll) < 5, `expected balanced intermediate roll via slerp, got ${mid.roll}`);

  const leveled = levelCameraPose(stops[0]);
  assert.deepEqual({ roll: leveled.roll, tilt: leveled.tilt, yaw: leveled.yaw }, { roll: 0, tilt: 0, yaw: 0 });
  assert.equal(TILT_PRESETS.length, 5);
});

test('generateAutoCameraStops succeeds when all words start hidden, adds push-in on single photo, and frames placed words', () => {
  const hiddenLines: Board2DLyricLine[] = buildLyricLinesFromTimedWords(
    [
      { text: 'Hello', start: 0.8, end: 1.5, lineId: 'l1' },
      { text: 'World', start: 2.4, end: 3.2, lineId: 'l2' },
    ],
    'word',
  );
  const singlePhoto = [makePhoto('p1', { x: 0, y: 0, z: 0, rotY: 25 })];

  // Single photo mode creates 2 smooth spots instead of static 1 spot
  const singlePhotoRes = generateAutoCameraStops({
    photos: singlePhoto,
    lyrics: hiddenLines,
    existingStops: [],
    duration: 10,
    aspect: '9:16',
    mode: 'replace',
    config: { target: 'photos', photoTiming: 'even', lyricLeadIn: 0.3, closeness: 0.6, style: 'glide', speed: 'normal', minGap: 0.5 },
  });
  assert.equal(singlePhotoRes.stops.length, 2);
  assert.ok(singlePhotoRes.stops[0].x > 0, 'should offset camera along rotated photo normal (+X for rotY=25)');

  // Lyrics-only mode when ALL words start hidden falls back gracefully instead of returning 0 stops
  const hiddenLyricsRes = generateAutoCameraStops({
    photos: singlePhoto,
    lyrics: hiddenLines,
    existingStops: [],
    duration: 10,
    aspect: '9:16',
    mode: 'replace',
    config: { target: 'lyrics', photoTiming: 'even', lyricLeadIn: 0.3, closeness: 0.6, style: 'glide', speed: 'normal', minGap: 0.5 },
  });
  assert.equal(hiddenLyricsRes.stops.length, 2);

  // Placed shown word gets targeted directly
  hiddenLines[0].words[0] = {
    ...hiddenLines[0].words[0],
    shown: true,
    placed3d: true,
    x: 9.5,
    y: 1.2,
    z: -4,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  };
  const placedWordRes = generateAutoCameraStops({
    photos: singlePhoto,
    lyrics: hiddenLines,
    existingStops: [],
    duration: 10,
    aspect: '9:16',
    mode: 'replace',
    config: { target: 'lyrics', photoTiming: 'even', lyricLeadIn: 0.2, closeness: 0.6, style: 'glide', speed: 'normal', minGap: 0.5 },
  });
  assert.equal(placedWordRes.stops.length, 1);
  assert.ok(Math.abs(placedWordRes.stops[0].x - 9.5) < 0.6, 'auto path must fly toward placed word x');
});
