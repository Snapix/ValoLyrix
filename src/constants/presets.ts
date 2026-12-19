import type {
  LayoutPreset,
  MotionPreset,
  SceneEffect,
  TextAnimation,
  TextEffect,
  TextStyle,
  TransitionType,
} from '../types/project';

export type TemplateCategory = 'Trending' | 'Bold' | 'Script' | 'Labels' | 'Fun';

export interface LookPreset {
  id: string;
  name: string;
  sample: string;
  category: TemplateCategory;
  description: string;
  style: TextStyle;
}

export const BUILTIN_LOOKS: LookPreset[] = [
  {
    id: 'look-default',
    name: 'Default',
    sample: 'Default',
    category: 'Trending',
    description: 'Clean white editorial subtitle',
    style: {
      font: 'Plus Jakarta Sans', size: 52, weight: 700, color: '#ffffff', highlightColor: '#00d4c8',
      highlightMode: 'fade', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 12, glow: 0, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#cbd5e1',
      material: 'none', materialOpacity: 0, materialColor: '#ffffff', uppercase: false, animation: 'rise', effect: 'none',
    },
  },
  {
    id: 'look-big-news',
    name: 'BIG NEWS',
    sample: 'BIG NEWS',
    category: 'Bold',
    description: 'Heavy impact headline with crisp black outline',
    style: {
      font: 'Anton', size: 64, weight: 800, color: '#ffffff', highlightColor: '#facc15',
      highlightMode: 'pop-in', outline: true, outlineColor: '#000000', outlineWidth: 4,
      shadow: true, shadowColor: '#000000', shadowBlur: 8, glow: 0, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#ffffff',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: true, animation: 'scale-in', effect: 'hard-shadow',
    },
  },
  {
    id: 'look-weekend',
    name: 'Weekend',
    sample: 'Weekend',
    category: 'Script',
    description: 'Warm golden script with soft vintage glow',
    style: {
      font: 'Pacifico', size: 60, weight: 400, color: '#fde047', highlightColor: '#fb923c',
      highlightMode: 'karaoke', outline: true, outlineColor: '#451a03', outlineWidth: 2,
      shadow: true, shadowColor: '#000000', shadowBlur: 10, glow: 8, glowColor: '#f59e0b',
      gradient: true, gradientStart: '#fef08a', gradientEnd: '#f59e0b',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: false, animation: 'wave', effect: 'soft-glow',
    },
  },
  {
    id: 'look-sale',
    name: 'LIVE BADGE',
    sample: 'LIVE',
    category: 'Labels',
    description: 'Vibrant crimson label pill with bold white type',
    style: {
      font: 'Bebas Neue', size: 58, weight: 800, color: '#ffffff', highlightColor: '#fef08a',
      highlightMode: 'pop-in', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: false, shadowColor: '#000000', shadowBlur: 0, glow: 0, glowColor: '#ff2e55',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#ffffff',
      material: 'translucent', materialOpacity: 0.92, materialColor: '#f43f5e', uppercase: true, animation: 'bounce-in', effect: 'none',
    },
  },
  {
    id: 'look-day-one',
    name: 'Day One',
    sample: 'Day One',
    category: 'Trending',
    description: 'High-fashion editorial serif for aesthetic reels',
    style: {
      font: 'DM Serif Display', size: 60, weight: 400, color: '#ffffff', highlightColor: '#e2e8f0',
      highlightMode: 'fade', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 14, glow: 0, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#e2e8f0',
      material: 'none', materialOpacity: 0, materialColor: '#ffffff', uppercase: false, animation: 'blur-in', effect: 'none',
    },
  },
  {
    id: 'look-wow',
    name: 'WOW!',
    sample: 'WOW!',
    category: 'Fun',
    description: 'Comic punch yellow with hard pop shadow',
    style: {
      font: 'Bangers', size: 68, weight: 800, color: '#facc15', highlightColor: '#ef4444',
      highlightMode: 'pop-in', outline: true, outlineColor: '#090a0d', outlineWidth: 4,
      shadow: true, shadowColor: '#000000', shadowBlur: 0, glow: 0, glowColor: '#facc15',
      gradient: false, gradientStart: '#facc15', gradientEnd: '#fb923c',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: true, animation: 'elastic-pop', effect: 'hard-shadow',
    },
  },
  {
    id: 'look-road-trip',
    name: 'ROAD TRIP',
    sample: 'ROAD TRIP',
    category: 'Fun',
    description: 'Hand-drawn marker energy for travel & vibe edits',
    style: {
      font: 'Permanent Marker', size: 56, weight: 400, color: '#ffffff', highlightColor: '#38bdf8',
      highlightMode: 'typewriter', outline: true, outlineColor: '#0f172a', outlineWidth: 2,
      shadow: true, shadowColor: '#000000', shadowBlur: 8, glow: 0, glowColor: '#38bdf8',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#ffffff',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: true, animation: 'rotate-in', effect: 'outline-pop',
    },
  },
  {
    id: 'look-cheers',
    name: 'Cheers',
    sample: 'Cheers',
    category: 'Script',
    description: 'Rose-outline glossy script',
    style: {
      font: 'Lobster', size: 60, weight: 400, color: '#ffffff', highlightColor: '#fb7185',
      highlightMode: 'karaoke', outline: true, outlineColor: '#e11d48', outlineWidth: 3,
      shadow: true, shadowColor: '#881337', shadowBlur: 8, glow: 6, glowColor: '#fb7185',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#fda4af',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: false, animation: 'rise', effect: 'sticker',
    },
  },
  {
    id: 'look-neon',
    name: 'Neon Pulse',
    sample: 'NEON',
    category: 'Trending',
    description: 'Electric cyan & violet neon tube glow',
    style: {
      font: 'Syne', size: 58, weight: 800, color: '#f0fdfa', highlightColor: '#00d4c8',
      highlightMode: 'karaoke', outline: true, outlineColor: '#042f2e', outlineWidth: 2,
      shadow: false, shadowColor: '#000000', shadowBlur: 0, glow: 20, glowColor: '#00d4c8',
      gradient: true, gradientStart: '#ffffff', gradientEnd: '#5eead4',
      material: 'none', materialOpacity: 0, materialColor: '#00d4c8', uppercase: true, animation: 'scale-in', effect: 'neon',
    },
  },
  {
    id: 'look-aesthetic-glass',
    name: 'Aesthetic Glass',
    sample: 'Glass',
    category: 'Labels',
    description: 'Frosted glass pill behind clean serif lyrics',
    style: {
      font: 'Instrument Serif', size: 62, weight: 400, color: '#ffffff', highlightColor: '#67e8f9',
      highlightMode: 'pop-in', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 10, glow: 4, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#e2e8f0',
      material: 'glass', materialOpacity: 0.22, materialColor: '#ffffff', uppercase: false, animation: 'blur-in', effect: 'none',
    },
  },
  {
    id: 'look-top5',
    name: 'TOP 5',
    sample: 'TOP 5',
    category: 'Bold',
    description: 'Cyan-framed futuristic display',
    style: {
      font: 'Orbitron', size: 56, weight: 800, color: '#22d3ee', highlightColor: '#ffffff',
      highlightMode: 'karaoke', outline: true, outlineColor: '#083344', outlineWidth: 3,
      shadow: false, shadowColor: '#000000', shadowBlur: 0, glow: 12, glowColor: '#06b6d4',
      gradient: false, gradientStart: '#22d3ee', gradientEnd: '#3b82f6',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: true, animation: 'tracking', effect: 'chromatic',
    },
  },
  {
    id: 'look-sunday',
    name: 'Sunday',
    sample: 'Sunday',
    category: 'Script',
    description: 'Airy handwritten aesthetic lyrics',
    style: {
      font: 'Dancing Script', size: 62, weight: 700, color: '#ffffff', highlightColor: '#f9a8d4',
      highlightMode: 'fade', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 10, glow: 4, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#ffffff',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: false, animation: 'wave', effect: 'soft-glow',
    },
  },
  {
    id: 'look-oh-no',
    name: 'Oh no!',
    sample: 'Oh no!',
    category: 'Fun',
    description: 'Sticker-cut white border with crimson punch',
    style: {
      font: 'Archivo Black', size: 56, weight: 800, color: '#ef4444', highlightColor: '#ffffff',
      highlightMode: 'pop-in', outline: true, outlineColor: '#ffffff', outlineWidth: 4,
      shadow: true, shadowColor: '#000000', shadowBlur: 6, glow: 0, glowColor: '#ef4444',
      gradient: false, gradientStart: '#ef4444', gradientEnd: '#f97316',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: false, animation: 'bounce-in', effect: 'sticker',
    },
  },
  {
    id: 'look-glitch',
    name: 'Cyber Glitch',
    sample: 'GLITCH',
    category: 'Trending',
    description: 'RGB split chromatic aberration with glitch entrance',
    style: {
      font: 'Unbounded', size: 54, weight: 800, color: '#ffffff', highlightColor: '#00d4c8',
      highlightMode: 'karaoke', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: false, shadowColor: '#000000', shadowBlur: 0, glow: 6, glowColor: '#00d4c8',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#ffffff',
      material: 'none', materialOpacity: 0, materialColor: '#000000', uppercase: true, animation: 'glitch-in', effect: 'glitch',
    },
  },
];

