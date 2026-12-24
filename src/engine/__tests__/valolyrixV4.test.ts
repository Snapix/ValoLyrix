import test from 'node:test';
import assert from 'node:assert/strict';
import { ASPECT_DIMENSIONS, type AspectRatio, type TimedWord } from '../../types/project';
import { shiftTimedWordsByTrim } from '../boardLyricsMath';
import { compute3DLyricPoseInFrontOfCamera } from '../boardCamera3d';
import { parseSongFromFilename } from '../audioMetadata';
import { parseLrcText, wordTimedMatchesReference } from '../../../api/lyricsProviders';

test('ASPECT_DIMENSIONS supports all 6 video formats with even dimensions', () => {
  const expected: AspectRatio[] = ['9:16', '4:5', '1:1', '4:3', '16:9', '21:9'];
  for (const ratio of expected) {
    const dim = ASPECT_DIMENSIONS[ratio];
    assert.ok(dim, `Missing dimension for ${ratio}`);
    assert.ok(dim.width >= 720 && dim.height >= 720);
    assert.equal(dim.width % 2, 0, `${ratio} width must be even`);
    assert.equal(dim.height % 2, 0, `${ratio} height must be even`);
  }
});

test('shiftTimedWordsByTrim shifts words to video time 0 and clips outside range', () => {
  const words: TimedWord[] = [
    { text: 'Before', start: 2, end: 4, lineId: 'l1' },
    { text: 'CutIn', start: 9, end: 11, lineId: 'l2' },
    { text: 'Mid', start: 12, end: 14, lineId: 'l2' },
    { text: 'After', start: 25, end: 27, lineId: 'l3' },
  ];
  const shifted = shiftTimedWordsByTrim(words, { start: 10, end: 20 });
  assert.equal(shifted.length, 2);
  assert.equal(shifted[0].text, 'CutIn');
  assert.equal(shifted[0].start, 0);
  assert.equal(shifted[0].end, 1);
  assert.equal(shifted[1].text, 'Mid');
  assert.equal(shifted[1].start, 2);
  assert.equal(shifted[1].end, 4);
});

test('compute3DLyricPoseInFrontOfCamera places 3D lyrics forward along camera view', () => {
  const pose = compute3DLyricPoseInFrontOfCamera(
    [{ id: 's1', time: 0, x: 2, y: 1, z: 8, roll: 0, tilt: 0, yaw: 0, easing: 'linear' }],
    0,
    5,
    -0.4
  );
  assert.equal(pose.x, 2);
  assert.ok(Math.abs(pose.z - 3) < 0.05, `expected z ~3, got ${pose.z}`);
  assert.ok(Math.abs(pose.y - 0.6) < 0.05, `expected y ~0.6, got ${pose.y}`);
});

test('parseSongFromFilename extracts Artist - Title cleanly', () => {
  assert.deepEqual(parseSongFromFilename('The Weeknd - Blinding Lights.mp3'), {
    artist: 'The Weeknd',
    title: 'Blinding Lights',
  });
  assert.deepEqual(parseSongFromFilename('My_Song_Demo.wav'), {
    artist: '',
    title: 'My Song Demo',
  });
});

test('parseLrcText detects enhanced word-by-word LRC timestamps', () => {
  const enhanced = '[00:01.00]<00:01.00>Hello <00:01.40>world <00:01.90>now\n[00:03.00]<00:03.00>Second <00:03.50>line';
  const parsed = parseLrcText(enhanced);
  assert.ok(parsed, 'parsed should not be null');
  assert.equal(parsed.wordTimed, true);
  assert.equal(parsed.lines.length, 2);
  assert.equal(parsed.lines[0].words[0].text, 'Hello');
  assert.equal(parsed.lines[0].words[0].start, 1);
  assert.ok(parsed.lines[0].words.length >= 3);
});

test('wordTimedMatchesReference accepts matching text and rejects mismatched songs', () => {
  const wordLines = [
    {
      lineId: 'l1',
      text: 'I been tryna call',
      start: 1,
      end: 2,
      wordTimed: true,
      words: [
        { text: 'I', start: 1, end: 1.2, lineId: 'l1' },
        { text: 'been', start: 1.2, end: 1.4, lineId: 'l1' },
        { text: 'tryna', start: 1.4, end: 1.7, lineId: 'l1' },
        { text: 'call', start: 1.7, end: 2.0, lineId: 'l1' },
      ],
    },
  ];
  const ref = [{ lineId: 'r1', text: 'I been tryna call', start: 1, end: 2, wordTimed: false, words: [] }];
  const wrong = [{ lineId: 'w1', text: 'Completely unrelated chorus lyrics here', start: 1, end: 3, wordTimed: false, words: [] }];
  assert.equal(wordTimedMatchesReference(wordLines, ref).ok, true);
  assert.equal(wordTimedMatchesReference(wordLines, wrong).ok, false);
});
