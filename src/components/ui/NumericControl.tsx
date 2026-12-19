import React, { useRef } from 'react';
import { RotateCcw } from 'lucide-react';

interface NumericControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  unit?: string;
  onChange: (value: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  rightSlot?: React.ReactNode;
}

export function NumericControl({
  label, value, min, max, step = 1, defaultValue, unit = '',
  onChange, onGestureStart, onGestureEnd, rightSlot,
}: NumericControlProps) {
  const scrubRef = useRef<{ startX: number; startVal: number } | null>(null);

  const clampVal = (v: number) => {
    const rounded = Math.round(v / step) * step;
    const fixed = Number(rounded.toFixed(step < 1 ? 2 : 0));
    return Math.max(min, Math.min(max, fixed));
  };

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubRef.current = { startX: e.clientX, startVal: value };
    onGestureStart?.();
  };

  const handleLabelPointerMove = (e: React.PointerEvent<HTMLLabelElement>) => {
    if (!scrubRef.current) return;
    const dx = e.clientX - scrubRef.current.startX;
    onChange(clampVal(scrubRef.current.startVal + dx * ((max - min) / 180)));
  };

  const handleLabelPointerUp = (e: React.PointerEvent<HTMLLabelElement>) => {
    if (!scrubRef.current) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    scrubRef.current = null;
    onGestureEnd?.();
  };

  const isModified = Math.abs(value - defaultValue) > step * 0.1;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          onPointerDown={handleLabelPointerDown}
          onPointerMove={handleLabelPointerMove}
          onPointerUp={handleLabelPointerUp}
          title="Drag horizontally to scrub value"
          className="cursor-ew-resize select-none text-xs font-medium text-text-secondary hover:text-text-primary"
        >
          {label}
        </label>
        <div className="flex items-center gap-1">
          {rightSlot}
          {isModified && (
            <button
              type="button"
              onClick={() => { onGestureStart?.(); onChange(defaultValue); onGestureEnd?.(); }}
              title={`Reset ${label} to ${defaultValue}${unit}`}
              className="flex h-5 w-5 items-center justify-center rounded-sm text-text-muted hover:bg-bg-hover hover:text-text-primary"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={() => onGestureStart?.()}
          onPointerUp={() => onGestureEnd?.()}
          onChange={(e) => onChange(clampVal(Number(e.target.value)))}
          className="vl-slider min-w-0 flex-1"
        />
        <div className="flex shrink-0 items-center rounded-sm border border-border bg-bg-base px-1.5 py-0.5">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={Number(value.toFixed(step < 1 ? 2 : 0))}
            onFocus={() => onGestureStart?.()}
            onBlur={() => onGestureEnd?.()}
            onChange={(e) => {
              const num = Number(e.target.value);
              if (Number.isFinite(num)) onChange(clampVal(num));
            }}
            className="w-12 bg-transparent text-right font-mono text-xs text-text-primary outline-none"
          />
          {unit && <span className="ml-0.5 text-[10px] text-text-muted">{unit}</span>}
        </div>
      </div>
    </div>
  );
}
