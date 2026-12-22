import test from 'node:test';
import assert from 'node:assert/strict';
import { getCameraAt, getClipTransformAt } from '../drawFrame';
import { DEFAULT_TRANSFORM, DEFAULT_TRANSITION, DEFAULT_VZOOM, createDefaultBoardSettings, type Clip, type Keyframe, type Project } from '../../types/project';

const projectWithCamera = (keyframes: Keyframe[]): Project => ({
  id: 'p1', mode: 'classic', classicSettings: { vzoom: DEFAULT_VZOOM }, board: createDefaultBoardSettings(), bakedBoard: null, name: 'Test', aspect: '9:16', fps: 30, duration: 20, song: null, vzoom: DEFAULT_VZOOM, updatedAt: 0,
  tracks: [{
    id: 'track-camera', type: 'camera', name: 'Camera', visible: true, locked: false,
    clips: [{ id: 'camera-global', type: 'camera', name: 'Camera', start: 0, duration: 86400, visible: true, locked: false, transform: DEFAULT_TRANSFORM, keyframes, transitionIn: DEFAULT_TRANSITION, motionPreset: 'none' }],
  }],
});

test('global camera is neutral until keyframes are added', () => {
  assert.deepEqual(getCameraAt(projectWithCamera([]), 4), { x: 50, y: 50, zoom: 1, rotation: 0 });
});

test('camera interpolates linearly between keyframes', () => {
  const project = projectWithCamera([
    { id: 'a', time: 0, x: 20, y: 30, zoom: 1, rotation: -10, easing: 'linear' },
    { id: 'b', time: 4, x: 60, y: 70, zoom: 3, rotation: 30, easing: 'linear' },
  ]);
  assert.deepEqual(getCameraAt(project, 2), { x: 40, y: 50, zoom: 2, rotation: 10 });
});

test('layer transforms interpolate with the shared keyframe system', () => {
  const clip: Clip = {
    id: 'c1', type: 'media', name: 'Photo', start: 0, duration: 5, visible: true, locked: false,
    transform: DEFAULT_TRANSFORM, transitionIn: DEFAULT_TRANSITION, motionPreset: 'none',
    keyframes: [
      { id: 'k1', time: 0, x: 20, y: 30, scale: 100, rotation: 0, opacity: 1, easing: 'linear' },
      { id: 'k2', time: 2, x: 40, y: 50, scale: 200, rotation: 20, opacity: 0.5, easing: 'linear' },
    ],
  };
  const tr = getClipTransformAt(clip, 1);
  assert.equal(tr.x, 30);
  assert.equal(tr.y, 40);
  assert.equal(tr.scale, 150);
  assert.equal(tr.rotation, 10);
  assert.equal(tr.opacity, 0.75);
});
