import { create } from 'zustand';
import type {
  AspectRatio,
  Clip,
  CutoutJobState,
  EditScope,
  Keyframe,
  LayoutPreset,
  MenuCategory,
  MotionPreset,
  Project,
  SavedStylePreset,
  SceneEffect,
  SongMeta,
  TextLayerMode,
  TextStyle,
  TimedWord,
  Track,
  Transform,
  TransitionSpec,
  VzoomSettings,
  ProjectMode,
  BoardScene,
  BoardCameraKeyframe,
  BoardWordState,
  BoardView,
  BakedBoardSceneClip,
  BakedBoardWordClip,
  ThemeMode,
  VzoomPreset,
  Board3DPhoto,
  Board3DCameraStop,
  Board2DLyricLine,
  Board2DLyricWord,
  Board2DLyricStyle,
  Board3DAutoCameraConfig,
  Board3DSettings,
  BoardLayoutStyle,
  AudioTrim,
  WizardStep,
  Kinetic3DConfig,
  KineticWordOverride,
} from '../types/project';
import {
  ASPECT_DIMENSIONS,
  DEFAULT_TEXT_STYLE,
  DEFAULT_TRANSFORM,
  DEFAULT_TRANSITION,
  DEFAULT_VZOOM,
  DEFAULT_BOARD2D_LYRIC_STYLE,
  createDefaultBoardSettings,
  createDefaultBoard3DSettings,
} from '../types/project';
import { nearestFreeStart, syncLinkedClips } from '../engine/timelineRules';
import { applyVzoomPresetToSettings, generateVzoomKeyframes, getLyricClips } from '../engine/vzoom';
import { createBakedBoard } from '../engine/boardBake';
import { computeSpreadPhotoPosition, clampCameraZoom } from '../engine/boardCamera';
import {
  applyBoard3DLayout,
  computePhotoSlot,
  spreadBoard3DPhotoDepths,
} from '../engine/boardCamera3d';
import {
  buildLyricLinesFromTracks,
  buildLyricLinesFromTimedWords,
  ensureLineWordIds,
  shiftTimedWordsByTrim,
  splitLineIntoEstimatedWords,
} from '../engine/boardLyricsMath';
import { sanitizeLyricText } from '../engine/lyricText';
import { createPhotoThumbnail, isImageFile, normalizePhoto, normalizePhotoOriginal } from '../engine/photoNormalize';
import {
  deleteProjectFromDb,
  deleteStylePreset,
  loadAssetBlob,
  loadCutoutBlob,
  loadProjectById,
  loadProjectsFromDb,
  loadStylePresets,
  saveAssetBlob,
  saveCutoutBlob,
  saveProjectToDb,
  saveStylePreset,
} from '../engine/storage';
import { getCameraAt, preloadProjectImages } from '../engine/drawFrame';
import { playbackClock } from '../engine/playbackClock';
import { loadGoogleFont } from '../constants/fonts';

const THEME_STORAGE_KEY = 'valolyrix_theme';
const ACTIVE_PROJECT_KEY = 'valolyrix_active_project_id';
const AUTO_SAVE_SPOT_KEY = 'valolyrix_auto_save_spot';

function readInitialTheme(): ThemeMode {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (raw === 'amoled' || raw === 'light' || raw === 'dark') return raw;
  } catch { /* ignore */ }
  return 'dark';
}
function applyThemeToDom(mode: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode);
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch { /* ignore */ }
}
function readInitialAutoSaveSpot(): boolean {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUTO_SAVE_SPOT_KEY) : null;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch { /* ignore */ }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}
function persistActiveProjectId(id: string | null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (id) localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    else localStorage.removeItem(ACTIVE_PROJECT_KEY);
  } catch { /* ignore */ }
}
function readActiveProjectId(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_PROJECT_KEY) : null;
  } catch {
    return null;
  }
}

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function createEmptyProject(aspect: AspectRatio = '9:16'): Project {
  return {
    id: uid('proj'),
    mode: 'classic',
    classicSettings: {
      vzoom: { ...DEFAULT_VZOOM },
      motionBlur: 0,
    },
    board: createDefaultBoardSettings(),
    board3d: createDefaultBoard3DSettings(),
    bakedBoard: null,
    name: 'Untitled Lyric Video',
    aspect,
    fps: 30,
    duration: 30,
    song: null,
    tracks: [
      {
        id: 'track-camera',
        type: 'camera',
        name: 'Camera',
        visible: true,
        locked: false,
        clips: [
          {
            id: 'camera-global',
            type: 'camera',
            name: 'Global Camera',
            start: 0,
            duration: 86400,
            visible: true,
            locked: false,
            transform: { ...DEFAULT_TRANSFORM },
            keyframes: [],
            transitionIn: { ...DEFAULT_TRANSITION },
            motionPreset: 'none',
          },
        ],
      },
      { id: 'track-person', type: 'person', name: 'Person', visible: true, locked: false, clips: [] },
      { id: 'track-text-1', type: 'text', name: 'Text', visible: true, locked: false, clips: [] },
      { id: 'track-media', type: 'media', name: 'Media', visible: true, locked: false, clips: [] },
      { id: 'track-audio', type: 'audio', name: 'Audio', visible: true, locked: false, clips: [] },
    ],
    vzoom: { ...DEFAULT_VZOOM },
    motionBlur: 0,
    updatedAt: Date.now(),
  };
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAutosave(project: Project, onSaved?: () => void) {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    void saveProjectToDb(project)
      .then(() => onSaved?.())
      .catch(() => {});
  }, 650);
}