export const TEXT_EFFECT_PRESETS: { id: TextEffect; label: string; sample: string }[] = [
  { id: 'none', label: 'None', sample: 'Aa' },
  { id: 'neon', label: 'Neon', sample: 'Aa' },
  { id: 'soft-glow', label: 'Soft Glow', sample: 'Aa' },
  { id: 'hard-shadow', label: '3D Shadow', sample: 'Aa' },
  { id: 'outline-pop', label: 'Outline Pop', sample: 'Aa' },
  { id: 'chromatic', label: 'RGB Split', sample: 'Aa' },
  { id: 'glitch', label: 'Glitch', sample: 'Aa' },
  { id: 'fire', label: 'Fire Glow', sample: 'Aa' },
  { id: 'ice', label: 'Frost Ice', sample: 'Aa' },
  { id: 'gold-foil', label: 'Gold Foil', sample: 'Aa' },
  { id: 'sticker', label: 'Sticker', sample: 'Aa' },
  { id: 'retro', label: 'Retro', sample: 'Aa' },
  { id: 'hollow', label: 'Hollow', sample: 'Aa' },
  { id: 'metal', label: 'Chrome', sample: 'Aa' },
  { id: 'emboss', label: 'Emboss', sample: 'Aa' },
  { id: 'soft-blur', label: 'Dream Blur', sample: 'Aa' },
];

