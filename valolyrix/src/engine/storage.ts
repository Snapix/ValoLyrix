import { openDB, type IDBPDatabase } from 'idb';
import type { Project, SavedStylePreset } from '../types/project';

const DB_NAME = 'valolyrix_db';
const DB_VERSION = 1;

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
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('cutouts')) db.createObjectStore('cutouts', { keyPath: 'photoKey' });
        if (!db.objectStoreNames.contains('presets')) db.createObjectStore('presets', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function saveProjectToDb(project: Project): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('projects', { ...project, updatedAt: Date.now() });
}

export async function loadProjectsFromDb(): Promise<Project[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('projects');
  return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function loadProjectById(id: string): Promise<Project | null> {
  const db = await getDb();
  if (!db) return null;
  return (await db.get('projects', id)) ?? null;
}

export async function loadLatestProjectFromDb(): Promise<Project | null> {
  const db = await getDb();
  if (!db) return null;
  const all = await db.getAll('projects');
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
