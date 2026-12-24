import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { HugeiconsIcon } from '@hugeicons/react';
import { PauseIcon, PlayIcon } from '@hugeicons/core-free-icons';
import './TrimRange.css';

export interface TrimRangeProps {
  audioBuffer: AudioBuffer | null;
  duration: number;
  value: [number, number];
  minLength?: number;
  step?: number;
  onChange?: (range: [number, number]) => void;
  onCommit: (range: [number, number]) => void;
  onPlayhead?: (seconds: number | null) => void;
  accentColor?: string;
  onAccentColor?: string;
  waveColor?: string;
  surfaceColor?: string;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const d = Math.floor((safe % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

export function TrimRange({
  audioBuffer,
  duration,
  value,
  minLength = 5,
  step = 0.05,
  onChange,
  onCommit,
  onPlayhead,
  accentColor,
  onAccentColor,
  waveColor,
  surfaceColor,
}: TrimRangeProps) {
  const safeDur = Math.max(minLength + 1, audioBuffer?.duration ?? duration ?? 30);
  const [localRange, setLocalRange] = useState<[number, number]>(value);
  const [playing, setPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    kind: 'start' | 'end' | 'pan';
    startX: number;
    origStart: number;
    origEnd: number;
  } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number>(0);
  const playStartPerfRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);

  useEffect(() => {
    if (!dragRef.current) setLocalRange(value);
  }, [value[0], value[1]]);

  const snap = (v: number) => Number((Math.round(v / step) * step).toFixed(2));

  // Draw waveform from audioBuffer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const barCount = Math.max(60, Math.floor(rect.width / 4));
      const barW = 2.4;
      const gap = (rect.width - barCount * barW) / Math.max(1, barCount - 1);
      ctx.fillStyle = waveColor || '#D0BCFF';

      const ch = audioBuffer ? audioBuffer.getChannelData(0) : null;
      for (let i = 0; i < barCount; i++) {
        let amp = 0.2;
        if (ch && ch.length > 0) {
          const s = Math.floor((i / barCount) * ch.length);
          const e = Math.min(ch.length, Math.max(s + 1, Math.floor(((i + 1) / barCount) * ch.length)));
          const stride = Math.max(1, Math.floor((e - s) / 48));
          let peak = 0;
          for (let j = s; j < e; j += stride) {
            const v = Math.abs(ch[j]);
            if (v > peak) peak = v;
          }
          amp = Math.max(0.08, Math.min(1, peak));
        } else {
          amp = 0.18 + Math.abs(Math.sin(i * 0.35)) * 0.48;
        }
        const h = Math.max(8, amp * (rect.height - 20));
        const x = i * (barW + gap);
        const y = (rect.height - h) / 2;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [audioBuffer, waveColor]);

  const stopPlayback = () => {
    cancelAnimationFrame(rafRef.current);
    try {
      sourceNodeRef.current?.stop();
    } catch {
      /* ignore */
    }
    sourceNodeRef.current = null;
    setPlaying(false);
    setPlayheadSec(null);
    onPlayhead?.(null);
  };

  useEffect(() => {
    return () => {
      stopPlayback();
      void audioCtxRef.current?.close();
    };
  }, []);

  const togglePlay = async () => {
    if (playing) {
      stopPlayback();
      return;
    }
    if (!audioBuffer) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);
    const startAt = Math.max(0, Math.min(safeDur - 0.1, localRange[0]));
    const playLen = Math.max(0.2, Math.min(safeDur - startAt, localRange[1] - localRange[0]));
    src.start(0, startAt, playLen);
    sourceNodeRef.current = src;
    playStartPerfRef.current = performance.now();
    playStartOffsetRef.current = startAt;
    setPlaying(true);

    const tick = () => {
      const elapsed = (performance.now() - playStartPerfRef.current) / 1000;
      const cur = playStartOffsetRef.current + elapsed;
      if (cur >= localRange[1] || !sourceNodeRef.current) {
        stopPlayback();
        return;
      }
      setPlayheadSec(cur);
      onPlayhead?.(cur);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const applyDrag = (clientX: number) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track) return;
    const rect = track.getBoundingClientRect();
    const dt = ((clientX - drag.startX) / Math.max(80, rect.width)) * safeDur;
    let ns = drag.origStart;
    let ne = drag.origEnd;

    if (drag.kind === 'start') {
      ns = snap(Math.max(0, Math.min(ne - minLength, drag.origStart + dt)));
    } else if (drag.kind === 'end') {
      ne = snap(Math.min(safeDur, Math.max(ns + minLength, drag.origEnd + dt)));
    } else {
      const span = drag.origEnd - drag.origStart;
      ns = snap(Math.max(0, Math.min(safeDur - span, drag.origStart + dt)));
      ne = snap(ns + span);
    }
    const next: [number, number] = [ns, ne];
    setLocalRange(next);
    onChange?.(next);
  };

  const beginDrag = (e: React.PointerEvent, kind: 'start' | 'end' | 'pan') => {
    e.stopPropagation();
    stopPlayback();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      kind,
      startX: e.clientX,
      origStart: localRange[0],
      origEnd: localRange[1],
    };
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    applyDrag(e.clientX);
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    onCommit(localRange);
  };

