import test from 'node:test';
import assert from 'node:assert/strict';
import { getCameraAt, getClipTransformAt } from './drawFrame.js';

const projectWith = (keyframes) => ({
  tracks: [{ id: 'track-camera', type: 'camera', name: 'Camera', clips: keyframes.length
    ? [{ id: 'camera-global', start: 0, duration: 86400, keyframes }]
    : [] }],
});

test('global camera is neutral until a keyframe is recorded', () => {
  assert.deepEqual(getCameraAt(projectWith([]), 4), {
    x: 50, y: 50, zoom: 1, rotation: 0,
  });
});

test('camera holds the first and last keyframe values outside the animated range', () => {
  const project = projectWith([
    { id: 'a', time: 2, x: 30, y: 40, zoom: 1.5, rotation: -8 },
    { id: 'b', time: 6, x: 70, y: 60, zoom: 2.5, rotation: 12 },
  ]);
  assert.deepEqual(
    (({ x, y, zoom, rotation }) => ({ x, y, zoom, rotation }))(getCameraAt(project, 0)),
    { x: 50, y: 50, zoom: 1, rotation: 0 },
  );
  assert.deepEqual(
    (({ x, y, zoom, rotation }) => ({ x, y, zoom, rotation }))(getCameraAt(project, 2)),
    { x: 30, y: 40, zoom: 1.5, rotation: -8 },
  );
  assert.deepEqual(
    (({ x, y, zoom, rotation }) => ({ x, y, zoom, rotation }))(getCameraAt(project, 9)),
    { x: 70, y: 60, zoom: 2.5, rotation: 12 },
  );
});

test('camera position, zoom and rotation interpolate from the shared keyframe track', () => {
  const project = projectWith([
    { id: 'a', time: 0, x: 20, y: 30, zoom: 1, rotation: -10, easing: 'linear' },
    { id: 'b', time: 4, x: 60, y: 70, zoom: 3, rotation: 30, easing: 'linear' },
  ]);
  const camera = getCameraAt(project, 2);
  assert.deepEqual(
    (({ x, y, zoom, rotation }) => ({ x, y, zoom, rotation }))(camera),
    { x: 40, y: 50, zoom: 2, rotation: 10 },
  );
});

test('ordinary layer transforms use the same interpolation model', () => {
  const layer = {
    transform: { x: 50, y: 50, scale: 100, rotation: 0, opacity: 1 },
    keyframes: [
      { time: 0, x: 20, y: 30, scale: 100, rotation: 0, opacity: 1, easing: 'linear' },
      { time: 2, x: 40, y: 50, scale: 200, rotation: 20, opacity: 0.5, easing: 'linear' },
    ],
  };
  const transform = getClipTransformAt(layer, 1);
  assert.equal(transform.x, 30);
  assert.equal(transform.y, 40);
  assert.equal(transform.scale, 150);
  assert.equal(transform.rotation, 10);
  assert.equal(transform.opacity, 0.75);
});
