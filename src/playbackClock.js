// Audio is the sole playback clock. Subscribers receive transient time updates;
// playback time is deliberately kept outside React and Zustand project state.
let audioElement = null;
let frame = 0;
let lastTime = -1;
const listeners = new Set();

export function attachPlaybackAudio(audio) {
  if (audioElement === audio) return;
  stopTicker();
  audioElement = audio || null;
  lastTime = -1;
  if (audioElement && !audioElement.paused) startTicker();
  emit(true);
}

export function seekPlayback(time) {
  if (!audioElement) return;
  const duration = Number.isFinite(audioElement.duration) ? audioElement.duration : Infinity;
  audioElement.currentTime = Math.max(0, Math.min(duration, Number(time) || 0));
  emit(true, true);
}

export function getPlaybackTime() {
  return audioElement ? Number(audioElement.currentTime) || 0 : 0;
}

export function subscribePlayback(listener, { immediate = true } = {}) {
  listeners.add(listener);
  if (immediate) listener(getPlaybackTime(), { playing: !!audioElement && !audioElement.paused, seeking: false });
  return () => listeners.delete(listener);
}

function emit(force = false, seeking = false) {
  const time = getPlaybackTime();
  if (!force && Math.abs(time - lastTime) < 0.0005) return;
  lastTime = time;
  const state = { playing: !!audioElement && !audioElement.paused, seeking };
  for (const listener of [...listeners]) listener(time, state);
}

function tick() {
  frame = 0;
  if (!audioElement || audioElement.paused || audioElement.ended) return;
  emit();
  frame = requestAnimationFrame(tick);
}
function startTicker() {
  if (!frame && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(tick);
}
function stopTicker() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

if (typeof window !== 'undefined') {
  window.addEventListener('play', () => startTicker(), true);
  window.addEventListener('pause', () => { emit(true); stopTicker(); }, true);
  window.addEventListener('seeking', () => emit(true, true), true);
  window.addEventListener('seeked', () => emit(true, false), true);
  window.addEventListener('timeupdate', () => emit(), true);
  window.addEventListener('ended', () => { emit(true); stopTicker(); }, true);
}
