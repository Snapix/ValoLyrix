import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraViewForViewport, clampCameraZoom, interpolateBoardCamera } from '../boardCamera';
import type { BoardCameraKeyframe } from '../../types/project';

const keys: BoardCameraKeyframe[] = [
  { id: 'a', time: 0, x: 100, y: 0, scale: 1, rotation: 0, easing: 'linear' },
  { id: 'b', time: 5, x: 1100, y: 500, scale: 2, rotation: 0, easing: 'linear' },
];

test('camera holds the first and last keyframes outside the keyed range', () => {
  assert.equal(interpolateBoardCamera(keys, -2).x, 100);
  assert.equal(interpolateBoardCamera(keys, 8).x, 1100);
});

test('camera interpolates world center and zoom between keyframes', () => {
  const mid = interpolateBoardCamera(keys, 2.5);
  assert.equal(mid.x, 600);
  assert.equal(mid.y, 250);
  assert.equal(mid.scale, 1.5);
});

test('camera zoom is clamped and invalid values cannot propagate NaN', () => {
  assert.equal(clampCameraZoom(Number.NaN), 1);
  assert.equal(clampCameraZoom(99), 3.5);
  assert.equal(interpolateBoardCamera([{ ...keys[0], scale: Number.NaN }], 0).scale, 1);
});

test('camera view transform centers camera world point and fits 9:16 frame', () => {
  const view = cameraViewForViewport({ x: 400, y: -200, scale: 1, rotation: 0 }, { width: 390, height: 500 }, '9:16');
  assert.ok(view.zoom > 0);
  assert.equal(view.pan.x, -400 * view.zoom);
  assert.equal(view.pan.y, 200 * view.zoom);
});
