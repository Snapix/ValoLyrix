import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSpreadPhotoPosition,
  computeWordWorldPosition,
  isPointInBoardCamera,
} from '../boardCamera';
import { computeWaveformPeaks } from '../waveform';
import { applyVzoomPresetToSettings } from '../vzoom';
import { sanitizeLyricText } from '../lyricText';
import { isImageFile } from '../photoNormalize';
import { DEFAULT_VZOOM } from '../../types/project';

test('computeSpreadPhotoPosition places first photo at origin and spreads subsequent photos along an S-curve', () => {
  const first = computeSpreadPhotoPosition(0);
  const second = computeSpreadPhotoPosition(1);
  const third = computeSpreadPhotoPosition(2);

  assert.equal(first.x, 0);
  assert.equal(first.y, 0);
  assert.ok(Math.hypot(second.x - first.x, second.y - first.y) >= 300);
  assert.ok(Math.hypot(third.x - second.x, third.y - second.y) >= 300);
  assert.notEqual(second.x, third.x);
});

test('computeWordWorldPosition handles unrotated and rotated scenes', () => {
  const unrotated = computeWordWorldPosition(
    { x: 100, y: 200, width: 400, height: 500, scale: 1, rotation: 0 },
    75,
    50,
  );
  assert.ok(Math.abs(unrotated.x - 200) < 0.01);
  assert.ok(Math.abs(unrotated.y - 200) < 0.01);

  const rotated = computeWordWorldPosition(
    { x: 0, y: 0, width: 200, height: 200, scale: 1, rotation: 90 },
    100,
    50,
  );
  // Local (+100, 0) rotated 90deg -> (0, +100)
  assert.ok(Math.abs(rotated.x) < 0.01);
  assert.ok(Math.abs(rotated.y - 100) < 0.01);
});

test('isPointInBoardCamera detects visible vs out-of-frame points accurately', () => {
  const cam = { x: 0, y: 0, scale: 1, zoom: 1, rotation: 0 };
  const frame = { width: 1080, height: 1920 };
  assert.equal(isPointInBoardCamera({ x: 0, y: 0 }, cam, frame), true);
  assert.equal(isPointInBoardCamera({ x: 400, y: 700 }, cam, frame), true);
  assert.equal(isPointInBoardCamera({ x: 1200, y: 0 }, cam, frame), false);
  // Zoomed in 2x halves the visible half-width to 270
  assert.equal(
    isPointInBoardCamera({ x: 400, y: 0 }, { x: 0, y: 0, scale: 2, zoom: 2, rotation: 0 }, frame),
    false,
  );
});

test('computeWaveformPeaks normalizes amplitudes into [0.05, 1] and handles empty input', () => {
  const empty = computeWaveformPeaks(new Float32Array(0), 8);
  assert.equal(empty.length, 8);
  assert.ok(empty.every((p) => p === 0.12));

  const peaks = computeWaveformPeaks(new Float32Array([0, 0.25, 0.5, 1, 0, 0.5, 0.2, 0.1]), 8);
  assert.equal(peaks.length, 8);
  for (const p of peaks) {
    assert.ok(p >= 0.05 && p <= 1);
  }
  assert.equal(peaks[3], 1);
});

test('applyVzoomPresetToSettings applies Off, Low, Medium, and High presets cleanly', () => {
  const off = applyVzoomPresetToSettings(DEFAULT_VZOOM, 'off');
  assert.equal(off.preset, 'off');
  assert.equal(off.zoom, 1);

  const low = applyVzoomPresetToSettings(DEFAULT_VZOOM, 'low');
  const med = applyVzoomPresetToSettings(DEFAULT_VZOOM, 'medium');
  const high = applyVzoomPresetToSettings(DEFAULT_VZOOM, 'high');
  assert.ok(low.zoom < med.zoom && med.zoom < high.zoom);
  assert.equal(high.keepNeighborsVisible, false);
});

test('sanitizeLyricText removes invisible/replacement glyphs while preserving Devanagari and accents', () => {
  const dirty = 'Hello\u200B\u00AD\uFFFC\uFFFD world';
  assert.equal(sanitizeLyricText(dirty), 'Hello world');

  const hindi = 'तेरे\u200B बिना';
  assert.equal(sanitizeLyricText(hindi), 'तेरे बिना');

  const accented = 'cafe\u0301';
  assert.equal(sanitizeLyricText(accented), 'café');
});

test('isImageFile accepts standard image MIME types and filename extensions when MIME is empty', () => {
  assert.equal(isImageFile(new File(['x'], 'photo.jpg', { type: 'image/jpeg' })), true);
  assert.equal(isImageFile(new File(['x'], 'photo.png', { type: '' })), true);
  assert.equal(isImageFile(new File(['x'], 'photo.webp', { type: '' })), true);
  assert.equal(isImageFile(new File(['x'], 'clip.mp4', { type: 'video/mp4' })), false);
  assert.equal(isImageFile(new File(['x'], 'notes.txt', { type: 'text/plain' })), false);
});
