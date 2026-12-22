import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultBoardSettings } from '../../types/project';

test('new Board settings have no enabled lyric words by default', () => {
  const board = createDefaultBoardSettings();
  assert.deepEqual(board.wordStates, {});
});
