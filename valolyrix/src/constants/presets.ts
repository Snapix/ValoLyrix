import type { MotionPreset, TextStyle, TransitionType, LayoutPreset } from '../types/project';

export interface LookPreset { id: string; name: string; description: string; style: TextStyle; }

export const BUILTIN_LOOKS: LookPreset[] = [
  {
    id: 'look-minimal',
    name: 'Minimal',
    description: 'Clean editorial white typography with subtle shadow',
    style: {
      font: 'Plus Jakarta Sans', size: 52, weight: 700, color: '#ffffff', highlightColor: '#e2e8f0',
      highlightMode: 'fade', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 12, glow: 0, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#cbd5e1',
      material: 'none', materialOpacity: 0, materialColor: '#ffffff',
    },
  },
  {
    id: 'look-neon',
    name: 'Neon',
    description: 'Bold display type with vibrant glow and karaoke fill',
    style: {
      font: 'Syne', size: 58, weight: 800, color: '#f8fafc', highlightColor: '#7c5cff',
      highlightMode: 'karaoke', outline: true, outlineColor: '#111318', outlineWidth: 2,
      shadow: false, shadowColor: '#000000', shadowBlur: 0, glow: 18, glowColor: '#7c5cff',
      gradient: true, gradientStart: '#ffffff', gradientEnd: '#c4b5fd',
      material: 'none', materialOpacity: 0, materialColor: '#7c5cff',
    },
  },
  {
    id: 'look-aesthetic-glass',
    name: 'Aesthetic Glass',
    description: 'Frosted canvas pill behind serif lyric text',
    style: {
      font: 'Instrument Serif', size: 62, weight: 400, color: '#ffffff', highlightColor: '#f5d0fe',
      highlightMode: 'pop-in', outline: false, outlineColor: '#000000', outlineWidth: 0,
      shadow: true, shadowColor: '#000000', shadowBlur: 10, glow: 4, glowColor: '#ffffff',
      gradient: false, gradientStart: '#ffffff', gradientEnd: '#e2e8f0',
      material: 'glass', materialOpacity: 0.2, materialColor: '#ffffff',
    },
  },
];

export const MOTION_PRESETS: { id: MotionPreset; label: string; description: string }[] = [
  { id: 'none', label: 'None', description: 'Static photo' },
  { id: 'zoom-in', label: 'Zoom In', description: 'Smooth push-in over clip duration' },
  { id: 'zoom-out', label: 'Zoom Out', description: 'Slow pull-back reveal' },
  { id: 'pan-left', label: 'Pan Left', description: 'Horizontal sweep left' },
  { id: 'pan-right', label: 'Pan Right', description: 'Horizontal sweep right' },
  { id: 'drift', label: 'Drift', description: 'Subtle organic floating motion' },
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
