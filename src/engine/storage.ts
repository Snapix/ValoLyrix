import { openDB, type IDBPDatabase } from 'idb';
import {
  createDefaultBoard3DSettings,
  createDefaultBoardSettings,
  type Board3DPhoto,
  type Board3DSettings,
  type Project,
  type SavedStylePreset,
} from '../types/project';
import { sanitizeLyricText } from './lyricText';
import { clampCameraZoom } from './boardCamera';
import { computePhotoSlot } from './boardCamera3d';

const DB_NAME = 'valolyrix_db';
const DB_VERSION = 2;

interface ValoLyrixDB {
  projects: { key: string; value: Project };
  assets: { key: string; value: { key: string; blob: Blob; updatedAt: number } };
  cutouts: { key: string; value: { photoKey: string; blob: Blob; updatedAt: number } };
  presets: { key: string; value: SavedStylePreset };
}

let dbPromise: Promise<IDBPDatabase<ValoLyrixDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ValoLyrixDB>> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<ValoLyrixDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        // Preserve the existing object stores and all records. Only create stores
        // when opening a brand-new database.
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('cutouts')) db.createObjectStore('cutouts', { keyPath: 'photoKey' });
        if (!db.objectStoreNames.contains('presets')) db.createObjectStore('presets', { keyPath: 'id' });

        // v1 -> v2: cursor-update each project in-place. No stores are cleared,
        // no records are deleted, and every legacy property is spread through.
        if (oldVersion < 2 && oldVersion > 0) {
          const migrateProjects = async () => {
            const store = transaction.objectStore('projects');
            let cursor = await store.openCursor();
            while (cursor) {
              const record = cursor.value as Record<string, unknown>;
              const vzoom = record.vzoom;
              await cursor.update({
                ...record,
                mode: 'classic',
                board: record.board && typeof record.board === 'object'
                  ? record.board
                  : createDefaultBoardSettings(),
                classicSettings: record.classicSettings && typeof record.classicSettings === 'object'
                  ? record.classicSettings
                  : {
                      vzoom,
                      motionBlur: record.motionBlur,
                      sceneEffect: record.sceneEffect,
                      sceneEffectIntensity: record.sceneEffectIntensity,
                    },
              });
              cursor = await cursor.continue();
            }
          };
          void migrateProjects();
        }
      },
    });
  }
  return dbPromise;
}

function normalizeProjectRecord(record: Project): Project {
  const value = record as Project & { mode?: unknown; board?: any };
  const boardRaw = value.board && typeof value.board === 'object'
    ? { ...createDefaultBoardSettings(), ...value.board, wordStates: value.board.wordStates ?? {} }
    : createDefaultBoardSettings();

  const normalizedBoard = {
    ...boardRaw,
    scenes: (boardRaw.scenes ?? []).map((scene: any) => ({
      ...scene,
      photoUrl: typeof scene.photoUrl === 'string' && !scene.photoUrl.startsWith('blob:') ? scene.photoUrl : '',
      thumbUrl: undefined,
      cutoutUrl: typeof scene.cutoutUrl === 'string' && !scene.cutoutUrl.startsWith('blob:') ? scene.cutoutUrl : undefined,
    })),
    cameraKeyframes: (boardRaw.cameraKeyframes ?? []).map((key: any) => {
      const zoom = clampCameraZoom(Number.isFinite(key.zoom) ? key.zoom : key.scale);
      return { ...key, scale: zoom, zoom };
    }),
  };

  const normalizedTracks = (value.tracks ?? []).map((track) => ({
    ...track,
    clips: (track.clips ?? []).map((clip) => {
      if (clip.type === 'text') {
        const clean = sanitizeLyricText(clip.text ?? clip.name);
        return { ...clip, text: clean, name: clean || clip.name };
      }
      return clip;
    }),
  }));

  const normalizedSong = value.song
    ? {
        ...value.song,
        audioAssetKey: value.song.audioAssetKey || (value.song.audioFileName || value.song.audioSrc ? `audio-${value.id}` : undefined),
      }
    : null;

  const board3dRaw = value.board3d && typeof value.board3d === 'object' ? value.board3d : null;
  let normalizedBoard3d: Board3DSettings;
  if (board3dRaw) {
    normalizedBoard3d = {
      ...createDefaultBoard3DSettings(),
      ...board3dRaw,
      version: 3,
      photos: (board3dRaw.photos ?? []).map((p: Board3DPhoto) => ({
        ...p,
        photoUrl: typeof p.photoUrl === 'string' && !p.photoUrl.startsWith('blob:') ? p.photoUrl : undefined,
        thumbUrl: undefined,
        z: Number.isFinite(p.z) ? p.z : 0,
        rotX: Number.isFinite(p.rotX) ? p.rotX : 0,
        rotY: Number.isFinite(p.rotY) ? p.rotY : 0,
        rotZ: Number.isFinite(p.rotZ) ? p.rotZ : 0,
        scale: Number.isFinite(p.scale) ? p.scale : 1,
        frameStyle: p.frameStyle || 'none',
        startTime: Number.isFinite(p.startTime) ? p.startTime : undefined,
        duration: Number.isFinite(p.duration) ? p.duration : undefined,
        opacity: Number.isFinite(p.opacity) ? p.opacity : undefined,
        blur: Number.isFinite(p.blur) ? p.blur : undefined,
        fitMode: p.fitMode === 'contain' || p.fitMode === 'cover' ? p.fitMode : undefined,
      })),
      stops: (board3dRaw.stops ?? []).map((s) => ({
        ...s,
        x: Number.isFinite(s.x) ? s.x : 0,
        y: Number.isFinite(s.y) ? s.y : 0,
        z: Number.isFinite(s.z) ? s.z : 6.8,
        roll: Number.isFinite(s.roll) ? s.roll : 0,
        tilt: Number.isFinite(s.tilt) ? s.tilt : 0,
        yaw: Number.isFinite(s.yaw) ? s.yaw : 0,
      })),
      lyrics: board3dRaw.lyrics && typeof board3dRaw.lyrics === 'object' ? board3dRaw.lyrics : {},
      lyricLines: Array.isArray(board3dRaw.lyricLines) ? board3dRaw.lyricLines : [],
      lyricStyle: {
        ...createDefaultBoard3DSettings().lyricStyle,
        ...(board3dRaw.lyricStyle && typeof board3dRaw.lyricStyle === 'object' ? board3dRaw.lyricStyle : {}),
      },
      showSafeGuides: Boolean(board3dRaw.showSafeGuides),
      showGrid: board3dRaw.showGrid !== undefined ? Boolean(board3dRaw.showGrid) : true,
      tourCompleted: Boolean(board3dRaw.tourCompleted),
      hintsDismissed:
        board3dRaw.hintsDismissed && typeof board3dRaw.hintsDismissed === 'object' ? board3dRaw.hintsDismissed : {},
      kineticConfig:
        board3dRaw.kineticConfig && typeof board3dRaw.kineticConfig === 'object' ? board3dRaw.kineticConfig : undefined,
      kineticWordOverrides:
        board3dRaw.kineticWordOverrides && typeof board3dRaw.kineticWordOverrides === 'object'
          ? board3dRaw.kineticWordOverrides
          : undefined,
    };
  } else {
    // One-time safe migration for legacy 2D board projects
    const migratedPhotos: Board3DPhoto[] = (normalizedBoard.scenes ?? [])
      .filter((s: any) => Boolean(s.assetKey))
      .map((s: any, idx: number, arr: any[]) => {
        const slot = computePhotoSlot(idx, arr.length, 'path');
        return {
          id: s.id,
          name: s.name || `Photo ${idx + 1}`,
          assetKey: s.assetKey,
          thumbnailKey: s.thumbnailKey,
          width: Number.isFinite(s.width) && s.width > 0 ? s.width : 1080,
          height: Number.isFinite(s.height) && s.height > 0 ? s.height : 1350,
          ...slot,
          scale: 1,
          frameStyle: 'none' as const,
        };
      });
    normalizedBoard3d = {
      ...createDefaultBoard3DSettings(),
      photos: migratedPhotos,
    };
  }

  return {
    ...value,
    mode: value.mode === 'board' ? 'board' : 'classic',
    song: normalizedSong,
    tracks: normalizedTracks,
    board: normalizedBoard,
    board3d: normalizedBoard3d,
    bakedBoard: value.bakedBoard ? { ...value.bakedBoard, audio: value.bakedBoard.audio ?? { volume: 1, offset: 0 } } : null,
    // Keep the Classic-only settings snapshot in sync with the existing
    // Classic fields. Board settings remain isolated in the board block.
    classicSettings: {
      vzoom: value.vzoom,
      motionBlur: value.motionBlur,
      sceneEffect: value.sceneEffect,
      sceneEffectIntensity: value.sceneEffectIntensity,
    },
  };
}

