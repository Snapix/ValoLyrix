export type AspectRatio = '9:16' | '1:1' | '16:9';
export type TrackType = 'camera' | 'person' | 'text' | 'media' | 'audio';
export type TextLayerMode = 'behind' | 'front';
export type PhotoFitMode = 'cover' | 'contain';
export type MotionPreset =
  | 'none' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right'
  | 'drift' | 'ken-burns' | 'pulse-beat';
export type TransitionType =
  | 'cut' | 'crossfade' | 'slide' | 'zoom' | 'wipe'
  | 'slide-up' | 'slide-down' | 'push-left' | 'push-right'
  | 'reveal' | 'circle' | 'blur' | 'rotate' | 'flip' | 'glitch';
export type TextAnimation =
  | 'none' | 'rise' | 'drop' | 'slide-left' | 'slide-right'
  | 'blur-in' | 'scale-in' | 'rotate-in' | 'bounce-in'
  | 'tracking' | 'wave' | 'glitch-in' | 'elastic-pop';
export type TextEffect =
  | 'none' | 'neon' | 'soft-glow' | 'hard-shadow' | 'outline-pop'
  | 'chromatic' | 'emboss' | 'retro' | 'hollow' | 'metal'
  | 'soft-blur' | 'glitch' | 'fire' | 'ice' | 'gold-foil' | 'sticker';
export type SceneEffect =
  | 'none' | 'vignette' | 'film-grain' | 'warm-sunset'
  | 'cyber-cyan' | 'noir-bw' | 'vhs-scan' | 'dream-bloom' | 'chromatic-edge';
export type HighlightMode = 'karaoke' | 'pop-in' | 'fade' | 'typewriter';
export type TextMaterial = 'none' | 'glass' | 'blur' | 'translucent';
export type LayoutPreset = 'stacked' | 'staggered' | 'scattered';
export type EditScope = 'word' | 'line' | 'all';
export type MenuCategory = 'audio' | 'media' | 'text' | 'camera' | 'motion' | 'transitions' | 'effects' | 'export';
export type ThemeMode = 'dark' | 'amoled' | 'light';
export type VzoomPreset = 'off' | 'low' | 'medium' | 'high';

export type EasingName =
  | 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'
  | 'cubic-in' | 'cubic-out' | 'cubic-in-out'
  | 'quad-in' | 'quad-out' | 'quad-in-out'
  | 'expo-in-out' | 'back-in' | 'back-out'
  | 'bounce' | 'elastic' | 'custom';

export interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export interface Keyframe {
  id: string;
  time: number;
  x?: number;
  y?: number;
  scale?: number;
  zoom?: number;
  rotation?: number;
  opacity?: number;
  easing?: EasingName;
  cubicBezier?: [number, number, number, number];
}

export interface TransitionSpec {
  type: TransitionType;
  duration: number;
  easing: EasingName;
  cubicBezier?: [number, number, number, number];
}

export interface TextStyle {
  font: string;
  size: number;
  weight: 400 | 700 | 800;
  color: string;
  highlightColor: string;
  highlightMode: HighlightMode;
  outline: boolean;
  outlineColor: string;
  outlineWidth: number;
  shadow: boolean;
  shadowColor: string;
  shadowBlur: number;
  glow: number;
  glowColor: string;
  gradient: boolean;
  gradientStart: string;
  gradientEnd: string;
  material: TextMaterial;
  materialOpacity: number;
  materialColor: string;
  uppercase?: boolean;
  animation?: TextAnimation;
  effect?: TextEffect;
}

export interface Clip {
  id: string;
  type: TrackType;
  name: string;
  start: number;
  duration: number;
  src?: string;
  assetKey?: string;
  linkedTo?: string;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  keyframes: Keyframe[];
  transitionIn: TransitionSpec;
  motionPreset: MotionPreset;
  motionEasing?: EasingName;
  layerMode?: TextLayerMode;
  fitMode?: PhotoFitMode;
  blur?: number;
  text?: string;
  lineId?: string;
  style?: TextStyle;
}

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  visible: boolean;
  locked: boolean;
  clips: Clip[];
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export interface VzoomSettings {
  preset?: VzoomPreset;
  zoom: number;
  easing: EasingName;
  leadTime: number;
  hold: number;
  keepNeighborsVisible: boolean;
  rotation: number;
}

export interface SongMeta {
  title: string;
  artist: string;
  duration: number;
  coverArtUrl?: string;
  audioSrc?: string;
  audioAssetKey?: string;
  audioFileName?: string;
  waveformPeaks?: number[];
  lyricsSource?: string;
  timingType?: 'word' | 'line' | 'plain';
  bpm?: number;
  trimStart?: number;
  trimEnd?: number | null;
}

