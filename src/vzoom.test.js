import test from 'node:test';
import assert from 'node:assert/strict';
import { vzoomAt, vzoomWords } from './vzoom.js';

const projectWithWords = () => ({
  tracks: [{
    type: 'text',
    clips: [
      { id: 'one', start: 0, duration: 1, props: { lineId: 'line-1', text: 'one' } },
      { id: 'two', start: 1, duration: 1, props: { lineId: 'line-1', text: 'two' } },
      { id: 'title', start: 0, duration: 5, props: { text: 'Not a lyric word' } },
    ],
  }],
  vzoom: { on: true, zoom: 3, rot: 10, ease: 'linear', move: 1, outro: 0.5 },
});

test('Vzoom recognizes lyric words on the editor text tracks', () => {
  const project = projectWithWords();

  assert.deepEqual(vzoomWords(project).map((word) => word.id), ['one', 'two']);
  const frame = vzoomAt(project, 0.5);

  assert.equal(frame.camera.x, 50);
  assert.equal(frame.camera.y, 51.5);
  assert.equal(frame.camera.zoom, 2);
  assert.equal(frame.camera.rot, 5);
  assert.deepEqual([...frame.words.keys()], ['one']);
});

test('Vzoom applies per-word camera overrides and exits to a full view', () => {
  const project = projectWithWords();
  project.vzoom.words = { two: { x: 80, y: 25, zoom: 4, rot: 20 } };

  const wordFrame = vzoomAt(project, 1.25);
  assert.equal(wordFrame.camera.x, 57.5);
  assert.equal(wordFrame.camera.zoom, 3.25);
  assert.deepEqual([...wordFrame.words.keys()], ['one', 'two']);

  const outroFrame = vzoomAt(project, 1.8);
  assert.equal(outroFrame.camera.x, 62);
  assert.equal(outroFrame.camera.y, 36.2);
});

test('Vzoom stays disabled until enabled and returns a full view before lyrics', () => {
  const project = projectWithWords();
  project.vzoom.on = false;
  assert.equal(vzoomAt(project, 0.5), null);

  project.vzoom.on = true;
  const frame = vzoomAt(project, -1);
  assert.deepEqual(frame.camera, { x: 50, y: 50, zoom: 1, rot: 0 });
  assert.equal(frame.words.size, 0);
});

test('Vzoom returns to the full frame when no lyric word is active', () => {
  const project = projectWithWords();
  const frame = vzoomAt(project, 2.2);
  assert.deepEqual(frame.camera, { x: 50, y: 50, zoom: 1, rot: 0 });
  assert.equal(frame.words.size, 0);
});