export const TEXT_ANIMATION_PRESETS: { id: TextAnimation; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'rise', label: 'Rise' },
  { id: 'drop', label: 'Drop' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'scale-in', label: 'Scale Pop' },
  { id: 'bounce-in', label: 'Bounce' },
  { id: 'elastic-pop', label: 'Elastic' },
  { id: 'blur-in', label: 'Blur In' },
  { id: 'rotate-in', label: 'Tilt Spin' },
  { id: 'tracking', label: 'Expand' },
  { id: 'wave', label: 'Float Wave' },
  { id: 'glitch-in', label: 'Glitch In' },
];

export const SCENE_EFFECT_PRESETS: { id: SceneEffect; label: string; description: string }[] = [
  { id: 'none', label: 'Original', description: 'No filter' },
  { id: 'vignette', label: 'Vignette', description: 'Cinematic dark edges' },
  { id: 'film-grain', label: 'Film Grain', description: '35mm analog texture' },
  { id: 'warm-sunset', label: 'Sunset', description: 'Golden warm grade' },
  { id: 'cyber-cyan', label: 'Cyber Teal', description: 'Cool teal shadows' },
  { id: 'noir-bw', label: 'B&W Noir', description: 'High-contrast monochrome' },
  { id: 'vhs-scan', label: 'VHS Scan', description: 'Retro CRT scanlines' },
  { id: 'dream-bloom', label: 'Dream Bloom', description: 'Soft ethereal glow' },
  { id: 'chromatic-edge', label: 'Prism Edge', description: 'Subtle RGB edge shift' },
];

export const MOTION_PRESETS: { id: MotionPreset; label: string; description: string }[] = [
  { id: 'none', label: 'None', description: 'Static' },
  { id: 'zoom-in', label: 'Zoom In', description: 'Push in' },
  { id: 'zoom-out', label: 'Zoom Out', description: 'Pull back' },
  { id: 'pan-left', label: 'Pan Left', description: 'Sweep left' },
  { id: 'pan-right', label: 'Pan Right', description: 'Sweep right' },
  { id: 'drift', label: 'Drift', description: 'Soft float' },
  { id: 'ken-burns', label: 'Ken Burns', description: 'Zoom + pan' },
  { id: 'pulse-beat', label: 'Beat Pulse', description: 'Rhythmic bump' },
];

export const TRANSITION_PRESETS: { id: TransitionType; label: string }[] = [
  { id: 'cut', label: 'Cut' },
  { id: 'crossfade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'wipe', label: 'Wipe' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'push-left', label: 'Push Left' },
  { id: 'push-right', label: 'Push Right' },
  { id: 'reveal', label: 'Reveal' },
  { id: 'circle', label: 'Circle' },
  { id: 'blur', label: 'Blur' },
  { id: 'rotate', label: 'Rotate' },
  { id: 'flip', label: 'Flip' },
  { id: 'glitch', label: 'Glitch' },
];

export const LAYOUT_PRESETS: { id: LayoutPreset; label: string; description: string }[] = [
  { id: 'stacked', label: 'Stacked', description: 'Centered vertical rhythm in world space' },
  { id: 'staggered', label: 'Staggered', description: 'Alternating left/right editorial flow' },
  { id: 'scattered', label: 'Scattered', description: 'Dynamic wide-canvas positions for camera travel' },
];
