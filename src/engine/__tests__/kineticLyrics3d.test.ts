import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_KINETIC_CONFIG,
  KINETIC_FONTS,
  buildKineticFontStack,
  buildKineticWordLayout,
  countProtectedWords,
  createInitialKineticCamera,
  createWordProtectionSnapshot,
  extractKineticWordsFromProject,
  findKineticActiveIndex,
  resolveKineticConfig,
  stepKineticCameraState,
} from '../kineticLyrics3d';
import type { Project } from '../../types/project';

function makeTestProject(): Project {
  return {
    id: 'test-proj',
    name: 'Test Project',
    aspect: '9:16',
    fps: 30,
    duration: 15,
    mode: 'board',
    wizardStep: 'editor',
    song: { title: 'Test Song', artist: 'Tester', duration: 15 },
    tracks: [
      { id: 't-cam', type: 'camera', name: 'Camera', visible: true, locked: false, clips: [] },
      { id: 't-media', type: 'media', name: 'Media', visible: true, locked: false, clips: [] },
      { id: 't-text', type: 'text', name: 'Lyrics', visible: true, locked: false, clips: [] },
      { id: 't-audio', type: 'audio', name: 'Audio', visible: true, locked: false, clips: [] },
    ],
    camera: { x: 0, y: 0, zoom: 1, rotation: 0 },
    effects: [],
    vzoom: { zoom: 1, easing: 'ease-in-out', leadTime: 0, hold: 0, keepNeighborsVisible: true, rotation: 0 },
    createdAt: 0,
    updatedAt: 0,
  } as unknown as Project;
}

test('DEFAULT_KINETIC_CONFIG uses pitch-black background and unique Permanent Marker font', () => {
  assert.equal(DEFAULT_KINETIC_CONFIG.bgStyle, 'pure-black');
  assert.equal(DEFAULT_KINETIC_CONFIG.bgColor, '#000000');
  assert.equal(DEFAULT_KINETIC_CONFIG.showDotGrid, false);
  assert.equal(DEFAULT_KINETIC_CONFIG.ambientGlow, false);
  assert.equal(DEFAULT_KINETIC_CONFIG.font, 'Permanent Marker');
});

test('KINETIC_FONTS contains ONLY unique fancy/handwriting/display fonts (no normal sans fonts)', () => {
  const forbidden = [
    'Inter',
    'Noto Sans',
    'Noto Sans Devanagari',
    'Roboto',
    'Montserrat',
    'Poppins',
    'Plus Jakarta Sans',
    'Space Grotesk',
    'Arial',
    'Helvetica',
    'DM Sans',
    'Open Sans',
  ];
  for (const name of forbidden) {
    assert.ok(!KINETIC_FONTS.includes(name), `Normal font "${name}" must not be in KINETIC_FONTS`);
  }
  for (const required of ['Permanent Marker', 'Caveat Brush', 'Pacifico', 'Bangers', 'Orbitron', 'Monoton']) {
    assert.ok(KINETIC_FONTS.includes(required), `Expected fancy font "${required}" in KINETIC_FONTS`);
  }
  // Legacy normal font saved in old project falls back cleanly to Permanent Marker
  assert.equal(resolveKineticConfig({ font: 'Inter' }).font, 'Permanent Marker');
  assert.equal(resolveKineticConfig({ font: 'Noto Sans' }).font, 'Permanent Marker');
  assert.equal(resolveKineticConfig({ font: 'Caveat Brush' }).font, 'Caveat Brush');
  assert.match(buildKineticFontStack('Permanent Marker', 'Hello'), /Permanent Marker/);
  assert.ok(!buildKineticFontStack('Permanent Marker', 'Hello').includes('Inter'));
  assert.match(buildKineticFontStack('Permanent Marker', 'नमस्ते'), /Noto Sans Devanagari/);
});

test('extractKineticWordsFromProject falls back to sample lyrics when no lyrics exist', () => {
  const project = makeTestProject();
  const res = extractKineticWordsFromProject(project);
  assert.equal(res.isDemo, true);
  assert.ok(res.words.length >= 10);
  assert.equal(res.words[0].text, 'Midnight');
  assert.equal(res.words[0].key, 'sample_0');
  assert.equal(res.words[0].timeMs, null);
});

