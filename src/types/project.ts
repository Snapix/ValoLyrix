export type AspectRatio = '9:16' | '4:5' | '1:1' | '4:3' | '16:9' | '21:9';
export type WizardStep = 'import' | 'trim' | 'video-type' | 'editor';
export interface AudioTrim {
  start: number;
  end: number;
}
export type TrackType = 'camera' | 'person' | 'text' | 'media' | 'audio';
export type EasingName =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'cubic-in'
  | 'cubic-out'
  | 'cubic-in-out'
  | 'quad-in'
  | 'quad-out'
  | 'quad-in-out'
  | 'expo-in-out'
  | 'back-in'
  | 'back-out'
  | 'bounce'
  | 'elastic'
  | 'spring'
  | 'custom';
export type MotionPreset =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'pop'
  | 'ken-burns'
  | 'parallax'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'drift'
  | 'pulse-beat';
export type TransitionType =
  | 'cut'
  | 'crossfade'
  | 'slide'
  | 'slide-left'
  | 'slide-up'
  | 'slide-down'
  | 'push-left'
  | 'push-right'
  | 'reveal'
  | 'circle'
  | 'blur'
  | 'rotate'
  | 'flip'
  | 'glitch'
  | 'zoom'
  | 'zoom-in'
  | 'wipe';
export type EditScope = 'word' | 'line' | 'all';
export type TextLayerMode = 'behind' | 'front';
export type SceneEffect =
  | 'none'
  | 'rain'
  | 'snow'
  | 'dust'
  | 'confetti'
  | 'embers'
  | 'vignette'
  | 'film-grain'
  | 'warm-sunset'
  | 'cyber-cyan'
  | 'noir-bw'
  | 'vhs-scan'
  | 'dream-bloom'
  | 'chromatic-edge';
export type TextMaterial = 'none' | 'glass' | 'blur' | 'translucent' | 'card' | 'gradient-pill';
export type HighlightMode = 'solid' | 'karaoke' | 'typewriter' | 'pop-in' | 'fade';
export type TextAnimation =
  | 'none'
  | 'fade'
  | 'pop'
  | 'rise'
  | 'drop'
  | 'slide-up'
  | 'slide-left'
  | 'slide-right'
  | 'blur-in'
  | 'scale-in'
  | 'rotate-in'
  | 'bounce-in'
  | 'elastic-pop'
  | 'wave'
  | 'tracking'
  | 'glitch-in'
  | 'typewriter';
export type TextAnimationPreset = TextAnimation;
export type TextEffect =
  | 'none'
  | 'neon'
  | 'hollow'
  | 'shadow-pop'
  | 'soft-glow'
  | 'hard-shadow'
  | 'retro'
  | 'outline-pop'
  | 'emboss'
  | 'sticker'
  | 'chromatic'
  | 'glitch'
  | 'metal'
  | 'soft-blur'
  | 'fire'
  | 'ice'
  | 'gold-foil';
export type TextEffectPreset = TextEffect;
export type LayoutPreset = 'stacked' | 'staggered' | 'scattered' | 'orbit';
export type MenuCategory = 'media' | 'audio' | 'text' | 'effects' | 'motion' | 'transitions' | 'camera' | 'styles' | 'export';
export type ProjectMode = 'classic' | 'board';
export type BoardView = 'canvas' | 'edit' | 'review' | 'timeline';
export type ThemeMode = 'dark' | 'amoled' | 'light';
export type VzoomPreset = 'off' | 'low' | 'medium' | 'high';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export interface Transform {
  x: number;      // 0..100 (% of canvas width)
  y: number;      // 0..100 (% of canvas height)
  scale: number;  // % (100 = normal)
  rotation: number; // degrees
  opacity: number;  // 0..1
}

export interface Keyframe {
  id: string;
  time: number; // seconds (relative to project start for camera, clip or project time)
  x?: number;
  y?: number;
  scale?: number;
  zoom?: number;
  rotation?: number;
  opacity?: number;
  easing: EasingName;
  cubicBezier?: [number, number, number, number];
}

export interface TransitionSpec {
  type: TransitionType;
  duration: number; // seconds
  easing: EasingName;
  cubicBezier?: [number, number, number, number];
}

export interface TextStyle {
  font: string;
  size: number;
  weight: number;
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
  uppercase: boolean;
  animation: TextAnimationPreset;
  effect: TextEffectPreset;
}

export interface Clip {
  id: string;
  type: TrackType;
  name: string;
  start: number;
  duration: number;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  keyframes: Keyframe[];
  transitionIn: TransitionSpec;
  motionPreset: MotionPreset;
  motionEasing?: EasingName;

