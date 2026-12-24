import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Diamond,
  ImagePlus,
  Music,
  Pause,
  Play,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BoardCameraKeyframe, Project } from '../../types/project';
import { playbackClock } from '../../engine/playbackClock';
import { sanitizeLyricText } from '../../engine/lyricText';
import { readCameraZoom } from '../../engine/boardCamera';
import { pointerToTime, timeToPixels } from '../../engine/timelineRules';

interface BoardTimelineProps {
  project: Project;
  camera: BoardCameraKeyframe;
  editMode: 'board' | 'camera';
  onSetMode: (mode: 'board' | 'camera') => void;
  onSetCamera: (patch: Partial<BoardCameraKeyframe>, history?: boolean) => void;
  onAddPhoto: () => void;
  onOpenImport: () => void;
  onToast: (message: string) => void;
}

const LABEL_W = 68;
const RULER_H = 22;
const LANE_H = 28;

const formatShortTime = (time: number) => {
  const safe = Math.max(0, Number.isFinite(time) ? time : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

export function BoardTimeline({
  project,
  camera,
  editMode,
  onSetMode,
  onSetCamera,
  onAddPhoto,
  onOpenImport,
  onToast,
}: BoardTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(390);
  const [pps, setPps] = useState(44);
  const [displayTime, setDisplayTime] = useState(playbackClock.getTime());
  const [playing, setPlaying] = useState(playbackClock.isPlaying());

  const totalDuration = Math.max(10, project.duration);
  const minPps = Math.max(8, (viewportWidth - LABEL_W - 24) / totalDuration);
  const safePps = Math.max(minPps, Math.min(260, pps));
  const trackWidth = Math.max(viewportWidth - LABEL_W, Math.ceil((totalDuration + 2) * safePps));
  const cameraZoom = readCameraZoom(camera);

  // Measure available width
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewportWidth(el.clientWidth));
    ro.observe(el);
    setViewportWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [collapsed]);

  // Smooth playhead movement without re-rendering per frame
  useEffect(() => {
    let lastUi = 0;
    const update = (time: number, isPlaying: boolean, forceUi = false) => {
      const px = timeToPixels(time, safePps);
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translate3d(${LABEL_W + px}px, 0, 0)`;
      }
      if (isPlaying && scrollRef.current && !userScrolledRef.current && !scrubbingRef.current) {
        const el = scrollRef.current;
        const visibleW = el.clientWidth - LABEL_W;
        if (px > el.scrollLeft + visibleW - 36 || px < el.scrollLeft) {
          el.scrollLeft = Math.max(0, px - visibleW * 0.25);
        }
      }
      const now = performance.now();
      if (forceUi || !isPlaying || now - lastUi > 70) {
        lastUi = now;
        setDisplayTime(time);
        setPlaying(isPlaying);
      }
    };
    update(playbackClock.getTime(), playbackClock.isPlaying(), true);
    return playbackClock.subscribe((time, state) => update(time, state.playing, Boolean(state.seeking)));
  }, [safePps, collapsed]);

  // Group lyric clips into line blocks for the Lyrics lane
  const lyricLines = useMemo(() => {
    const clips = project.tracks
      .filter((t) => t.type === 'text')
      .flatMap((t) => t.clips)
      .sort((a, b) => a.start - b.start);
    const groups = new Map<string, { id: string; start: number; end: number; text: string; enabled: boolean }>();
    for (const clip of clips) {
      const key = clip.lineId || clip.id;
      const wordEnabled = Boolean(project.board.wordStates[clip.id]?.enabled);
      const wordText = sanitizeLyricText(clip.text || clip.name);
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          id: key,
          start: clip.start,
          end: clip.start + clip.duration,
          text: wordText,
          enabled: wordEnabled,
        });
      } else {
        existing.start = Math.min(existing.start, clip.start);
        existing.end = Math.max(existing.end, clip.start + clip.duration);
        existing.text = `${existing.text} ${wordText}`.trim();
        existing.enabled = existing.enabled || wordEnabled;
      }
    }
    return [...groups.values()];
  }, [project.tracks, project.board.wordStates]);

  const cameraKeys = useMemo(
    () => [...project.board.cameraKeyframes].sort((a, b) => a.time - b.time),
    [project.board.cameraKeyframes]
  );

  const tickStep = safePps > 110 ? 1 : safePps > 45 ? 2 : safePps > 18 ? 5 : 10;
  const ticks: number[] = [];
  for (let t = 0; t <= totalDuration + 1; t += tickStep) {
    ticks.push(Number(t.toFixed(1)));
  }

  const seekFromPointer = (clientX: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = pointerToTime(clientX, rect.left + LABEL_W, el.scrollLeft, safePps);
    playbackClock.seek(Math.max(0, Math.min(project.duration, t)));
  };

  const handleRulerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    seekFromPointer(e.clientX);
  };

  const handleRulerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekFromPointer(e.clientX);
  };

  const handleRulerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scrubbingRef.current = false;
  };

  const zoomTimeline = (factor: number) => {
    const next = Math.max(minPps, Math.min(260, safePps * factor));
    const t = playbackClock.getTime();
    setPps(next);
    requestAnimationFrame(() => {
      if (!scrollRef.current) return;
      const half = Math.max(0, (scrollRef.current.clientWidth - LABEL_W) / 2);
      scrollRef.current.scrollLeft = Math.max(0, timeToPixels(t, next) - half);
    });
  };

  const waveformPeaks = project.song?.waveformPeaks;

  return (
    <section
      aria-label="Board timeline"
      data-testid="board-timeline"
      className="board-timeline-panel shrink-0 border-t border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)]"
    >
      {/* Compact Transport & Controls Header */}
      <div className="flex h-12 items-center justify-between gap-2 px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            aria-label={playing ? 'Pause' : 'Play'}
            data-testid="board-play-btn"
            onClick={() => playbackClock.toggle()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] transition-transform active:scale-95"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>

          <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-[var(--m3-on-surface)]">
            {formatShortTime(displayTime)}
            <span className="text-[var(--m3-outline)]"> / {formatShortTime(project.duration)}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="board-timeline-add-photo"
            onClick={onAddPhoto}
            title="Add photo"
            className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--m3-primary-container)] px-2.5 text-[11px] font-semibold text-[var(--m3-on-primary-container)]"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Photo</span>
          </button>

          <button
            type="button"
            data-testid="board-set-camera-btn"
            onClick={() => {
              onSetMode('camera');
              onSetCamera(
                { x: camera.x, y: camera.y, scale: cameraZoom, zoom: cameraZoom, rotation: camera.rotation },
                true
              );
              onToast(`Camera keyframe saved at ${formatShortTime(playbackClock.getTime())}`);
            }}
            title="Save camera keyframe at playhead"
            className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
              editMode === 'camera'
                ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                : 'bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface)]'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Set cam</span>
          </button>

          {!collapsed && (
            <>
              <button
                type="button"
                aria-label="Zoom out timeline"
                onClick={() => zoomTimeline(0.75)}
                className="hidden h-8 w-8 items-center justify-center rounded-full bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)] sm:flex"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom in timeline"
                onClick={() => zoomTimeline(1.35)}
                className="hidden h-8 w-8 items-center justify-center rounded-full bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)] sm:flex"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            aria-label={collapsed ? 'Expand timeline' : 'Collapse timeline'}
            aria-expanded={!collapsed}
            data-testid="board-timeline-toggle"
            onClick={() => setCollapsed((c) => !c)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)]"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Scrollable Multi-Lane Board Timeline */}
      {!collapsed && (
        <div
          ref={scrollRef}
          onScroll={() => {
            if (playbackClock.isPlaying()) {
              userScrolledRef.current = true;
              if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
              scrollTimerRef.current = setTimeout(() => {
                userScrolledRef.current = false;
              }, 1400);
            }
          }}
          className="relative overflow-x-auto overflow-y-hidden border-t border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-dim)]"
        >
          <div style={{ width: LABEL_W + trackWidth }} className="relative select-none">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerDown}
              onPointerMove={handleRulerMove}
              onPointerUp={handleRulerUp}
              onPointerCancel={handleRulerUp}
              style={{ height: RULER_H }}
              className="flex cursor-ew-resize touch-none border-b border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-container-low)]"
            >
              <div
                style={{ width: LABEL_W }}
                className="sticky left-0 z-20 flex shrink-0 items-center border-r border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-low)] px-2 font-mono text-[9px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]"
              >
                Time
              </div>
              <div className="relative flex-1">
                {ticks.map((t) => (
                  <div
                    key={t}
                    style={{ left: timeToPixels(t, safePps) }}
                    className="absolute inset-y-0 border-l border-[var(--m3-outline-variant)]/70 pl-1 font-mono text-[9px] leading-[22px] text-[var(--m3-outline)]"
                  >
                    {formatShortTime(t)}
                  </div>
                ))}
              </div>
            </div>

            {/* Camera Keyframes Lane */}
            <div
              style={{ height: LANE_H }}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                seekFromPointer(e.clientX);
              }}
              className="flex border-b border-[var(--m3-outline-variant)]/40"
            >
              <div
                style={{ width: LABEL_W }}
                className="sticky left-0 z-20 flex shrink-0 items-center gap-1 border-r border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-low)] px-2 text-[10px] font-medium text-[var(--m3-on-surface-variant)]"
              >
                <Camera className="h-3 w-3 text-[var(--m3-primary)]" />
                <span>Cam</span>
              </div>
              <div className="relative flex-1">
                {/* Connecting span between first and last camera keyframe */}
                {cameraKeys.length >= 2 && (
                  <div
                    style={{
                      left: timeToPixels(cameraKeys[0].time, safePps),
                      width: Math.max(
                        4,
                        timeToPixels(cameraKeys[cameraKeys.length - 1].time - cameraKeys[0].time, safePps)
                      ),
                    }}
                    className="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[var(--m3-primary)]/30"
                  />
                )}
                {cameraKeys.map((kf) => {
                  const isNear = Math.abs(kf.time - displayTime) < 0.2;
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      title={`Camera @ ${formatShortTime(kf.time)} (${Math.round(readCameraZoom(kf) * 100)}%)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        playbackClock.seek(kf.time);
                        onSetMode('camera');
                      }}
                      style={{ left: timeToPixels(kf.time, safePps) - 10 }}
                      className={`absolute top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-transparent p-0 transition-transform active:scale-110 ${
                        isNear ? 'text-[var(--m3-primary)] scale-110' : 'text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      <Diamond className="h-3.5 w-3.5" fill="currentColor" />
                    </button>
                  );
                })}
                {cameraKeys.length === 0 && (
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--m3-outline)]">
                    Tap Set cam to add camera moves
                  </span>
                )}
              </div>
            </div>

            {/* Lyrics Lane */}
            <div style={{ height: LANE_H }} className="flex border-b border-[var(--m3-outline-variant)]/40">
              <div
                style={{ width: LABEL_W }}
                className="sticky left-0 z-20 flex shrink-0 items-center border-r border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-low)] px-2 text-[10px] font-medium text-[var(--m3-on-surface-variant)]"
              >
                Lyrics
              </div>
              <div className="relative flex-1">
                {lyricLines.map((line) => {
                  const left = timeToPixels(line.start, safePps);
                  const width = Math.max(12, timeToPixels(line.end - line.start, safePps));
                  const isActive = displayTime >= line.start && displayTime < line.end;
                  return (
                    <button
                      key={line.id}
                      type="button"
                      onClick={() => playbackClock.seek(line.start)}
                      style={{ left, width }}
                      title={line.text}
                      className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded-[6px] border px-1.5 text-left text-[10px] font-medium transition-colors ${
                        line.enabled
                          ? isActive
                            ? 'border-[var(--m3-primary)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                            : 'border-[var(--m3-primary)]/45 bg-[var(--m3-primary-container)]/50 text-[var(--m3-on-surface)]'
                          : isActive
                            ? 'border-[var(--m3-outline)] bg-[var(--m3-surface-container-highest)] text-[var(--m3-on-surface)]'
                            : 'border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      <span className="truncate">{line.text}</span>
                    </button>
                  );
                })}
                {lyricLines.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="absolute left-2 top-1/2 -translate-y-1/2 border-0 bg-transparent p-0 text-[10px] font-medium text-[var(--m3-primary)] hover:underline"
                  >
                    + Import lyrics
                  </button>
                )}
              </div>
            </div>

            {/* Audio / Waveform Lane */}
            <div style={{ height: LANE_H }} className="flex">
              <div
                style={{ width: LABEL_W }}
                className="sticky left-0 z-20 flex shrink-0 items-center gap-1 border-r border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-low)] px-2 text-[10px] font-medium text-[var(--m3-on-surface-variant)]"
              >
                <Music className="h-3 w-3 text-[var(--m3-secondary)]" />
                <span>Audio</span>
              </div>
              <div className="relative flex-1" onClick={(e) => seekFromPointer(e.clientX)}>
                {project.song ? (
                  <div
                    style={{ left: 0, width: Math.max(24, timeToPixels(project.duration, safePps)) }}
                    className="absolute inset-y-1 flex items-center overflow-hidden rounded-[6px] border border-[var(--m3-secondary)]/45 bg-[var(--m3-secondary-container)]/45 px-1.5"
                  >
                    {waveformPeaks && waveformPeaks.length > 0 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center gap-px opacity-55"
                      >
                        {waveformPeaks.map((peak, i) => (
                          <span
                            key={i}
                            className="min-w-[1px] flex-1 rounded-full bg-[var(--m3-secondary)]"
                            style={{ height: `${Math.max(12, Math.min(95, Math.round(peak * 100)))}%` }}
                          />
                        ))}
                      </div>
                    )}
                    <span className="relative z-10 truncate text-[10px] font-medium text-[var(--m3-on-surface)]">
                      {project.song.title}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="absolute left-2 top-1/2 -translate-y-1/2 border-0 bg-transparent p-0 text-[10px] font-medium text-[var(--m3-primary)] hover:underline"
                  >
                    + Add song
                  </button>
                )}
              </div>
            </div>

            {/* Playhead Indicator Line */}
            <div
              ref={playheadRef}
              style={{ transform: `translate3d(${LABEL_W}px, 0, 0)` }}
              className="pointer-events-none absolute inset-y-0 left-0 z-30 w-px bg-[var(--m3-primary)]"
            >
              <div className="-ml-[5px] h-2.5 w-2.5 rounded-full border border-[var(--m3-on-primary)] bg-[var(--m3-primary)]" />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
