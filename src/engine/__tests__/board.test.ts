import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultBoardSettings } from '../../types/project';
import { getBoardCameraAt } from '../drawFrame';

test('new Board settings have no enabled lyric words by default', () => {
  const board = createDefaultBoardSettings();
  assert.deepEqual(board.wordStates, {});
});

test('Board camera interpolates between keyframes', () => {
  const camera = getBoardCameraAt([
    { id: 'a', time: 0, x: 0, y: 10, scale: 1, rotation: 0, easing: 'linear' },
    { id: 'b', time: 4, x: 100, y: 50, scale: 3, rotation: 20, easing: 'linear' },
  ], 2);
  assert.deepEqual(camera, { x: 50, y: 30, scale: 2, rotation: 10 });
});