  // Media / Person fields
  src?: string;       // ephemeral blob URL (rehydrated from IndexedDB)
  assetKey?: string;  // IndexedDB key for persistent binary blob
  linkedTo?: string;  // For person cutout clips linked to a media clip
  fitMode?: 'cover' | 'contain';
  blur?: number;

  // Text fields
  text?: string;
  lineId?: string;
  layerMode?: TextLayerMode;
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
  album?: string;
  duration: number;
  audioSrc?: string;       // ephemeral blob URL
  audioAssetKey?: string;  // persistent IndexedDB asset key
  audioFileName?: string;
  coverArtUrl?: string;
  waveformPeaks?: number[];
  timingType?: 'word' | 'line' | 'estimated' | 'plain';
  lyricsSource?: string;
  trimStart?: number;
  trimEnd?: number;
  /** Original untrimmed lyric words preserved so re-trimming never loses lines. */
  rawWords?: TimedWord[];
}

export interface BoardScene {
  id: string;
  photoUrl: string;
  assetKey?: string;
  thumbnailKey?: string;
  thumbUrl?: string;
  cutoutAssetKey?: string;
  cutoutUrl?: string;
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
  time: number;
  sceneId?: string;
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
  defaultPlacement: 'center' | 'lower-third' | 'top';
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
  sceneId: string;
  start: number;
  end: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  layerMode: TextLayerMode;
  style: TextStyle;
}

export interface BakedBoardAudioClip {
  volume: number;
  offset: number;
}

export interface BakedBoard {
  version: number;
  createdAt: number;
  sourceFingerprint?: string;
  scenes: BakedBoardSceneClip[];
  words: BakedBoardWordClip[];
  cameraKeyframes: BoardCameraKeyframe[];
  audio: BakedBoardAudioClip;
}

// =========================================================
// Board 3D Flying Camera Studio types (v3)
// =========================================================
export type BoardFrameStyle = 'none' | 'thin' | 'polaroid';
export type BoardLayoutStyle = 'path' | 'row' | 'grid' | 'spiral' | 'scatter';
export type BoardAutoCameraStyle = 'glide' | 'swoop' | 'punch-in';
export type BoardAutoCameraSpeed = 'slow' | 'normal' | 'fast';
export type BoardAutoCameraTiming = 'even' | 'custom' | 'beat';
export type BoardSmoothness = 'smooth' | 'quick' | 'even';
export type BoardLyricEntrance = 'fade' | 'rise' | 'pop' | 'none';
export type BoardLyricReveal = 'pop' | 'fade' | 'slide-up' | 'highlight' | 'typewriter';
export type BoardLyricPosition = 'top' | 'center' | 'bottom';
export type BoardLyricAlign = 'left' | 'center' | 'right';
export type BoardGizmoMode = 'translate' | 'rotate' | 'scale';

export interface Board3DPhoto {
  id: string;
  name: string;
  assetKey: string;
  thumbnailKey?: string;
  photoUrl?: string; // ephemeral object URL (never persisted)
  thumbUrl?: string; // ephemeral thumbnail URL (never persisted)
  width: number;     // natural decoded width up to WebGL max texture size
  height: number;    // natural decoded height up to WebGL max texture size
  originalWidth?: number;
  originalHeight?: number;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  frameStyle: BoardFrameStyle; // 'none' by default (pure HD photo)
  startTime?: number;
  duration?: number;
  opacity?: number;
  blur?: number;
  fitMode?: 'cover' | 'contain';
}

export type Board3DTextPreset = 'clean' | 'bold-outline' | 'neon-glow' | 'gradient' | 'glass' | '3d-thick';
export type Board3DTextFacing = 'camera' | 'fixed';

export interface Board3DCameraPose {
  x: number;
  y: number;
  z: number;
  roll: number; // UI: "Tilt sideways"
  tilt: number; // UI: "Look up/down"
  yaw: number;  // UI: "Look left/right"
  fov?: number; // UI: "Lens" (vertical FOV degrees, 26 Tight .. 82 Wide, default 50)
}

/** A saved "Camera spot" on the timeline. */
export interface Board3DCameraStop extends Board3DCameraPose {
  id: string;
  time: number;
  easing: EasingName;
  smoothness?: BoardSmoothness;
  label?: string;
  thumbDataUrl?: string; // small JPEG data URL for quick recognition in chips
  targetType?: 'photo' | 'lyric' | 'manual';
  targetId?: string;
}

