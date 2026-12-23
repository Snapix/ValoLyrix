const ZERO_WIDTH_AND_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu;

/** Normalize imported lyric glyphs without removing combining marks or non-Latin scripts. */
export function sanitizeLyricText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .replace(ZERO_WIDTH_AND_CONTROL, '')
    .replace(/[\t\r\n]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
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