export interface BoardScene {
  id: string;
  photoUrl: string;
  thumbUrl?: string;
  assetKey?: string;
  thumbnailKey?: string;
  cutoutUrl?: string;
  cutoutAssetKey?: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  rotation: number;
  wordIds: string[];
}

export interface BoardCameraKeyframe {
  id: string;
  sceneId?: string;
  time: number;
  x: number;
  y: number;
  scale: number;
  zoom?: number;
  rotation: number;
  easing: EasingName;
}

export interface BoardWordState {
  enabled: boolean;
  sceneId: string | null;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
  layerMode?: TextLayerMode;
  style: TextStyle;
}

export interface BoardSettings {
  width: number;
  height: number;
  scenes: BoardScene[];
  cameraKeyframes: BoardCameraKeyframe[];
  wordStates: Record<string, BoardWordState>;
  defaultPlacement: 'center';
}

export interface BakedBoardSceneClip {
  id: string;
  sceneId: string;
  start: number;
  duration: number;
  scene: BoardScene;
  transition: TransitionType;
  transitionDuration: number;
}

export interface BakedBoardWordClip {
  id: string;
  wordId: string;
  lineId: string;
  text: string;
  start: number;
  end: number;
  sceneId: string;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
  layerMode?: TextLayerMode;
  style: TextStyle;
}

export interface BakedBoard {
  version: 1;
  audio: { volume: number; offset: number };
  createdAt: number;
  sourceFingerprint: string;
  scenes: BakedBoardSceneClip[];
  words: BakedBoardWordClip[];
  cameraKeyframes: BoardCameraKeyframe[];
}

export type ProjectMode = 'classic' | 'board';
export type BoardView = 'edit' | 'review';

export interface ClassicSettings {
  vzoom: VzoomSettings;
  motionBlur?: number;
  sceneEffect?: SceneEffect;
  sceneEffectIntensity?: number;
}

export function createDefaultBoardSettings(): BoardSettings {
  return {
    width: 1920,
    height: 1080,
    scenes: [],
    cameraKeyframes: [],
    wordStates: {},
    defaultPlacement: 'center',
  };
}

export interface Project {
  mode: ProjectMode;
  boardView?: BoardView;
  classicSettings: ClassicSettings;
  board: BoardSettings;
  bakedBoard: BakedBoard | null;
  id: string;
  name: string;
  aspect: AspectRatio;
  fps: number;
  duration: number;
  motionBlur?: number;
  sceneEffect?: SceneEffect;
  sceneEffectIntensity?: number;
  song: SongMeta | null;
  tracks: Track[];
  vzoom: VzoomSettings;
  updatedAt: number;
}

export interface TimedWord {
  text: string;
  start: number;
  end: number;
  lineId: string;
}

export interface CutoutJobState {
  clipId: string;
  stage: 'idle' | 'normalizing' | 'downloading' | 'processing' | 'complete' | 'no-person' | 'error' | 'cancelled';
  progress: number | null;
  message?: string;
}

export interface SavedStylePreset {
  id: string;
  name: string;
  style: TextStyle;
}

export interface ExportOptions {
  preset: 'story' | 'square' | 'landscape';
  quality: 'fast' | 'high';
  fps: number;
}

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '9:16': { width: 1080, height: 1920, label: 'Story / Reel (9:16)' },
  '1:1': { width: 1080, height: 1080, label: 'Square (1:1)' },
  '16:9': { width: 1920, height: 1080, label: 'Landscape (16:9)' },
};

export const DEFAULT_TEXT_STYLE: TextStyle = {
  font: 'Montserrat',
  size: 54,
  weight: 800,
  color: '#ffffff',
  highlightColor: '#00d4c8',
  highlightMode: 'karaoke',
  outline: false,
  outlineColor: '#0c0d10',
  outlineWidth: 2,
  shadow: true,
  shadowColor: '#000000',
  shadowBlur: 14,
  glow: 0,
  glowColor: '#00d4c8',
  gradient: false,
  gradientStart: '#ffffff',
  gradientEnd: '#00d4c8',
  material: 'none',
  materialOpacity: 0.22,
  materialColor: '#ffffff',
  uppercase: false,
  animation: 'none',
  effect: 'none',
};

export const DEFAULT_TRANSFORM: Transform = { x: 50, y: 50, scale: 100, rotation: 0, opacity: 1 };
export const DEFAULT_TRANSITION: TransitionSpec = { type: 'cut', duration: 0.4, easing: 'ease-in-out' };
export const DEFAULT_VZOOM: VzoomSettings = {
  preset: 'medium',
  zoom: 1.85,
  easing: 'cubic-in-out',
  leadTime: 0.14,
  hold: 0.12,
  keepNeighborsVisible: true,
  rotation: 0,
};