/** Legacy 3D lyric type retained only so storage migration can safely read v2 projects. */
export interface Board3DLyricLine {
  lineId: string;
  text: string;
  start: number;
  end: number;
  hidden: boolean;
  placed: boolean;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  fontSize: number;
  color: string;
  font: string;
  entrance: BoardLyricEntrance;
}

export interface Board2DLyricWord {
  id?: string;
  text: string;
  start: number;
  end: number;
  estimated?: boolean;
  shown?: boolean;
  placed3d?: boolean;
  x?: number;
  y?: number;
  z?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  scale?: number;
  facing?: Board3DTextFacing;
  styleOverride?: Partial<Board2DLyricStyle>;
}

export interface Board2DLyricStyle {
  position: BoardLyricPosition;
  revealStyle: BoardLyricReveal;
  font: string;
  fontSize: number;
  color: string;
  outline: boolean;
  outlineColor?: string;
  shadow: boolean;
  align: BoardLyricAlign;
  preset?: Board3DTextPreset;
  opacity?: number;
  glow?: number;
  thickness?: number;
  facing?: Board3DTextFacing;
}

export interface Board2DLyricLine {
  lineId: string;
  text: string;
  words: Board2DLyricWord[];
  start: number;
  end: number;
  hidden: boolean;
  estimatedTiming?: boolean;
  custom?: boolean;
  styleOverride?: Partial<Board2DLyricStyle>;
  // Legacy / line-level 3D WebGL placement fields
  placed3d?: boolean;
  x?: number;
  y?: number;
  z?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  scale?: number;
}

export interface Board3DAutoCameraConfig {
  target: 'photos' | 'lyrics' | 'both';
  photoTiming: BoardAutoCameraTiming;
  lyricLeadIn: number;
  closeness: number; // 0.15 = Wide, 0.55 = Medium, 0.85 = Close
  style: BoardAutoCameraStyle;
  speed?: BoardAutoCameraSpeed;
  selectedPhotoIds?: string[]; // empty/undefined = all photos
  variationSeed?: number;
  minGap: number;
}

export type KineticBgStyle = 'studio' | 'pure-black' | 'nebula' | 'vignette';
export type KineticEffectMode = 'auto' | 'css' | 'stroke' | 'neon';
export type KineticColorMode = 'palette' | 'single';
export type KineticCssEffectName =
  | 'shimmer-sweep'
  | 'chromatic-pop'
  | 'glow-pulse'
  | 'tracking-breathe'
  | 'outline-ghost'
  | 'glitch-flash'
  | 'neon-flicker'
  | 'rgb-slice'
  | 'hollow-neon'
  | 'aurora-flow'
  | 'echo-stack'
  | 'double-vision'
  | 'laser-scan'
  | 'electric-pulse';
export type KineticWipeDir = 'left' | 'right' | 'top' | 'bottom';

export interface Kinetic3DConfig {
  // Layout & Space
  spread: number;          // Side-to-side spread multiplier (0.2..2.4, default 1)
  radius: number;          // Orbit width in px (120..1200, default 520)
  depthStep: number;       // Space between words in Z px (450..3000, default 1450)
  verticalSpread: number;  // Up-and-down spread multiplier (0..2.2, default 1)
  tiltAmount: number;      // Random sideways/turn tilt multiplier (0..2.2, default 1)
  tiltX: number;           // Global 3D forward/backward tilt degrees (-45..45, default 0)
  layoutSeed: number;      // Shuffle path seed (1..999, default 1)
  // Camera & Zoom
  zoomLevel: number;       // Camera zoom (0.55..2.0, default 1)
  glideDistance: number;   // Zoom-in punch during active word (0..240, default 85)
  smoothness: number;      // Glide speed / damping seconds (0.1..1.2, default 0.3)
  floatIntensity: number;  // Gentle drift (0..2.5, default 0.85)
  timingLeadSec: number;   // Shift word timing earlier/later (-0.5..0.5, default 0)
  // Typography & Style
  textScale: number;       // Global text size multiplier (0.45..2.0, default 1)
  font: string;            // Fancy font family name (default 'Permanent Marker')
  fontWeight: number;      // 400 | 700 | 800
  letterSpacing: number;   // px (-8..24, default 0)
  uppercase: boolean;      // All CAPS toggle
  effectMode: KineticEffectMode;
  globalEffect: KineticCssEffectName | 'auto';
  colorMode: KineticColorMode;
  accentColor: string;
  textColor: string;
  glowIntensity: number;   // 0..2.0 (default 1)
  strokeWidth: number;     // 0.5..8 (default 2.2)
  shadowDepth: number;     // 0..2.0 (default 0.4)
  opacity: number;         // 0.2..1 (default 1)
  // Scene & Backdrop
  bgStyle: KineticBgStyle;
  bgColor: string;
  showDotGrid: boolean;
  ambientGlow: boolean;
  photoOpacity: number;    // Legacy optional field kept for backward-compat project reads
  photoBlur: number;       // Legacy optional field kept for backward-compat project reads
}

