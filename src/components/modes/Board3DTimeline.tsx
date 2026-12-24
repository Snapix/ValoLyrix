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
import {
  countShownWords,
  filterVisibleWordWindow,
  flattenBoardWords,
  type FlattenedBoardWord,
} from '../../engine/boardLyricsMath';
import { playbackClock } from '../../engine/playbackClock';

interface Board3DTimelineProps {
  duration: number;
  stops: Board3DCameraStop[];
  lyrics: Board2DLyricLine[];
  waveform: number[];
  selectedStopId: string | null;
  selectedWordId: string | null;
  loopRange: { start: number; end: number; stopId: string } | null;
  onSelectStop: (stopId: string | null) => void;
  onUpdateStopView: (stopId: string) => void;
  onMoveStop: (stopId: string, newTime: number) => void;
  onChangeStopSmoothness: (stopId: string, smoothness: BoardSmoothness) => void;
  onDuplicateStop: (stopId: string) => void;
  onDeleteStop: (stopId: string) => void;
  onPreviewPart: (stopId: string) => void;
  onClearLoop: () => void;
  onSelectWord: (wordId: string) => void;
  onShowLineWords: (lineId: string) => void;
  onShowAllWords: () => void;
  onHideAllWords: () => void;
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
  selectedWordId,
  loopRange,
  onSelectStop,
  onUpdateStopView,
  onMoveStop,
  onChangeStopSmoothness,
  onDuplicateStop,
  onDeleteStop,
  onPreviewPart,
  onClearLoop,
  onSelectWord,
  onShowLineWords,
  onShowAllWords,
  onHideAllWords,
  onTypeLyricsRange,
  onSeek,
}: Board3DTimelineProps) {
  const [playing, setPlaying] = useState(playbackClock.isPlaying());
  const [timeDisplay, setTimeDisplay] = useState(playbackClock.getTime());
  const [pxPerSec, setPxPerSec] = useState(112);
  const [showSpotMenu, setShowSpotMenu] = useState(false);
  const [previewStops, setPreviewStops] = useState<Record<string, number>>({});
  const [rangeSel, setRangeSel] = useState<{ start: number; end: number } | null>(null);
  const [typedText, setTypedText] = useState('');
  const [scrollWindow, setScrollWindow] = useState({ left: 0, width: 600 });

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

  const flatWords = useMemo<FlattenedBoardWord[]>(() => flattenBoardWords(lyrics), [lyrics]);
  const wordCounts = useMemo(() => countShownWords(lyrics), [lyrics]);

  // Virtualize the Words lane & compute collision-free chip positions
  const visibleWordChips = useMemo(() => {
    const pps = Math.max(12, pxPerSec);
    const halfView = scrollWindow.width / 2;
    const startSec = Math.max(0, (scrollWindow.left - halfView) / pps - 2.5);
    const endSec = (scrollWindow.left + scrollWindow.width - halfView) / pps + 2.5;
    const windowItems = filterVisibleWordWindow(flatWords, startSec, endSec);

    let row0End = -Infinity;
    let row1End = -Infinity;
    const chips: Array<{
      item: FlattenedBoardWord;
      label: string;
      left: number;
      width: number;
      row: 'full' | 'top' | 'bottom';
    }> = [];

    for (let i = 0; i < windowItems.length; i++) {
      const item = windowItems[i];
      const label = item.text.replace(/\s+/g, ' ').trim() || item.text;
      const idealLeft = item.start * pps;
      const rawWidth = Math.max(32, (item.end - item.start) * pps - 2);
      const next = windowItems[i + 1];
      const nextLeft = next ? next.start * pps : Infinity;

      // Full-height chip whenever adjacent words don't crowd it
      if (idealLeft >= Math.max(row0End, row1End) + 2 && idealLeft + rawWidth + 2 <= nextLeft) {
        row0End = idealLeft + rawWidth;
        row1End = idealLeft + rawWidth;
        chips.push({ item, label, left: idealLeft, width: rawWidth, row: 'full' });
      } else if (idealLeft >= row0End + 2) {
        row0End = idealLeft + rawWidth;
        chips.push({ item, label, left: idealLeft, width: rawWidth, row: 'top' });
      } else if (idealLeft >= row1End + 2) {
        row1End = idealLeft + rawWidth;
        chips.push({ item, label, left: idealLeft, width: rawWidth, row: 'bottom' });
      } else if (row0End <= row1End) {
        const left = row0End + 2;
        const w = Math.max(30, Math.min(rawWidth, 44));
        row0End = left + w;
        chips.push({ item, label, left, width: w, row: 'top' });
      } else {
        const left = row1End + 2;
        const w = Math.max(30, Math.min(rawWidth, 44));
        row1End = left + w;
        chips.push({ item, label, left, width: w, row: 'bottom' });
      }
    }
    return chips;
  }, [flatWords, pxPerSec, scrollWindow.left, scrollWindow.width]);

  // Active line id for "Show this line" button (prefer selected word's line, else line at marker)
  const activeLineId = useMemo(() => {
    if (selectedWordId) {
      const match = flatWords.find((w) => w.id === selectedWordId);
      if (match) return match.lineId;
    }
    const atTime = lyrics.find((l) => timeDisplay >= l.start - 0.1 && timeDisplay <= l.end + 0.15);
    if (atTime) return atTime.lineId;
    const upcoming = lyrics.find((l) => l.start >= timeDisplay);
    return upcoming?.lineId ?? lyrics[0]?.lineId ?? null;
  }, [selectedWordId, flatWords, lyrics, timeDisplay]);

  const ticks = useMemo(() => {
    const out: number[] = [];
    const minPxPerLabel = 56;
    const rawStep = minPxPerLabel / pxPerSec;
    const candidates = [1, 2, 5, 10, 15, 30, 60];
    const step = candidates.find((c) => c >= rawStep) ?? 60;
    for (let t = 0; t <= safeDuration; t += step) out.push(t);
    return out;
  }, [safeDuration, pxPerSec]);

  const updateScrollWindow = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    setScrollWindow((prev) => {
      const nextLeft = scroller.scrollLeft;
      const nextW = scroller.clientWidth || 600;
      if (Math.abs(prev.left - nextLeft) < 12 && Math.abs(prev.width - nextW) < 12) return prev;
      return { left: nextLeft, width: nextW };
    });
  }, []);

  const scrollToTime = useCallback(
    (t: number) => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const target = t * pxPerSecRef.current;
      if (Math.abs(scroller.scrollLeft - target) > 0.75) {
        scroller.scrollLeft = target;
        updateScrollWindow();
      }
    },
    [updateScrollWindow],
  );

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    updateScrollWindow();
    const ro = new ResizeObserver(updateScrollWindow);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [updateScrollWindow]);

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

  useEffect(() => {
    let lastUiTick = 0;
    return playbackClock.subscribe((t, snap) => {
      setPlaying(snap.playing);
      if (scrubRef.current && document.activeElement !== scrubRef.current) {
        scrubRef.current.value = String(t);
      }
      if (
        !isUserPanningLanesRef.current &&
        !isScrubbingRulerRef.current &&
        !isDraggingHandleRef.current &&
        !dragStopRef.current &&
        !dragRangeRef.current
      ) {
        scrollToTime(t);
      }
      const now = performance.now();
      if (!snap.playing || now - lastUiTick > 80) {
        lastUiTick = now;
        setTimeDisplay(t);
      }
    });
  }, [scrollToTime]);

  useEffect(() => {
    const el = timelineRootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.18 : 0.85;
        setPxPerSec((prev) => Math.max(MIN_PX_PER_SEC, Math.min(MAX_PX_PER_SEC, Math.round(prev * factor))));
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

  const clientXToTime = (clientX: number): number => {
    const scroller = scrollRef.current;
    if (!scroller) return playbackClock.getTime();
    const rect = scroller.getBoundingClientRect();
    const offsetInTrack = clientX - rect.left + scroller.scrollLeft - rect.width / 2;
    const raw = offsetInTrack / pxPerSecRef.current;
    return Math.max(0, Math.min(safeDurationRef.current, Number(raw.toFixed(2))));
  };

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

  const handleWordsLaneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startT = clientXToTime(e.clientX);
    dragRangeRef.current = { startTime: startT, originClientX: e.clientX };
    setRangeSel({ start: startT, end: Math.min(safeDuration, Number((startT + 0.5).toFixed(2))) });
  };

  const handleWordsLaneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRangeRef.current;
    if (!drag) return;
    const t = clientXToTime(e.clientX);
    const start = Math.min(drag.startTime, t);
    const end = Math.max(drag.startTime, t);
    setRangeSel({ start, end: Math.max(start + 0.35, end) });
  };

  const handleWordsLaneUp = (e: React.PointerEvent<HTMLDivElement>) => {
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
      {selectedStop && showSpotMenu && (
        <div className="b3d-spot-menu" role="toolbar" aria-label="Camera spot actions">
          <button type="button" onClick={() => onUpdateStopView(selectedStop.id)} className="b3d-spot-act">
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

          <button type="button" onClick={() => onPreviewPart(selectedStop.id)} className="b3d-spot-act">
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
            placeholder="Type words for this spot..."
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

      {/* Transport + time marker scrubber + word count & bulk Show/Hide bar */}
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
          <button type="button" onClick={onClearLoop} className="b3d-loop-pill" title="Stop looping">
            <Repeat className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{loopRange.start.toFixed(1)}–{loopRange.end.toFixed(1)}s</span>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Words status & bulk actions row */}
      {wordCounts.total > 0 && (
        <div className="b3d-words-status-bar" data-testid="board3d-words-status">
          <span className="b3d-words-count tabular-nums" data-testid="board3d-words-count">
            {wordCounts.shown} of {wordCounts.total} words shown
          </span>
          <div className="b3d-words-bulk">
            {activeLineId && (
              <button
                type="button"
                onClick={() => onShowLineWords(activeLineId)}
                className="b3d-spot-act"
                data-testid="board3d-show-line"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Show this line</span>
              </button>
            )}
            <button
              type="button"
              onClick={onShowAllWords}
              className="b3d-spot-act"
              data-testid="board3d-show-all-words"
            >
              <span>Show all</span>
            </button>
            {wordCounts.shown > 0 && (
              <button
                type="button"
                onClick={onHideAllWords}
                className="b3d-spot-act"
                data-testid="board3d-hide-all-words"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Hide all</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Single timeline with three named lanes: Camera, Words, Audio */}
      <div className="b3d-lanes-shell">
        <div className="b3d-lane-labels" style={{ width: LANE_LABEL_W }}>
          <div className="b3d-ruler-corner" />
          <div className="b3d-lane-label">Camera</div>
          <div className="b3d-lane-label">Words</div>
          <div className="b3d-lane-label">Audio</div>
        </div>

        <div className="b3d-lanes-viewport">
          <div
            ref={scrollRef}
            className="b3d-lanes-scroll"
            onScroll={updateScrollWindow}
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
              <div className="b3d-track-stage" style={{ position: 'relative', width: trackWidth, height: '100%', display: 'flex', flexDirection: 'column' }}>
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
                    style={{ left: t * pxPerSec }}
                  >
                    <span>{t}s</span>
                  </div>
                ))}
              </div>

              {/* Lane 1: Camera spots */}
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
                      style={{ left: t * pxPerSec }}
                    >
                      <span className="b3d-stop-diamond">
                        <span className="b3d-stop-diamond-num">{idx + 1}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Lane 2: Virtualized Words chips (dimmed + dashed = hidden, solid = shown, active highlighted) */}
              <div className="b3d-lane b3d-lane-words" data-testid="board3d-words-lane">
                <div
                  className="b3d-lane-track-bg b3d-lyrics-drag-bg"
                  style={{ width: trackWidth }}
                  onPointerDown={handleWordsLaneDown}
                  onPointerMove={handleWordsLaneMove}
                  onPointerUp={handleWordsLaneUp}
                  onPointerCancel={handleWordsLaneUp}
                  title="Drag across empty space to type words"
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
                {visibleWordChips.map(({ item, label, left, width, row }) => {
                  const isSelected = selectedWordId === item.id;
                  const isActiveAtTime = timeDisplay >= item.start && timeDisplay <= item.end;
                  const rowCls = row === 'top' ? 'is-row-top' : row === 'bottom' ? 'is-row-bottom' : '';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid="board3d-word-chip"
                      onClick={() => {
                        onSelectWord(item.id);
                        onSeek(item.start);
                        scrollToTime(item.start);
                      }}
                      className={`b3d-word-chip ${rowCls} ${item.shown ? 'is-shown' : 'is-hidden'} ${isSelected ? 'is-selected' : ''} ${isActiveAtTime ? 'is-active-time' : ''}`}
                      style={{ left, width }}
                      title={item.shown ? `${label} (shown)` : `${label} (hidden — tap to select)`}
                    >
                      <span className="truncate">{label}</span>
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
          </div>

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
