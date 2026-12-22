import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultBoardSettings, DEFAULT_TEXT_STYLE } from '../../types/project';
import { getBoardCameraAt } from '../drawFrame';
import { createBakedBoard } from '../boardBake';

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

test('bake snapshots enabled Board words and scene durations without duplicating source timing', () => {
  const board = createDefaultBoardSettings();
  board.scenes = [
    { id: 'scene-a', photoUrl: 'a.png', name: 'A', x: 0, y: 0, width: 800, height: 600, scale: 1, rotation: 0, wordIds: ['word-a'] },
    { id: 'scene-b', photoUrl: 'b.png', name: 'B', x: 900, y: 0, width: 800, height: 600, scale: 1, rotation: 0, wordIds: [] },
  ];
  board.cameraKeyframes = [
    { id: 'camera-a', sceneId: 'scene-a', time: 0, x: 0, y: 0, scale: 1, rotation: 0, easing: 'linear' },
    { id: 'camera-b', sceneId: 'scene-b', time: 8, x: 900, y: 0, scale: 1, rotation: 0, easing: 'linear' },
  ];
  board.wordStates['word-a'] = { enabled: true, sceneId: 'scene-a', x: 40, y: 55, style: { ...DEFAULT_TEXT_STYLE } };
  const project = {
    id: 'p', mode: 'board' as const, boardView: 'edit' as const, classicSettings: { vzoom: { zoom: 1, easing: 'linear' as const, leadTime: 0, hold: 0, keepNeighborsVisible: true, rotation: 0 } },
    board, bakedBoard: null, name: 'Test', aspect: '16:9' as const, fps: 30, duration: 20, song: null,
    vzoom: { zoom: 1, easing: 'linear' as const, leadTime: 0, hold: 0, keepNeighborsVisible: true, rotation: 0 }, updatedAt: 0,
    tracks: [{ id: 'text', type: 'text' as const, name: 'Text', visible: true, locked: true, clips: [{ id: 'word-a', type: 'text' as const, name: 'Hello', text: 'Hello', lineId: 'line-a', start: 2, duration: 1, visible: true, locked: true, transform: { x: 50, y: 50, scale: 100, rotation: 0, opacity: 1 }, keyframes: [], transitionIn: { type: 'cut' as const, duration: 0, easing: 'linear' as const }, motionPreset: 'none' as const }] }],
  };
  const baked = createBakedBoard(project, 123);
  assert.deepEqual(baked.scenes.map((scene) => scene.duration), [8, 12]);
  assert.deepEqual(baked.scenes.map((scene) => scene.transitionDuration), [0.5, 0]);
  assert.equal(baked.words.length, 1);
  assert.equal(baked.words[0].start, 2);
  assert.equal(baked.words[0].end, 3);
  assert.equal(baked.words[0].sceneId, 'scene-a');
});