  const startPct = Math.max(0, Math.min(100, (localRange[0] / safeDur) * 100));
  const endPct = Math.max(startPct, Math.min(100, (localRange[1] / safeDur) * 100));
  const playheadPct = playheadSec != null ? Math.max(0, Math.min(100, (playheadSec / safeDur) * 100)) : null;

  const customVars = {
    '--tr-accent': accentColor,
    '--tr-on-accent': onAccentColor,
    '--tr-bg': surfaceColor,
  } as React.CSSProperties;

  return (
    <div className="tr-root" style={customVars} data-testid="trim-range">
      <div ref={trackRef} className="tr-surface">
        <canvas ref={canvasRef} className="tr-wave-canvas" />

        <div className="tr-mask" style={{ left: 0, width: `${startPct}%` }} />
        <div className="tr-mask" style={{ left: `${endPct}%`, right: 0 }} />

        <div
          className="tr-selection"
          style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
          onPointerDown={(e) => beginDrag(e, 'pan')}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          aria-label="Move selected song section"
        />

        <motion.button
          type="button"
          className="tr-handle"
          style={{ left: `${startPct}%` }}
          whileTap={{ scale: 0.94 }}
          aria-label="Trim start handle"
          onPointerDown={(e) => beginDrag(e, 'start')}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="tr-handle-bar">
            <span className="tr-handle-grip" />
            <span className="tr-handle-grip" />
          </span>
        </motion.button>

        <motion.button
          type="button"
          className="tr-handle"
          style={{ left: `${endPct}%` }}
          whileTap={{ scale: 0.94 }}
          aria-label="Trim end handle"
          onPointerDown={(e) => beginDrag(e, 'end')}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="tr-handle-bar">
            <span className="tr-handle-grip" />
            <span className="tr-handle-grip" />
          </span>
        </motion.button>

        {playheadPct != null && <div className="tr-playhead" style={{ left: `${playheadPct}%` }} />}
      </div>

      <div className="tr-controls">
        <button
          type="button"
          className="tr-play-btn"
          disabled={!audioBuffer}
          onClick={() => void togglePlay()}
          data-testid="trim-play-btn"
        >
          <HugeiconsIcon icon={playing ? PauseIcon : PlayIcon} size={18} strokeWidth={2.2} />
          <span>{playing ? 'Pause' : 'Play selection'}</span>
        </button>

        <div className="tr-times">
          <span className="tr-time-chip">Start {formatClock(localRange[0])}</span>
          <span className="tr-time-chip">End {formatClock(localRange[1])}</span>
          <span className="font-semibold text-[var(--m3-primary)]">
            {Math.max(0, localRange[1] - localRange[0]).toFixed(1)}s
          </span>
        </div>
      </div>
    </div>
  );
}
