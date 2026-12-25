import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD3D_DEFAULT_CAMERA,
  applyCameraDragDelta,
  applyCameraPosePatch,
  applyCameraTwoFingerGesture,
  clampCameraTilt,
  findCameraKeyframeNear,
  sampleBoard3DCamera,
  wrapCameraAngle,
} from '../boardCamera3d';
import type { Board3DCameraStop } from '../../types/project';

test('wrapCameraAngle keeps angles normalized within [-180, 180]', () => {
  assert.equal(wrapCameraAngle(0), 0);
  assert.equal(wrapCameraAngle(360), 0);
  assert.equal(wrapCameraAngle(190), -170);
  assert.equal(wrapCameraAngle(-190), 170);
  assert.equal(wrapCameraAngle(-0), 0);
});

test('clampCameraTilt clamps forward/back tilt cleanly to [-85, 85]', () => {
  assert.equal(clampCameraTilt(120), 85);
  assert.equal(clampCameraTilt(-120), -85);
  assert.equal(clampCameraTilt(-32.5), -32.5);
});

test('applyCameraDragDelta rotate turns right and tilts up/down intuitively', () => {
  const turnedRight = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'rotate', 50, 0, { rotateSens: 0.2 });
  assert.equal(turnedRight.yaw, -10);
  assert.equal(turnedRight.tilt, 0);

  const tiltedUp = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'rotate', 0, -40, { rotateSens: 0.25 });
  assert.equal(tiltedUp.tilt, 10);

  const tiltedDown = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'rotate', 0, 40, { rotateSens: 0.25 });
  assert.equal(tiltedDown.tilt, -10);

  const clamped = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'rotate', 0, -900, { rotateSens: 0.5 });
  assert.equal(clamped.tilt, 85);
});

test('applyCameraDragDelta move pans camera-relative and zoom dollies forward', () => {
  const panned = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'move', 100, -50, { moveSpeed: 0.02 });
  assert.ok(panned.x < BOARD3D_DEFAULT_CAMERA.x, 'dragging right moves camera left so scene slides right');
  assert.ok(panned.y < BOARD3D_DEFAULT_CAMERA.y, 'dragging up moves camera down so scene slides up');

  const zoomedIn = applyCameraDragDelta(BOARD3D_DEFAULT_CAMERA, 'zoom', 0, -50, { zoomSpeed: 0.04 });
  assert.ok(zoomedIn.z < BOARD3D_DEFAULT_CAMERA.z, 'dragging up dollies camera closer toward -Z');
});

test('applyCameraTwoFingerGesture combines pinch dolly, twist roll, and midpoint pan', () => {
  const next = applyCameraTwoFingerGesture(BOARD3D_DEFAULT_CAMERA, 1.2, 18, 40, -20, {
    dollyScale: 5,
    panSpeed: 0.01,
  });
  assert.ok(next.z < BOARD3D_DEFAULT_CAMERA.z, 'pinch out moves closer');
  assert.equal(next.roll, 18);
  assert.equal(next.x, -0.4);
  assert.equal(next.y, -0.2);
});

test('findCameraKeyframeNear matches exact and close stops cleanly', () => {
  const stops: Board3DCameraStop[] = [
    { id: 'k1', time: 1.0, x: 0, y: 0, z: 6, roll: 0, tilt: 0, yaw: 0, easing: 'ease-in-out' },
    { id: 'k2', time: 3.5, x: 2, y: 1, z: 4, roll: 5, tilt: -15, yaw: 20, easing: 'ease-in-out' },
  ];
  assert.equal(findCameraKeyframeNear(stops, 1.08)?.id, 'k1');
  assert.equal(findCameraKeyframeNear(stops, 3.4)?.id, 'k2');
  assert.equal(findCameraKeyframeNear(stops, 2.2), null);
});

test('applyCameraPosePatch and sampleBoard3DCamera preserve tilt forward/back across keyframes', () => {
  const p1 = applyCameraPosePatch(BOARD3D_DEFAULT_CAMERA, { x: 0, y: 0, z: 6, tilt: 0, yaw: 0, roll: 0 });
  const p2 = applyCameraPosePatch(BOARD3D_DEFAULT_CAMERA, { x: 2, y: 1.5, z: 4, tilt: -25, yaw: 20, roll: 8 });
  const stops: Board3DCameraStop[] = [
    { id: 'a', time: 0, ...p1, easing: 'linear', smoothness: 'even' },
    { id: 'b', time: 2, ...p2, easing: 'linear', smoothness: 'even' },
  ];
  const mid = sampleBoard3DCamera(stops, 1);
  assert.ok(mid.x > 0.5 && mid.x < 1.5);
  assert.ok(mid.tilt < -8 && mid.tilt > -18, `expected interpolated tilt near -12.5, got ${mid.tilt}`);
  assert.ok(mid.yaw > 5 && mid.yaw < 15, `expected interpolated yaw near 10, got ${mid.yaw}`);
  assert.ok(mid.roll > 2 && mid.roll < 6, `expected interpolated roll near 4, got ${mid.roll}`);
});
