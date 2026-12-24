import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { Board2DLyricLine, Board3DCameraStop, BoardSmoothness } from '../../types/project';
import { easingToSmoothness } from '../../engine/boardCamera3d';
import { playbackClock } from '../../engine/playbackClock';

interface Board3DTimelineProps {
  duration: number;
  stops: Board3DCameraStop[];
  lyrics: Board2DLyricLine[];
  waveform: number[];
  selectedStopId: string | null;
  selectedLyricId: string | null;
  loopRange: { start: number; end: number; stopId: string } | null;
  onSelectStop: (stopId: string | null) => void;
  onUpdateStopView: (stopId: string) => void;
  onMoveStop: (stopId: string, newTime: number) => void;
  onChangeStopSmoothness: (stopId: string, smoothness: BoardSmoothness) => void;
  onDuplicateStop: (stopId: string) => void;
  onDeleteStop: (stopId: string) => void;
  onPreviewPart: (stopId: string) => void;
  onClearLoop: () => void;
  onSelectLyric: (lineId: string) => void;
  onTypeLyricsRange: (start: number, end: number, text: string) => void;
  onSeek: (time: number) => void;
}

const LANE_LABEL_W = 60;
const MIN_PX_PER_SEC = 24;
const MAX_PX_PER_SEC = 220;

function formatTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${mins}:${String(s).padStart(2, '0')}.${tenths}`;
}

export function Board3DTimeline({
  duration,
  stops,
  lyrics,
  waveform,
  selectedStopId,
  selectedLyricId,
  loopRange,
  onSelectStop,
  onUpdateStopView,
  onMoveStop,
  onChangeStopSmoothness,
  onDuplicateStop,
  onDeleteStop,
  onPreviewPart,
  onClearLoop,
  onSelectLyric,
  onTypeLyricsRange,
  onSeek,
}: Board3DTimelineProps) {
  const [playing, setPlaying] = useState(playbackClock.isPlaying());
  const [timeDisplay, setTimeDisplay] = useState(playbackClock.getTime());
  const [pxPerSec, setPxPerSec] = useState(72);
  const [showSpotMenu, setShowSpotMenu] = useState(false);
  const [previewStops, setPreviewStops] = useState<Record<string, number>>({});
  const [rangeSel, setRangeSel] = useState<{ start: number; end: number } | null>(null);
  const [typedText, setTypedText] = useState('');

  const timelineRootRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<HTMLInputElement>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);

  const pxPerSecRef = useRef(pxPerSec);
  pxPerSecRef.current = pxPerSec;
  const safeDuration = Math.max(5, Number.isFinite(duration) ? duration : 30);
  const safeDurationRef = useRef(safeDuration);
  safeDurationRef.current = safeDuration;

  const isUserPanningLanesRef = useRef(false);
  const isScrubbingRulerRef = useRef(false);
  const isDraggingHandleRef = useRef<{ startX: number; startTime: number } | null>(null);
  const dragStopRef = useRef<{ id: string; startX: number; origTime: number; moved: boolean } | null>(null);
  const dragRangeRef = useRef<{ startTime: number; originClientX: number } | null>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;

  const trackWidth = Math.max(400, Math.ceil(safeDuration * pxPerSec));

  const sortedStops = useMemo(() => [...stops].sort((a, b) => a.time - b.time), [stops]);
  const selectedStop = useMemo(
    () => sortedStops.find((s) => s.id === selectedStopId) ?? null,
    [sortedStops, selectedStopId],
  );

  // Adaptive ruler ticks so labels never collide when zoomed out
  const ticks = useMemo(() => {
    const out: number[] = [];
    const minPxPerLabel = 56;
    const rawStep = minPxPerLabel / pxPerSec;
    const candidates = [1, 2, 5, 10, 15, 30, 60];
    const step = candidates.find((c) => c >= rawStep) ?? 60;
    for (let t = 0; t <= safeDuration; t += step) out.push(t);
    return out;
  }, [safeDuration, pxPerSec]);

  const scrollToTime = useCallback((t: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const target = t * pxPerSecRef.current;
    if (Math.abs(scroller.scrollLeft - target) > 0.75) {
      scroller.scrollLeft = target;
    }
  }, []);

  // Audio waveform drawing
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.min(4096, trackWidth);
    const h = 42;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bars = waveform.length ? waveform : [];
    const count = Math.max(40, Math.floor(w / 4));
    ctx.fillStyle = 'rgba(208, 188, 255, 0.56)';
    for (let i = 0; i < count; i++) {
      const sample = bars.length
        ? bars[Math.floor((i / count) * bars.length)] ?? 0.14
        : 0.1 + Math.abs(Math.sin(i * 0.45) * 0.2);
      const barH = Math.max(4, Math.min(h - 6, sample * (h - 4)));
      const x = (i / count) * w;
      const y = (h - barH) / 2;
      ctx.fillRect(x, y, 2.2, barH);
    }
  }, [waveform, trackWidth]);

  // Sync time marker smoothly from playbackClock (never fighting user swipe on lanes)
  useEffect(() => {
    let lastUiTick = 0;
    return playbackClock.subscribe((t, snap) => {
      setPlaying(snap.playing);
      if (scrubRef.current && document.activeElement !== scrubRef.current) {
        scrubRef.current.value = String(t);
      }
      if (!isUserPanningLanesRef.current && !isScrubbingRulerRef.current && !isDraggingHandleRef.current && !dragStopRef.current && !dragRangeRef.current) {
        scrollToTime(t);
      }
      const now = performance.now();
      if (!snap.playing || now - lastUiTick > 80) {
        lastUiTick = now;
        setTimeDisplay(t);
      }
    });
  }, [scrollToTime]);

  // Non-passive wheel handler on the timeline:
  // - Plain wheel moves the time marker (~0.1s per notch, Shift = 1s)
  // - Ctrl/Cmd + wheel zooms the timeline (pixelsPerSecond)
  useEffect(() => {
    const el = timelineRootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.18 : 0.85;
        setPxPerSec((prev) => {
          const next = Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, Math.round(prev * factor)));
          return next;
        });
        return;
      }
      const dir = e.deltaY !== 0 ? Math.sign(e.deltaY) : Math.sign(e.deltaX);
      if (dir === 0) return;
      const step = e.shiftKey ? 1.0 : 0.1;
      const next = Math.max(0, Math.min(safeDurationRef.current, Number((playbackClock.getTime() + dir * step).toFixed(2))));
      onSeekRef.current(next);
      setTimeDisplay(next);
      scrollToTime(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [scrollToTime]);

  // Re-center scroll at current marker after zoom change
  useEffect(() => {
    scrollToTime(playbackClock.getTime());
  }, [pxPerSec, scrollToTime]);

  const handleTogglePlay = () => {
    if (playbackClock.isPlaying()) {
      playbackClock.pause();
    } else {
      if (loopRange) {
        playbackClock.seek(loopRange.start);
      } else if (playbackClock.getTime() >= safeDuration - 0.05) {
        playbackClock.seek(0);
      }
      playbackClock.play();
    }
  };

  // Convert a pointer clientX into a timeline second relative to the scrollable inner track
  const clientXToTime = (clientX: number): number => {
    const scroller = scrollRef.current;
    if (!scroller) return playbackClock.getTime();
    const rect = scroller.getBoundingClientRect();
    const offsetInTrack = clientX - rect.left + scroller.scrollLeft - rect.width / 2;
    const raw = offsetInTrack / pxPerSecRef.current;
    return Math.max(0, Math.min(safeDurationRef.current, Number(raw.toFixed(2))));
  };

  // Tapping or dragging anywhere on the time ruler jumps and scrubs the marker
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    isScrubbingRulerRef.current = true;
    const t = clientXToTime(e.clientX);
    onSeek(t);
    setTimeDisplay(t);
    scrollToTime(t);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRulerRef.current) return;
    const t = clientXToTime(e.clientX);
    onSeek(t);
    setTimeDisplay(t);
    scrollToTime(t);
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRulerRef.current) return;
    isScrubbingRulerRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  // Dragging the >=44px centered time marker handle scrubs smoothly
  const handleMarkerHandleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingHandleRef.current = {
      startX: e.clientX,
      startTime: playbackClock.getTime(),
    };
  };

  const handleMarkerHandleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = isDraggingHandleRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const next = Math.max(0, Math.min(safeDurationRef.current, Number((drag.startTime + dx / pxPerSecRef.current).toFixed(2))));
    onSeek(next);
    setTimeDisplay(next);
    scrollToTime(next);
  };

  const handleMarkerHandleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingHandleRef.current) return;
    isDraggingHandleRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleStopPointerDown = (e: React.PointerEvent, stop: Board3DCameraStop) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStopRef.current = {
      id: stop.id,
      startX: e.clientX,
      origTime: stop.time,
      moved: false,
    };
    onSelectStop(stop.id);
  };

  const handleStopPointerMove = (e: React.PointerEvent, stop: Board3DCameraStop) => {
    const drag = dragStopRef.current;
    if (!drag || drag.id !== stop.id) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 5) drag.moved = true;
    const nextT = Math.max(0, Math.min(safeDuration, Number((drag.origTime + dx / pxPerSecRef.current).toFixed(2))));
    setPreviewStops((prev) => ({ ...prev, [stop.id]: nextT }));
  };

  const handleStopPointerUp = (e: React.PointerEvent, stop: Board3DCameraStop) => {
    const drag = dragStopRef.current;
    if (!drag || drag.id !== stop.id) return;
    dragStopRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const nextT = previewStops[stop.id];
    setPreviewStops((prev) => {
      const copy = { ...prev };
      delete copy[stop.id];
      return copy;
    });
    if (drag.moved && typeof nextT === 'number') {
      onMoveStop(stop.id, nextT);
    } else {
      onSeek(stop.time);
      setShowSpotMenu(true);
    }
  };

  // Drag on empty Lyrics lane (desktop mouse) to select a time range for "Type lyrics"
  const handleLyricsLaneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // let touch swipe scroll the lanes sideways!
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startT = clientXToTime(e.clientX);
    dragRangeRef.current = { startTime: startT, originClientX: e.clientX };
    setRangeSel({ start: startT, end: Math.min(safeDuration, Number((startT + 0.5).toFixed(2))) });
  };

  const handleLyricsLaneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRangeRef.current;
    if (!drag) return;
    const t = clientXToTime(e.clientX);
    const start = Math.min(drag.startTime, t);
    const end = Math.max(drag.startTime, t);
    setRangeSel({ start, end: Math.max(start + 0.35, end) });
  };

  const handleLyricsLaneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRangeRef.current) return;
    dragRangeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (rangeSel && rangeSel.end - rangeSel.start < 0.25) {
      setRangeSel(null);
    }
  };

  const submitTypedLyrics = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rangeSel || !typedText.trim()) return;
    onTypeLyricsRange(rangeSel.start, rangeSel.end, typedText.trim());
    setTypedText('');
    setRangeSel(null);
  };

  const activeSmoothness: BoardSmoothness = selectedStop
    ? selectedStop.smoothness ?? easingToSmoothness(selectedStop.easing)
    : 'smooth';

  return (
    <section
      ref={timelineRootRef}
      className="b3d-timeline"
      aria-label="Timeline"
      data-testid="board3d-timeline"
    >
      {/* Selected Camera Spot Quick Action Bar (only shown after tapping a marker on the Camera lane) */}
      {selectedStop && showSpotMenu && (
        <div className="b3d-spot-menu" role="toolbar" aria-label="Camera spot actions">
          <button
            type="button"
            onClick={() => onUpdateStopView(selectedStop.id)}
            className="b3d-spot-act"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Update view</span>
          </button>

          <div className="b3d-smooth-group" aria-label="Smoothness">
            {(['smooth', 'quick', 'even'] as BoardSmoothness[]).map((sm) => (
              <button
                key={sm}
                type="button"
                onClick={() => onChangeStopSmoothness(selectedStop.id, sm)}
                className={`b3d-smooth-btn capitalize ${activeSmoothness === sm ? 'is-active' : ''}`}
              >
                {sm}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onPreviewPart(selectedStop.id)}
            className="b3d-spot-act"
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>Preview this part</span>
          </button>

          <button
            type="button"
            onClick={() => onDuplicateStop(selectedStop.id)}
            className="b3d-spot-act"
            aria-label="Duplicate camera spot"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              onDeleteStop(selectedStop.id);
              setShowSpotMenu(false);
            }}
            className="b3d-spot-act is-danger"
            aria-label="Delete camera spot"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSpotMenu(false)}
            className="b3d-spot-act ml-auto"
            aria-label="Close spot menu"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dragged Lyric Range -> "Type lyrics" input bar */}
      {rangeSel && !dragRangeRef.current && (
        <form onSubmit={submitTypedLyrics} className="b3d-type-lyrics-bar">
          <Type className="h-4 w-4 shrink-0 text-[var(--m3-primary)]" />
          <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--m3-on-surface-variant)]">
            {rangeSel.start.toFixed(1)}–{rangeSel.end.toFixed(1)}s
          </span>
          <input
            type="text"
            autoFocus
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder="Type lyrics for this spot..."
            className="b3d-type-input"
          />
          <button type="submit" disabled={!typedText.trim()} className="b3d-toast-btn is-primary">
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setRangeSel(null);
              setTypedText('');
            }}
            className="b3d-toast-btn"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Transport + time marker scrubber row */}
      <div className="b3d-transport">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={playing ? 'Pause' : 'Play'}
          data-testid="board3d-play-btn"
          className="b3d-play-btn"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-0.5" />}
        </button>

        <div className="b3d-timecode tabular-nums">
          <span className="b3d-time-now">{formatTime(timeDisplay)}</span>
          <span className="b3d-time-sep">/</span>
          <span className="b3d-time-dur">{formatTime(safeDuration)}</span>
        </div>

        <input
          ref={scrubRef}
          type="range"
          min={0}
          max={safeDuration}
          step={0.05}
          defaultValue={timeDisplay}
          aria-label="Move time marker"
          onChange={(e) => {
            const val = Number(e.target.value);
            onSeek(val);
            setTimeDisplay(val);
            scrollToTime(val);
          }}
          className="b3d-scrubber"
        />

        {loopRange && (
          <button
            type="button"
            onClick={onClearLoop}
            className="b3d-loop-pill"
            title="Stop looping"
          >
            <Repeat className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{loopRange.start.toFixed(1)}–{loopRange.end.toFixed(1)}s</span>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Single timeline with three named lanes: Camera, Lyrics, Audio */}
      <div className="b3d-lanes-shell">
        <div className="b3d-lane-labels" style={{ width: LANE_LABEL_W }}>
          <div className="b3d-ruler-corner" />
          <div className="b3d-lane-label">Camera</div>
          <div className="b3d-lane-label">Lyrics</div>
          <div className="b3d-lane-label">Audio</div>
        </div>

        <div className="b3d-lanes-viewport">
          <div
            ref={scrollRef}
            className="b3d-lanes-scroll"
            onPointerDown={() => {
              isUserPanningLanesRef.current = true;
            }}
            onPointerUp={() => {
              window.setTimeout(() => {
                isUserPanningLanesRef.current = false;
              }, 80);
            }}
            onPointerCancel={() => {
              isUserPanningLanesRef.current = false;
            }}
            onTouchStart={() => {
              isUserPanningLanesRef.current = true;
            }}
            onTouchEnd={() => {
              window.setTimeout(() => {
                isUserPanningLanesRef.current = false;
              }, 120);
            }}
          >
            <div
              ref={innerRef}
              className="b3d-lanes-inner"
              style={{
                width: trackWidth,
                paddingLeft: '50%',
                paddingRight: '50%',
              }}
            >
              {/* Ruler: tap or drag anywhere to jump and scrub the time marker */}
              <div
                className="b3d-ruler"
                role="slider"
                aria-label="Time ruler"
                aria-valuemin={0}
                aria-valuemax={safeDuration}
                aria-valuenow={Number(timeDisplay.toFixed(2))}
                tabIndex={0}
                onPointerDown={handleRulerPointerDown}
                onPointerMove={handleRulerPointerMove}
                onPointerUp={handleRulerPointerUp}
                onPointerCancel={handleRulerPointerUp}
              >
                {ticks.map((t) => (
                  <div
                    key={t}
                    className="b3d-ruler-tick"
                    style={{ left: `calc(50% + ${t * pxPerSec}px)` }}
                  >
                    <span>{t}s</span>
                  </div>
                ))}
              </div>

              {/* Lane 1: Camera spots (only place where camera spots are listed) */}
              <div
                className="b3d-lane b3d-lane-camera"
                onClick={() => {
                  onSelectStop(null);
                  setShowSpotMenu(false);
                }}
              >
                <div className="b3d-lane-track-bg" style={{ width: trackWidth }} />
                {sortedStops.map((stop, idx) => {
                  const t = previewStops[stop.id] ?? stop.time;
                  const active = selectedStopId === stop.id;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      data-testid="board3d-stop-diamond"
                      aria-label={`Camera spot ${idx + 1} at ${t.toFixed(1)}s`}
                      onPointerDown={(e) => handleStopPointerDown(e, stop)}
                      onPointerMove={(e) => handleStopPointerMove(e, stop)}
                      onPointerUp={(e) => handleStopPointerUp(e, stop)}
                      onPointerCancel={(e) => handleStopPointerUp(e, stop)}
                      className={`b3d-stop-hit ${active ? 'is-selected' : ''} ${stop.targetType === 'lyric' ? 'is-lyric' : ''}`}
                      style={{ left: `calc(50% + ${t * pxPerSec}px)` }}
                    >
                      <span className="b3d-stop-diamond">
                        <span className="b3d-stop-diamond-num">{idx + 1}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Lane 2: Lyrics blocks */}
              <div className="b3d-lane b3d-lane-lyrics">
                <div
                  className="b3d-lane-track-bg b3d-lyrics-drag-bg"
                  style={{ width: trackWidth }}
                  onPointerDown={handleLyricsLaneDown}
                  onPointerMove={handleLyricsLaneMove}
                  onPointerUp={handleLyricsLaneUp}
                  onPointerCancel={handleLyricsLaneUp}
                  title="Drag across empty space to type lyrics"
                >
                  {rangeSel && (
                    <div
                      className="b3d-range-selection"
                      style={{
                        left: rangeSel.start * pxPerSec,
                        width: Math.max(8, (rangeSel.end - rangeSel.start) * pxPerSec),
                      }}
                    />
                  )}
                </div>
                {lyrics.map((line) => {
                  const left = line.start * pxPerSec;
                  const width = Math.max(30, (line.end - line.start) * pxPerSec);
                  const active = selectedLyricId === line.lineId;
                  return (
                    <button
                      key={line.lineId}
                      type="button"
                      onClick={() => {
                        onSelectLyric(line.lineId);
                        onSeek(line.start);
                        scrollToTime(line.start);
                      }}
                      className={`b3d-lyric-block ${active ? 'is-selected' : ''} ${line.hidden ? 'is-hidden' : ''}`}
                      style={{ left: `calc(50% + ${left}px)`, width }}
                      title={line.hidden ? `Hidden: ${line.text}` : line.text}
                    >
                      {line.hidden ? (
                        <EyeOff className="h-3 w-3 shrink-0 opacity-70" />
                      ) : (
                        <Eye className="h-3 w-3 shrink-0 opacity-70" />
                      )}
                      <span className="truncate">{line.hidden ? 'Hidden' : line.text}</span>
                    </button>
                  );
                })}
              </div>

              {/* Lane 3: Audio waveform */}
              <div className="b3d-lane b3d-lane-audio">
                <div className="b3d-lane-track-bg" style={{ width: trackWidth }}>
                  <canvas
                    ref={waveCanvasRef}
                    className="b3d-wave-canvas"
                    style={{ width: trackWidth, height: 42 }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Centered time marker line + large >=44px interactive grab handle */}
          <div className="b3d-playhead" aria-hidden="true">
            <button
              type="button"
              aria-label="Drag time marker"
              data-testid="board3d-marker-handle"
              onPointerDown={handleMarkerHandleDown}
              onPointerMove={handleMarkerHandleMove}
              onPointerUp={handleMarkerHandleUp}
              onPointerCancel={handleMarkerHandleUp}
              className="b3d-playhead-handle"
            >
              <span className="b3d-playhead-cap" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
