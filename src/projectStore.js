import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

const DB_NAME = 'valolyrix-projects';
const STORE_NAME = 'documents';
const STORAGE_KEY = 'valolyrix-timeline-v1';
let persistTimer = null;
let persistWaiters = [];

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
  setItem(name, value) {
    return new Promise((resolve) => {
      persistWaiters.push(resolve);
      clearTimeout(persistTimer);
      persistTimer = setTimeout(async () => {
        try {
          const db = await openDatabase();
          await new Promise((done, reject) => {
            const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(value, name);
            request.onsuccess = () => done();
            request.onerror = () => reject(request.error);
          });
        } catch (error) {
          console.warn('ValoLyrix IndexedDB save failed:', error);
        } finally {
          const waiters = persistWaiters;
          persistWaiters = [];
          waiters.forEach((done) => done());
        }
      }, 350);
    });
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
    { id: 'track-camera', type: 'camera', name: 'Camera', clips: [] },
    { id: 'track-person', type: 'person', name: 'Person', clips: [] },
    { id: 'track-text-1', type: 'text', name: 'Text', clips: [] },
    { id: 'track-media', type: 'media', name: 'Media', clips: [] },
    { id: 'track-audio', type: 'audio', name: 'Audio', clips: [] },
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
      syncEditorLayers: (assets, lyrics, song) => set((state) => {
        const makeMediaClip = (asset) => {
          const linked = asset.parentId ? assets.find((item) => item.id === asset.parentId) : null;
          const source = linked || asset;
          const start = Number(source.start || 0);
          return {
            id: asset.id, start, duration: Math.max(0.05, Number(source.end ?? 30) - start),
            src: asset.url, transform: { x: Number(source.x ?? 50), y: Number(source.y ?? 50), scale: Number(source.scale ?? 100), rotation: Number(source.rotation ?? 0), opacity: Number(source.opacity ?? 1) },
            keyframes: source.keyframes || [], transitionIn: source.transitionIn || { type: 'cut', duration: 0, easing: 'linear' },
            motionPreset: source.motionPreset || 'none', layerMode: source.layerMode || 'cover',
            linkedTo: asset.parentId || null, props: { ...asset, x: source.x, y: source.y, scale: source.scale, rotation: source.rotation, opacity: source.opacity, label: asset.name, src: asset.url, mediaType: asset.type === 'subject' ? 'subject' : 'image' },
          };
        };
        const media = assets.filter((asset) => asset.type === 'image').map(makeMediaClip);
        const people = assets.filter((asset) => asset.type === 'subject').map(makeMediaClip);
        const laneEnds = [], lanes = [];
        for (const word of [...lyrics].sort((a, b) => Number(a.start || 0) - Number(b.start || 0))) {
          const start = Number(word.start || 0), end = Math.max(start + 0.05, Number(word.end || start + 0.25));
          let lane = laneEnds.findIndex((lastEnd) => lastEnd <= start + 0.001);
          if (lane < 0) { lane = laneEnds.length; laneEnds.push(0); lanes.push([]); }
          laneEnds[lane] = Math.max(laneEnds[lane], end);
          lanes[lane].push({ id: word.id, start, duration: end - start, src: null, transform: { x: Number(word.x ?? 50), y: Number(word.y ?? 53), scale: Number(word.scale ?? 100), rotation: Number(word.rotation ?? 0), opacity: Number(word.opacity ?? 1) }, keyframes: word.keyframes || [], transitionIn: word.transitionIn || { type: 'cut', duration: 0 }, motionPreset: word.motionPreset || 'none', layerMode: 'text', props: { ...word, label: word.text, mediaType: 'text' } });
        }
        const textTracks = lanes.length ? lanes.map((clips, index) => ({ id: `track-text-${index + 1}`, type: 'text', name: lanes.length > 1 ? `Text ${index + 1}` : 'Text', clips })) : [{ id: 'track-text-1', type: 'text', name: 'Text', clips: [] }];
        const audioTracks = song?.url ? [{ id: 'track-audio', type: 'audio', name: 'Audio', clips: [{ id: song.id || 'audio-main', start: 0, duration: Number(song.duration || 35), src: song.url, props: { label: song.title || song.name || 'Song', mediaType: 'audio', src: song.url }, transform: {}, keyframes: [], transitionIn: { type: 'cut', duration: 0 }, layerMode: 'audio' }] }] : [];
        const cameraTrack = state.project.tracks.find((track) => track.type === 'camera') || { id: 'track-camera', type: 'camera', name: 'Camera', clips: [] };
        return { project: { ...state.project, tracks: [
          cameraTrack,
          { id: 'track-person', type: 'person', name: 'Person', clips: people },
          ...textTracks,
          { id: 'track-media', type: 'media', name: 'Media', clips: media },
          ...audioTracks,
        ] } };
      }),
      setCameraKeyframe: (time, patch = {}) => {
        const at = Math.max(0, Number(time) || 0); let id = null;
        get().transact((project) => {
          let track = project.tracks.find((item) => item.type === 'camera');
          if (!track) { track = { id: 'track-camera', type: 'camera', name: 'Camera', clips: [] }; project.tracks.unshift(track); }
          let clip = track.clips[0];
          if (!clip) { clip = { id: 'camera-global', start: 0, duration: 86400, props: { label: 'Camera' }, keyframes: [] }; track.clips = [clip]; }
          const frames = [...(clip.keyframes || [])], index = frames.findIndex((frame) => Math.abs(frame.time - at) < 0.025);
          const frame = { id: index >= 0 ? frames[index].id : makeId(), time: at, x: 50, y: 50, zoom: 1, rotation: 0, easing: 'linear', ...(index >= 0 ? frames[index] : {}), ...patch };
          if (index >= 0) frames[index] = frame; else frames.push(frame);
          clip.keyframes = frames.sort((x, y) => x.time - y.time); id = frame.id;
        });
        return id;
      },
      updateCameraAtTimeLive: (time, patch = {}) => set((state) => {
        const project = clone(state.project);
        let track = project.tracks.find((item) => item.type === 'camera');
        if (!track) { track = { id: 'track-camera', type: 'camera', name: 'Camera', clips: [] }; project.tracks.unshift(track); }
        let clip = track.clips[0];
        if (!clip) { clip = { id: 'camera-global', start: 0, duration: 86400, props: { label: 'Camera' }, keyframes: [] }; track.clips = [clip]; }
        const at = Math.max(0, Number(time) || 0), frames = [...(clip.keyframes || [])], index = frames.findIndex((frame) => Math.abs(frame.time - at) < 0.025);
        const frame = { id: index >= 0 ? frames[index].id : makeId(), time: at, x: 50, y: 50, zoom: 1, rotation: 0, easing: 'linear', ...(index >= 0 ? frames[index] : {}), ...patch };
        if (index >= 0) frames[index] = frame; else frames.push(frame);
        clip.keyframes = frames.sort((x, y) => x.time - y.time);
        return { project };
      }),
      deleteCameraKeyframe: (frameId) => get().transact((project) => {
        const track = project.tracks.find((item) => item.type === 'camera'), clip = track?.clips?.[0];
        if (!clip) return;
        clip.keyframes = (clip.keyframes || []).filter((frame) => frame.id !== frameId);
        if (!clip.keyframes.length) track.clips = [];
      }),
      clearCameraKeyframes: () => get().transact((project) => {
        const track = project.tracks.find((item) => item.type === 'camera'); if (track) track.clips = [];
      }),
      addAutoZoom: (lineId, config = {}) => {
        const words = get().project.tracks.filter((track) => track.type === 'text' || track.type === 'lyrics').flatMap((track) => track.clips).filter((clip) => clip.props?.lineId === lineId).sort((a, b) => a.start - b.start);
        if (!words.length) return null;
        const start = words[0].start, end = Math.max(...words.map((clip) => clip.start + clip.duration)), duration = Math.max(.1, end - start);
        const zoomOut = Math.min(Math.max(.1, Number(config.zoomOutTime ?? .5)), duration), intensity = Math.max(1.05, Math.min(3, Number(config.intensity ?? 1.35)));
        const focusX = Number(words[0].transform?.x ?? words[0].props?.x ?? 50), focusY = Number(words[0].transform?.y ?? words[0].props?.y ?? 50);
        const easing = config.easing || 'ease-in-out', zoomInAt = start + Math.min(.25, duration * .3), zoomOutAt = Math.max(zoomInAt, end - Math.min(zoomOut, duration * .6));
        const makeFrame = (time, zoom) => ({ id: makeId(), time, x: focusX, y: focusY, zoom, rotation: 0, easing });
        const generated = duration < .4 ? [makeFrame(start,1),makeFrame(start+duration*.5,intensity),makeFrame(end,1)] : [makeFrame(start,1),makeFrame(zoomInAt,intensity),makeFrame(zoomOutAt,intensity),makeFrame(end,1)];
        let selectedId = null;
        get().transact((project) => {
          let track = project.tracks.find((item) => item.type === 'camera');
          if (!track) { track = { id: 'track-camera', type: 'camera', name: 'Camera', clips: [] }; project.tracks.unshift(track); }
          let clip = track.clips[0];
          if (!clip) { clip = { id: 'camera-global', start: 0, duration: 86400, props: { label: 'Camera' }, keyframes: [] }; track.clips = [clip]; }
          clip.keyframes = [...(clip.keyframes || []).filter((frame) => frame.time < start || frame.time > end), ...generated].sort((x,y)=>x.time-y.time);
          selectedId = clip.id;
        });
        set({ selectedClipId: selectedId }); return selectedId;
      },
      updateKeyframe: (clipId, keyframeId, patch) => get().transact((project) => {
        for (const track of project.tracks) {
          const clip = track.clips.find((item) => item.id === clipId);
          if (clip) clip.keyframes = (clip.keyframes || []).map((frame) => frame.id === keyframeId ? { ...frame, ...patch } : frame).sort((a, b) => a.time - b.time);
        }
      }),
      updateClipPropsLive: (clipId, patch) => set((state) => ({ project: { ...state.project, tracks: state.project.tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => clip.id === clipId ? { ...clip, props: { ...clip.props, ...patch } } : clip) })) } })),
      patchLyricStyles: (clipIds, patch) => get().transact((project) => {
        const targets = new Set(clipIds);
        for (const track of project.tracks) {
          if (track.type !== 'text' && track.type !== 'lyrics') continue;
          for (const clip of track.clips) if (targets.has(clip.id)) clip.props = { ...clip.props, ...patch };
        }
      }),
      updateClipProps: (clipId, patch) => get().transact((project) => {
        for (const track of project.tracks) {
          const clip = track.clips.find((item) => item.id === clipId);
          if (clip) clip.props = { ...clip.props, ...patch };
        }
      }),
      setZoom: (zoom) => set({ zoom: Math.max(0.02, Math.min(5, zoom)) }),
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
      updateClipLive: (clipId, patch) => set((state) => {
        const project = {
          ...state.project,
          tracks: state.project.tracks.map((track) => {
            const clips = track.clips.map((clip) => clip.id === clipId
              ? { ...clip, ...patch, props: patch.props ? { ...clip.props, ...patch.props } : clip.props }
              : clip);
            return { ...track, clips };
          }),
        };
        const source = project.tracks.flatMap((track) => track.clips).find((clip) => clip.id === clipId);
        if (source && (patch.start !== undefined || patch.duration !== undefined)) {
          for (const track of project.tracks) if (track.type === 'person') {
            track.clips = track.clips.map((clip) => clip.linkedTo === clipId
              ? { ...clip, start: source.start, duration: source.duration }
              : clip);
          }
        }
        return { project };
      }),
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
        get().transact((project) => removeLinkedClips(project, clipId));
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
      version: 3,
      migrate: (persisted) => {
        const demoLabels = new Set(['Background image', 'B-roll', 'First lyric', 'Second lyric', 'Third lyric', 'Music track']);
        const existing = (persisted?.project?.tracks || []).filter((track) => !(track.clips?.length && track.clips.every((clip) => demoLabels.has(clip.props?.label)))).map((track) => ({ ...track, type: track.type === 'cutout' ? 'person' : track.type === 'lyrics' ? 'text' : track.type }));
        const ordered = ['person', 'text', 'media', 'audio', 'camera'];
        const tracks = ordered.flatMap((type) => existing.filter((track) => track.type === type));
        for (const base of initialProject.tracks) if (!tracks.some((track) => track.type === base.type)) tracks.push(base);
        return { ...persisted, project: { ...initialProject, ...persisted?.project, tracks } };
      },
    },
  ),
);