export interface KineticWordOverride {
  /** When true, subsequent changes in "All Text" completely ignore this word. */
  lockFromGlobal?: boolean;
  /** When true, position/tilt use absolute absX/absY/absZ/absRotX/absRotY/absRotZ instead of global spread/orbit. */
  lockedPosition?: boolean;
  text?: string;
  hidden?: boolean;
  // Independent absolute transform values (ignore global spread/orbit/seed/tilt)
  absX?: number;
  absY?: number;
  absZ?: number;
  absRotX?: number;
  absRotY?: number;
  absRotZ?: number;
  // Relative offsets (legacy fallback if lockedPosition is false)
  offsetX?: number;
  offsetY?: number;
  offsetZ?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  // Independent style values (NEVER multiplied by or overwritten by global config)
  scale?: number;
  opacity?: number;
  color?: string;
  textColor?: string;
  font?: string;
  fontWeight?: number;
  letterSpacing?: number;
  uppercase?: boolean;
  glowIntensity?: number;
  strokeWidth?: number;
  shadowDepth?: number;
  effectMode?: KineticEffectMode;
  effect?: KineticCssEffectName;
  wipeFrom?: KineticWipeDir;
}

export interface Board3DSettings {
  version: 2 | 3;
  photos: Board3DPhoto[];
  stops: Board3DCameraStop[];
  /** Legacy v2 map kept optional for reading older projects; lyrics live in lyricLines. */
  lyrics: Record<string, Board3DLyricLine>;
  lyricLines: Board2DLyricLine[];
  lyricStyle: Board2DLyricStyle;
  layoutStyle: BoardLayoutStyle;
  gizmoSnap: boolean;
  gizmoSpace: 'world' | 'local';
  showSafeGuides: boolean;
  showGrid: boolean;
  cameraLens?: number;
  softFocus?: boolean;
  tourCompleted: boolean;
  hintsDismissed: Record<string, boolean>;
  lastAutoCamera?: Board3DAutoCameraConfig;
  kineticConfig?: Kinetic3DConfig;
  kineticWordOverrides?: Record<string, KineticWordOverride>;
}

export const DEFAULT_BOARD2D_LYRIC_STYLE: Board2DLyricStyle = {
  position: 'bottom',
  revealStyle: 'highlight',
  font: 'Plus Jakarta Sans',
  fontSize: 52,
  color: '#FFFFFF',
  outline: true,
  outlineColor: '#000000',
  shadow: true,
  align: 'center',
  preset: 'clean',
  opacity: 1,
  glow: 0,
  thickness: 0,
  facing: 'fixed',
};

export function createDefaultBoard3DSettings(): Board3DSettings {
  return {
    version: 3,
    photos: [],
    stops: [],
    lyrics: {},
    lyricLines: [],
    lyricStyle: { ...DEFAULT_BOARD2D_LYRIC_STYLE },
    layoutStyle: 'path',
    gizmoSnap: false,
    gizmoSpace: 'world',
    showSafeGuides: false,
    showGrid: true,
    cameraLens: 50,
    softFocus: false,
    tourCompleted: false,
    hintsDismissed: {},
  };
}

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
  wizardStep?: WizardStep;
  audioTrim?: AudioTrim;
  classicSettings: ClassicSettings;
  board: BoardSettings;
  board3d?: Board3DSettings;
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
  aspect?: AspectRatio;
  quality: 'fast' | 'high';
  fps: number;
}

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '9:16': { width: 1080, height: 1920, label: 'Reel / Story (9:16)' },
  '4:5': { width: 1080, height: 1350, label: 'Portrait post (4:5)' },
  '1:1': { width: 1080, height: 1080, label: 'Square (1:1)' },
  '4:3': { width: 1440, height: 1080, label: 'Classic (4:3)' },
  '16:9': { width: 1920, height: 1080, label: 'Landscape (16:9)' },
  '21:9': { width: 2520, height: 1080, label: 'Cinema (21:9)' },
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
