import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { EasingName } from '../../types/project';
import { EASING_OPTIONS, evaluateEasing } from '../../constants/easings';

interface EasingPickerProps {
  label?: string;
  value: EasingName;
  cubicBezier?: [number, number, number, number];
  onChange: (value: EasingName, cubicBezier?: [number, number, number, number]) => void;
}

export function EasingPicker({ label = 'Easing', value, cubicBezier = [0.25, 0.1, 0.25, 1], onChange }: EasingPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => setInView(entries[0]?.isIntersecting ?? true), { threshold: 0.05 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || reducedMotion) {
      if (dotRef.current) dotRef.current.style.left = '50%';
      if (barRef.current) barRef.current.style.width = '50%';
      return;
    }
    let raf = 0;
    const cycleMs = 1400;
    const totalMs = 1750;
    const start = performance.now();

    const step = (now: number) => {
      const elapsed = (now - start) % totalMs;
      const t = Math.min(1, elapsed / cycleMs);
      const eased = evaluateEasing(t, value, cubicBezier);
      const pct = Math.max(0, Math.min(100, eased * 100));
      if (dotRef.current) dotRef.current.style.left = `calc(${pct}% - 4px)`;
      if (barRef.current) barRef.current.style.width = `${pct}%`;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, reducedMotion, value, cubicBezier]);

  const curvePoints = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const yVal = evaluateEasing(t, value, cubicBezier);
      const x = 4 + t * 92;
      const y = 32 - Math.max(-0.2, Math.min(1.2, yVal)) * 26;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [value, cubicBezier]);

  return (
    <div ref={containerRef} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">{label}</span>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as EasingName, cubicBezier)}
          className="rounded-sm border border-border bg-bg-base px-2 py-1 text-xs text-text-primary outline-none focus:border-accent"
        >
          {EASING_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2.5 rounded-sm border border-border bg-bg-base p-2">
        <svg viewBox="0 0 100 36" className="h-9 w-20 shrink-0 border border-border bg-bg-surface">
          <line x1="4" y1="32" x2="96" y2="32" stroke="#262a35" strokeWidth="1" />
          <line x1="4" y1="6" x2="96" y2="6" stroke="#262a35" strokeWidth="1" />
          <polyline fill="none" stroke="#7c5cff" strokeWidth="1.8" points={curvePoints} />
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="relative h-2 w-full rounded-sm bg-bg-elevated">
            <div ref={barRef} className="h-full rounded-sm bg-accent/40" style={{ width: '50%' }} />
            <div
              ref={dotRef}
              className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-text-primary bg-accent"
              style={{ left: 'calc(50% - 4px)' }}
            />
          </div>
          <span className="text-[10px] text-text-muted">
            {reducedMotion ? 'Static curve (reduced motion)' : `Animated preview: ${value}`}
          </span>
        </div>
      </div>

      {value === 'custom' && (
        <div className="grid grid-cols-4 gap-1">
          {(['x1', 'y1', 'x2', 'y2'] as const).map((axis, idx) => (
            <label key={axis} className="flex flex-col gap-0.5 text-[10px] text-text-muted">
              {axis}
              <input
                type="number"
                step={0.05}
                min={axis.startsWith('x') ? 0 : -1}
                max={axis.startsWith('x') ? 1 : 2}
                value={cubicBezier[idx]}
                onChange={(e) => {
                  const next: [number, number, number, number] = [...cubicBezier];
                  next[idx] = Number(e.target.value) || 0;
                  onChange('custom', next);
                }}
                className="w-full rounded-sm border border-border bg-bg-base px-1 py-0.5 font-mono text-xs text-text-primary"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