test('extractKineticWordsFromProject uses uploaded text clips with exact timing and stable keys', () => {
  const project = makeTestProject();
  const textTrack = project.tracks.find((t) => t.type === 'text');
  assert.ok(textTrack);
  textTrack.clips = [
    {
      id: 'c1',
      type: 'text',
      name: 'Neon lights',
      text: 'Neon lights',
      lineId: 'l1',
      start: 1,
      duration: 2,
      visible: true,
      locked: false,
      transform: { x: 50, y: 50, scale: 100, rotation: 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'cut', duration: 0, easing: 'linear' },
      motionPreset: 'none',
    },
    {
      id: 'c2',
      type: 'text',
      name: 'Glow',
      text: 'Glow',
      lineId: 'l2',
      start: 4,
      duration: 1.5,
      visible: true,
      locked: false,
      transform: { x: 50, y: 50, scale: 100, rotation: 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'cut', duration: 0, easing: 'linear' },
      motionPreset: 'none',
    },
  ];
  const res = extractKineticWordsFromProject(project);
  assert.equal(res.isDemo, false);
  assert.equal(res.words.length, 3);
  assert.equal(res.words[0].text, 'Neon');
  assert.equal(res.words[0].key, 'c_c1_0');
  assert.equal(res.words[0].timeMs, 1000);
  assert.equal(res.words[1].text, 'lights');
  assert.equal(res.words[1].timeMs, 2000);
  assert.equal(res.words[2].text, 'Glow');
  assert.equal(res.words[2].timeMs, 4000);
});

test('single-edited words with lockFromGlobal snapshot COMPLETELY ignore subsequent All Text changes', () => {
  const src = [
    { key: 'w0', text: 'One', timeMs: 0, durationMs: 800 },
    { key: 'w1', text: 'Two', timeMs: 800, durationMs: 800 },
    { key: 'w2', text: 'Three', timeMs: 1600, durationMs: 800 },
  ];

  // Initial layout
  const initialLayout = buildKineticWordLayout(src, DEFAULT_KINETIC_CONFIG);
  const word1Snapshot = createWordProtectionSnapshot(initialLayout[1]);

  // User edits word 1: custom text, color, scale, absolute X position, font
  const overrides = {
    w1: {
      ...word1Snapshot,
      text: 'HERO',
      color: '#00ffaa',
      scale: 1.75,
      absX: 420,
      font: 'Pacifico',
      uppercase: true,
      letterSpacing: 6,
      effect: 'rgb-slice' as const,
      effectMode: 'css' as const,
    },
  };
  assert.equal(countProtectedWords(overrides), 1);

  // Now user dramatically changes EVERY "All Text" global setting
  const newGlobalCfg = resolveKineticConfig({
    spread: 2.2,
    radius: 1100,
    depthStep: 2500,
    verticalSpread: 2.0,
    tiltAmount: 2.0,
    tiltX: 25,
    layoutSeed: 42,
    textScale: 0.6,
    opacity: 0.4,
    font: 'Bangers',
    fontWeight: 800,
    letterSpacing: 12,
    uppercase: true,
    colorMode: 'single',
    accentColor: '#ff0088',
    textColor: '#fde047',
    effectMode: 'css',
    globalEffect: 'glitch-flash',
    glowIntensity: 1.9,
    strokeWidth: 6.5,
    shadowDepth: 1.8,
  });

  const updated = buildKineticWordLayout(src, newGlobalCfg, overrides);

  // Non-edited words (w0, w2) MUST follow the new All Text settings
  assert.equal(updated[0].color, '#ff0088');
  assert.equal(updated[0].font, 'Bangers');
  assert.equal(updated[0].scale, 0.6);
  assert.equal(updated[0].effect, 'glitch-flash');
  assert.equal(updated[0].rotX, 25);
  assert.equal(updated[2].z, -5000);

  // Edited/locked word (w1) MUST stay 100% untouched by All Text changes!
  assert.equal(updated[1].isProtected, true);
  assert.equal(updated[1].text, 'HERO');
  assert.equal(updated[1].color, '#00ffaa');
  assert.equal(updated[1].font, 'Pacifico');
  assert.equal(updated[1].scale, 1.75);
  assert.equal(updated[1].x, 420);
  assert.equal(updated[1].y, initialLayout[1].y);
  assert.equal(updated[1].z, initialLayout[1].z);
  assert.equal(updated[1].rotX, initialLayout[1].rotX);
  assert.equal(updated[1].rotY, initialLayout[1].rotY);
  assert.equal(updated[1].rotZ, initialLayout[1].rotZ);
  assert.equal(updated[1].opacity, initialLayout[1].opacity);
  assert.equal(updated[1].textColor, initialLayout[1].textColor);
  assert.equal(updated[1].letterSpacing, 6);
  assert.equal(updated[1].uppercase, true);
  assert.equal(updated[1].effect, 'rgb-slice');
  assert.equal(updated[1].shadowDepth, initialLayout[1].shadowDepth);

  // Specifically verify a locked word with only position edited freezes its resolved Neon/Stroke/CSS look
  const neonIdx = initialLayout.findIndex((w) => w.isNeon);
  const targetIdx = neonIdx >= 0 ? neonIdx : 0;
  const targetBefore = initialLayout[targetIdx];
  const autoSnapshot = createWordProtectionSnapshot(targetBefore);
  assert.notEqual(autoSnapshot.effectMode, 'auto', 'Snapshot must freeze resolved effectMode instead of auto');
  for (let seed = 1; seed <= 12; seed++) {
    const shuffled = buildKineticWordLayout(
      src,
      { layoutSeed: seed, effectMode: 'auto' },
      { [targetBefore.key]: { ...autoSnapshot, absX: 123 } },
    );
    assert.equal(shuffled[targetIdx].isNeon, targetBefore.isNeon);
    assert.equal(shuffled[targetIdx].isStroke, targetBefore.isStroke);
    assert.equal(shuffled[targetIdx].x, 123);
  }
});

