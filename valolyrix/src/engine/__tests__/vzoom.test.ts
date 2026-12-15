import test from 'node:test';
import assert from 'node:assert/strict';
import { generateVzoomKeyframes } from '../vzoom';
import { DEFAULT_TEXT_STYLE, DEFAULT_TRANSFORM, DEFAULT_TRANSITION, DEFAULT_VZOOM, type Clip } from '../../types/project';

const makeWord = (id: string, start: number, duration: number, x: number, y: number): Clip => ({
  id, type: 'text', name: id, text: id, lineId: 'line-1', start, duration,
  visible: true, locked: false, layerMode: 'behind',
  transform: { ...DEFAULT_TRANSFORM, x, y }, keyframes: [], transitionIn: DEFAULT_TRANSITION, motionPreset: 'none', style: DEFAULT_TEXT_STYLE,
});

test('Vzoom generates ordinary camera keyframes framing each lyric and returning to neutral', () => {
  const clips = [makeWord('one', 1, 1, 30, 40), makeWord('two', 2, 1, 70, 60)];
  const kfs = generateVzoomKeyframes(clips, { ...DEFAULT_VZOOM, zoom: 2, leadTime: 0.15, hold: 0.2 });
  assert.ok(kfs.length >= 4);
  assert.equal(kfs[0].zoom, 1);
  assert.equal(kfs[1].x, 30);
  assert.equal(kfs[1].y, 40);
  assert.equal(kfs[kfs.length - 1].zoom, 1);
  assert.equal(kfs[kfs.length - 1].x, 50);
});
