import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  CopyPlus,
  Diamond,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Maximize,
  Scissors,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { playbackClock } from '../../engine/playbackClock';
import { pointerToTime, snapTime, timeToPixels } from '../../engine/timelineRules';
import type { Clip, Keyframe, Track } from '../../types/project';

interface TimelinePanelProps {
  isMobile?: boolean;
}

const LABEL_COL_W = 108;
const RULER_H = 26;
const DESKTOP_TRACK_H = 44;
const MOBILE_TRACK_H = 38;

export function TimelinePanel({ isMobile = false }: TimelinePanelProps) {
  const trackHeight = isMobile ? MOBILE_TRACK_H : DESKTOP_TRACK_H;
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedKeyframeId = useProjectStore((s) => s.selectedKeyframeId);
  const snapEnabled = useProjectStore((s) => s.snapEnabled);
  const pixelsPerSecond = useProjectStore((s) => s.pixelsPerSecond);
  const cutoutJobs = useProjectStore((s) => s.cutoutJobs);

  const selectClip = useProjectStore((s) => s.selectClip);
  const selectKeyframe = useProjectStore((s) => s.selectKeyframe);
  const setSnapEnabled = useProjectStore((s) => s.setSnapEnabled);
  const setPixelsPerSecond = useProjectStore((s) => s.setPixelsPerSecond);
  const moveClip = useProjectStore((s) => s.moveClip);
  const splitClipAtPlayhead = useProjectStore((s) => s.splitClipAtPlayhead);
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const copySelectedClip = useProjectStore((s) => s.copySelectedClip);
  const duplicateClip = useProjectStore((s) => s.duplicateClip);
  const toggleTrackVisible = useProjectStore((s) => s.toggleTrackVisible);
  const toggleTrackLocked = useProjectStore((s) => s.toggleTrackLocked);
  const updateClipKeyframe = useProjectStore((s) => s.updateClipKeyframe);
  const deleteClipKeyframe = useProjectStore((s) => s.deleteClipKeyframe);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const importPhotoFiles = useProjectStore((s) => s.importPhotoFiles);

  const scrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewportWidth, setViewportWidth] = useState(800);
  const [scrollLeft, setScrollLeft] = useState(0);

  const dragClipRef = useRef<{
    clipId: string;
    mode: 'move' | 'trim-left' | 'trim-right';
    startX: number;
    initStart: number;
    initDur: number;
  } | null>(null);

  const dragKfRef = useRef<{
    clipId: string;
    kfId: string;
    startX: number;
    initTime: number;
  } | null>(null);

  const scrubbingRef = useRef(false);
  const pinchZoomRef = useRef<{ dist: number; initPps: number } | null>(null);

  const totalDuration = Math.max(10, project.duration);
  const minZoom = Math.max(8, (viewportWidth - (isMobile ? 40 : LABEL_COL_W + 40)) / totalDuration);
  const maxZoom = 420;
  const pps = Math.max(minZoom, Math.min(maxZoom, pixelsPerSecond));
  const timelineWidth = Math.max(viewportWidth, Math.ceil((totalDuration + 4) * pps));

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewportWidth(el.clientWidth));
    ro.observe(el);
    setViewportWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Subscribe to master playback clock — move playhead directly via DOM transform (zero React re-renders per frame)
  useEffect(() => {
    const updatePlayhead = (time: number, playing: boolean) => {
      const px = timeToPixels(time, pps);
      if (isMobile) {
        if (scrollRef.current && playing && !scrubbingRef.current) {
          scrollRef.current.scrollLeft = px;
        }
      } else {
        if (playheadRef.current) {
          playheadRef.current.style.transform = `translate3d(${LABEL_COL_W + px}px, 0, 0)`;
        }
        if (playing && scrollRef.current && !userScrolledRef.current) {
          const el = scrollRef.current;
          const visibleW = el.clientWidth - LABEL_COL_W;
          if (px > el.scrollLeft + visibleW - 40 || px < el.scrollLeft) {
            el.scrollLeft = Math.max(0, px - visibleW * 0.25);
          }
        }
      }
    };

    updatePlayhead(playbackClock.getTime(), playbackClock.isPlaying());
    return playbackClock.subscribe((time, snap) => updatePlayhead(time, snap.playing));
  }, [pps, isMobile]);

  // Snap candidates: clip edges, playhead, lyric line starts
  const snapCandidates = useMemo(() => {
    const set = new Set<number>([0, playbackClock.getTime()]);
    for (const t of project.tracks) {
      for (const c of t.clips) {
        if (c.type === 'camera') continue;
        set.add(c.start);
        set.add(c.start + c.duration);
      }
    }
    return [...set];
  }, [project.tracks]);

  const zoomCenteredOnPlayhead = (nextPps: number) => {
    const clamped = Math.max(minZoom, Math.min(maxZoom, nextPps));
    const t = playbackClock.getTime();
    setPixelsPerSecond(clamped);
    requestAnimationFrame(() => {
      if (!scrollRef.current) return;
      if (isMobile) {
        scrollRef.current.scrollLeft = timeToPixels(t, clamped);
      } else {
        const half = Math.max(0, (scrollRef.current.clientWidth - LABEL_COL_W) / 2);
        scrollRef.current.scrollLeft = Math.max(0, timeToPixels(t, clamped) - half);
      }
    });
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    const rect = el.getBoundingClientRect();
    const offsetLeft = isMobile ? rect.left + rect.width / 2 : rect.left + LABEL_COL_W;
    const t = pointerToTime(e.clientX, offsetLeft, el.scrollLeft, pps);
    playbackClock.seek(t);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current || !scrollRef.current) return;
    const rect = scrollRef.current.getBoundingClientRect();
    const offsetLeft = isMobile ? rect.left + rect.width / 2 : rect.left + LABEL_COL_W;
    const t = pointerToTime(e.clientX, offsetLeft, scrollRef.current.scrollLeft, pps);
    playbackClock.seek(t);
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scrubbingRef.current = false;
  };

  // Clip drag & trim handlers using pointer capture
  const startClipDrag = (
    e: React.PointerEvent,
    clip: Clip,
    mode: 'move' | 'trim-left' | 'trim-right'
  ) => {
    e.stopPropagation();
    selectClip(clip.id);
    if (clip.locked || clip.type === 'camera') return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    beginGesture();
    dragClipRef.current = {
      clipId: clip.id,
      mode,
      startX: e.clientX,
      initStart: clip.start,
      initDur: clip.duration,
    };
  };

  const handleTimelinePointerMove = (e: React.PointerEvent) => {
    if (dragClipRef.current) {
      const d = dragClipRef.current;
      const dt = (e.clientX - d.startX) / pps;
      const disableSnap = !snapEnabled || e.altKey;
      if (d.mode === 'move') {
        const rawStart = Math.max(0, d.initStart + dt);
        const snapped = snapTime(rawStart, snapCandidates, pps, 8, disableSnap);
        moveClip(d.clipId, snapped, d.initDur, false);
      } else if (d.mode === 'trim-right') {
        const rawEnd = Math.max(d.initStart + 0.1, d.initStart + d.initDur + dt);
        const snappedEnd = snapTime(rawEnd, snapCandidates, pps, 8, disableSnap);
        moveClip(d.clipId, d.initStart, Math.max(0.1, snappedEnd - d.initStart), false);
      } else if (d.mode === 'trim-left') {
        const maxStart = d.initStart + d.initDur - 0.1;
        const rawStart = Math.max(0, Math.min(maxStart, d.initStart + dt));
        const snappedStart = snapTime(rawStart, snapCandidates, pps, 8, disableSnap);
        const nextDur = d.initStart + d.initDur - snappedStart;
        moveClip(d.clipId, snappedStart, Math.max(0.1, nextDur), false);
      }
      return;
    }

    if (dragKfRef.current) {
      const k = dragKfRef.current;
      const dt = (e.clientX - k.startX) / pps;
      const nextTime = Math.max(0, k.initTime + dt);
      updateClipKeyframe(k.clipId, k.kfId, { time: Number(nextTime.toFixed(3)) }, false);
    }
  };

  const handleTimelinePointerUp = () => {
    if (dragClipRef.current || dragKfRef.current) {
      dragClipRef.current = null;
      dragKfRef.current = null;
      commitGesture();
    }
  };

  // Virtualized horizontal window
  const visStartTime = Math.max(0, (scrollLeft - 200) / pps);
  const visEndTime = (scrollLeft + viewportWidth + 400) / pps;

  // When zoomed out far (< 28 px/s), group lyric words into single line blocks
  const groupWordsByLine = pps < 28;

  const renderTrackClips = (track: Track) => {
    if (track.type === 'camera') {
      const camClip = track.clips[0];
      if (!camClip) return null;
      return (
        <div
          onClick={() => selectClip(camClip.id)}
          className={`relative h-full w-full cursor-pointer ${
            selectedClipId === camClip.id ? 'bg-bg-active' : 'bg-bg-base'
          }`}
        >
          {selectedClipId === camClip.id && (() => {
            const groups: { time: number; keyframes: Keyframe[] }[] = [];
            [...camClip.keyframes].sort((a, b) => a.time - b.time).forEach((kf) => {
              const last = groups[groups.length - 1];
              if (last && (kf.time - last.time) * pps < 18) last.keyframes.push(kf);
              else groups.push({ time: kf.time, keyframes: [kf] });
            });
            return groups.map((group) => {
              const kf = group.keyframes[0];
              return (
                <button
                  key={kf.id}
                  type="button"
                  title={group.keyframes.length > 1 ? `${group.keyframes.length} camera keyframes grouped near ${group.time.toFixed(2)}s` : `Camera keyframe @ ${kf.time.toFixed(2)}s (zoom ${kf.zoom ?? 1}x)`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    selectClip(camClip.id);
                    selectKeyframe(kf.id);
                    playbackClock.seek(kf.time);
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    beginGesture();
                    dragKfRef.current = { clipId: camClip.id, kfId: kf.id, startX: e.clientX, initTime: kf.time };
                  }}
                  style={{ left: timeToPixels(group.time, pps) - 8 }}
                  className="absolute top-1/2 z-10 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center border-0 bg-transparent p-0 text-white"
                >
                  <Diamond className="h-4 w-4" fill="currentColor" />
                  {group.keyframes.length > 1 && <span className="absolute -right-2 -top-2 min-w-4 border border-border-strong bg-black px-0.5 text-[9px] leading-3 text-white">{group.keyframes.length}</span>}
                </button>
              );
            });
          })()}
        </div>
      );
    }

    let clipsToRender = track.clips.filter(
      (c) => c.start + c.duration >= visStartTime && c.start <= visEndTime
    );

    if (track.type === 'text' && groupWordsByLine) {
      const byLine = new Map<string, Clip>();
      for (const c of clipsToRender) {
        const key = c.lineId || c.id;
        const existing = byLine.get(key);
        if (!existing) {
          byLine.set(key, { ...c });
        } else {
          const end = Math.max(existing.start + existing.duration, c.start + c.duration);
          existing.start = Math.min(existing.start, c.start);
          existing.duration = end - existing.start;
          existing.name = `${existing.name} ${c.name}`;
        }
      }
      clipsToRender = [...byLine.values()];
    }

    return clipsToRender.map((clip) => {
      const left = timeToPixels(clip.start, pps);
      const width = Math.max(6, timeToPixels(clip.duration, pps));
      const isSelected = clip.id === selectedClipId;
      const cutoutJob = clip.type === 'media' ? cutoutJobs[clip.id] : undefined;
      const isExtracting =
        cutoutJob && (cutoutJob.stage === 'downloading' || cutoutJob.stage === 'processing');

      const clipBg =
        track.type === 'media'
          ? 'bg-[var(--m3-surface-container-high)] border-[var(--m3-tertiary)]/55'
          : track.type === 'person'
            ? 'bg-[var(--m3-surface-container-high)] border-emerald-400/55'
            : track.type === 'text'
              ? 'bg-[var(--m3-primary-container)]/50 border-[var(--m3-primary)]/50'
              : 'bg-[var(--m3-secondary-container)]/55 border-[var(--m3-secondary)]/45';

      const waveformPeaks =
        track.type === 'audio' ? project.song?.waveformPeaks : undefined;

      return (
        <div
          key={clip.id}
          data-testid={`timeline-clip-${clip.id}`}
          onPointerDown={(e) => startClipDrag(e, clip, 'move')}
          style={{ left, width }}
          className={`group absolute top-1 bottom-1 flex select-none items-center overflow-hidden rounded-[8px] px-1.5 text-[11px] ${width >= 9 ? 'border' : ''} ${clipBg} ${
            isSelected ? 'ring-2 ring-[var(--m3-primary)] border-[var(--m3-primary)]' : ''
          }`}
        >
          {/* Audio Waveform Bars */}
          {waveformPeaks && waveformPeaks.length > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 inset-y-1 flex items-center justify-between gap-px opacity-55"
            >
              {waveformPeaks
                .filter((_, idx) => {
                  const maxBars = Math.min(waveformPeaks.length, Math.max(12, Math.floor(width / 3)));
                  const step = Math.max(1, Math.floor(waveformPeaks.length / maxBars));
                  return idx % step === 0;
                })
                .map((peak, i) => (
                  <span
                    key={i}
                    className="min-w-[1px] flex-1 rounded-full bg-[var(--m3-primary)]"
                    style={{ height: `${Math.max(10, Math.min(100, Math.round(peak * 100)))}%` }}
                  />
                ))}
            </div>
          )}

          {/* Left Trim Handle */}
          {!clip.locked && width > 18 && (
            <div
              onPointerDown={(e) => startClipDrag(e, clip, 'trim-left')}
              className="timeline-trim-handle absolute left-0 top-0 bottom-0 z-20 w-3 cursor-ew-resize touch-none bg-transparent hover:bg-[var(--m3-primary)]/60"
            />
          )}

          {/* Label (hidden on tiny clips < 28px) */}
          {width >= 28 && (
            <span className="relative z-10 truncate font-medium text-[var(--m3-on-surface)] drop-shadow-none">
              {clip.name}
            </span>
          )}

          {/* Person cutout progress bar on media clip */}
          {isExtracting && (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-bg-base">
              <div
                className="h-full bg-accent"
                style={{ width: cutoutJob.progress != null ? `${cutoutJob.progress}%` : '60%' }}
              />
            </div>
          )}

          {/* Keyframe diamonds on selected clip */}
          {isSelected &&
            clip.keyframes.map((kf: Keyframe) => (
              <button
                key={kf.id}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  selectKeyframe(kf.id);
                  playbackClock.seek(kf.time);
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  beginGesture();
                  dragKfRef.current = { clipId: clip.id, kfId: kf.id, startX: e.clientX, initTime: kf.time };
                }}
                style={{ left: Math.max(2, timeToPixels(kf.time - clip.start, pps) - 5) }}
                className="absolute bottom-0.5 text-accent"
              >
                <Diamond className="h-2.5 w-2.5" fill="currentColor" />
              </button>
            ))}

          {/* Right Trim Handle */}
          {!clip.locked && width > 18 && (
            <div
              onPointerDown={(e) => startClipDrag(e, clip, 'trim-right')}
              className="timeline-trim-handle absolute right-0 top-0 bottom-0 z-20 w-3 cursor-ew-resize touch-none bg-transparent hover:bg-accent/70"
            />
          )}
        </div>
      );
    });
  };

  // Ruler ticks
  const tickStep = pps > 120 ? 0.5 : pps > 50 ? 1 : pps > 20 ? 5 : 10;
  const ticks: number[] = [];
  for (let t = 0; t <= totalDuration + 2; t += tickStep) {
    ticks.push(Number(t.toFixed(2)));
  }

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;

  return (
    <section
      aria-label="Timeline"
      data-testid="timeline-panel"
      onPointerMove={handleTimelinePointerMove}
      onPointerUp={handleTimelinePointerUp}
      onPointerCancel={handleTimelinePointerUp}
      className="flex h-full min-h-0 flex-col border-t border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)]"
    >
      {/* Timeline Action & Zoom Bar */}
      <div className="timeline-action-bar flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => selectedClip && splitClipAtPlayhead(selectedClip.id, playbackClock.getTime())}
            disabled={!selectedClip || selectedClip.type === 'camera'}
            title="Split at playhead (S)"
            className="touch-target inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-bg-elevated px-2.5 text-xs text-text-primary hover:bg-bg-hover disabled:opacity-35"
          >
            <Scissors className="h-3 w-3" />
            <span className="hidden sm:inline">Split</span>
          </button>

          <button
            type="button"
            onClick={() => selectedClip && deleteClip(selectedClip.id, false)}
            disabled={!selectedClip || selectedClip.type === 'camera'}
            title="Delete clip (Delete)"
            className="touch-target inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-bg-elevated px-2.5 text-xs text-text-primary hover:bg-bg-hover hover:text-danger disabled:opacity-35"
          >
            <Trash2 className="h-3 w-3" />
            <span className="hidden sm:inline">Delete</span>
          </button>

          <button
            type="button"
            onClick={() => selectedClip && deleteClip(selectedClip.id, true)}
            disabled={!selectedClip || selectedClip.type === 'camera'}
            title="Ripple Delete (Shift+Delete)"
            className="hidden h-7 items-center gap-1 rounded-sm border border-border bg-bg-elevated px-2 text-[11px] text-text-secondary hover:bg-bg-hover hover:text-danger disabled:opacity-35 md:inline-flex"
          >
            Ripple
          </button>

          <button
            type="button"
            onClick={copySelectedClip}
            disabled={!selectedClip || selectedClip.type === 'camera'}
            title="Copy (Ctrl+C)"
            className="hidden h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:text-text-primary disabled:opacity-35 sm:flex"
          >
            <Copy className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => selectedClip && duplicateClip(selectedClip.id)}
            disabled={!selectedClip || selectedClip.type === 'camera'}
            title="Duplicate"
            className="hidden h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:text-text-primary disabled:opacity-35 sm:flex"
          >
            <CopyPlus className="h-3 w-3" />
          </button>

          {selectedKeyframeId && selectedClip && (
            <button
              type="button"
              onClick={() => deleteClipKeyframe(selectedClip.id, selectedKeyframeId)}
              className="inline-flex h-7 items-center gap-1 rounded-sm border border-danger bg-bg-base px-2 text-[11px] text-danger"
            >
              Delete Keyframe
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSnapEnabled(!snapEnabled)}
            title="Toggle timeline snapping"
            className={`touch-target flex h-10 w-10 items-center justify-center rounded-md border ${
              snapEnabled ? 'border-accent bg-bg-active text-accent' : 'border-border bg-bg-elevated text-text-muted'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => zoomCenteredOnPlayhead(pps * 0.75)}
            title="Zoom out"
            className="touch-target flex h-10 w-10 items-center justify-center rounded-md border border-border bg-bg-elevated text-text-secondary hover:text-text-primary"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => zoomCenteredOnPlayhead(minZoom)}
            title="Fit entire project"
            className="flex h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:text-text-primary"
          >
            <Maximize className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => zoomCenteredOnPlayhead(pps * 1.35)}
            title="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:text-text-primary"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Track Grid */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const sl = e.currentTarget.scrollLeft;
          setScrollLeft(sl);
          if (isMobile && !playbackClock.isPlaying()) {
            playbackClock.seek(sl / pps);
          } else if (playbackClock.isPlaying()) {
            userScrolledRef.current = true;
            if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = setTimeout(() => {
              userScrolledRef.current = false;
            }, 1500);
          }
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            const dist = Math.hypot(
              e.touches[1].clientX - e.touches[0].clientX,
              e.touches[1].clientY - e.touches[0].clientY
            );
            pinchZoomRef.current = { dist, initPps: pps };
          }
        }}
        onTouchMove={(e) => {
          if (pinchZoomRef.current && e.touches.length === 2) {
            const dist = Math.hypot(
              e.touches[1].clientX - e.touches[0].clientX,
              e.touches[1].clientY - e.touches[0].clientY
            );
            zoomCenteredOnPlayhead(pinchZoomRef.current.initPps * (dist / Math.max(1, pinchZoomRef.current.dist)));
          }
        }}
        onTouchEnd={() => {
          pinchZoomRef.current = null;
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files || []);
          if (!files.length || !scrollRef.current) return;
          const rect = scrollRef.current.getBoundingClientRect();
          const dropT = pointerToTime(
            e.clientX,
            isMobile ? rect.left + rect.width / 2 : rect.left + LABEL_COL_W,
            scrollRef.current.scrollLeft,
            pps
          );
          void importPhotoFiles(files, dropT);
        }}
        className="relative min-h-0 flex-1 overflow-auto bg-bg-base"
      >
        <div
          style={{
            width: isMobile ? timelineWidth + viewportWidth : LABEL_COL_W + timelineWidth,
            paddingLeft: isMobile ? viewportWidth / 2 : 0,
            paddingRight: isMobile ? viewportWidth / 2 : 0,
          }}
          className="relative min-h-full"
        >
          {/* Sticky Time Ruler */}
          <div
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            onPointerUp={handleRulerPointerUp}
            onPointerCancel={handleRulerPointerUp}
            style={{ height: RULER_H }}
            className="sticky top-0 z-20 flex cursor-ew-resize border-b border-border bg-bg-surface"
          >
            {!isMobile && (
              <div
                style={{ width: LABEL_COL_W }}
                className="sticky left-0 z-30 flex shrink-0 items-center border-r border-border bg-bg-surface px-2 font-mono text-[10px] text-text-muted"
              >
                TRACKS
              </div>
            )}
            <div className="relative flex-1">
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: timeToPixels(t, pps) }}
                  className="absolute top-0 bottom-0 border-l border-border pl-1 font-mono text-[10px] leading-6 text-text-muted"
                >
                  {t}s
                </div>
              ))}
            </div>
          </div>

          {/* Tracks in strict order: Camera, Person, Text, Media, Audio */}
          {project.tracks.map((track) => (
            <div
              key={track.id}
              data-testid={`timeline-track-${track.type}`}
              style={{ height: trackHeight }}
              className="flex border-b border-[var(--m3-outline-variant)]/50"
            >
              {isMobile && (
                <div
                  style={{ width: 68, left: -viewportWidth / 2, marginLeft: -68 }}
                  className="sticky z-20 flex shrink-0 items-center border-r border-border bg-bg-surface px-1"
                >
                  <span className="w-full truncate text-[10px] font-semibold text-text-primary">{track.name}</span>
                </div>
              )}
              {!isMobile && (
                <div
                  style={{ width: LABEL_COL_W }}
                  className="sticky left-0 z-10 flex shrink-0 items-center justify-between gap-1 border-r border-border bg-bg-surface px-2"
                >
                  <span className="truncate text-[11px] font-medium text-text-primary">{track.name}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => toggleTrackVisible(track.id)}
                      className="p-0.5 text-text-muted hover:text-text-primary"
                    >
                      {track.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTrackLocked(track.id)}
                      className="p-0.5 text-text-muted hover:text-text-primary"
                    >
                      {track.locked ? <Lock className="h-3 w-3 text-warning" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              )}

              <div className="relative flex-1 bg-bg-base">{renderTrackClips(track)}</div>
            </div>
          ))}

          {/* Desktop Playhead Line & Knob */}
          {!isMobile && (
            <div
              ref={playheadRef}
              style={{ transform: `translate3d(${LABEL_COL_W}px, 0, 0)` }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-30 w-px bg-accent"
            >
              <div className="-ml-1.5 h-3 w-3 rounded-full bg-accent border border-text-primary" />
            </div>
          )}
        </div>

      </div>
        {/* Mobile Fixed Center Playhead aligned to exact visible timeline height */}
        {isMobile && (
          <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[var(--m3-primary)]">
            <div className="-ml-1.5 h-3 w-3 rounded-full border border-[var(--m3-on-primary)] bg-[var(--m3-primary)]" />
          </div>
        )}
      </div>
    </section>
  );
}
