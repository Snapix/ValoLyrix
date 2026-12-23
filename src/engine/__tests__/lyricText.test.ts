import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLyricText } from '../lyricText';
import { parseLrc } from '../lyricImport';

test('sanitizes controls and zero-width junk while preserving normal English punctuation', () => {
  assert.equal(sanitizeLyricText('  Don\u200B\'t\u0000 stop!  '), "Don't stop!");
});

test('preserves Devanagari and combining marks', () => {
  assert.equal(sanitizeLyricText('नमस्ते दुनिया'), 'नमस्ते दुनिया');
});

test('LRC import strips invisible characters from timed lyric words', () => {
  const result = parseLrc('[00:00.00]Hello\u200B world!\u0000\n[00:02.00]नमस्ते दुनिया');
  assert.deepEqual(result.words.map((word) => word.text), ['Hello', 'world!', 'नमस्ते', 'दुनिया']);
});
