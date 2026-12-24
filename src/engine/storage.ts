import { openDB, type IDBPDatabase } from 'idb';
import { createDefaultBoardSettings, type Project, type SavedStylePreset } from '../types/project';
import { sanitizeLyricText } from './lyricText';
import { clampCameraZoom } from './boardCamera';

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

  return {
    ...value,
    mode: value.mode === 'board' ? 'board' : 'classic',
    song: normalizedSong,
    tracks: normalizedTracks,
    board: normalizedBoard,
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
