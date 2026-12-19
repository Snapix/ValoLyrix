import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptsDrop, getDropStart, hasTrackOverlaps, isValidDropPosition, nearestFreeStart, placeExternalDrop } from '../timelineRules';
import { DEFAULT_TRANSITION, type Track } from '../../types/project';

test('tracks reject files and clips of the wrong type', () => {
  assert.equal(acceptsDrop('media', { kind: 'external', mime: 'image/jpeg' }), true);
  assert.equal(acceptsDrop('media', { kind: 'external', mime: 'video/mp4' }), false);
  assert.equal(acceptsDrop('audio', { kind: 'external', mime: 'audio/mpeg' }), true);
  assert.equal(acceptsDrop('text', { type: 'media' }), false);
  assert.equal(acceptsDrop('person', { type: 'text' }), false);
});

test('conflicting drops move to nearest free slot without overlap', () => {
  const clips = [
    { id: 'a', start: 0, duration: 5, transitionIn: DEFAULT_TRANSITION },
    { id: 'b', start: 10, duration: 5, transitionIn: DEFAULT_TRANSITION },
  ];
  assert.equal(nearestFreeStart(clips, 2, 3), 5);
  assert.equal(nearestFreeStart(clips, 11, 2), 8);
  assert.equal(isValidDropPosition(clips, 5, 3), true);
  assert.equal(hasTrackOverlaps([...clips, { id: 'c', start: 5, duration: 3, transitionIn: DEFAULT_TRANSITION }]), false);
});

test('external photo drop places photo on Media track at requested time', () => {
  const track: Track = { id: 'm', type: 'media', name: 'Media', visible: true, locked: false, clips: [] };
  const result = placeExternalDrop(track, { name: 'photo.jpg', type: 'image/jpeg' }, 12, 'photo-1', 'blob:photo');
  assert.equal(result.ok, true);
  if (result.ok) { assert.equal(result.clip.start, 12); assert.equal(result.clip.src, 'blob:photo'); }
});

test('drop coordinate math maps pointer, scroll and snapping accurately', () => {
  assert.equal(getDropStart(260, 100, 80, 20, 1.5), 10.5);
  assert.equal(getDropStart(260, 100, 80, 20, 1.5, [10.4], false), 10.4);
  assert.equal(getDropStart(260, 100, 80, 20, 1.5, [10], true), 10.5);
});
