import type {
  Kinetic3DConfig,
  KineticCssEffectName,
  KineticEffectMode,
  KineticWipeDir,
  KineticWordOverride,
  Project,
} from '../types/project';
import { sanitizeLyricText } from './lyricText';
import { flattenBoardWords, shiftTimedWordsByTrim } from './boardLyricsMath';

export interface KineticLyricWord {
  key: string;
  text: string;
  timeMs: number | null;
  durationMs: number;
}

export type KineticCssEffect = KineticCssEffectName;
export type KineticWipeDirection = KineticWipeDir;

export interface KineticPositionedWord {
  key: string;
  text: string;
  timeMs: number | null;
  durationMs: number;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  opacity: number;
  color: string;
  textColor: string;
  font: string;
  fontWeight: number;
  letterSpacing: number;
  uppercase: boolean;
  glowIntensity: number;
  strokeWidth: number;
  shadowDepth: number;
  effectMode: KineticEffectMode;
  effect: KineticCssEffect;
  isStroke: boolean;
  isNeon: boolean;
  wipeFrom: KineticWipeDirection;
  hidden: boolean;
  hasOverride: boolean;
  isProtected: boolean;
}

export interface KineticCameraState {
  activeIndex: number;
  wordElapsedMs: number;
  camX: number;
  camY: number;
  camZ: number;
  camRotX: number;
  camRotY: number;
  camRotZ: number;
  velX: number;
  velY: number;
  velZ: number;
  velRotX: number;
  velRotY: number;
  velRotZ: number;
}

export const KINETIC_ACCENT_PALETTE = [
  '#a855f7',
  '#ec4899',
  '#38bdf8',
  '#f97316',
  '#22d3ee',
  '#c084fc',
  '#f43f5e',
  '#34d399',
  '#facc15',
  '#fb7185',
] as const;

export const KINETIC_TEXT_PRESETS = [
  { id: 'white', label: 'White', hex: '#ffffff' },
  { id: 'cream', label: 'Cream', hex: '#fef3c7' },
  { id: 'cyan', label: 'Cyan', hex: '#67e8f9' },
  { id: 'pink', label: 'Pink', hex: '#f9a8d4' },
  { id: 'gold', label: 'Gold', hex: '#fde047' },
  { id: 'mint', label: 'Mint', hex: '#6ee7b7' },
] as const;

export const KINETIC_NEON_COLORS = [
  '#ffc9f4',
  '#ea6fe0',
  '#d351b6',
  '#a6f3fa',
  '#6fd6f7',
  '#5aaef0',
  '#2b4bb8',
  '#121646',
] as const;

export const KINETIC_CSS_EFFECTS: readonly KineticCssEffect[] = [
  'shimmer-sweep',
  'chromatic-pop',
  'glow-pulse',
  'tracking-breathe',
  'outline-ghost',
  'glitch-flash',
  'neon-flicker',
  'rgb-slice',
  'hollow-neon',
  'aurora-flow',
  'echo-stack',
  'double-vision',
  'laser-scan',
  'electric-pulse',
] as const;

export const KINETIC_EFFECT_LABELS: Record<KineticCssEffect, string> = {
  'shimmer-sweep': 'Shine',
  'chromatic-pop': '3D Split',
  'glow-pulse': 'Pulse Glow',
  'tracking-breathe': 'Breathe',
  'outline-ghost': 'Outline',
  'glitch-flash': 'Glitch',
  'neon-flicker': 'Flicker',
  'rgb-slice': 'RGB Split',
  'hollow-neon': 'Hollow',
  'aurora-flow': 'Rainbow',
  'echo-stack': 'Echo',
  'double-vision': 'Double',
  'laser-scan': 'Scan',
  'electric-pulse': 'Electric',
};

export interface KineticFontGroup {
  label: string;
  fonts: readonly string[];
}