let cutoutWorker: Worker | null = null;
function getCutoutWorker(): Worker {
  if (!cutoutWorker) {
    cutoutWorker = new Worker(new URL('../workers/personCutout.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return cutoutWorker;
}

const cloneProject = (p: Project): Project => structuredClone(p);

interface ProjectStoreState {
  project: Project;
  past: Project[];
  future: Project[];
  pastLabels: string[];
  futureLabels: string[];
  saveStatus: 'saved' | 'saving';
  gestureSnapshot: Project | null;

  selectedClipId: string | null;
  selectedKeyframeId: string | null;
  editScope: EditScope;
  activeCategory: MenuCategory;
  snapEnabled: boolean;
  autoKey: boolean;
  showSafeGuides: boolean;
  pixelsPerSecond: number;
  clipboardClip: Clip | null;

  showImportModal: boolean;
  showExportModal: boolean;
  refineClipId: string | null;

  cutoutJobs: Record<string, CutoutJobState>;
  savedPresets: SavedStylePreset[];
  customFonts: string[];
  recentColors: string[];
  toastMessage: string | null;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;

  hydrate: () => Promise<void>;
  refreshRecentProjects: () => Promise<void>;
  startNewProject: (aspect: AspectRatio) => Promise<void>;
  openProject: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  returnToProjects: () => Promise<void>;
  chooseMode: (mode: ProjectMode) => Promise<void>;
  returnToModePicker: () => Promise<void>;
  backToSongStep: () => void;
  setWizardStep: (step: WizardStep) => void;
  setAudioTrim: (trim: AudioTrim, recordHistory?: boolean) => void;
  autoSaveSpot: boolean;
  setAutoSaveSpot: (enabled: boolean) => void;
  isEditorOpen: boolean;
  isModePickerOpen: boolean;
  isTrimStepOpen: boolean;
  isHydrated: boolean;
  recentProjects: Project[];
  setToast: (msg: string | null) => void;

  beginGesture: () => void;
  commitGesture: () => void;
  undo: () => void;
  redo: () => void;

  setProjectName: (name: string) => void;
  setAspect: (aspect: AspectRatio) => void;
  setFps: (fps: number) => void;

  selectClip: (clipId: string | null) => void;
  selectKeyframe: (kfId: string | null) => void;
  setEditScope: (scope: EditScope) => void;
  setActiveCategory: (cat: MenuCategory) => void;
  setSnapEnabled: (enabled: boolean) => void;
  setAutoKey: (enabled: boolean) => void;
  setShowSafeGuides: (show: boolean) => void;
  setMotionBlur: (amount: number) => void;
  setSceneEffect: (effect: SceneEffect) => void;
  setSceneEffectIntensity: (intensity: number) => void;
  addCustomFont: (family: string) => void;
  setPixelsPerSecond: (pps: number) => void;
  setShowImportModal: (show: boolean) => void;
  setShowExportModal: (show: boolean) => void;
  setRefineClipId: (clipId: string | null) => void;
  pushRecentColor: (color: string) => void;

  applyImportedSong: (song: SongMeta, words: TimedWord[]) => void;
  updateLyricWords: (words: TimedWord[], timingType?: SongMeta['timingType'], lyricsSource?: string) => void;

  importPhotoFiles: (files: File[], dropTime?: number) => Promise<void>;
  addBoardPhotos: (files: File[], placement?: { x: number; y: number }) => Promise<void>;
  updateBoardScene: (sceneId: string, patch: Partial<BoardScene>, recordHistory?: boolean) => void;
  removeBoardScene: (sceneId: string) => void;
  runBoardSceneCutout: (sceneId: string) => Promise<void>;
  removeBoardSceneCutout: (sceneId: string) => void;
  removeBoardCameraKeyframe: (keyId: string) => void;
  updateBoardCamera: (time: number, patch: Partial<BoardCameraKeyframe>, recordHistory?: boolean) => void;
  updateBoardWordState: (wordId: string, patch: Partial<BoardWordState>, recordHistory?: boolean) => void;
  bakeBoard: () => void;
  setBoardView: (view: BoardView) => void;
  updateBakedScene: (id: string, patch: Partial<Pick<BakedBoardSceneClip, 'duration' | 'transition' | 'transitionDuration'>>) => void;
  updateBakedWord: (id: string, patch: Partial<Pick<BakedBoardWordClip, 'start' | 'end'>>) => void;
  updateBakedAudio: (patch: { volume?: number; offset?: number }) => void;

  // Board 3D Studio actions (plain-word history labels + 2D screen lyrics + pure HD photos)
  addBoard3DPhotos: (files: File[], maxTextureSize?: number) => Promise<number>;
  setBoard3DLayout: (style: BoardLayoutStyle) => void;
  spreadBoard3DDepths: () => void;
  updateBoard3DPhoto: (photoId: string, patch: Partial<Board3DPhoto>, recordHistory?: boolean, label?: string) => void;
  duplicateBoard3DPhoto: (photoId: string) => void;
  removeBoard3DPhoto: (photoId: string) => void;
  upsertBoard3DCameraStop: (
    stop: Omit<Board3DCameraStop, 'id'> & { id?: string },
    recordHistory?: boolean,
    label?: string,
  ) => string;
  updateBoard3DCameraStop: (
    stopId: string,
    patch: Partial<Board3DCameraStop>,
    recordHistory?: boolean,
    label?: string,
  ) => void;
  duplicateBoard3DCameraStop: (stopId: string) => void;
  removeBoard3DCameraStop: (stopId: string) => void;
  replaceBoard3DCameraStops: (stops: Board3DCameraStop[], recordHistory?: boolean, label?: string) => void;

  // 3D Word & Lyric actions
  loadBoard3DLyricsFromTracks: () => number;
  showBoard3DLyricHere: (time: number) => Board2DLyricLine | null;
  showAllBoard3DLyrics: () => void;
  addCustomBoard3DLyricRange: (start: number, end: number, text: string) => string | null;
  updateBoard3DLyricLine: (lineId: string, patch: Partial<Board2DLyricLine>, label?: string) => void;
  deleteBoard3DLyricLine: (lineId: string) => void;
  updateBoard3DLyricStyle: (
    patch: Partial<Board2DLyricStyle>,
    scope: 'line' | 'all',
    lineId?: string | null,
    recordHistory?: boolean,
  ) => void;
  updateBoard3DWord: (
    wordId: string,
    patch: Partial<Board2DLyricWord>,
    recordHistory?: boolean,
    label?: string,
  ) => void;
  toggleBoard3DWordShown: (wordId: string, shown?: boolean) => void;
  showLineBoard3DWords: (
    lineId: string,
    buildPose?: (idx: number, total: number) => Partial<Board2DLyricWord>,
  ) => void;
  showAllBoard3DWords: (buildPose?: (idx: number, total: number) => Partial<Board2DLyricWord>) => void;
  hideAllBoard3DWords: () => void;
  updateBoard3DWordStyle: (
    patch: Partial<Board2DLyricStyle>,
    scope: 'word' | 'line' | 'shown',
    wordId?: string | null,
    recordHistory?: boolean,
  ) => void;
  setBoard3DCameraLens: (fov: number) => void;
  setBoard3DSoftFocus: (enabled: boolean) => void;

  setBoard3DGizmoOptions: (patch: Partial<Pick<Board3DSettings, 'gizmoSnap' | 'gizmoSpace'>>) => void;
  setBoard3DViewFlags: (patch: Partial<Pick<Board3DSettings, 'showSafeGuides' | 'showGrid' | 'tourCompleted'>>) => void;
  dismissBoard3DHint: (key: string) => void;
  setBoard3DLastAutoCamera: (config: Board3DAutoCameraConfig) => void;

  // Kinetic 3D Editor actions
  updateKineticConfig: (patch: Partial<Kinetic3DConfig>, recordHistory?: boolean, label?: string) => void;
  resetKineticConfig: () => void;
  updateKineticWordOverride: (
    wordKey: string,
    patch: Partial<KineticWordOverride> | null,
    recordHistory?: boolean,
    label?: string,
  ) => void;
  resetAllKineticWordOverrides: () => void;

  runPersonCutout: (mediaClipId: string, photoBlob: Blob, assetKey: string) => Promise<void>;
  cancelCutoutJob: (mediaClipId: string) => void;
  updateCutoutFromRefine: (mediaClipId: string, refinedBlob: Blob) => Promise<void>;
  removeCutoutForPhoto: (mediaClipId: string) => void;

  addTextClipAt: (time: number, text?: string) => void;
  updateClip: (clipId: string, patch: Partial<Clip>, recordHistory?: boolean) => void;
  updateClipTransform: (clipId: string, patch: Partial<Transform>, time?: number, recordHistory?: boolean) => void;
  updateTextStyleScoped: (clipId: string, patch: Partial<TextStyle>, recordHistory?: boolean) => void;
  setTextLayerModeScoped: (clipId: string, mode: TextLayerMode) => void;
  setClipMotion: (clipId: string, motion: MotionPreset) => void;
  setClipTransition: (clipId: string, transition: Partial<TransitionSpec>) => void;
  moveClip: (clipId: string, start: number, duration?: number, recordHistory?: boolean) => void;
  splitClipAtPlayhead: (clipId: string, time: number) => void;
  deleteClip: (clipId: string, ripple?: boolean) => void;
  copySelectedClip: () => void;
  pasteClipAt: (time: number) => void;
  duplicateClip: (clipId: string) => void;
  toggleTrackVisible: (trackId: string) => void;
  toggleTrackLocked: (trackId: string) => void;
  toggleClipVisible: (clipId: string) => void;
  toggleClipLocked: (clipId: string) => void;

  addOrUpdateClipKeyframe: (clipId: string, time: number, patch?: Partial<Keyframe>) => void;
  deleteClipKeyframe: (clipId: string, kfId: string) => void;
  updateClipKeyframe: (clipId: string, kfId: string, patch: Partial<Keyframe>, recordHistory?: boolean) => void;
  setCameraAtTime: (time: number, patch: Partial<{ x: number; y: number; zoom: number; rotation: number }>, forceKeyframe?: boolean, recordHistory?: boolean) => void;
  resetCamera: () => void;
  updateVzoomSettings: (patch: Partial<VzoomSettings>) => void;
  setVzoomPreset: (preset: VzoomPreset) => void;
  applyVzoom: (scope: 'selected' | 'all') => void;
  applyLayoutPreset: (preset: LayoutPreset) => void;

  saveCurrentStyleAsPreset: (name: string, style: TextStyle) => Promise<void>;
  removeStylePreset: (id: string) => Promise<void>;
}

const MAX_HISTORY = 60;

export const useProjectStore = create<ProjectStoreState>((set, get) => {
  const triggerAutosave = (next: Project) => {
    set({ saveStatus: 'saving' });
    scheduleAutosave(next, () => {
      if (get().project.id === next.id) set({ saveStatus: 'saved' });
    });
  };

  const commitProject = (updater: (prev: Project) => Project, recordHistory = true, historyLabel = 'Change') => {
    set((state) => {
      const next = updater(state.project);
      triggerAutosave(next);
      playbackClock.setFallbackDuration(next.duration);
      if (!recordHistory) return { project: next };
      const past = [...state.past, cloneProject(state.project)].slice(-MAX_HISTORY);
      const pastLabels = [...state.pastLabels, historyLabel].slice(-MAX_HISTORY);
      return { project: next, past, pastLabels, future: [], futureLabels: [] };
    });
  };

  return {
    project: createEmptyProject(),
    isEditorOpen: false,
    isModePickerOpen: false,
    isTrimStepOpen: false,
    isHydrated: false,
    recentProjects: [],
    past: [],
    future: [],
    pastLabels: [],
    futureLabels: [],
    saveStatus: 'saved',
    gestureSnapshot: null,

    selectedClipId: null,
    selectedKeyframeId: null,
    editScope: 'word',
    activeCategory: 'media',
    snapEnabled: true,
    autoKey: true,
    showSafeGuides: false,
    pixelsPerSecond: 60,
    clipboardClip: null,

    showImportModal: true,
    showExportModal: false,
    refineClipId: null,

    cutoutJobs: {},
    savedPresets: [],
    customFonts: [],
    recentColors: ['#ffffff', '#D0BCFF', '#00d4c8', '#f43f5e', '#facc15', '#141218'],
    toastMessage: null,
    themeMode: readInitialTheme(),
    autoSaveSpot: readInitialAutoSaveSpot(),

    setThemeMode: (mode) => {
      applyThemeToDom(mode);
      set({ themeMode: mode });
    },

    setAutoSaveSpot: (enabled) => {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(AUTO_SAVE_SPOT_KEY, enabled ? 'true' : 'false');
        }
      } catch { /* ignore */ }
      set({ autoSaveSpot: enabled });
    },

    setToast: (msg) => set({ toastMessage: msg }),

    refreshRecentProjects: async () => {
      const recentProjects = await loadProjectsFromDb();
      set({ recentProjects });
    },

    hydrate: async () => {
      applyThemeToDom(get().themeMode);
      try {
        const [recentProjects, presets] = await Promise.all([loadProjectsFromDb(), loadStylePresets()]);
        set({ recentProjects, savedPresets: presets, isHydrated: true });
        // Resume the last active project at its exact saved wizard step on reload
        const lastId = readActiveProjectId();
        if (lastId && recentProjects.some((p) => p.id === lastId)) {
          await get().openProject(lastId);
        }
      } catch {
        set({ isHydrated: true });
      }
    },

    startNewProject: async (aspect) => {
      playbackClock.pause();
      playbackClock.seek(0);
      await saveProjectToDb(get().project).catch(() => {});
      const project: Project = { ...createEmptyProject(aspect), wizardStep: 'import' };
      playbackClock.setFallbackDuration(project.duration);
      persistActiveProjectId(project.id);
      set({
        project,
        past: [],
        future: [],
        pastLabels: [],
        futureLabels: [],
        gestureSnapshot: null,
        selectedClipId: null,
        selectedKeyframeId: null,
        showImportModal: true,
        isTrimStepOpen: false,
        isModePickerOpen: false,
        isEditorOpen: false,
      });
      await saveProjectToDb(project).catch(() => {});
      await get().refreshRecentProjects();
    },

    openProject: async (id) => {
      playbackClock.pause();
      playbackClock.seek(0);
      const saved = await loadProjectById(id);
      if (!saved) {
        await get().refreshRecentProjects();
        return;
      }
      const restored = cloneProject(saved);
      for (const track of restored.tracks) {
        for (const clip of track.clips) {
          if (clip.type === 'media' && clip.assetKey) {
            const blob = await loadAssetBlob(clip.assetKey);
            if (blob) clip.src = URL.createObjectURL(blob);
          } else if (clip.type === 'person' && clip.assetKey) {
            const blob = await loadCutoutBlob(clip.assetKey);
            if (blob) clip.src = URL.createObjectURL(blob);
          } else if (clip.type === 'text' && clip.style?.font) {
            loadGoogleFont(clip.style.font);
          }
        }
      }

      // Hydrate Board scene photos, thumbnails, and cutouts from IndexedDB blobs.
      if (restored.board?.scenes?.length) {
        for (const scene of restored.board.scenes) {
          if (scene.assetKey) {
            const blob = await loadAssetBlob(scene.assetKey);
            if (blob) scene.photoUrl = URL.createObjectURL(blob);
          }
          if (scene.thumbnailKey) {
            const thumbBlob = await loadAssetBlob(scene.thumbnailKey);
            if (thumbBlob) scene.thumbUrl = URL.createObjectURL(thumbBlob);
          }
          if (scene.cutoutAssetKey) {
            const cutoutBlob = await loadCutoutBlob(scene.cutoutAssetKey);
            if (cutoutBlob) scene.cutoutUrl = URL.createObjectURL(cutoutBlob);
          }
        }
      }

      // Hydrate Board 3D photos & ensure word IDs / backward-compatible defaults
      if (restored.board3d) {
        if (restored.board3d.photos?.length) {
          for (const photo of restored.board3d.photos) {
            if (photo.assetKey) {
              const blob = await loadAssetBlob(photo.assetKey);
              if (blob) photo.photoUrl = URL.createObjectURL(blob);
            }
            if (photo.thumbnailKey) {
              const thumbBlob = await loadAssetBlob(photo.thumbnailKey);
              if (thumbBlob) photo.thumbUrl = URL.createObjectURL(thumbBlob);
            }
          }
        }
        if (restored.board3d.lyricLines?.length) {
          restored.board3d.lyricLines = ensureLineWordIds(restored.board3d.lyricLines);
        }
      }

      // Restore audio using persisted audioAssetKey or legacy `audio-${id}` key.
      if (restored.song) {
        const audioKey = restored.song.audioAssetKey || `audio-${restored.id}`;
        const audioBlob = await loadAssetBlob(audioKey);
        if (audioBlob) {
          restored.song.audioSrc = URL.createObjectURL(audioBlob);
          restored.song.audioAssetKey = audioKey;
          const audioTrack = restored.tracks.find((t) => t.type === 'audio');
          if (audioTrack?.clips[0]) audioTrack.clips[0].src = restored.song.audioSrc;
        }
      }

      playbackClock.setFallbackDuration(restored.duration);
      persistActiveProjectId(restored.id);
      const step: WizardStep = restored.wizardStep ?? (restored.song ? 'editor' : 'import');
      set({
        project: restored,
        past: [],
        future: [],
        pastLabels: [],
        futureLabels: [],
        gestureSnapshot: null,
        selectedClipId: null,
        selectedKeyframeId: null,
        showImportModal: step === 'import',
        isTrimStepOpen: step === 'trim',
        isModePickerOpen: step === 'video-type',
        isEditorOpen: step === 'editor',
      });
      void preloadProjectImages(restored);
      await get().refreshRecentProjects();
    },

    deleteProject: async (id) => {
      await deleteProjectFromDb(id);
      const current = get().project;
      if (current.id === id) {
        persistActiveProjectId(null);
        set({
          project: createEmptyProject(),
          isEditorOpen: false,
          isModePickerOpen: false,
          isTrimStepOpen: false,
          showImportModal: false,
          selectedClipId: null,
          selectedKeyframeId: null,
        });
      }
      await get().refreshRecentProjects();
      set({ toastMessage: 'Project deleted' });
    },

    returnToProjects: async () => {
      playbackClock.pause();
      playbackClock.seek(0);
      const current = get().project;
      await saveProjectToDb(current).catch(() => {});
      await get().refreshRecentProjects();
      persistActiveProjectId(null);
      set({
        isEditorOpen: false,
        isModePickerOpen: false,
        isTrimStepOpen: false,
        showImportModal: false,
        selectedClipId: null,
        selectedKeyframeId: null,
      });
    },

    chooseMode: async (mode) => {
      const current = get().project;
      const next: Project = {
        ...current,
        mode,
        wizardStep: 'editor',
        board: current.board ?? createDefaultBoardSettings(),
        board3d: current.board3d ?? createDefaultBoard3DSettings(),
      };
      // Auto-populate 3D lyric lines from imported song tracks (every word starts hidden in 3D space)
      if (mode === 'board' && next.board3d && (next.board3d.lyricLines?.length ?? 0) === 0) {
        const textClips = next.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
        if (textClips.length > 0) {
          next.board3d = {
            ...next.board3d,
            lyricLines: buildLyricLinesFromTracks(textClips, [], next.song?.timingType),
          };
        }
      }
      persistActiveProjectId(next.id);
      set({
        project: next,
        isModePickerOpen: false,
        isTrimStepOpen: false,
        isEditorOpen: true,
        showImportModal: false,
      });
      await saveProjectToDb(next).catch(() => {});
      await get().refreshRecentProjects();
    },

    returnToModePicker: async () => {
      playbackClock.pause();
      const next: Project = { ...get().project, wizardStep: 'video-type' };
      set({
        project: next,
        isEditorOpen: false,
        isTrimStepOpen: false,
        isModePickerOpen: true,
        showImportModal: false,
      });
      await saveProjectToDb(next).catch(() => {});
    },

    backToSongStep: () => {
      const next: Project = { ...get().project, wizardStep: 'import' };
      set({
        project: next,
        isModePickerOpen: false,
        isTrimStepOpen: false,
        isEditorOpen: false,
        showImportModal: true,
      });
      void saveProjectToDb(next).catch(() => {});
    },

    setWizardStep: (step) => {
      const next: Project = { ...get().project, wizardStep: step };
      persistActiveProjectId(next.id);
      set({
        project: next,
        showImportModal: step === 'import',
        isTrimStepOpen: step === 'trim',
        isModePickerOpen: step === 'video-type',
        isEditorOpen: step === 'editor',
      });
      void saveProjectToDb(next).catch(() => {});
    },

    setAudioTrim: (trim, recordHistory = true) => {
      commitProject(
        (prev) => {
          const song = prev.song;
          if (!song) return { ...prev, audioTrim: trim };
          const maxDur = Math.max(5, song.duration || prev.duration);
          const safeStart = Math.max(0, Math.min(maxDur - 1, Number(trim.start.toFixed(2))));
          const safeEnd = Math.max(safeStart + 1, Math.min(maxDur, Number(trim.end.toFixed(2))));
          const nextTrim: AudioTrim = { start: safeStart, end: safeEnd };
          const trimmedDuration = Math.max(1, Number((safeEnd - safeStart).toFixed(2)));
          const rawWords = song.rawWords && song.rawWords.length > 0 ? song.rawWords : [];
          const shiftedWords = rawWords.length > 0 ? shiftTimedWordsByTrim(rawWords, nextTrim) : [];

          const rebuildTextTracks = (): Track[] => {
            if (!shiftedWords.length) return prev.tracks.filter((t) => t.type === 'text');
            const textLanes: Clip[][] = [[]];
            const sortedWords = [...shiftedWords].sort((a, b) => a.start - b.start);
            for (const w of sortedWords) {
              const cleanText = sanitizeLyricText(w.text);
              if (!cleanText) continue;
              const clip: Clip = {
                id: uid('word'),
                type: 'text',
                name: cleanText,
                text: cleanText,
                lineId: w.lineId,
                start: Math.max(0, w.start),
                duration: Math.max(0.08, w.end - w.start),
                visible: true,
                locked: true,
                layerMode: 'behind',
                transform: { ...DEFAULT_TRANSFORM, x: 50, y: 52 },
                keyframes: [],
                transitionIn: { ...DEFAULT_TRANSITION },
                motionPreset: 'none',
                style: { ...DEFAULT_TEXT_STYLE },
              };
              let placed = false;
              for (const lane of textLanes) {
                const last = lane[lane.length - 1];
                if (!last || last.start + last.duration <= clip.start + 0.002) {
                  lane.push(clip);
                  placed = true;
                  break;
                }
              }
              if (!placed) textLanes.push([clip]);
            }
            return textLanes.map((clips, idx) => ({
              id: idx === 0 ? 'track-text-1' : `track-text-${idx + 1}`,
              type: 'text' as const,
              name: idx === 0 ? 'Text' : `Text ${idx + 1}`,
              visible: true,
              locked: false,
              clips,
            }));
          };

          const cameraTrack = prev.tracks.find((t) => t.type === 'camera')!;
          const personTrack = prev.tracks.find((t) => t.type === 'person')!;
          const mediaTrack = prev.tracks.find((t) => t.type === 'media')!;
          const prevAudioTrack = prev.tracks.find((t) => t.type === 'audio')!;
          const audioTrack: Track = {
            ...prevAudioTrack,
            clips: prevAudioTrack.clips.map((c) => ({ ...c, start: 0, duration: trimmedDuration })),
          };
          const textTracks = rebuildTextTracks();
          const b3d = prev.board3d ?? createDefaultBoard3DSettings();
          const nextBoard3DLines =
            shiftedWords.length > 0
              ? buildLyricLinesFromTimedWords(shiftedWords, song.timingType)
              : b3d.lyricLines;

          return {
            ...prev,
            duration: trimmedDuration,
            audioTrim: nextTrim,
            song: {
              ...song,
              trimStart: safeStart,
              trimEnd: safeEnd,
            },
            tracks: [cameraTrack, personTrack, ...textTracks, mediaTrack, audioTrack],
            board3d: {
              ...b3d,
              lyricLines: nextBoard3DLines,
            },
          };
        },
        recordHistory,
        'Trim song'
      );
    },

    beginGesture: () => {
      const state = get();
      if (!state.gestureSnapshot) set({ gestureSnapshot: cloneProject(state.project) });
    },

    commitGesture: () => {
      set((state) => {
        if (!state.gestureSnapshot) return {};
        const past = [...state.past, state.gestureSnapshot].slice(-MAX_HISTORY);
        scheduleAutosave(state.project);
        return { past, future: [], gestureSnapshot: null };
      });
    },

    undo: () => {
      set((state) => {
        if (!state.past.length) return {};
        const previous = state.past[state.past.length - 1];
        const label = state.pastLabels[state.pastLabels.length - 1] || 'last change';
        const past = state.past.slice(0, -1);
        const pastLabels = state.pastLabels.slice(0, -1);
        const future = [cloneProject(state.project), ...state.future].slice(0, MAX_HISTORY);
        const futureLabels = [label, ...state.futureLabels].slice(0, MAX_HISTORY);
        triggerAutosave(previous);
        return {
          project: previous,
          past,
          pastLabels,
          future,
          futureLabels,
          gestureSnapshot: null,
          toastMessage: `Undid: ${label}`,
        };
      });
    },

    redo: () => {
      set((state) => {
        if (!state.future.length) return {};
        const next = state.future[0];
        const label = state.futureLabels[0] || 'change';
        const future = state.future.slice(1);
        const futureLabels = state.futureLabels.slice(1);
        const past = [...state.past, cloneProject(state.project)].slice(-MAX_HISTORY);
        const pastLabels = [...state.pastLabels, label].slice(-MAX_HISTORY);
        triggerAutosave(next);
        return {
          project: next,
          past,
          pastLabels,
          future,
          futureLabels,
          gestureSnapshot: null,
          toastMessage: `Redid: ${label}`,
        };
      });
    },

    setProjectName: (name) => commitProject((p) => ({ ...p, name })),
    setAspect: (aspect) => commitProject((p) => ({ ...p, aspect })),
    setFps: (fps) => commitProject((p) => ({ ...p, fps: Math.max(24, Math.min(60, fps)) })),

    selectClip: (clipId) => set({ selectedClipId: clipId, selectedKeyframeId: null }),
    selectKeyframe: (kfId) => set({ selectedKeyframeId: kfId }),
    setEditScope: (editScope) => set({ editScope }),
    setActiveCategory: (activeCategory) => set({ activeCategory }),
    setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
    setAutoKey: (autoKey) => set({ autoKey }),
    setShowSafeGuides: (showSafeGuides) => set({ showSafeGuides }),
    setSceneEffect: (sceneEffect) => commitProject((p) => ({ ...p, sceneEffect })),
    setSceneEffectIntensity: (intensity) =>
      commitProject((p) => ({ ...p, sceneEffectIntensity: Math.max(0, Math.min(100, intensity)) }), false),
    addCustomFont: (family) =>
      set((state) => ({
        customFonts: state.customFonts.includes(family) ? state.customFonts : [family, ...state.customFonts],
        toastMessage: `Imported font "${family}"`,
      })),
    setMotionBlur: (amount) => commitProject((prev) => ({ ...prev, motionBlur: Math.max(0, Math.min(100, amount)) }), false),
    setPixelsPerSecond: (pps) => set({ pixelsPerSecond: Math.max(8, Math.min(600, pps)) }),
    setShowImportModal: (showImportModal) => set({ showImportModal }),
    setShowExportModal: (showExportModal) => set({ showExportModal }),
    setRefineClipId: (refineClipId) => set({ refineClipId }),

    pushRecentColor: (color) =>
      set((state) => ({
        recentColors: [color, ...state.recentColors.filter((c) => c.toLowerCase() !== color.toLowerCase())].slice(0, 8),
      })),

    applyImportedSong: (song, words) => {
      playbackClock.pause();
      playbackClock.seek(0);
      loadGoogleFont(DEFAULT_TEXT_STYLE.font);
      commitProject((prev) => {
        const maxWordEnd = words.reduce((m, w) => Math.max(m, w.end), 0);
        const duration = Math.max(5, song.duration || 0, maxWordEnd + 1);

        const textLanes: Clip[][] = [[]];
        const sortedWords = [...words].sort((a, b) => a.start - b.start);
        for (const w of sortedWords) {
          const cleanText = sanitizeLyricText(w.text);
          if (!cleanText) continue;
          const clip: Clip = {
            id: uid('word'),
            type: 'text',
            name: cleanText,
            text: cleanText,
            lineId: w.lineId,
            start: Math.max(0, w.start),
            duration: Math.max(0.08, w.end - w.start),
            visible: true,
            locked: true,
            layerMode: 'behind',
            transform: { ...DEFAULT_TRANSFORM, x: 50, y: 52 },
            keyframes: [],
            transitionIn: { ...DEFAULT_TRANSITION },
            motionPreset: 'none',
            style: { ...DEFAULT_TEXT_STYLE },
          };
          let placed = false;
          for (const lane of textLanes) {
            const last = lane[lane.length - 1];
            if (!last || last.start + last.duration <= clip.start + 0.002) {
              lane.push(clip);
              placed = true;
              break;
            }
          }
          if (!placed) textLanes.push([clip]);
        }

        const textTracks: Track[] = textLanes.map((clips, idx) => ({
          id: idx === 0 ? 'track-text-1' : `track-text-${idx + 1}`,
          type: 'text',
          name: idx === 0 ? 'Text' : `Text ${idx + 1}`,
          visible: true,
          locked: false,
          clips,
        }));

        const audioClips: Clip[] = song.audioSrc
          ? [
              {
                id: uid('audio'),
                type: 'audio',
                name: song.title || song.audioFileName || 'Audio Track',
                start: 0,
                duration,
                src: song.audioSrc,
                visible: true,
                locked: false,
                transform: { ...DEFAULT_TRANSFORM },
                keyframes: [],
                transitionIn: { ...DEFAULT_TRANSITION },
                motionPreset: 'none',
              },
            ]
          : [];

        const cameraTrack = prev.tracks.find((t) => t.type === 'camera')!;
        const personTrack = prev.tracks.find((t) => t.type === 'person')!;
        const mediaTrack = prev.tracks.find((t) => t.type === 'media')!;
        const audioTrack: Track = { id: 'track-audio', type: 'audio', name: 'Audio', visible: true, locked: false, clips: audioClips };

        const hasAudio = Boolean(song.audioSrc && song.duration > 5);
        const nextStep: WizardStep = hasAudio ? 'trim' : 'video-type';
        const defaultTrim: AudioTrim | undefined = hasAudio
          ? { start: song.trimStart ?? 0, end: song.trimEnd ?? duration }
          : undefined;
        const b3d = prev.board3d ?? createDefaultBoard3DSettings();
        const seededLines = buildLyricLinesFromTimedWords(sortedWords, song.timingType);

        return {
          ...prev,
          name: song.title || prev.name,
          duration,
          wizardStep: nextStep,
          audioTrim: defaultTrim,
          song: {
            ...song,
            rawWords: sortedWords,
            audioAssetKey: song.audioAssetKey || (song.audioSrc || song.audioFileName ? `audio-${prev.id}` : undefined),
          },
          tracks: [cameraTrack, personTrack, ...textTracks, mediaTrack, audioTrack],
          board3d: {
            ...b3d,
            lyricLines: seededLines,
          },
        };
      });
      const latest = get().project;
      const nextStep: WizardStep = latest.wizardStep ?? 'video-type';
      persistActiveProjectId(latest.id);
      set({
        showImportModal: false,
        isEditorOpen: false,
        isTrimStepOpen: nextStep === 'trim',
        isModePickerOpen: nextStep === 'video-type',
      });
      void preloadProjectImages(latest);
    },

    updateLyricWords: (words, timingType, lyricsSource) => {
      commitProject((prev) => {
        const textLanes: Clip[][] = [[]];
        const sortedWords = [...words].sort((a, b) => a.start - b.start);
        for (const w of sortedWords) {
          const cleanText = sanitizeLyricText(w.text);
          if (!cleanText) continue;
          const clip: Clip = {
            id: uid('word'),
            type: 'text',
            name: cleanText,
            text: cleanText,
            lineId: w.lineId,
            start: Math.max(0, w.start),
            duration: Math.max(0.08, w.end - w.start),
            visible: true,
            locked: true,
            layerMode: 'behind',
            transform: { ...DEFAULT_TRANSFORM, x: 50, y: 52 },
            keyframes: [],
            transitionIn: { ...DEFAULT_TRANSITION },
            motionPreset: 'none',
            style: { ...DEFAULT_TEXT_STYLE },
          };
          let placed = false;
          for (const lane of textLanes) {
            const last = lane[lane.length - 1];
            if (!last || last.start + last.duration <= clip.start + 0.002) {
              lane.push(clip);
              placed = true;
              break;
            }
          }
          if (!placed) textLanes.push([clip]);
        }

        const textTracks: Track[] = textLanes.map((clips, idx) => ({
          id: idx === 0 ? 'track-text-1' : `track-text-${idx + 1}`,
          type: 'text',
          name: idx === 0 ? 'Text' : `Text ${idx + 1}`,
          visible: true,
          locked: false,
          clips,
        }));

        const maxWordEnd = sortedWords.reduce((m, w) => Math.max(m, w.end), 0);
        const cameraTrack = prev.tracks.find((t) => t.type === 'camera')!;
        const personTrack = prev.tracks.find((t) => t.type === 'person')!;
        const mediaTrack = prev.tracks.find((t) => t.type === 'media')!;
        const audioTrack = prev.tracks.find((t) => t.type === 'audio')!;
        return {
          ...prev,
          duration: Math.max(prev.duration, maxWordEnd + 1),
          song: prev.song
            ? {
                ...prev.song,
                timingType: timingType ?? prev.song.timingType,
                lyricsSource: lyricsSource ?? prev.song.lyricsSource,
              }
            : null,
          tracks: [cameraTrack, personTrack, ...textTracks, mediaTrack, audioTrack],
        };
      }, true);
    },

    addBoardPhotos: async (files, placement) => {
      const imageFiles = files.filter((file) => isImageFile(file));
      if (!imageFiles.length) {
        set({ toastMessage: 'Choose one or more image files.' });
        return;
      }
      let addedIndex = 0;
      for (const file of imageFiles) {
        try {
          const normalized = await normalizePhoto(file);
          await saveAssetBlob(normalized.assetKey, normalized.blob);
          const livePhotoUrl = normalized.url;
          const current = get().project;
          const board = current.board ?? createDefaultBoardSettings();
          const index = board.scenes.length;
          const sourceRatio = normalized.width / Math.max(1, normalized.height);
          const sceneWidth = Math.min(920, Math.max(420, normalized.width));
          const sceneHeight = Math.max(1, sceneWidth / sourceRatio);
          const spreadPos = computeSpreadPhotoPosition(index, sceneWidth, sceneHeight);
          const x = placement ? placement.x + addedIndex * 180 : spreadPos.x;
          const y = placement ? placement.y + addedIndex * 140 : spreadPos.y;
          const sceneId = uid('scene');
          const scene: BoardScene = {
            id: sceneId,
            photoUrl: livePhotoUrl,
            assetKey: normalized.assetKey,
            name: file.name.replace(/\.[^.]+$/, '') || `Scene ${index + 1}`,
            x,
            y,
            width: sceneWidth,
            height: sceneHeight,
            scale: 1,
            rotation: 0,
            wordIds: [],
          };
          const now = playbackClock.getTime();
          const previous = [...board.cameraKeyframes].filter((key) => key.time <= now).sort((a, b) => b.time - a.time)[0]
            ?? [...board.cameraKeyframes].sort((a, b) => a.time - b.time)[0]
            ?? { x: 0, y: 0, scale: 1, zoom: 1, rotation: 0 };
          const firstScene = board.scenes.length === 0;
          const fitZoom = clampCameraZoom(
            Math.min(
              (ASPECT_DIMENSIONS[current.aspect].width * 0.72) / sceneWidth,
              (ASPECT_DIMENSIONS[current.aspect].height * 0.72) / sceneHeight
            )
          );
          const prevZoom = clampCameraZoom(Number.isFinite(previous.zoom) ? (previous.zoom as number) : previous.scale);
          const nextZoom = firstScene ? fitZoom : prevZoom;
          const camera: BoardCameraKeyframe = {
            id: uid('board-camera'),
            time: now,
            x: firstScene ? scene.x : previous.x,
            y: firstScene ? scene.y : previous.y,
            scale: nextZoom,
            zoom: nextZoom,
            rotation: firstScene ? 0 : previous.rotation,
            easing: 'ease-in-out',
          };
          commitProject((prev) => ({
            ...prev,
            board: {
              ...prev.board,
              scenes: [...prev.board.scenes, scene],
              cameraKeyframes: [
                ...prev.board.cameraKeyframes.filter((key) => Math.abs(key.time - now) > 0.001),
                camera,
              ].sort((a, b) => a.time - b.time),
            },
          }));
          void preloadProjectImages(get().project);
          void createPhotoThumbnail(normalized.blob, normalized.width, normalized.height, normalized.assetKey)
            .then(async (thumbnail) => {
              if (thumbnail.key !== normalized.assetKey) {
                await saveAssetBlob(thumbnail.key, thumbnail.blob);
                const thumbUrl = URL.createObjectURL(thumbnail.blob);
                get().updateBoardScene(sceneId, { thumbnailKey: thumbnail.key, thumbUrl }, false);
              }
            })
            .catch(() => set({ toastMessage: 'Photo added. Its thumbnail could not be created, but the full photo is safe.' }));
          addedIndex += 1;
        } catch (error: any) {
          set({ toastMessage: error?.message || `Could not add ${file.name}` });
        }
      }
      if (addedIndex > 0) {
        set({ toastMessage: addedIndex === 1 ? 'Photo added to board' : `${addedIndex} photos added to board` });
      }
    },

    updateBoardScene: (sceneId, patch, recordHistory = true) => {
      commitProject((prev) => ({
        ...prev,
        board: {
          ...prev.board,
          scenes: prev.board.scenes.map((scene) => scene.id === sceneId ? { ...scene, ...patch } : scene),
        },
      }), recordHistory);
    },

    removeBoardScene: (sceneId) => {
      commitProject((prev) => {
        const target = prev.board.scenes.find((s) => s.id === sceneId);
        if (target?.photoUrl?.startsWith('blob:')) URL.revokeObjectURL(target.photoUrl);
        if (target?.thumbUrl?.startsWith('blob:')) URL.revokeObjectURL(target.thumbUrl);
        if (target?.cutoutUrl?.startsWith('blob:')) URL.revokeObjectURL(target.cutoutUrl);
        const wordStates = { ...prev.board.wordStates };
        for (const [wordId, state] of Object.entries(wordStates)) {
          if (state.sceneId === sceneId) wordStates[wordId] = { ...state, enabled: false, sceneId: null };
        }
        return { ...prev, board: { ...prev.board, scenes: prev.board.scenes.filter((scene) => scene.id !== sceneId), wordStates } };
      });
    },

    runBoardSceneCutout: async (sceneId) => {
      const scene = get().project.board.scenes.find((s) => s.id === sceneId);
      if (!scene || !scene.assetKey) return;
      const assetKey = scene.assetKey;
      const cached = await loadCutoutBlob(assetKey);
      if (cached) {
        const cutoutUrl = URL.createObjectURL(cached);
        get().updateBoardScene(sceneId, { cutoutAssetKey: assetKey, cutoutUrl }, false);
        set((state) => ({
          cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: 'complete', progress: 100 } },
        }));
        void preloadProjectImages(get().project);
        return;
      }
      const photoBlob = await loadAssetBlob(assetKey);
      if (!photoBlob) {
        set({ toastMessage: 'Could not load photo data for cutout.' });
        return;
      }
      set((state) => ({
        cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: 'downloading', progress: 0 } },
      }));
      const worker = getCutoutWorker();
      const handleMsg = async (event: MessageEvent) => {
        const data = event.data;
        if (!data || data.id !== sceneId) return;
        if (data.stage === 'downloading' || data.stage === 'processing') {
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: data.stage, progress: data.progress ?? null } },
          }));
          return;
        }
        worker.removeEventListener('message', handleMsg);
        if ((data.stage === 'complete' || data.stage === 'no-person') && data.person) {
          await saveCutoutBlob(assetKey, data.person);
          const cutoutUrl = URL.createObjectURL(data.person);
          get().updateBoardScene(sceneId, { cutoutAssetKey: assetKey, cutoutUrl }, false);
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: data.stage, progress: 100, message: data.message } },
          }));
          void preloadProjectImages(get().project);
          if (data.stage === 'no-person') set({ toastMessage: data.message || 'No person clearly detected.' });
        } else if (data.stage === 'cancelled') {
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: 'cancelled', progress: null } },
          }));
        } else {
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [sceneId]: { clipId: sceneId, stage: 'error', progress: null, message: data.message } },
          }));
          set({ toastMessage: data.message || 'Cutout unavailable offline — continuing without cutout.' });
        }
      };
      worker.addEventListener('message', handleMsg);
      worker.postMessage({ type: 'extract', id: sceneId, blob: photoBlob });
    },

    removeBoardSceneCutout: (sceneId) => {
      const scene = get().project.board.scenes.find((s) => s.id === sceneId);
      if (scene?.cutoutUrl?.startsWith('blob:')) URL.revokeObjectURL(scene.cutoutUrl);
      get().updateBoardScene(sceneId, { cutoutAssetKey: undefined, cutoutUrl: undefined }, true);
      set((state) => {
        const nextJobs = { ...state.cutoutJobs };
        delete nextJobs[sceneId];
        return { cutoutJobs: nextJobs };
      });
    },

    removeBoardCameraKeyframe: (keyId) => {
      commitProject((prev) => ({
        ...prev,
        board: { ...prev.board, cameraKeyframes: prev.board.cameraKeyframes.filter((key) => key.id !== keyId) },
      }));
    },

    updateBoardCamera: (time, patch, recordHistory = true) => {
      commitProject((prev) => {
        const existing = prev.board.cameraKeyframes.find((key) => Math.abs(key.time - time) < 0.001);
        const base: BoardCameraKeyframe = existing ?? {
          id: uid('board-camera'), time, x: 0, y: 0, scale: 1, zoom: 1, rotation: 0, easing: 'ease-in-out',
        };
        const rawZoom = patch.zoom ?? patch.scale ?? base.zoom ?? base.scale;
        const zoom = clampCameraZoom(rawZoom);
        const next: BoardCameraKeyframe = { ...base, ...patch, time, scale: zoom, zoom };
        return {
          ...prev,
          board: {
            ...prev.board,
            cameraKeyframes: [
              ...prev.board.cameraKeyframes.filter((key) => Math.abs(key.time - time) >= 0.001),
              next,
            ].sort((a, b) => a.time - b.time),
          },
        };
      }, recordHistory);
    },

    updateBoardWordState: (wordId, patch, recordHistory = true) => {
      commitProject((prev) => {
        const board = prev.board ?? createDefaultBoardSettings();
        const previous: BoardWordState = board.wordStates[wordId] ?? {
          enabled: false,
          sceneId: null,
          x: 50,
          y: 50,
          scale: 1,
          rotation: 0,
          layerMode: 'front',
          style: { ...DEFAULT_TEXT_STYLE },
        };
        const next: BoardWordState = {
          ...previous,
          ...patch,
          scale: patch.scale ?? previous.scale ?? 1,
          rotation: patch.rotation ?? previous.rotation ?? 0,
          layerMode: patch.layerMode ?? previous.layerMode ?? 'front',
          style: patch.style ? { ...previous.style, ...patch.style } : previous.style,
        };
        return {
          ...prev,
          board: {
            ...board,
            scenes: board.scenes.map((scene) => {
              const withoutWord = scene.wordIds.filter((id) => id !== wordId);
              return {
                ...scene,
                wordIds: next.sceneId === scene.id ? [...withoutWord, wordId] : withoutWord,
              };
            }),
            wordStates: { ...board.wordStates, [wordId]: next },
          },
        };
      }, recordHistory);
    },

    bakeBoard: () => {
      const current = get().project;
      const bakedBoard = createBakedBoard(current);
      commitProject((prev) => ({ ...prev, bakedBoard }), true);
      set({ toastMessage: 'Board baked successfully.' });
    },

    setBoardView: (view) => {
      commitProject((prev) => ({ ...prev, boardView: view }), false);
    },
    updateBakedScene: (id, patch) => {
      commitProject((prev) => prev.bakedBoard ? (() => {
        const scenes = prev.bakedBoard.scenes;
        const index = scenes.findIndex((scene) => scene.id === id);
        if (index < 0) return prev;
        const current = scenes[index];
        const duration = Math.max(0.1, patch.duration ?? current.duration);
        const shift = duration - current.duration;
        return {
          ...prev,
          bakedBoard: { ...prev.bakedBoard, scenes: scenes.map((scene, sceneIndex) => sceneIndex === index
            ? { ...scene, ...patch, duration }
            : sceneIndex > index ? { ...scene, start: Math.max(0, scene.start + shift) } : scene) },
        };
      })() : prev, true);
    },
    updateBakedWord: (id, patch) => {
      commitProject((prev) => prev.bakedBoard ? ({
        ...prev,
        bakedBoard: { ...prev.bakedBoard, words: prev.bakedBoard.words.map((word) => word.id === id ? { ...word, ...patch, start: Math.max(0, patch.start ?? word.start), end: Math.max((patch.start ?? word.start) + 0.05, patch.end ?? word.end) } : word) },
      }) : prev, true);
    },
    updateBakedAudio: (patch) => {
      commitProject((prev) => prev.bakedBoard ? ({
        ...prev,
        bakedBoard: { ...prev.bakedBoard, audio: { ...prev.bakedBoard.audio, ...patch, volume: Math.max(0, Math.min(2, patch.volume ?? prev.bakedBoard.audio.volume)) } },
      }) : prev, true);
    },

    // --- Board 3D Studio actions (Pure HD Photos, Camera Spots, 2D Screen Lyrics) ---
    addBoard3DPhotos: async (files, maxTextureSize = 4096) => {
      const imageFiles = files.filter((file) => isImageFile(file));
      if (!imageFiles.length) {
        set({ toastMessage: 'Choose one or more photo files.' });
        return 0;
      }
      let added = 0;
      const newPhotos: Board3DPhoto[] = [];
      const current = get().project;
      const baseBoard = current.board3d ?? createDefaultBoard3DSettings();
      const baseCount = baseBoard.photos.length;
      const totalAfter = baseCount + imageFiles.length;

      for (const file of imageFiles) {
        try {
          const imported = await normalizePhotoOriginal(file, maxTextureSize);
          await saveAssetBlob(imported.assetKey, imported.blob);
          const idx = baseCount + added;
          const slot = computePhotoSlot(idx, totalAfter, baseBoard.layoutStyle || 'path');
          const id = uid('p3d');
          const photo: Board3DPhoto = {
            id,
            name: file.name.replace(/\.[^.]+$/, '') || `Photo ${idx + 1}`,
            assetKey: imported.assetKey,
            photoUrl: imported.url,
            width: imported.width,
            height: imported.height,
            originalWidth: imported.originalWidth,
            originalHeight: imported.originalHeight,
            ...slot,
            scale: 1,
            frameStyle: 'none', // Pure HD photo: no frame, border, shadow, or tilt!
          };
          newPhotos.push(photo);
          added += 1;

          // Generate a separate small thumbnail without decoding full resolution unnecessarily
          void createPhotoThumbnail(imported.blob, imported.width, imported.height, imported.assetKey)
            .then(async (thumb) => {
              if (thumb.key !== imported.assetKey) {
                await saveAssetBlob(thumb.key, thumb.blob);
                const thumbUrl = URL.createObjectURL(thumb.blob);
                get().updateBoard3DPhoto(id, { thumbnailKey: thumb.key, thumbUrl }, false);
              }
            })
            .catch(() => {});

          if (imported.downscaled) {
            set({
              toastMessage: `Resized "${photo.name}" to ${imported.width}×${imported.height} to fit this device.`,
            });
          }
        } catch (err: any) {
          set({ toastMessage: err?.message || `Could not open ${file.name}.` });
        }
      }

      if (newPhotos.length > 0) {
        commitProject(
          (prev) => {
            const b = prev.board3d ?? createDefaultBoard3DSettings();
            return {
              ...prev,
              board3d: {
                ...b,
                photos: [...b.photos, ...newPhotos],
              },
            };
          },
          true,
          newPhotos.length === 1 ? 'Add photo' : `Add ${newPhotos.length} photos`
        );
        set({
          toastMessage: newPhotos.length === 1 ? 'Added photo in full quality' : `Added ${newPhotos.length} photos in full quality`,
        });
      }
      return added;
    },

    setBoard3DLayout: (style) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              layoutStyle: style,
              photos: applyBoard3DLayout(b.photos, style),
            },
          };
        },
        true,
        `Arrange photos (${style})`
      );
      set({ toastMessage: `Arranged as ${style}` });
    },

    spreadBoard3DDepths: () => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              photos: spreadBoard3DPhotoDepths(b.photos, 1.8),
            },
          };
        },
        true,
        'Spread closer / farther'
      );
      set({ toastMessage: 'Spread photos closer / farther' });
    },

    updateBoard3DPhoto: (photoId, patch, recordHistory = true, label = 'Move photo') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              photos: b.photos.map((p) => (p.id === photoId ? { ...p, ...patch } : p)),
            },
          };
        },
        recordHistory,
        label
      );
    },

    duplicateBoard3DPhoto: (photoId) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const source = b.photos.find((p) => p.id === photoId);
          if (!source) return prev;
          const copy: Board3DPhoto = {
            ...source,
            id: uid('p3d'),
            name: `${source.name} copy`,
            x: Number((source.x + 1.2).toFixed(2)),
            y: Number((source.y - 0.4).toFixed(2)),
            z: Number((source.z - 0.5).toFixed(2)),
          };
          return {
            ...prev,
            board3d: {
              ...b,
              photos: [...b.photos, copy],
            },
          };
        },
        true,
        'Duplicate photo'
      );
      set({ toastMessage: 'Photo duplicated' });
    },

    removeBoard3DPhoto: (photoId) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const target = b.photos.find((p) => p.id === photoId);
          const remaining = b.photos.filter((p) => p.id !== photoId);
          if (target?.photoUrl?.startsWith('blob:') && !remaining.some((p) => p.photoUrl === target.photoUrl)) {
            URL.revokeObjectURL(target.photoUrl);
          }
          if (target?.thumbUrl?.startsWith('blob:') && !remaining.some((p) => p.thumbUrl === target.thumbUrl)) {
            URL.revokeObjectURL(target.thumbUrl);
          }
          return {
            ...prev,
            board3d: {
              ...b,
              photos: remaining,
            },
          };
        },
        true,
        'Delete photo'
      );
      set({ toastMessage: 'Photo deleted' });
    },

    upsertBoard3DCameraStop: (stopInput, recordHistory = true, label = 'Save keyframe') => {
      const time = Math.max(0, Number(stopInput.time.toFixed(2)));
      const prevStops = get().project.board3d?.stops ?? [];
      const existing = prevStops.find((s) => (stopInput.id && s.id === stopInput.id) || Math.abs(s.time - time) < 0.15);
      const savedId = existing?.id || stopInput.id || uid('spot');
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const existingIdx = b.stops.findIndex((s) => s.id === savedId || Math.abs(s.time - time) < 0.15);
          let nextStops: Board3DCameraStop[];
          if (existingIdx >= 0) {
            const prevStop = b.stops[existingIdx];
            nextStops = b.stops.map((s, idx) =>
              idx === existingIdx ? { ...prevStop, ...stopInput, id: prevStop.id, time } : s
            );
          } else {
            nextStops = [...b.stops, { ...stopInput, id: savedId, time }];
          }
          nextStops.sort((a, bStop) => a.time - bStop.time);
          return {
            ...prev,
            board3d: { ...b, stops: nextStops },
          };
        },
        recordHistory,
        label
      );
      return savedId;
    },

    updateBoard3DCameraStop: (stopId, patch, recordHistory = true, label = 'Update camera spot') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const nextStops = b.stops
            .map((s) => (s.id === stopId ? { ...s, ...patch, time: Math.max(0, patch.time ?? s.time) } : s))
            .sort((a, bStop) => a.time - bStop.time);
          return {
            ...prev,
            board3d: { ...b, stops: nextStops },
          };
        },
        recordHistory,
        label
      );
    },

    duplicateBoard3DCameraStop: (stopId) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const src = b.stops.find((s) => s.id === stopId);
          if (!src) return prev;
          const dup: Board3DCameraStop = {
            ...src,
            id: uid('spot'),
            time: Number(Math.min(prev.duration, src.time + 1.2).toFixed(2)),
          };
          return {
            ...prev,
            board3d: {
              ...b,
              stops: [...b.stops, dup].sort((a, bStop) => a.time - bStop.time),
            },
          };
        },
        true,
        'Duplicate camera spot'
      );
      set({ toastMessage: 'Camera spot duplicated' });
    },

    removeBoard3DCameraStop: (stopId) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              stops: b.stops.filter((s) => s.id !== stopId),
            },
          };
        },
        true,
        'Delete camera spot'
      );
      set({ toastMessage: 'Camera spot deleted' });
    },

    replaceBoard3DCameraStops: (stops, recordHistory = true, label = 'Auto camera path') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              stops: [...stops].sort((a, bStop) => a.time - bStop.time),
            },
          };
        },
        recordHistory,
        label
      );
    },

    // --- 3D Word & Lyric actions ---
    loadBoard3DLyricsFromTracks: () => {
      let count = 0;
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const textClips = prev.tracks
            .filter((t) => t.type === 'text')
            .flatMap((t) => t.clips)
            .filter((c) => c.type === 'text');
          const built = buildLyricLinesFromTracks(textClips, b.lyricLines || [], prev.song?.timingType);
          count = built.length;
          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: built,
            },
          };
        },
        true,
        'Load lyrics'
      );
      return count;
    },

    showBoard3DLyricHere: (time) => {
      let revealed: Board2DLyricLine | null = null;
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = [...(b.lyricLines || [])].sort((a, bLine) => a.start - bLine.start);
          const hiddenLines = lines.filter((l) => l.hidden);
          if (!hiddenLines.length) return prev;

          const inside = hiddenLines.find((l) => time >= l.start - 0.15 && time <= l.end + 0.15);
          const nextAfter = hiddenLines.find((l) => l.start >= time);
          const target =
            inside ??
            nextAfter ??
            hiddenLines.reduce((best, l) =>
              Math.abs(l.start - time) < Math.abs(best.start - time) ? l : best
            );
          revealed = {
            ...target,
            hidden: false,
            words: target.words.map((w) => ({ ...w, shown: true })),
          };
          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: lines.map((l) => (l.lineId === target.lineId ? revealed! : l)),
            },
          };
        },
        true,
        'Show lyric'
      );
      return revealed;
    },

    showAllBoard3DLyrics: () => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: (b.lyricLines || []).map((l) => ({
                ...l,
                hidden: false,
                words: l.words.map((w) => ({ ...w, shown: true })),
              })),
            },
          };
        },
        true,
        'Show all words'
      );
      set({ toastMessage: 'All words shown' });
    },

    addCustomBoard3DLyricRange: (start, end, text) => {
      const clean = sanitizeLyricText(text);
      if (!clean) return null;
      const safeStart = Math.max(0, Number(start.toFixed(2)));
      const safeEnd = Math.max(safeStart + 0.35, Number(end.toFixed(2)));
      const lineId = uid('lyr');
      const words = splitLineIntoEstimatedWords(clean, safeStart, safeEnd, lineId).map((w) => ({
        ...w,
        shown: true,
      }));
      const newLine: Board2DLyricLine = {
        lineId,
        text: clean,
        words,
        start: safeStart,
        end: safeEnd,
        hidden: false,
        estimatedTiming: true,
        custom: true,
      };
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lyricLines = [...(b.lyricLines || []), newLine].sort((a, bLine) => a.start - bLine.start);
          return {
            ...prev,
            board3d: { ...b, lyricLines },
          };
        },
        true,
        'Type lyrics'
      );
      set({ toastMessage: 'Added typed lyric' });
      return lineId;
    },

    updateBoard3DLyricLine: (lineId, patch, label = 'Edit lyric') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lyricLines = (b.lyricLines || []).map((l) => {
            if (l.lineId !== lineId) return l;
            const nextText = patch.text !== undefined ? sanitizeLyricText(patch.text) : l.text;
            const nextStart = patch.start ?? l.start;
            const nextEnd = Math.max(nextStart + 0.25, patch.end ?? l.end);
            const words =
              patch.words ??
              (patch.text !== undefined || patch.start !== undefined || patch.end !== undefined
                ? splitLineIntoEstimatedWords(nextText, nextStart, nextEnd, lineId)
                : l.words);
            return { ...l, ...patch, text: nextText, start: nextStart, end: nextEnd, words };
          });
          lyricLines.sort((a, bLine) => a.start - bLine.start);
          return {
            ...prev,
            board3d: { ...b, lyricLines },
          };
        },
        true,
        label
      );
    },

    deleteBoard3DLyricLine: (lineId) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: (b.lyricLines || []).filter((l) => l.lineId !== lineId),
            },
          };
        },
        true,
        'Delete lyric'
      );
    },

    updateBoard3DLyricStyle: (patch, scope, lineId = null, recordHistory = true) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          if (scope === 'all' || !lineId) {
            return {
              ...prev,
              board3d: {
                ...b,
                lyricStyle: { ...DEFAULT_BOARD2D_LYRIC_STYLE, ...b.lyricStyle, ...patch },
                lyricLines: (b.lyricLines || []).map((l) =>
                  l.styleOverride
                    ? {
                        ...l,
                        styleOverride: Object.fromEntries(
                          Object.entries(l.styleOverride).filter(([k]) => !(k in patch))
                        ),
                      }
                    : l
                ),
              },
            };
          }
          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: (b.lyricLines || []).map((l) =>
                l.lineId === lineId ? { ...l, styleOverride: { ...(l.styleOverride || {}), ...patch } } : l
              ),
            },
          };
        },
        recordHistory,
        'Style lyrics'
      );
    },

    updateBoard3DWord: (wordId, patch, recordHistory = true, label = 'Adjust text') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          const nextLines = lines.map((line) => {
            let touched = false;
            const nextWords = line.words.map((w) => {
              if (w.id !== wordId) return w;
              touched = true;
              // Never mutate start/end timing from pose/visibility edits
              const { start: _s, end: _e, ...safePatch } = patch;
              return { ...w, ...safePatch };
            });
            if (!touched) return line;
            return {
              ...line,
              words: nextWords,
              hidden: !nextWords.some((w) => w.shown === true),
            };
          });
          return {
            ...prev,
            board3d: { ...b, lyricLines: nextLines },
          };
        },
        recordHistory,
        label
      );
    },

    toggleBoard3DWordShown: (wordId, forcedShown) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          const nextLines = lines.map((line) => {
            let touched = false;
            const nextWords = line.words.map((w) => {
              if (w.id !== wordId) return w;
              touched = true;
              const nextShown = forcedShown !== undefined ? forcedShown : !(w.shown === true);
              // Keep x, y, z, rotX, rotY, rotZ, scale, facing, styleOverride & start/end intact
              return { ...w, shown: nextShown };
            });
            if (!touched) return line;
            return {
              ...line,
              words: nextWords,
              hidden: !nextWords.some((w) => w.shown === true),
            };
          });
          return {
            ...prev,
            board3d: { ...b, lyricLines: nextLines },
          };
        },
        true,
        forcedShown === false ? 'Hide word' : 'Show word'
      );
    },

    showLineBoard3DWords: (lineId, buildPose) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          const nextLines = lines.map((line) => {
            if (line.lineId !== lineId) return line;
            const total = line.words.length;
            const nextWords = line.words.map((w, idx) => {
              if (w.shown && w.placed3d) return w;
              const posePatch = !w.placed3d && buildPose ? buildPose(idx, total) : {};
              return { ...w, ...posePatch, shown: true };
            });
            return { ...line, words: nextWords, hidden: false };
          });
          return {
            ...prev,
            board3d: { ...b, lyricLines: nextLines },
          };
        },
        true,
        'Show this line'
      );
      set({ toastMessage: 'Shown words in this line' });
    },

    showAllBoard3DWords: (buildPose) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          let globalIdx = 0;
          const totalWords = lines.reduce((sum, l) => sum + l.words.length, 0);
          const nextLines = lines.map((line) => {
            const nextWords = line.words.map((w) => {
              const curIdx = globalIdx++;
              if (w.shown && w.placed3d) return w;
              const posePatch = !w.placed3d && buildPose ? buildPose(curIdx, totalWords) : {};
              return { ...w, ...posePatch, shown: true };
            });
            return { ...line, words: nextWords, hidden: false };
          });
          return {
            ...prev,
            board3d: { ...b, lyricLines: nextLines },
          };
        },
        true,
        'Show all words'
      );
      set({ toastMessage: 'All words shown' });
    },

    hideAllBoard3DWords: () => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          const nextLines = lines.map((line) => ({
            ...line,
            hidden: true,
            words: line.words.map((w) => ({ ...w, shown: false })),
          }));
          return {
            ...prev,
            board3d: { ...b, lyricLines: nextLines },
          };
        },
        true,
        'Hide all words'
      );
      set({ toastMessage: 'All words hidden' });
    },

    updateBoard3DWordStyle: (patch, scope, wordId = null, recordHistory = true) => {
      if (patch.font) loadGoogleFont(patch.font);
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const lines = ensureLineWordIds(b.lyricLines || []);
          let targetLineId: string | null = null;
          if (wordId) {
            const owner = lines.find((l) => l.words.some((w) => w.id === wordId));
            targetLineId = owner?.lineId ?? null;
          }

          if (scope === 'shown') {
            return {
              ...prev,
              board3d: {
                ...b,
                lyricStyle: { ...DEFAULT_BOARD2D_LYRIC_STYLE, ...b.lyricStyle, ...patch },
                lyricLines: lines.map((line) => ({
                  ...line,
                  words: line.words.map((w) =>
                    w.shown
                      ? {
                          ...w,
                          facing: patch.facing ?? w.facing,
                          styleOverride: w.styleOverride
                            ? Object.fromEntries(Object.entries(w.styleOverride).filter(([k]) => !(k in patch)))
                            : undefined,
                        }
                      : w
                  ),
                })),
              },
            };
          }

          return {
            ...prev,
            board3d: {
              ...b,
              lyricLines: lines.map((line) => {
                if (scope === 'line' && targetLineId && line.lineId !== targetLineId) return line;
                return {
                  ...line,
                  words: line.words.map((w) => {
                    const match =
                      (scope === 'word' && w.id === wordId) ||
                      (scope === 'line' && targetLineId && line.lineId === targetLineId);
                    if (!match) return w;
                    return {
                      ...w,
                      facing: patch.facing ?? w.facing,
                      styleOverride: { ...(w.styleOverride || {}), ...patch },
                    };
                  }),
                };
              }),
            },
          };
        },
        recordHistory,
        'Style text'
      );
    },

    setBoard3DCameraLens: (fov) => {
      const clamped = Math.max(26, Math.min(82, Number(fov.toFixed(1))));
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: { ...b, cameraLens: clamped },
          };
        },
        false
      );
    },

    setBoard3DSoftFocus: (enabled) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: { ...b, softFocus: enabled },
          };
        },
        false
      );
    },

    setBoard3DGizmoOptions: (patch) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: { ...b, ...patch },
          };
        },
        false
      );
    },

    setBoard3DViewFlags: (patch) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: { ...b, ...patch },
          };
        },
        false
      );
    },

    dismissBoard3DHint: (key) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              hintsDismissed: { ...(b.hintsDismissed || {}), [key]: true },
            },
          };
        },
        false
      );
    },

    setBoard3DLastAutoCamera: (config) => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: { ...b, lastAutoCamera: config },
          };
        },
        false
      );
    },

    updateKineticConfig: (patch, recordHistory = true, label = 'Update 3D text settings') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const current = b.kineticConfig ?? ({} as Kinetic3DConfig);
          return {
            ...prev,
            board3d: {
              ...b,
              kineticConfig: { ...current, ...patch } as Kinetic3DConfig,
            },
          };
        },
        recordHistory,
        label
      );
    },

    resetKineticConfig: () => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              kineticConfig: undefined,
            },
          };
        },
        true,
        'Reset 3D text settings'
      );
      set({ toastMessage: 'Reset all 3D text settings' });
    },

    updateKineticWordOverride: (wordKey, patch, recordHistory = true, label = 'Edit word') => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          const existing = { ...(b.kineticWordOverrides ?? {}) };
          if (patch === null) {
            delete existing[wordKey];
          } else {
            const next = { ...(existing[wordKey] ?? {}), ...patch };
            // Clean undefined keys
            (Object.keys(next) as Array<keyof KineticWordOverride>).forEach((k) => {
              if (next[k] === undefined) delete next[k];
            });
            if (Object.keys(next).length === 0) delete existing[wordKey];
            else existing[wordKey] = next;
          }
          return {
            ...prev,
            board3d: {
              ...b,
              kineticWordOverrides: Object.keys(existing).length > 0 ? existing : undefined,
            },
          };
        },
        recordHistory,
        label
      );
    },

    resetAllKineticWordOverrides: () => {
      commitProject(
        (prev) => {
          const b = prev.board3d ?? createDefaultBoard3DSettings();
          return {
            ...prev,
            board3d: {
              ...b,
              kineticWordOverrides: undefined,
            },
          };
        },
        true,
        'Reset all word overrides'
      );
      set({ toastMessage: 'Cleared all individual word overrides' });
    },

    importPhotoFiles: async (files, dropTime) => {
      const imageFiles = files.filter((f) => isImageFile(f));
      if (!imageFiles.length) {
        set({ toastMessage: 'Photos only — videos are not supported in ValoLyrix.' });
        return;
      }

      const startAt = dropTime ?? playbackClock.getTime();
      let cursor = startAt;

      for (const file of imageFiles) {
        try {
          const normalized = await normalizePhoto(file);
          await saveAssetBlob(normalized.assetKey, normalized.blob);

          const mediaClipId = uid('photo');
          const defaultDur = Math.max(4, Math.min(8, get().project.duration / Math.max(1, imageFiles.length)));

          commitProject((prev) => {
            const mediaTrack = prev.tracks.find((t) => t.type === 'media');
            if (!mediaTrack) return prev;
            const freeStart = nearestFreeStart(mediaTrack.clips, cursor, defaultDur, null, 0);
            cursor = freeStart + defaultDur;
            const clip: Clip = {
              id: mediaClipId,
              type: 'media',
              name: file.name,
              start: freeStart,
              duration: defaultDur,
              src: normalized.url,
              assetKey: normalized.assetKey,
              visible: true,
              locked: false,
              transform: { ...DEFAULT_TRANSFORM },
              keyframes: [],
              transitionIn: { ...DEFAULT_TRANSITION },
              motionPreset: 'none',
              fitMode: 'cover',
              blur: 0,
            };
            const nextDuration = Math.max(prev.duration, clip.start + clip.duration);
            return {
              ...prev,
              duration: nextDuration,
              tracks: prev.tracks.map((t) =>
                t.id === mediaTrack.id ? { ...t, clips: [...t.clips, clip].sort((a, b) => a.start - b.start) } : t
              ),
            };
          });

          set({ selectedClipId: mediaClipId });
          void preloadProjectImages(get().project);
          // Person extraction is opt-in: do not download the segmentation model
          // or create an extra layer unless the user explicitly requests it.
        } catch (err: any) {
          set({ toastMessage: err?.message || `Failed to import ${file.name}` });
        }
      }
    },

    runPersonCutout: async (mediaClipId, photoBlob, assetKey) => {
      const cached = await loadCutoutBlob(assetKey);
      const attachCutout = (cutoutBlob: Blob, stage: CutoutJobState['stage'], message?: string) => {
        const url = URL.createObjectURL(cutoutBlob);
        commitProject((prev) => {
          const mediaClip = prev.tracks.find((t) => t.type === 'media')?.clips.find((c) => c.id === mediaClipId);
          if (!mediaClip) return prev;
          const personTrack = prev.tracks.find((t) => t.type === 'person');
          if (!personTrack) return prev;
          const existing = personTrack.clips.find((c) => c.linkedTo === mediaClipId);
          const cutoutClip: Clip = existing
            ? { ...existing, src: url, assetKey, start: mediaClip.start, duration: mediaClip.duration }
            : {
                id: uid('person'),
                type: 'person',
                name: `${mediaClip.name} (Cutout)`,
                start: mediaClip.start,
                duration: mediaClip.duration,
                src: url,
                assetKey,
                linkedTo: mediaClipId,
                visible: true,
                locked: false,
                transform: { ...mediaClip.transform },
                keyframes: [],
                transitionIn: { ...mediaClip.transitionIn },
                motionPreset: mediaClip.motionPreset,
                fitMode: mediaClip.fitMode,
              };
          return {
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.id === personTrack.id
                ? {
                    ...t,
                    clips: existing
                      ? t.clips.map((c) => (c.id === existing.id ? cutoutClip : c))
                      : [...t.clips, cutoutClip].sort((a, b) => a.start - b.start),
                  }
                : t
            ),
          };
        }, false);

        set((state) => ({
          cutoutJobs: {
            ...state.cutoutJobs,
            [mediaClipId]: { clipId: mediaClipId, stage, progress: 100, message },
          },
        }));
        void preloadProjectImages(get().project);
      };

      if (cached) {
        attachCutout(cached, 'complete');
        return;
      }

      set((state) => ({
        cutoutJobs: { ...state.cutoutJobs, [mediaClipId]: { clipId: mediaClipId, stage: 'downloading', progress: 0 } },
      }));

      const worker = getCutoutWorker();
      const handleMsg = async (event: MessageEvent) => {
        const data = event.data;
        if (!data || data.id !== mediaClipId) return;

        if (data.stage === 'downloading' || data.stage === 'processing') {
          set((state) => ({
            cutoutJobs: {
              ...state.cutoutJobs,
              [mediaClipId]: { clipId: mediaClipId, stage: data.stage, progress: data.progress ?? null },
            },
          }));
          return;
        }

        worker.removeEventListener('message', handleMsg);

        if (data.stage === 'complete' && data.person) {
          await saveCutoutBlob(assetKey, data.person);
          attachCutout(data.person, 'complete');
        } else if (data.stage === 'no-person') {
          if (data.person) {
            await saveCutoutBlob(assetKey, data.person);
            attachCutout(data.person, 'no-person', data.message);
          } else {
            set((state) => ({
              cutoutJobs: {
                ...state.cutoutJobs,
                [mediaClipId]: { clipId: mediaClipId, stage: 'no-person', progress: 100, message: data.message },
              },
            }));
          }
          set({ toastMessage: data.message || 'No person detected — you can refine manually or continue without cutout.' });
        } else if (data.stage === 'cancelled') {
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [mediaClipId]: { clipId: mediaClipId, stage: 'cancelled', progress: null } },
          }));
        } else if (data.stage === 'error') {
          set((state) => ({
            cutoutJobs: { ...state.cutoutJobs, [mediaClipId]: { clipId: mediaClipId, stage: 'error', progress: null, message: data.message } },
          }));
          set({ toastMessage: data.message || 'Cutout extraction failed.' });
        }
      };

      worker.addEventListener('message', handleMsg);
      worker.postMessage({ type: 'extract', id: mediaClipId, blob: photoBlob });
    },

    cancelCutoutJob: (mediaClipId) => {
      if (cutoutWorker) cutoutWorker.postMessage({ type: 'cancel', id: mediaClipId });
      set((state) => ({
        cutoutJobs: { ...state.cutoutJobs, [mediaClipId]: { clipId: mediaClipId, stage: 'cancelled', progress: null } },
      }));
    },

    updateCutoutFromRefine: async (mediaClipId, refinedBlob) => {
      const mediaClip = get().project.tracks.find((t) => t.type === 'media')?.clips.find((c) => c.id === mediaClipId);
      if (!mediaClip) return;
      const assetKey = mediaClip.assetKey || mediaClipId;
      await saveCutoutBlob(assetKey, refinedBlob);
      const url = URL.createObjectURL(refinedBlob);

      commitProject((prev) => {
        const personTrack = prev.tracks.find((t) => t.type === 'person');
        if (!personTrack) return prev;
        const existing = personTrack.clips.find((c) => c.linkedTo === mediaClipId);
        const cutoutClip: Clip = existing
          ? { ...existing, src: url, assetKey }
          : {
              id: uid('person'),
              type: 'person',
              name: `${mediaClip.name} (Cutout)`,
              start: mediaClip.start,
              duration: mediaClip.duration,
              src: url,
              assetKey,
              linkedTo: mediaClipId,
              visible: true,
              locked: false,
              transform: { ...mediaClip.transform },
              keyframes: [],
              transitionIn: { ...mediaClip.transitionIn },
              motionPreset: mediaClip.motionPreset,
              fitMode: mediaClip.fitMode,
            };
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === personTrack.id
              ? {
                  ...t,
                  clips: existing
                    ? t.clips.map((c) => (c.id === existing.id ? cutoutClip : c))
                    : [...t.clips, cutoutClip].sort((a, b) => a.start - b.start),
                }
              : t
          ),
        };
      });

      set((state) => ({
        refineClipId: null,
        cutoutJobs: { ...state.cutoutJobs, [mediaClipId]: { clipId: mediaClipId, stage: 'complete', progress: 100 } },
      }));
      void preloadProjectImages(get().project);
    },

    removeCutoutForPhoto: (mediaClipId) => {
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.type === 'person' ? { ...t, clips: t.clips.filter((c) => c.linkedTo !== mediaClipId) } : t
        ),
      }));
      set((state) => {
        const nextJobs = { ...state.cutoutJobs };
        delete nextJobs[mediaClipId];
        return { cutoutJobs: nextJobs };
      });
    },

    addTextClipAt: (time, text = 'New Lyric') => {
      const id = uid('text');
      commitProject((prev) => {
        const textTrack = prev.tracks.find((t) => t.type === 'text');
        if (!textTrack) return prev;
        const freeStart = nearestFreeStart(textTrack.clips, time, 2.5, null, 0);
        const clip: Clip = {
          id,
          type: 'text',
          name: text,
          text,
          lineId: uid('line'),
          start: freeStart,
          duration: 2.5,
          visible: true,
          locked: false,
          layerMode: 'behind',
          transform: { ...DEFAULT_TRANSFORM, x: 50, y: 50 },
          keyframes: [],
          transitionIn: { ...DEFAULT_TRANSITION },
          motionPreset: 'none',
          style: { ...DEFAULT_TEXT_STYLE },
        };
        return {
          ...prev,
          duration: Math.max(prev.duration, clip.start + clip.duration),
          tracks: prev.tracks.map((t) =>
            t.id === textTrack.id ? { ...t, clips: [...t.clips, clip].sort((a, b) => a.start - b.start) } : t
          ),
        };
      });
      set({ selectedClipId: id });
    },

    updateClip: (clipId, patch, recordHistory = true) => {
      commitProject((prev) => {
        const updated: Project = {
          ...prev,
          tracks: prev.tracks.map((t) => ({
            ...t,
            clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
          })),
        };
        return syncLinkedClips(updated, clipId);
      }, recordHistory);
    },

    updateClipTransform: (clipId, patch, time, recordHistory = true) => {
      const { autoKey } = get();
      commitProject((prev) => {
        const updated: Project = {
          ...prev,
          tracks: prev.tracks.map((t) => ({
            ...t,
            clips: t.clips.map((c) => {
              if (c.id !== clipId) return c;
              const nextTransform = { ...c.transform, ...patch };
              let nextKeyframes = c.keyframes;
              if (autoKey && time != null && c.keyframes.length > 0) {
                const idx = c.keyframes.findIndex((k) => Math.abs(k.time - time) < 0.04);
                if (idx >= 0) {
                  nextKeyframes = c.keyframes.map((k, i) => (i === idx ? { ...k, ...patch } : k));
                } else {
                  nextKeyframes = [
                    ...c.keyframes,
                    { id: uid('kf'), time, ...nextTransform, easing: 'ease-in-out' as const },
                  ].sort((a, b) => a.time - b.time);
                }
              }
              return { ...c, transform: nextTransform, keyframes: nextKeyframes };
            }),
          })),
        };
        return syncLinkedClips(updated, clipId);
      }, recordHistory);
    },

    updateTextStyleScoped: (clipId, patch, recordHistory = true) => {
      if (patch.font) loadGoogleFont(patch.font);
      const scope = get().editScope;
      commitProject((prev) => {
        const allText = prev.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
        const target = allText.find((c) => c.id === clipId);
        if (!target) return prev;
        return {
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.type !== 'text') return t;
            return {
              ...t,
              clips: t.clips.map((c) => {
                const matches =
                  scope === 'all' ||
                  (scope === 'line' && target.lineId && c.lineId === target.lineId) ||
                  c.id === clipId;
                if (!matches) return c;
                return { ...c, style: { ...DEFAULT_TEXT_STYLE, ...c.style, ...patch } };
              }),
            };
          }),
        };
      }, recordHistory);
    },

    setTextLayerModeScoped: (clipId, mode) => {
      const scope = get().editScope;
      commitProject((prev) => {
        const allText = prev.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
        const target = allText.find((c) => c.id === clipId);
        if (!target) return prev;
        return {
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.type !== 'text') return t;
            return {
              ...t,
              clips: t.clips.map((c) => {
                const matches =
                  scope === 'all' ||
                  (scope === 'line' && target.lineId && c.lineId === target.lineId) ||
                  c.id === clipId;
                return matches ? { ...c, layerMode: mode } : c;
              }),
            };
          }),
        };
      });
    },

    setClipMotion: (clipId, motion) => get().updateClip(clipId, { motionPreset: motion }, true),

    setClipTransition: (clipId, transition) => {
      commitProject((prev) => {
        const updated: Project = {
          ...prev,
          tracks: prev.tracks.map((t) => ({
            ...t,
            clips: t.clips.map((c) =>
              c.id === clipId ? { ...c, transitionIn: { ...c.transitionIn, ...transition } } : c
            ),
          })),
        };
        return syncLinkedClips(updated, clipId);
      });
    },

    moveClip: (clipId, start, duration, recordHistory = true) => {
      commitProject((prev) => {
        let changed = false;
        const tracks = prev.tracks.map((t) => {
          const clip = t.clips.find((c) => c.id === clipId);
          if (!clip || clip.locked || t.locked || clip.type === 'person') return t;
          const nextDur = duration != null ? Math.max(0.08, duration) : clip.duration;
          const transDur = clip.transitionIn?.type !== 'cut' ? clip.transitionIn?.duration || 0 : 0;
          // Resizing from a fixed left edge must never invoke auto-placement: doing so
          // shifts the photo when its new right edge touches another clip, which feels
          // like a broken trim handle. Keep the left edge anchored and stop at the next
          // clip on this track. Moving still uses nearest-free placement.
          const isResize = Math.abs(start - clip.start) < 0.0001 && duration != null;
          const nextOnTrack = t.clips
            .filter((c) => c.id !== clipId && c.start >= clip.start + 0.001)
            .sort((a, b) => a.start - b.start)[0];
          const maxResizeEnd = nextOnTrack ? nextOnTrack.start : Number.POSITIVE_INFINITY;
          const anchoredDuration = isResize
            ? Math.max(0.08, Math.min(nextDur, maxResizeEnd - clip.start))
            : nextDur;
          const safeStart = isResize ? clip.start : nearestFreeStart(t.clips, start, anchoredDuration, clipId, transDur);
          changed = true;
          return {
            ...t,
            clips: t.clips
              .map((c) => (c.id === clipId ? { ...c, start: safeStart, duration: anchoredDuration } : c))
              .sort((a, b) => a.start - b.start),
          };
        });
        if (!changed) return prev;
        const maxEnd = tracks
          .filter((t) => t.type !== 'camera')
          .flatMap((t) => t.clips)
          .reduce((m, c) => Math.max(m, c.start + c.duration), prev.duration);
        return syncLinkedClips({ ...prev, duration: maxEnd, tracks }, clipId);
      }, recordHistory);
    },

    splitClipAtPlayhead: (clipId, time) => {
      commitProject((prev) => {
        for (const track of prev.tracks) {
          if (track.type === 'camera' || track.locked) continue;
          const clip = track.clips.find((c) => c.id === clipId);
          if (!clip || clip.locked) continue;
          if (time <= clip.start + 0.08 || time >= clip.start + clip.duration - 0.08) return prev;

          const firstDur = time - clip.start;
          const secondDur = clip.start + clip.duration - time;
          const first: Clip = { ...clip, duration: firstDur };
          const second: Clip = { ...structuredClone(clip), id: uid(clip.type), start: time, duration: secondDur };
          const updated: Project = {
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.id === track.id
                ? {
                    ...t,
                    clips: t.clips.flatMap((c) => (c.id === clipId ? [first, second] : [c])).sort((a, b) => a.start - b.start),
                  }
                : t
            ),
          };
          return syncLinkedClips(updated, clipId);
        }
        return prev;
      });
    },

    deleteClip: (clipId, ripple = false) => {
      commitProject((prev) => {
        let removedTrackId: string | null = null;
        let removedStart = 0;
        let removedDur = 0;

        for (const track of prev.tracks) {
          const found = track.clips.find((c) => c.id === clipId);
          if (found) {
            if (found.type === 'camera') return prev;
            removedTrackId = track.id;
            removedStart = found.start;
            removedDur = found.duration;
            break;
          }
        }
        if (!removedTrackId) return prev;

        const tracks = prev.tracks.map((t) => {
          let clips = t.clips.filter((c) => c.id !== clipId && c.linkedTo !== clipId);
          if (ripple && t.id === removedTrackId) {
            clips = clips.map((c) =>
              c.start >= removedStart + removedDur - 0.01 ? { ...c, start: Math.max(0, c.start - removedDur) } : c
            );
          }
          return { ...t, clips };
        });

        return { ...prev, tracks };
      });
      if (get().selectedClipId === clipId) set({ selectedClipId: null, selectedKeyframeId: null });
    },

    copySelectedClip: () => {
      const { project, selectedClipId } = get();
      if (!selectedClipId) return;
      const clip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId);
      if (clip && clip.type !== 'camera') {
        set({ clipboardClip: structuredClone(clip), toastMessage: `Copied "${clip.name}"` });
      }
    },

    pasteClipAt: (time) => {
      const { clipboardClip } = get();
      if (!clipboardClip) return;
      const newId = uid(clipboardClip.type);
      commitProject((prev) => {
        const track = prev.tracks.find((t) => t.type === clipboardClip.type);
        if (!track) return prev;
        const freeStart = nearestFreeStart(track.clips, time, clipboardClip.duration, null, 0);
        const pasted: Clip = { ...structuredClone(clipboardClip), id: newId, start: freeStart };
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === track.id ? { ...t, clips: [...t.clips, pasted].sort((a, b) => a.start - b.start) } : t
          ),
        };
      });
      set({ selectedClipId: newId });
    },

    duplicateClip: (clipId) => {
      const clip = get().project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
      if (!clip || clip.type === 'camera') return;
      const newId = uid(clip.type);
      commitProject((prev) => {
        const track = prev.tracks.find((t) => t.clips.some((c) => c.id === clipId));
        if (!track) return prev;
        const freeStart = nearestFreeStart(track.clips, clip.start + clip.duration, clip.duration, null, 0);
        const dup: Clip = { ...structuredClone(clip), id: newId, start: freeStart };
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === track.id ? { ...t, clips: [...t.clips, dup].sort((a, b) => a.start - b.start) } : t
          ),
        };
      });
      set({ selectedClipId: newId });
    },

    toggleTrackVisible: (trackId) =>
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, visible: !t.visible } : t)),
      })),

    toggleTrackLocked: (trackId) =>
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, locked: !t.locked } : t)),
      })),

    toggleClipVisible: (clipId) =>
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => (c.id === clipId ? { ...c, visible: !c.visible } : c)),
        })),
      })),

    toggleClipLocked: (clipId) =>
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => (c.id === clipId ? { ...c, locked: !c.locked } : c)),
        })),
      })),

    addOrUpdateClipKeyframe: (clipId, time, patch) => {
      const kfId = uid('kf');
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => {
            if (c.id !== clipId) return c;
            const existingIdx = c.keyframes.findIndex((k) => Math.abs(k.time - time) < 0.04);
            if (existingIdx >= 0) {
              const updated = c.keyframes.map((k, i) => (i === existingIdx ? { ...k, ...patch } : k));
              return { ...c, keyframes: updated };
            }
            const baseVals = c.type === 'camera' ? getCameraAt(prev, time) : { ...c.transform };
            const nextKf: Keyframe = { id: kfId, time: Math.max(0, time), ...baseVals, easing: 'ease-in-out', ...patch };
            return { ...c, keyframes: [...c.keyframes, nextKf].sort((a, b) => a.time - b.time) };
          }),
        })),
      }));
    },

    deleteClipKeyframe: (clipId, kfId) => {
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) =>
            c.id === clipId ? { ...c, keyframes: c.keyframes.filter((k) => k.id !== kfId) } : c
          ),
        })),
      }));
      if (get().selectedKeyframeId === kfId) set({ selectedKeyframeId: null });
    },

    updateClipKeyframe: (clipId, kfId, patch, recordHistory = true) => {
      commitProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => ({
            ...t,
            clips: t.clips.map((c) =>
              c.id === clipId
                ? { ...c, keyframes: c.keyframes.map((k) => (k.id === kfId ? { ...k, ...patch } : k)).sort((a, b) => a.time - b.time) }
                : c
            ),
          })),
        }),
        recordHistory
      );
    },

    setCameraAtTime: (time, patch, forceKeyframe = false, recordHistory = true) => {
      const { autoKey } = get();
      commitProject((prev) => {
        const camTrack = prev.tracks.find((t) => t.type === 'camera');
        const camClip = camTrack?.clips[0];
        if (!camClip) return prev;
        const current = getCameraAt(prev, time);
        const merged = { ...current, ...patch };
        if (!autoKey && !forceKeyframe && camClip.keyframes.length === 0) return prev;
        const existingIdx = camClip.keyframes.findIndex((k) => Math.abs(k.time - time) < 0.04);
        let nextKeyframes: Keyframe[];
        if (existingIdx >= 0) {
          nextKeyframes = camClip.keyframes.map((k, i) => (i === existingIdx ? { ...k, ...merged } : k));
        } else {
          nextKeyframes = [
            ...camClip.keyframes,
            { id: uid('camkf'), time: Math.max(0, time), ...merged, easing: 'cubic-in-out' as const },
          ].sort((a, b) => a.time - b.time);
        }
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.type === 'camera' ? { ...t, clips: [{ ...camClip, keyframes: nextKeyframes }] } : t
          ),
        };
      }, recordHistory);
    },

    resetCamera: () => {
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.type === 'camera' ? { ...t, clips: t.clips.map((c) => ({ ...c, keyframes: [] })) } : t
        ),
      }));
    },

    updateVzoomSettings: (patch) => {
      commitProject((prev) => ({ ...prev, vzoom: { ...prev.vzoom, ...patch } }), false);
    },

    setVzoomPreset: (preset) => {
      const current = get().project;
      const nextSettings = applyVzoomPresetToSettings(current.vzoom, preset);
      commitProject((prev) => ({
        ...prev,
        vzoom: nextSettings,
        tracks: preset === 'off'
          ? prev.tracks.map((t) =>
              t.type === 'camera'
                ? { ...t, clips: t.clips.map((c) => ({ ...c, keyframes: [] })) }
                : t
            )
          : prev.tracks,
      }), true);
      if (preset === 'off') {
        set({ toastMessage: 'Auto zoom turned off' });
        return;
      }
      if (getLyricClips(get().project).length > 0) {
        get().applyVzoom('all');
      } else {
        set({ toastMessage: `Auto zoom preset: ${preset}` });
      }
    },

    applyVzoom: (scope) => {
      const { project, selectedClipId } = get();
      const allLyrics = getLyricClips(project);
      let targets = allLyrics;
      if (scope === 'selected' && selectedClipId) {
        const selected = allLyrics.find((c) => c.id === selectedClipId);
        if (selected?.lineId) targets = allLyrics.filter((c) => c.lineId === selected.lineId);
      }
      if (!targets.length) {
        set({ toastMessage: 'No lyric clips available for Vzoom.' });
        return;
      }
      const generated = generateVzoomKeyframes(targets, project.vzoom);
      commitProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.type === 'camera'
            ? {
                ...t,
                clips: t.clips.map((c) => ({
                  ...c,
                  // Replace only the generated Vzoom time range. Keep manual camera
                  // keyframes before and after it for both scopes.
                  keyframes: [
                    ...c.keyframes.filter(
                      (k) => k.time < generated[0].time - 0.02 || k.time > generated[generated.length - 1].time + 0.02
                    ),
                    ...generated,
                  ].sort((a, b) => a.time - b.time),
                })),
              }
            : t
        ),
      }));
      set({
        selectedClipId: 'camera-global',
        toastMessage: `Generated ${generated.length} editable camera keyframes (${scope === 'all' ? 'all lyrics' : 'selected line'}).`,
      });
    },

    applyLayoutPreset: (preset) => {
      commitProject((prev) => {
        const lyrics = getLyricClips(prev);
        if (!lyrics.length) return prev;
        const lineIds = [...new Set(lyrics.map((c) => c.lineId || c.id))];
        const posMap = new Map<string, { x: number; y: number }>();

        lineIds.forEach((lineId, idx) => {
          if (preset === 'stacked') {
            posMap.set(lineId, { x: 50, y: 38 + (idx % 4) * 10 });
          } else if (preset === 'staggered') {
            const side = idx % 2 === 0 ? 34 : 66;
            posMap.set(lineId, { x: side, y: 34 + (idx % 3) * 16 });
          } else {
            const angle = idx * 2.39996;
            const radius = 18 + (idx % 3) * 8;
            posMap.set(lineId, {
              x: Math.round(50 + Math.cos(angle) * radius),
              y: Math.round(50 + Math.sin(angle) * radius),
            });
          }
        });

        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.type !== 'text'
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) => {
                    const pos = posMap.get(c.lineId || c.id);
                    if (!pos) return c;
                    return { ...c, transform: { ...c.transform, x: pos.x, y: pos.y } };
                  }),
                }
          ),
        };
      });
      set({ toastMessage: `Applied "${preset}" world-space layout.` });
    },

    saveCurrentStyleAsPreset: async (name, style) => {
      const preset: SavedStylePreset = { id: uid('preset'), name: name.trim() || 'Custom Look', style: { ...style } };
      await saveStylePreset(preset);
      set((state) => ({ savedPresets: [...state.savedPresets, preset], toastMessage: `Saved look "${preset.name}"` }));
    },

    removeStylePreset: async (id) => {
      await deleteStylePreset(id);
      set((state) => ({ savedPresets: state.savedPresets.filter((p) => p.id !== id) }));
    },
  };
});
