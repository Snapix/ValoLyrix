import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

const DB_NAME = 'valolyrix-projects';
const STORE_NAME = 'documents';
const STORAGE_KEY = 'valolyrix-timeline-v1';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const indexedDbStorage = {
  async getItem(name) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve, reject) => {
        const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(name);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } catch (error) {
      console.warn('ValoLyrix IndexedDB read failed:', error);
      return null;
    }
  },
  async setItem(name, value) {
    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(value, name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (error) {
      console.warn('ValoLyrix IndexedDB save failed:', error);
    }
  },
  async removeItem(name) {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).delete(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  },
};

const makeId = () => globalThis.crypto?.randomUUID?.() ?? `clip-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const makeClip = (label, start, duration, color) => ({
  id: makeId(),
  start,
  duration,
  props: { label, color },
  keyframes: [],
});

const initialProject = {
  aspect: '9:16',
  fps: 30,
  tracks: [
    { id: 'track-media', type: 'media', name: 'Media', clips: [makeClip('Background image', 1, 8, 'violet'), makeClip('B-roll', 11, 5, 'blue')] },
    { id: 'track-lyrics', type: 'lyrics', name: 'Lyrics', clips: [makeClip('First lyric', 2, 2.2, 'purple'), makeClip('Second lyric', 4.6, 2.4, 'purple'), makeClip('Third lyric', 7.4, 2, 'purple')] },
    { id: 'track-audio', type: 'audio', name: 'Audio', clips: [makeClip('Music track', 0, 18, 'green')] },
  ],
};

const clone = (value) => structuredClone(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const HISTORY_LIMIT = 80;

export const useProjectStore = create(
  persist(
    (set, get) => ({
      project: initialProject,
      playhead: 0,
      zoom: 1,
      playing: false,
      selectedClipId: null,
      past: [],
      future: [],
      transactionBase: null,

      setPlayhead: (playhead) => set({ playhead: Math.max(0, playhead) }),
      updateProjectSettings: (patch) => get().transact((project) => { Object.assign(project, patch); }),
      syncEditorLayers: (assets, lyrics) => set((state) => {
        const media = assets.map((asset) => ({ id: asset.id, start: Number(asset.start || 0), duration: Math.max(0.05, Number(asset.end ?? 30) - Number(asset.start || 0)), props: { ...asset, label: asset.name, src: asset.url, mediaType: asset.type, x: Number(asset.x ?? 50), y: Number(asset.y ?? 50), scale: Number(asset.scale ?? 100), rotation: Number(asset.rotation ?? 0) }, keyframes: [] }));
        const laneEnds = [];
        const lanes = [];
        const orderedWords = [...lyrics].sort((a, b) => Number(a.start || 0) - Number(b.start || 0));
        for (const word of orderedWords) {
          const start = Number(word.start || 0);
          const end = Math.max(start + 0.05, Number(word.end || start + 0.25));
          let lane = laneEnds.findIndex((lastEnd) => lastEnd <= start + 0.001);
          if (lane < 0) { lane = laneEnds.length; laneEnds.push(0); lanes.push([]); }
          laneEnds[lane] = Math.max(laneEnds[lane], end);
          lanes[lane].push({ id: word.id, start, duration: end - start, props: { ...word, label: word.text, mediaType: 'text', x: Number(word.x ?? 50), y: Number(word.y ?? 53), scale: Number(word.scale ?? 100), rotation: Number(word.rotation ?? 0) }, keyframes: [] });
        }
        const lyricTracks = lanes.map((clips, index) => ({ id: `track-lyrics-${index + 1}`, type: 'lyrics', name: lanes.length > 1 ? `Lyrics ${index + 1}` : 'Lyrics', clips }));
        const audioTrack = state.project.tracks.find((track) => track.type === 'audio') || { id: 'track-audio', type: 'audio', name: 'Audio', clips: [] };
        return { project: { ...state.project, tracks: [{ id: 'track-media', type: 'media', name: 'Media', clips: media }, ...lyricTracks, audioTrack] } };
      }),
      updateClipPropsLive: (clipId, patch) => set((state) => ({ project: { ...state.project, tracks: state.project.tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => clip.id === clipId ? { ...clip, props: { ...clip.props, ...patch } } : clip) })) } })),
      patchLyricStyles: (clipIds, patch) => get().transact((project) => {
        const targets = new Set(clipIds);
        for (const track of project.tracks) {
          if (track.type !== 'lyrics') continue;
          for (const clip of track.clips) if (targets.has(clip.id)) clip.props = { ...clip.props, ...patch };
        }
      }),
      updateClipProps: (clipId, patch) => get().transact((project) => {
        for (const track of project.tracks) {
          const clip = track.clips.find((item) => item.id === clipId);
          if (clip) clip.props = { ...clip.props, ...patch };
        }
      }),
      setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(5, zoom)) }),
      setPlaying: (playing) => set({ playing }),
      selectClip: (selectedClipId) => set({ selectedClipId }),

      transact: (recipe) => {
        const current = get().project;
        const next = clone(current);
        recipe(next);
        if (same(current, next)) return;
        set((state) => ({
          project: next,
          past: [...state.past, clone(current)].slice(-HISTORY_LIMIT),
          future: [],
        }));
      },

      beginTransaction: () => set({ transactionBase: clone(get().project) }),
      updateClipLive: (clipId, patch) => set((state) => ({
        project: {
          ...state.project,
          tracks: state.project.tracks.map((track) => ({
            ...track,
            clips: track.clips.map((clip) => clip.id === clipId ? { ...clip, ...patch } : clip),
          })),
        },
      })),
      commitTransaction: () => {
        const base = get().transactionBase;
        const current = get().project;
        if (base && !same(base, current)) {
          set((state) => ({ past: [...state.past, base].slice(-HISTORY_LIMIT), future: [], transactionBase: null }));
        } else set({ transactionBase: null });
      },
      cancelTransaction: () => {
        const base = get().transactionBase;
        if (base) set({ project: base, transactionBase: null });
      },

      addClip: (trackId, start = get().playhead) => {
        const id = makeId();
        get().transact((project) => {
          const track = project.tracks.find((item) => item.id === trackId);
          if (!track) return;
          track.clips.push(makeClip('New clip', Math.max(0, start), 2, 'violet'));
        });
        const track = get().project.tracks.find((item) => item.id === trackId);
        const created = track?.clips.at(-1);
        if (created) set({ selectedClipId: created.id });
        return id;
      },
      updateClip: (clipId, patch) => get().transact((project) => {
        for (const track of project.tracks) {
          const clip = track.clips.find((item) => item.id === clipId);
          if (clip) Object.assign(clip, patch);
        }
      }),
      deleteClip: (clipId) => {
        get().transact((project) => {
          for (const track of project.tracks) track.clips = track.clips.filter((clip) => clip.id !== clipId);
        });
        if (get().selectedClipId === clipId) set({ selectedClipId: null });
      },
      splitClip: (clipId, at) => {
        let newId = null;
        get().transact((project) => {
          for (const track of project.tracks) {
            const index = track.clips.findIndex((clip) => clip.id === clipId);
            if (index < 0) continue;
            const clip = track.clips[index];
            const offset = at - clip.start;
            if (offset <= 0.05 || offset >= clip.duration - 0.05) return;
            const right = { ...clone(clip), id: makeId(), start: at, duration: clip.duration - offset };
            clip.duration = offset;
            track.clips.splice(index + 1, 0, right);
            newId = right.id;
            break;
          }
        });
        if (newId) set({ selectedClipId: newId });
      },
      undo: () => set((state) => {
        if (!state.past.length) return {};
        const previous = state.past[state.past.length - 1];
        return { project: previous, past: state.past.slice(0, -1), future: [clone(state.project), ...state.future].slice(0, HISTORY_LIMIT), transactionBase: null };
      }),
      redo: () => set((state) => {
        if (!state.future.length) return {};
        const next = state.future[0];
        return { project: next, past: [...state.past, clone(state.project)].slice(-HISTORY_LIMIT), future: state.future.slice(1), transactionBase: null };
      }),
      resetProject: () => set({ project: clone(initialProject), past: [], future: [], selectedClipId: null, playhead: 0 }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => indexedDbStorage),
      partialize: (state) => ({ project: state.project, playhead: state.playhead, zoom: state.zoom, past: state.past, future: state.future }),
      version: 1,
    },
  ),
);
