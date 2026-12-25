import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { KineticWordOverride } from '../../types/project';
import {
  formatKineticTime,
  formatKineticTimeDec,
  type KineticLyricWord,
} from '../../engine/kineticLyrics3d';

export interface Kinetic3DTimelineProps {
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onRestart: () => void;
  onOpenSongModal: () => void;
  words: KineticLyricWord[];
  overrides: Record<string, KineticWordOverride>;
  selectedWordKey: string | null;
  onSelectWord: (wordKey: string, seek?: boolean) => void;
  waveformPeaks: number[];
  hasAudio: boolean;
}

const MIN_PX_PER_SEC = 24;
const MAX_PX_PER_SEC = 260;

export const Kinetic3DTimeline: React.FC<Kinetic3DTimelineProps> = ({
  duration,
  currentTime,
  isPlaying,
  onTogglePlay,
  onSeek,
  onRestart,
  onOpenSongModal,
  words,
  overrides,
  selectedWordKey,
  onSelectWord,
  waveformPeaks,
  hasAudio,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pxPerSec, setPxPerSec] = useState(96);
  const [viewportWidth, setViewportWidth] = useState(720);
  const [scrollLeft, setScrollLeft] = useState(0);
  const scrubbingRef = useRef(false);

  const safeDuration = Math.max(1, duration || 15);
  const totalWidth = Math.max(viewportWidth, Math.ceil(safeDuration * pxPerSec) + 40);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => setViewportWidth(Math.max(240, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Softly keep playhead visible during playback
  useEffect(() => {
    if (!isPlaying || scrubbingRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    const x = currentTime * pxPerSec;
    if (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 48) {
      el.scrollLeft = Math.max(0, x - el.clientWidth * 0.25);
    }
  }, [currentTime, isPlaying, pxPerSec]);

  const timedWords = useMemo(() => {
    if (!words.length) return [];
    const hasTs = words.some((w) => w.timeMs !== null);
    if (hasTs) {
      return words.map((w, i) => ({
        word: w,
        index: i,
        startSec: Math.max(0, (w.timeMs ?? 0) / 1000),
        durSec: Math.max(0.24, (w.durationMs || 800) / 1000),
      }));
    }
    const slot = Math.max(0.45, safeDuration / words.length);
    return words.map((w, i) => ({
      word: w,
      index: i,
      startSec: i * slot,
      durSec: Math.max(0.38, slot),
    }));
  }, [words, safeDuration]);

  const activeWordIdx = useMemo(() => {
    if (!timedWords.length) return -1;
    let found = 0;
    for (let i = 0; i < timedWords.length; i++) {
      if (currentTime >= timedWords[i].startSec - 0.01) found = i;
    }
    return found;
  }, [timedWords, currentTime]);

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const w = Math.min(4096, Math.max(200, Math.round(totalWidth)));
    const h = 40;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;

    if (!waveformPeaks.length) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
      ctx.stroke();
      return;
    }

    const scaleX = w / totalWidth;
    ctx.fillStyle = hasAudio ? 'rgba(168, 85, 247, 0.65)' : 'rgba(255,255,255,0.22)';
    const barStep = 3;
    const count = Math.floor(w / barStep);
    for (let i = 0; i < count; i++) {
      const t = (i * barStep) / scaleX / pxPerSec;
      if (t > safeDuration) break;
      const peakIdx = Math.min(
        waveformPeaks.length - 1,
        Math.floor((t / safeDuration) * waveformPeaks.length),
      );
      const amp = Math.max(0.08, Math.min(1, waveformPeaks[peakIdx] || 0));
      const bh = amp * (h - 6);
      ctx.fillRect(i * barStep, mid - bh / 2, 2, bh);
    }
  }, [waveformPeaks, totalWidth, pxPerSec, safeDuration, hasAudio]);

  const tickStep = useMemo(() => {
    if (pxPerSec >= 120) return 0.5;
    if (pxPerSec >= 60) return 1;
    if (pxPerSec >= 34) return 2;
    return 5;
  }, [pxPerSec]);

  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let t = 0; t <= safeDuration + 0.01; t += tickStep) {
      out.push(Number(t.toFixed(2)));
    }
    return out;
  }, [safeDuration, tickStep]);

  const timeFromClientX = useCallback(
    (clientX: number) => {
      const el = scrollRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left + el.scrollLeft;
      return Math.max(0, Math.min(safeDuration, x / pxPerSec));
    },
    [pxPerSec, safeDuration],
  );

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    onSeek(timeFromClientX(e.clientX));
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    onSeek(timeFromClientX(e.clientX));
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubbingRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      scrubbingRef.current = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 0.85;
      setPxPerSec((z) => Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, Math.round(z * factor))));
      return;
    }
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      const step = e.shiftKey ? 1 : 0.1;
      onSeek(Math.max(0, Math.min(safeDuration, currentTime + (e.deltaY > 0 ? step : -step))));
    }
  };

  const handleFitZoom = () => {
    const usable = Math.max(240, viewportWidth - 28);
    const fit = Math.round(usable / safeDuration);
    setPxPerSec(Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, fit)));
    if (scrollRef.current) scrollRef.current.scrollLeft = 0;
  };

  const minVisSec = Math.max(0, (scrollLeft - 240) / pxPerSec);
  const maxVisSec = (scrollLeft + viewportWidth + 240) / pxPerSec;
  const playheadX = Math.max(0, Math.min(totalWidth, currentTime * pxPerSec));

  return (
    <section className="k3d-timeline" data-testid="kinetic-3d-timeline">
      {/* Compact transport bar */}
      <div className="k3d-tl-toolbar">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            data-testid="kinetic3d-play-btn"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="k3d-tl-play-btn"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
          </button>
          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart"
            className="k3d-tl-icon-btn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <span className="k3d-tl-time">
            {formatKineticTimeDec(currentTime)} <span className="opacity-45">/ {formatKineticTime(safeDuration)}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSongModal}
            data-testid="k3d-timeline-song-btn"
            className="k3d-tl-add-btn"
          >
            <Music className="h-3.5 w-3.5" />
            <span>Song</span>
          </button>

          <div className="hidden items-center gap-0.5 rounded-full bg-[var(--m3-surface-container-high)] p-0.5 sm:flex">
            <button
              type="button"
              aria-label="Zoom out timeline"
              className="k3d-tl-zoom-btn"
              onClick={() => setPxPerSec((z) => Math.max(MIN_PX_PER_SEC, Math.round(z / 1.25)))}
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              className="k3d-tl-zoom-fit"
              onClick={handleFitZoom}
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Zoom in timeline"
              className="k3d-tl-zoom-btn"
              onClick={() => setPxPerSec((z) => Math.min(MAX_PX_PER_SEC, Math.round(z * 1.25)))}
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-lane timeline grid (Lyrics + Audio — zero Photos!) */}
      <div className="k3d-tl-body" onWheel={handleWheel}>
        <div className="k3d-tl-labels">
          <div className="k3d-tl-label-ruler" />
          <div className="k3d-tl-label-cell k3d-tl-label-lyrics">Lyrics</div>
          <div className="k3d-tl-label-cell k3d-tl-label-audio">Audio</div>
        </div>

        <div
          ref={scrollRef}
          className="k3d-tl-scroll"
          onScroll={(e) => setScrollLeft((e.currentTarget as HTMLDivElement).scrollLeft)}
        >
          <div className="k3d-tl-inner" style={{ width: `${totalWidth}px` }}>
            <div
              className="k3d-tl-ruler"
              data-testid="k3d-tl-ruler"
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="k3d-tl-tick"
                  style={{ left: `${t * pxPerSec}px` }}
                >
                  <span className="k3d-tl-tick-label">{formatKineticTime(t)}</span>
                </div>
              ))}
            </div>

            {/* Lane 1: Lyrics (virtualized word chips with lock badge for custom-edited words) */}
            <div className="k3d-tl-lane k3d-tl-lane-lyrics" data-testid="k3d-lane-lyrics">
              {timedWords.map(({ word, index, startSec, durSec }) => {
                if (startSec + durSec < minVisSec || startSec > maxVisSec) return null;
                const ov = overrides[word.key];
                const isSelected = selectedWordKey === word.key;
                const isActive = index === activeWordIdx;
                const isLocked = Boolean(ov && Object.keys(ov).length > 0 && ov.lockFromGlobal !== false);
                const left = startSec * pxPerSec;
                const width = Math.max(44, durSec * pxPerSec - 3);
                const label = ov?.text || word.text;
                return (
                  <button
                    key={word.key}
                    type="button"
                    data-testid={`k3d-word-chip-${index}`}
                    className={`k3d-word-chip ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''} ${ov?.hidden ? 'is-hidden' : ''}`}
                    style={{ left: `${left}px`, width: `${width}px` }}
                    onClick={() => onSelectWord(word.key, true)}
                    title={`${label} (${formatKineticTimeDec(startSec)})${isLocked ? ' · Locked from All Text edits' : ''}`}
                  >
                    <span className="truncate">{label}</span>
                    {isLocked && <Lock className="h-2.5 w-2.5 shrink-0 text-sky-300" aria-label="Locked" />}
                  </button>
                );
              })}
            </div>

            {/* Lane 2: Audio waveform */}
            <div className="k3d-tl-lane k3d-tl-lane-audio">
              <canvas
                ref={waveCanvasRef}
                className="pointer-events-none block h-full"
                style={{ width: `${totalWidth}px` }}
              />
            </div>

            {/* Playhead indicator */}
            <div
              className="k3d-playhead"
              style={{ transform: `translateX(${playheadX}px)` }}
              aria-hidden="true"
            >
              <div className="k3d-playhead-knob" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
