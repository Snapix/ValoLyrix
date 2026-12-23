import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PHOTO_LONG_EDGE, normalizedPhotoDimensions } from '../photoNormalize';

test('large photos are downscaled to a 2048px long edge without changing aspect ratio', () => {
  assert.deepEqual(normalizedPhotoDimensions(4000, 2000), { width: 2048, height: 1024 });
  assert.deepEqual(normalizedPhotoDimensions(2000, 4000), { width: 1024, height: 2048 });
  assert.equal(MAX_PHOTO_LONG_EDGE, 2048);
  assert.deepEqual(normalizedPhotoDimensions(4000, 2000, 512), { width: 512, height: 256 });
});

test('small photos retain their source dimensions', () => {
  assert.deepEqual(normalizedPhotoDimensions(800, 600), { width: 800, height: 600 });
});

test('invalid image dimensions are rejected instead of creating zero-sized board items', () => {
  assert.throws(() => normalizedPhotoDimensions(0, 100), /invalid dimensions/i);
  assert.throws(() => normalizedPhotoDimensions(Number.NaN, 100), /invalid dimensions/i);
});
