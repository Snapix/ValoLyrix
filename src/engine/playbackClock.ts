export interface PlaybackSnapshot {
  time: number;
  playing: boolean;
  seeking: boolean;
  duration: number;
}

type PlaybackListener = (time: number, state: PlaybackSnapshot) => void;

class MasterPlaybackClock {
  private audio: HTMLAudioElement | null = null;
  private rafId = 0;
  private lastEmittedTime = -1;
  private listeners = new Set<PlaybackListener>();
  private virtualTime = 0;
  private virtualPlaying = false;
  private virtualLastPerf = 0;
  private fallbackDuration = 30;
  private sourceOffset = 0;
  private sourceEnd: number | null = null;

  private onPlay = () => this.startTicker();
  private onPause = () => { this.emit(true, false); this.stopTicker(); };
  private onSeeking = () => this.emit(true, true);
  private onSeeked = () => this.emit(true, false);
  private onTimeUpdate = () => this.emit(false, false);
  private onEnded = () => { this.emit(true, false); this.stopTicker(); };

  attachAudio(audio: HTMLAudioElement | null, sourceOffset = 0, sourceEnd: number | null = null): void {
    if (this.audio === audio) {
      // The audio element is stable across React renders, but trim points can change
      // when a different song/project is loaded. Always refresh the active source range.
      this.sourceOffset = Math.max(0, sourceOffset);
      this.sourceEnd = sourceEnd;
      if (audio?.src && (audio.currentTime < this.sourceOffset ||
        (this.sourceEnd != null && audio.currentTime > this.sourceEnd))) {
        audio.currentTime = this.sourceOffset;
      }
      this.emit(true, false);
      return;
    }
    this.detachListeners();
    this.stopTicker();
    this.audio = audio;
    this.sourceOffset = Math.max(0, sourceOffset);
    this.sourceEnd = sourceEnd;
    this.lastEmittedTime = -1;
    if (this.audio) {
      this.audio.addEventListener('play', this.onPlay);
      this.audio.addEventListener('pause', this.onPause);
      this.audio.addEventListener('seeking', this.onSeeking);
      this.audio.addEventListener('seeked', this.onSeeked);
      this.audio.addEventListener('timeupdate', this.onTimeUpdate);
      this.audio.addEventListener('ended', this.onEnded);
      if (!this.audio.paused) this.startTicker();
    }
    this.emit(true, false);
  }

  private detachListeners(): void {
    if (!this.audio) return;
    this.audio.removeEventListener('play', this.onPlay);
    this.audio.removeEventListener('pause', this.onPause);
    this.audio.removeEventListener('seeking', this.onSeeking);
    this.audio.removeEventListener('seeked', this.onSeeked);
    this.audio.removeEventListener('timeupdate', this.onTimeUpdate);
    this.audio.removeEventListener('ended', this.onEnded);
  }

  setFallbackDuration(duration: number): void {
    this.fallbackDuration = Math.max(1, Number(duration) || 30);
  }

  getTime(): number {
    if (this.audio && this.audio.src) return Math.max(0, (Number(this.audio.currentTime) || 0) - this.sourceOffset);
    return this.virtualTime;
  }

  getDuration(): number {
    if (this.audio && this.audio.src && Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      return this.sourceEnd != null ? Math.max(0, Math.min(this.audio.duration, this.sourceEnd) - this.sourceOffset) : Math.max(0, this.audio.duration - this.sourceOffset);
    }
    return this.fallbackDuration;
  }

  isPlaying(): boolean {
    if (this.audio && this.audio.src) return !this.audio.paused && !this.audio.ended;
    return this.virtualPlaying;
  }

  play(): void {
    if (this.audio && this.audio.src) {
      if (this.audio.currentTime < this.sourceOffset || (this.sourceEnd != null && this.audio.currentTime >= this.sourceEnd)) this.audio.currentTime = this.sourceOffset;
      void this.audio.play().catch(() => {});
      this.startTicker();
      return;
    }
    this.virtualPlaying = true;
    this.virtualLastPerf = performance.now();
    this.startTicker();
    this.emit(true, false);
  }

  pause(): void {
    if (this.audio && this.audio.src) this.audio.pause();
    this.virtualPlaying = false;
    this.stopTicker();
    this.emit(true, false);
  }

  toggle(): void {
    if (this.isPlaying()) this.pause();
    else this.play();
  }

  seek(time: number): void {
    const dur = this.getDuration();
    const clamped = Math.max(0, Math.min(dur, Number(time) || 0));
    if (this.audio && this.audio.src) this.audio.currentTime = this.sourceOffset + clamped;
    this.virtualTime = clamped;
    this.emit(true, true);
  }

  subscribe(listener: PlaybackListener, immediate = true): () => void {
    this.listeners.add(listener);
    if (immediate) {
      const snap = this.snapshot(false);
      listener(snap.time, snap);
    }
    return () => { this.listeners.delete(listener); };
  }

  private snapshot(seeking: boolean): PlaybackSnapshot {
    return { time: this.getTime(), playing: this.isPlaying(), seeking, duration: this.getDuration() };
  }

  private emit(force: boolean, seeking: boolean): void {
    const snap = this.snapshot(seeking);
    if (!force && Math.abs(snap.time - this.lastEmittedTime) < 0.0005) return;
    this.lastEmittedTime = snap.time;
    for (const listener of [...this.listeners]) listener(snap.time, snap);
  }

  private tick = (): void => {
    this.rafId = 0;
    if (this.audio && this.audio.src) {
      if (this.audio.paused || this.audio.ended) return;
      if (this.sourceEnd != null && this.audio.currentTime >= this.sourceEnd) { this.audio.pause(); this.audio.currentTime = this.sourceEnd; this.emit(true, false); return; }
      this.emit(false, false);
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }
    if (!this.virtualPlaying) return;
    const now = performance.now();
    const dt = (now - this.virtualLastPerf) / 1000;
    this.virtualLastPerf = now;
    this.virtualTime += Math.max(0, dt);
    if (this.virtualTime >= this.fallbackDuration) {
      this.virtualTime = this.fallbackDuration;
      this.virtualPlaying = false;
      this.emit(true, false);
      return;
    }
    this.emit(false, false);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private startTicker(): void {
    if (!this.rafId && typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private stopTicker(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }
}

export const playbackClock = new MasterPlaybackClock();