/** Unique, expressive handwriting, marker, brush, retro & display fonts ONLY (no normal sans fonts). */
export const KINETIC_FONT_GROUPS: readonly KineticFontGroup[] = [
  {
    label: 'Handwriting & Marker',
    fonts: [
      'Permanent Marker',
      'Caveat Brush',
      'Pacifico',
      'Lobster',
      'Dancing Script',
      'Shadows Into Light',
      'Rock Salt',
      'Sedgwick Ave Display',
      'Gloria Hallelujah',
      'Kaushan Script',
      'Satisfy',
      'Yellowtail',
    ],
  },
  {
    label: 'Wild & Display',
    fonts: [
      'Bangers',
      'Syne',
      'Unbounded',
      'Orbitron',
      'Bungee',
      'Righteous',
      'Black Ops One',
      'Germania One',
      'Creepster',
      'Press Start 2P',
      'Monoton',
      'Audiowide',
      'Cinzel Decorative',
      'Abril Fatface',
      'Fredoka',
      'Rubik Wet Paint',
    ],
  },
] as const;

export const KINETIC_FONTS: readonly string[] = KINETIC_FONT_GROUPS.flatMap((g) => g.fonts);

const KINETIC_FONT_SET = new Set<string>(KINETIC_FONTS);

/** Build a pure expressive font stack (only adds Devanagari fallback when text contains Hindi script). */
export function buildKineticFontStack(fontFamily: string, text?: string): string {
  const safe = (fontFamily || 'Permanent Marker').replace(/["'\\]/g, '').trim() || 'Permanent Marker';
  const hasDevanagari = Boolean(text && /[\u0900-\u097F]/.test(text));
  if (hasDevanagari) {
    return `"${safe}", "Noto Sans Devanagari", cursive, fantasy`;
  }
  return `"${safe}", cursive, fantasy`;
}

export const KINETIC_SAMPLE_LYRICS = [
  'Midnight Static',
  'Neon Echoes In The Dark',
  'Drifting Through Gravity',
  'Velvet Frequencies Collide',
  'Electric Dreams Awake',
] as const;

const ST_WIPES: readonly KineticWipeDirection[] = ['left', 'right', 'top', 'bottom'];
export const KINETIC_Z_STEP = 1450;
export const KINETIC_RADIUS = 520;
export const KINETIC_PERSPECTIVE = 780;

export const DEFAULT_KINETIC_CONFIG: Kinetic3DConfig = {
  spread: 1,
  radius: KINETIC_RADIUS,
  depthStep: KINETIC_Z_STEP,
  verticalSpread: 1,
  tiltAmount: 1,
  tiltX: 0,
  layoutSeed: 1,
  zoomLevel: 1,
  glideDistance: 85,
  smoothness: 0.3,
  floatIntensity: 0.85,
  timingLeadSec: 0,
  textScale: 1,
  font: 'Permanent Marker',
  fontWeight: 400,
  letterSpacing: 0,
  uppercase: false,
  effectMode: 'auto',
  globalEffect: 'auto',
  colorMode: 'palette',
  accentColor: '#a855f7',
  textColor: '#ffffff',
  glowIntensity: 1,
  strokeWidth: 2.2,
  shadowDepth: 0.4,
  opacity: 1,
  bgStyle: 'pure-black',
  bgColor: '#000000',
  showDotGrid: false,
  ambientGlow: false,
  photoOpacity: 0,
  photoBlur: 0,
};

export interface KineticPresetDef {
  id: string;
  label: string;
  hint: string;
  patch: Partial<Kinetic3DConfig>;
}

export const KINETIC_PRESETS: readonly KineticPresetDef[] = [
  {
    id: 'tunnel',
    label: 'Spiral Tunnel',
    hint: 'Smooth deep fly-through',
    patch: {
      spread: 1,
      radius: 520,
      depthStep: 1450,
      verticalSpread: 1,
      tiltAmount: 1,
      tiltX: 0,
      zoomLevel: 1,
      glideDistance: 85,
      smoothness: 0.3,
      floatIntensity: 0.85,
    },
  },
  {
    id: 'wide-orbit',
    label: 'Big Orbit',
    hint: 'Wide sweeping turns in space',
    patch: {
      spread: 1.55,
      radius: 780,
      depthStep: 1850,
      verticalSpread: 1.35,
      tiltAmount: 1.35,
      tiltX: 4,
      zoomLevel: 0.85,
      glideDistance: 120,
      smoothness: 0.42,
      floatIntensity: 1.15,
    },
  },
  {
    id: 'tight-punch',
    label: 'Beat Punch',
    hint: 'Snappy close zoom for fast songs',
    patch: {
      spread: 0.45,
      radius: 260,
      depthStep: 1100,
      verticalSpread: 0.55,
      tiltAmount: 0.65,
      tiltX: 0,
      zoomLevel: 1.22,
      glideDistance: 135,
      smoothness: 0.18,
      floatIntensity: 0.45,
    },
  },
  {
    id: 'flat-cascade',
    label: 'Clean Stack',
    hint: 'Straight forward, zero tilt',
    patch: {
      spread: 0.25,
      radius: 160,
      depthStep: 1350,
      verticalSpread: 0.25,
      tiltAmount: 0,
      tiltX: 0,
      zoomLevel: 1.02,
      glideDistance: 65,
      smoothness: 0.28,
      floatIntensity: 0.2,
    },
  },
  {
    id: 'dream-drift',
    label: 'Slow Dream',
    hint: 'Floaty glide & bright glow',
    patch: {
      spread: 1.2,
      radius: 620,
      depthStep: 1700,
      verticalSpread: 1.2,
      tiltAmount: 1.2,
      tiltX: -4,
      zoomLevel: 0.94,
      glideDistance: 55,
      smoothness: 0.58,
      floatIntensity: 1.65,
      glowIntensity: 1.45,
    },
  },
] as const;

const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
};

export function resolveKineticConfig(raw?: Partial<Kinetic3DConfig> | null): Kinetic3DConfig {
  const d = DEFAULT_KINETIC_CONFIG;
  if (!raw) return { ...d };
  const validEffects = new Set<string>(['auto', ...KINETIC_CSS_EFFECTS]);
  const validModes = new Set<string>(['auto', 'css', 'stroke', 'neon']);
  const validBg = new Set<string>(['studio', 'pure-black', 'nebula', 'vignette']);
  const validColorMode = new Set<string>(['palette', 'single']);
  const rawFont = typeof raw.font === 'string' ? raw.font.trim() : '';
  const safeFont = KINETIC_FONT_SET.has(rawFont) ? rawFont : d.font;
  const rawWeight = typeof raw.fontWeight === 'number' ? raw.fontWeight : d.fontWeight;
  const safeWeight = rawWeight >= 800 ? 800 : rawWeight >= 700 ? 700 : 400;

  return {
    spread: clampNum(raw.spread, 0.2, 2.4, d.spread),
    radius: clampNum(raw.radius, 120, 1200, d.radius),
    depthStep: clampNum(raw.depthStep, 450, 3000, d.depthStep),
    verticalSpread: clampNum(raw.verticalSpread, 0, 2.2, d.verticalSpread),
    tiltAmount: clampNum(raw.tiltAmount, 0, 2.2, d.tiltAmount),
    tiltX: clampNum(raw.tiltX, -45, 45, d.tiltX),
    layoutSeed: Math.round(clampNum(raw.layoutSeed, 1, 999, d.layoutSeed)),
    zoomLevel: clampNum(raw.zoomLevel, 0.55, 2.0, d.zoomLevel),
    glideDistance: clampNum(raw.glideDistance, 0, 240, d.glideDistance),
    smoothness: clampNum(raw.smoothness, 0.1, 1.2, d.smoothness),
    floatIntensity: clampNum(raw.floatIntensity, 0, 2.5, d.floatIntensity),
    timingLeadSec: clampNum(raw.timingLeadSec, -0.5, 0.5, d.timingLeadSec),
    textScale: clampNum(raw.textScale, 0.45, 2.0, d.textScale),
    font: safeFont,
    fontWeight: safeWeight,
    letterSpacing: clampNum(raw.letterSpacing, -8, 24, d.letterSpacing),
    uppercase: raw.uppercase !== undefined ? Boolean(raw.uppercase) : d.uppercase,
    effectMode: validModes.has(raw.effectMode as string) ? (raw.effectMode as KineticEffectMode) : d.effectMode,
    globalEffect: validEffects.has(raw.globalEffect as string)
      ? (raw.globalEffect as KineticCssEffectName | 'auto')
      : d.globalEffect,
    colorMode: validColorMode.has(raw.colorMode as string) ? (raw.colorMode as 'palette' | 'single') : d.colorMode,
    accentColor: typeof raw.accentColor === 'string' && raw.accentColor ? raw.accentColor : d.accentColor,
    textColor: typeof raw.textColor === 'string' && raw.textColor ? raw.textColor : d.textColor,
    glowIntensity: clampNum(raw.glowIntensity, 0, 2.0, d.glowIntensity),
    strokeWidth: clampNum(raw.strokeWidth, 0.5, 8, d.strokeWidth),
    shadowDepth: clampNum(raw.shadowDepth, 0, 2.0, d.shadowDepth),
    opacity: clampNum(raw.opacity, 0.2, 1, d.opacity),
    bgStyle: validBg.has(raw.bgStyle as string) ? (raw.bgStyle as Kinetic3DConfig['bgStyle']) : d.bgStyle,
    bgColor: typeof raw.bgColor === 'string' && raw.bgColor ? raw.bgColor : d.bgColor,
    showDotGrid: raw.showDotGrid !== undefined ? Boolean(raw.showDotGrid) : d.showDotGrid,
    ambientGlow: raw.ambientGlow !== undefined ? Boolean(raw.ambientGlow) : d.ambientGlow,
    photoOpacity: 0,
    photoBlur: 0,
  };
}

export function kineticSeededRandom(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Critically damped spring damper for silky, velocity-preserving fluid camera motion. */
export function kineticSmoothDamp(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dtSec: number,
): [number, number] {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dtSec;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dtSec;
  const nextVel = (velocity - omega * temp) * exp;
  const nextVal = target + (change + temp) * exp;
  return [nextVal, nextVel];
}

/** Build fallback demo words when no song lyrics have been imported yet. */
export function buildSampleKineticWords(): KineticLyricWord[] {
  return KINETIC_SAMPLE_LYRICS.join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((text, i) => ({
      key: `sample_${i}`,
      text,
      timeMs: null,
      durationMs: Math.max(950, Math.min(1550, 760 + text.length * 65)),
    }));
}

/**
 * Extract synced kinetic lyric words from a ValoLyrix Project.
 */
export function extractKineticWordsFromProject(project: Project): {
  words: KineticLyricWord[];
  isDemo: boolean;
} {
  const textClips = project.tracks
    .filter((t) => t.type === 'text')
    .flatMap((t) => t.clips)
    .filter((c) => c.type === 'text' && (c.text || c.name || '').trim().length > 0)
    .sort((a, b) => a.start - b.start);

  if (textClips.length > 0) {
    const out: KineticLyricWord[] = [];
    for (const clip of textClips) {
      const clean = sanitizeLyricText(clip.text || clip.name || '');
      const tokens = clean.split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      const startMs = Math.max(0, clip.start * 1000);
      const totalMs = Math.max(250, clip.duration * 1000);
      const stepMs = totalMs / tokens.length;
      tokens.forEach((token, idx) => {
        out.push({
          key: `c_${clip.id}_${idx}`,
          text: token,
          timeMs: Math.round(startMs + idx * stepMs),
          durationMs: Math.max(250, Math.round(stepMs)),
        });
      });
    }
    if (out.length > 0) {
      return { words: out, isDemo: false };
    }
  }

  const boardLines = project.board3d?.lyricLines ?? [];
  if (boardLines.length > 0) {
    const flat = flattenBoardWords(boardLines);
    const out: KineticLyricWord[] = flat
      .map((item, i) => ({
        key: `b_${item.id || i}`,
        text: sanitizeLyricText(item.text) || item.text,
        timeMs: Math.round(Math.max(0, item.start) * 1000),
        durationMs: Math.max(250, Math.round((item.end - item.start) * 1000)),
      }))
      .filter((w) => w.text.trim().length > 0);
    if (out.length > 0) {
      return { words: out, isDemo: false };
    }
  }

  const rawWords = project.song?.rawWords ?? [];
  if (rawWords.length > 0) {
    const trimStart = project.audioTrim?.start ?? project.song?.trimStart ?? 0;
    const trimEnd = project.audioTrim?.end ?? project.song?.trimEnd ?? project.song?.duration ?? project.duration;
    const shifted =
      trimEnd > trimStart
        ? shiftTimedWordsByTrim(rawWords, { start: trimStart, end: trimEnd })
        : rawWords;
    const out: KineticLyricWord[] = shifted
      .map((w, i) => ({
        key: `r_${i}`,
        text: sanitizeLyricText(w.text) || w.text,
        timeMs: Math.round(Math.max(0, w.start) * 1000),
        durationMs: Math.max(250, Math.round((w.end - w.start) * 1000)),
      }))
      .filter((w) => w.text.trim().length > 0);
    if (out.length > 0) {
      return { words: out, isDemo: false };
    }
  }

  return { words: buildSampleKineticWords(), isDemo: true };
}

/**
 * Snapshot a word's current resolved transform & look so future "All Text" edits
 * completely ignore this word once it is individually customized.
 */
export function createWordProtectionSnapshot(word: KineticPositionedWord): KineticWordOverride {
  const resolvedMode: KineticEffectMode = word.isStroke ? 'stroke' : word.isNeon ? 'neon' : 'css';
  return {
    lockFromGlobal: true,
    lockedPosition: true,
    absX: word.x,
    absY: word.y,
    absZ: word.z,
    absRotX: word.rotX,
    absRotY: word.rotY,
    absRotZ: word.rotZ,
    scale: word.scale,
    opacity: word.opacity,
    color: word.color,
    textColor: word.textColor,
    font: word.font,
    fontWeight: word.fontWeight,
    letterSpacing: word.letterSpacing,
    uppercase: word.uppercase,
    glowIntensity: word.glowIntensity,
    strokeWidth: word.strokeWidth,
    shadowDepth: word.shadowDepth,
    effectMode: resolvedMode,
    effect: word.effect,
    wipeFrom: word.wipeFrom,
  };
}

/** Count how many words are protected from global "All Text" edits. */
export function countProtectedWords(overrides?: Record<string, KineticWordOverride> | null): number {
  if (!overrides) return 0;
  let count = 0;
  for (const ov of Object.values(overrides)) {
    if (ov && Object.keys(ov).length > 0 && ov.lockFromGlobal !== false) {
      count += 1;
    }
  }
  return count;
}

/**
 * Deterministic 3D spiral/tunnel layout driven identically in preview and export.
 * Individual word overrides (especially lockFromGlobal snapshots) completely ignore
 * global "All Text" edits so customized words are never overwritten or moved.
 */
export function buildKineticWordLayout(
  source: KineticLyricWord[],
  configOrAccent?: Partial<Kinetic3DConfig> | string | null,
  overrides?: Record<string, KineticWordOverride> | null,
): KineticPositionedWord[] {
  const cfg =
    typeof configOrAccent === 'string'
      ? resolveKineticConfig({ accentColor: configOrAccent })
      : resolveKineticConfig(configOrAccent);
  const legacyAccent = typeof configOrAccent === 'string' ? configOrAccent : undefined;
  const seedShift = (cfg.layoutSeed - 1) * 37.3;

  return source.map((item, i) => {
    const key = item.key || `w_${i}`;
    const ov = overrides?.[key];
    const hasOverride = Boolean(ov && Object.keys(ov).length > 0);
    const isProtected = Boolean(hasOverride && ov?.lockFromGlobal !== false);

    const s = i + seedShift;
    const angle = i * 1.15 + (cfg.layoutSeed - 1) * 0.72;
    const radialBoost = 0.6 + kineticSeededRandom(s * 7 + 3) * 0.55;
    const sideBias =
      (i % 2 === 0 ? 1 : -1) *
      (160 + kineticSeededRandom(s * 11 + 5) * 240) *
      cfg.spread;
    const roll = kineticSeededRandom(s * 19 + 7);

    const globalMode = cfg.effectMode;
    const effectiveMode: KineticEffectMode =
      ov?.effectMode ?? (isProtected ? DEFAULT_KINETIC_CONFIG.effectMode : globalMode);
    let isStroke = false;
    let isNeon = false;
    if (effectiveMode === 'stroke') {
      isStroke = true;
    } else if (effectiveMode === 'neon') {
      isNeon = true;
    } else if (effectiveMode === 'auto') {
      isStroke = roll > 0.72;
      isNeon = !isStroke && roll > 0.48;
    }

    const color =
      ov?.color ??
      (isProtected
        ? KINETIC_ACCENT_PALETTE[i % KINETIC_ACCENT_PALETTE.length]
        : cfg.colorMode === 'single'
          ? cfg.accentColor
          : legacyAccent && i % 3 === 0
            ? legacyAccent
            : KINETIC_ACCENT_PALETTE[i % KINETIC_ACCENT_PALETTE.length]);

    const textColor = ov?.textColor ?? (isProtected ? DEFAULT_KINETIC_CONFIG.textColor : cfg.textColor);

    const effect: KineticCssEffect =
      ov?.effect ??
      (isProtected
        ? KINETIC_CSS_EFFECTS[i % KINETIC_CSS_EFFECTS.length]
        : cfg.globalEffect !== 'auto'
          ? cfg.globalEffect
          : KINETIC_CSS_EFFECTS[i % KINETIC_CSS_EFFECTS.length]);

    // Position & rotation: locked words use their absolute snapshot values and IGNORE all global layout sliders
    const baseX = Math.round(Math.cos(angle) * cfg.radius * radialBoost + sideBias);
    const baseY = Math.round(
      Math.sin(angle) * (cfg.radius * 0.5) * radialBoost * cfg.verticalSpread,
    );
    const baseZ = i === 0 ? 0 : -i * cfg.depthStep;
    const baseRotZ = Math.round((kineticSeededRandom(s * 13 + 2) - 0.5) * 18 * cfg.tiltAmount);
    const baseRotY = Math.round(
      (i % 2 === 0 ? 1 : -1) *
        (12 + kineticSeededRandom(s * 17 + 9) * 16) *
        cfg.tiltAmount,
    );
    const baseRotX = Math.round(cfg.tiltX);

    const useLockedPos = Boolean(ov?.lockedPosition);
    const x = useLockedPos && typeof ov?.absX === 'number'
      ? Math.round(ov.absX)
      : baseX + Math.round(ov?.offsetX ?? 0);
    const y = useLockedPos && typeof ov?.absY === 'number'
      ? Math.round(ov.absY)
      : baseY + Math.round(ov?.offsetY ?? 0);
    const z = useLockedPos && typeof ov?.absZ === 'number'
      ? Math.round(ov.absZ)
      : baseZ + Math.round(ov?.offsetZ ?? 0);
    const rotX = useLockedPos && typeof ov?.absRotX === 'number'
      ? Math.round(ov.absRotX)
      : baseRotX + Math.round(ov?.rotX ?? 0);
    const rotY = useLockedPos && typeof ov?.absRotY === 'number'
      ? Math.round(ov.absRotY)
      : baseRotY + Math.round(ov?.rotY ?? 0);
    const rotZ = useLockedPos && typeof ov?.absRotZ === 'number'
      ? Math.round(ov.absRotZ)
      : baseRotZ + Math.round(ov?.rotZ ?? 0);

    // Individual style fields NEVER multiply or get overwritten by global "All Text" sliders
    const scale =
      typeof ov?.scale === 'number'
        ? clampNum(ov.scale, 0.25, 3.5, 1)
        : isProtected
          ? 1
          : clampNum(cfg.textScale, 0.25, 3.5, 1);
    const opacity =
      typeof ov?.opacity === 'number'
        ? clampNum(ov.opacity, 0, 1, 1)
        : isProtected
          ? 1
          : clampNum(cfg.opacity, 0, 1, 1);
    const rawFont = ov?.font ?? (isProtected ? DEFAULT_KINETIC_CONFIG.font : cfg.font);
    const font = KINETIC_FONT_SET.has(rawFont) ? rawFont : DEFAULT_KINETIC_CONFIG.font;
    const fontWeight =
      typeof ov?.fontWeight === 'number'
        ? ov.fontWeight
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.fontWeight
          : cfg.fontWeight;
    const letterSpacing =
      typeof ov?.letterSpacing === 'number'
        ? clampNum(ov.letterSpacing, -8, 24, 0)
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.letterSpacing
          : cfg.letterSpacing;
    const uppercase =
      ov?.uppercase !== undefined
        ? Boolean(ov.uppercase)
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.uppercase
          : cfg.uppercase;
    const glowIntensity =
      typeof ov?.glowIntensity === 'number'
        ? clampNum(ov.glowIntensity, 0, 2.0, 1)
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.glowIntensity
          : cfg.glowIntensity;
    const strokeWidth =
      typeof ov?.strokeWidth === 'number'
        ? clampNum(ov.strokeWidth, 0.5, 8, 2.2)
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.strokeWidth
          : cfg.strokeWidth;
    const shadowDepth =
      typeof ov?.shadowDepth === 'number'
        ? clampNum(ov.shadowDepth, 0, 2.0, 0.4)
        : isProtected
          ? DEFAULT_KINETIC_CONFIG.shadowDepth
          : cfg.shadowDepth;

    const text =
      typeof ov?.text === 'string' && ov.text.trim().length > 0 ? ov.text : item.text;

    return {
      key,
      text,
      timeMs: item.timeMs,
      durationMs: Math.max(250, item.durationMs || 1000),
      x,
      y,
      z,
      rotX,
      rotY,
      rotZ,
      scale,
      opacity,
      color,
      textColor,
      font,
      fontWeight,
      letterSpacing,
      uppercase,
      glowIntensity,
      strokeWidth,
      shadowDepth,
      effectMode: effectiveMode,
      effect,
      isStroke,
      isNeon,
      wipeFrom: ov?.wipeFrom || ST_WIPES[i % ST_WIPES.length],
      hidden: Boolean(ov?.hidden),
      hasOverride,
      isProtected,
    };
  });
}

/** Find the active word index for a playback time in seconds (supports timingLeadSec shift). */
export function findKineticActiveIndex(
  words: KineticPositionedWord[],
  timeSec: number,
  timingLeadSec = 0,
): { index: number; wordElapsedMs: number } {
  if (!words.length) return { index: 0, wordElapsedMs: 0 };
  const shiftedSec = Math.max(0, timeSec + timingLeadSec);
  const ms = shiftedSec * 1000;
  const hasTimestamps = words.some((w) => w.timeMs !== null);

  if (hasTimestamps) {
    let found = 0;
    for (let i = 0; i < words.length; i++) {
      const t = words[i].timeMs;
      if (t !== null && ms >= t) found = i;
    }
    const startMs = words[found].timeMs ?? 0;
    return {
      index: found,
      wordElapsedMs: Math.max(0, ms - startMs),
    };
  }

  // Demo mode: loop through durations
  const totalMs = words.reduce((sum, w) => sum + w.durationMs, 0) || 1000;
  let cursor = ms % totalMs;
  for (let i = 0; i < words.length; i++) {
    if (cursor < words[i].durationMs) {
      return { index: i, wordElapsedMs: cursor };
    }
    cursor -= words[i].durationMs;
  }
  return { index: 0, wordElapsedMs: 0 };
}

/** Compute base camera Z offset for a zoomLevel (higher zoomLevel = closer). */
export function getKineticZoomOffset(zoomLevel = 1): number {
  const safeZoom = Math.max(0.55, Math.min(2.0, zoomLevel));
  return 295 / safeZoom;
}

export function createInitialKineticCamera(
  words: KineticPositionedWord[],
  config?: Partial<Kinetic3DConfig> | null,
): KineticCameraState {
  const cfg = resolveKineticConfig(config);
  const camOffset = getKineticZoomOffset(cfg.zoomLevel);
  const first = words[0];
  if (!first) {
    return {
      activeIndex: 0,
      wordElapsedMs: 0,
      camX: 0,
      camY: 0,
      camZ: camOffset,
      camRotX: 0,
      camRotY: 0,
      camRotZ: 0,
      velX: 0,
      velY: 0,
      velZ: 0,
      velRotX: 0,
      velRotY: 0,
      velRotZ: 0,
    };
  }
  return {
    activeIndex: 0,
    wordElapsedMs: 0,
    camX: first.x,
    camY: first.y,
    camZ: first.z + camOffset,
    camRotX: -first.rotX,
    camRotY: -first.rotY,
    camRotZ: -first.rotZ,
    velX: 0,
    velY: 0,
    velZ: 0,
    velRotX: 0,
    velRotY: 0,
    velRotZ: 0,
  };
}

/** Advance spring camera state by dtSec at playback time timeSec (used identically in preview and export). */
export function stepKineticCameraState(
  state: KineticCameraState,
  words: KineticPositionedWord[],
  timeSec: number,
  dtSec: number,
  isControlled: boolean,
  config?: Partial<Kinetic3DConfig> | null,
  options?: { snapWhileEditing?: boolean },
): void {
  const cfg = resolveKineticConfig(config);
  if (!words.length) return;

  if (isControlled) {
    const found = findKineticActiveIndex(words, timeSec, cfg.timingLeadSec);
    state.activeIndex = found.index;
    state.wordElapsedMs = found.wordElapsedMs;
  }

  const activeWord = words[Math.min(state.activeIndex, words.length - 1)] || words[0];
  const progress = Math.min(1, state.wordElapsedMs / Math.max(1, activeWord.durationMs));
  const easedGlide = progress * progress * (3 - 2 * progress);
  const isTimestamped = activeWord.timeMs !== null;
  const camOffset = getKineticZoomOffset(cfg.zoomLevel);

  // When paused/editing, stay rock-solid centered on the active word so slider edits never drift or snap back
  if (options?.snapWhileEditing) {
    const targetX = activeWord.x;
    const targetY = activeWord.y;
    const targetZ = activeWord.z + camOffset - easedGlide * (cfg.glideDistance / Math.max(0.75, cfg.zoomLevel));
    const targetRotX = -activeWord.rotX;
    const targetRotY = -activeWord.rotY;
    const targetRotZ = -activeWord.rotZ;
    state.camX = targetX;
    state.camY = targetY;
    state.camZ = targetZ;
    state.camRotX = targetRotX;
    state.camRotY = targetRotY;
    state.camRotZ = targetRotZ;
    state.velX = 0;
    state.velY = 0;
    state.velZ = 0;
    state.velRotX = 0;
    state.velRotY = 0;
    state.velRotZ = 0;
    return;
  }

  const floatAmt = cfg.floatIntensity;
  const floatX = (Math.sin(timeSec * 0.55) * 14 + Math.cos(timeSec * 0.27) * 6) * floatAmt;
  const floatY = (Math.cos(timeSec * 0.44) * 10 + Math.sin(timeSec * 0.23) * 5) * floatAmt;
  const floatRotZ = Math.sin(timeSec * 0.36) * 0.9 * floatAmt;
  const floatRotY = Math.cos(timeSec * 0.31) * 1.1 * floatAmt;

  const targetX = activeWord.x + floatX;
  const targetY = activeWord.y + floatY;
  const targetZ = activeWord.z + camOffset - easedGlide * (cfg.glideDistance / Math.max(0.75, cfg.zoomLevel));
  const targetRotX = -activeWord.rotX;
  const targetRotY = -activeWord.rotY + floatRotY;
  const targetRotZ = -activeWord.rotZ + floatRotZ;

  const posSmooth = isTimestamped ? cfg.smoothness : Math.max(0.16, cfg.smoothness * 1.53);
  const rotSmooth = posSmooth * 1.26;

  [state.camX, state.velX] = kineticSmoothDamp(state.camX, targetX, state.velX, posSmooth, dtSec);
  [state.camY, state.velY] = kineticSmoothDamp(state.camY, targetY, state.velY, posSmooth, dtSec);
  [state.camZ, state.velZ] = kineticSmoothDamp(state.camZ, targetZ, state.velZ, posSmooth * 1.05, dtSec);
  [state.camRotX, state.velRotX] = kineticSmoothDamp(state.camRotX, targetRotX, state.velRotX, rotSmooth, dtSec);
  [state.camRotY, state.velRotY] = kineticSmoothDamp(state.camRotY, targetRotY, state.velRotY, rotSmooth, dtSec);
  [state.camRotZ, state.velRotZ] = kineticSmoothDamp(state.camRotZ, targetRotZ, state.velRotZ, rotSmooth, dtSec);
}

export function formatKineticTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function formatKineticTimeDec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const dec = Math.floor((sec % 1) * 10);
  return `${m}:${s < 10 ? '0' : ''}${s}.${dec}`;
}