function stripEphemeralUrls(project: Project): Project {
  const normalized = normalizeProjectRecord(project);
  return {
    ...normalized,
    song: normalized.song
      ? {
          ...normalized.song,
          audioSrc: normalized.song.audioSrc?.startsWith('blob:') ? undefined : normalized.song.audioSrc,
        }
      : null,
    tracks: normalized.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => ({
        ...clip,
        src: clip.src?.startsWith('blob:') ? undefined : clip.src,
      })),
    })),
    board: {
      ...normalized.board,
      scenes: normalized.board.scenes.map((scene) => ({
        ...scene,
        photoUrl: '',
        thumbUrl: undefined,
        cutoutUrl: undefined,
      })),
    },
    board3d: normalized.board3d
      ? {
          ...normalized.board3d,
          photos: normalized.board3d.photos.map((p) => ({
            ...p,
            photoUrl: undefined,
            thumbUrl: undefined,
          })),
        }
      : undefined,
  };
}

export async function saveProjectToDb(project: Project): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('projects', { ...stripEphemeralUrls(project), updatedAt: Date.now() });
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('projects', id);
}

export async function loadProjectsFromDb(): Promise<Project[]> {
  const db = await getDb();
  if (!db) return [];
  const all = (await db.getAll('projects')).map(normalizeProjectRecord);
  return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function loadProjectById(id: string): Promise<Project | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('projects', id);
  return record ? normalizeProjectRecord(record) : null;
}

export async function loadLatestProjectFromDb(): Promise<Project | null> {
  const db = await getDb();
  if (!db) return null;
  const all = (await db.getAll('projects')).map(normalizeProjectRecord);
  if (!all.length) return null;
  all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return all[0] ?? null;
}

export async function saveAssetBlob(key: string, blob: Blob): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('assets', { key, blob, updatedAt: Date.now() });
}

export async function loadAssetBlob(key: string): Promise<Blob | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('assets', key);
  return record?.blob ?? null;
}

export async function saveCutoutBlob(photoKey: string, blob: Blob): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('cutouts', { photoKey, blob, updatedAt: Date.now() });
}

export async function loadCutoutBlob(photoKey: string): Promise<Blob | null> {
  const db = await getDb();
  if (!db) return null;
  const record = await db.get('cutouts', photoKey);
  return record?.blob ?? null;
}

export async function saveStylePreset(preset: SavedStylePreset): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('presets', preset);
}

export async function loadStylePresets(): Promise<SavedStylePreset[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAll('presets');
}

export async function deleteStylePreset(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('presets', id);
}