test('layoutSeed, timingLeadSec, tiltX, and snapWhileEditing work deterministically', () => {
  const src = [
    { key: 'a', text: 'First', timeMs: 0, durationMs: 1000 },
    { key: 'b', text: 'Second', timeMs: 1000, durationMs: 1000 },
    { key: 'c', text: 'Third', timeMs: 2000, durationMs: 1000 },
  ];
  const seed1 = buildKineticWordLayout(src, { layoutSeed: 1 });
  const seed7 = buildKineticWordLayout(src, { layoutSeed: 7 });
  assert.notEqual(seed1[1].x, seed7[1].x, 'Different layoutSeed should shuffle word positions');

  // timingLeadSec shifts when words activate
  assert.equal(findKineticActiveIndex(seed1, 0.85, 0).index, 0);
  assert.equal(findKineticActiveIndex(seed1, 0.85, 0.25).index, 1);

  // snapWhileEditing places camera rock-solid at the active word target with zero velocity
  const cam = createInitialKineticCamera(seed1, { zoomLevel: 1, tiltX: 15 });
  stepKineticCameraState(cam, seed1, 1.2, 0.016, true, { zoomLevel: 1, tiltX: 15 }, { snapWhileEditing: true });
  assert.equal(cam.activeIndex, 1);
  assert.equal(cam.camX, seed1[1].x);
  assert.equal(cam.camY, seed1[1].y);
  assert.equal(cam.velX, 0);
  assert.equal(cam.velY, 0);

  // Normal playback springs forward smoothly
  const startZ = cam.camZ;
  for (let i = 0; i < 30; i++) {
    stepKineticCameraState(cam, seed1, 2.4, 1 / 60, true);
  }
  assert.equal(cam.activeIndex, 2);
  assert.ok(cam.camZ < startZ - 400, `Expected camera to fly forward, startZ=${startZ} camZ=${cam.camZ}`);
});

test('resolveKineticConfig clamps out-of-range values safely', () => {
  const cfg = resolveKineticConfig({
    spread: 99,
    radius: 10,
    zoomLevel: 0.01,
    textScale: 99,
    glowIntensity: -5,
    strokeWidth: 50,
    opacity: 0,
    letterSpacing: 100,
    timingLeadSec: 5,
    tiltX: 180,
  });
  assert.equal(cfg.spread, 2.4);
  assert.equal(cfg.radius, 120);
  assert.equal(cfg.zoomLevel, 0.55);
  assert.equal(cfg.textScale, 2.0);
  assert.equal(cfg.glowIntensity, 0);
  assert.equal(cfg.strokeWidth, 8);
  assert.equal(cfg.opacity, 0.2);
  assert.equal(cfg.letterSpacing, 24);
  assert.equal(cfg.timingLeadSec, 0.5);
  assert.equal(cfg.tiltX, 45);
});
