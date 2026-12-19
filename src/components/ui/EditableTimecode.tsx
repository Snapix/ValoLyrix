import React, { useState } from 'react';

interface EditableTimecodeProps { time: number; duration: number; fps: number; onSeek: (time: number) => void; }

export function formatTimecode(seconds: number, fps = 30): string {
  const s = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const frames = Math.floor((s - Math.floor(s)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

function parseTimecodeInput(raw: string, fps = 30): number | null {
  const clean = raw.trim();
  if (/^\d+(\.\d+)?$/.test(clean)) return Number(clean);
  const parts = clean.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / fps;
  return null;
}

export function EditableTimecode({ time, duration, fps, onSeek }: EditableTimecodeProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const parsed = parseTimecodeInput(draft, fps);
          if (parsed != null) onSeek(Math.max(0, Math.min(duration, parsed)));
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const parsed = parseTimecodeInput(draft, fps);
            if (parsed != null) onSeek(Math.max(0, Math.min(duration, parsed)));
            setEditing(false);
          } else if (e.key === 'Escape') setEditing(false);
        }}
        className="w-20 rounded-sm border border-accent bg-bg-base px-1.5 py-0.5 font-mono text-xs text-text-primary outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => { setDraft(formatTimecode(time, fps)); setEditing(true); }}
      title="Click to jump to timecode (MM:SS:FF)"
      className="rounded-sm px-1.5 py-0.5 font-mono text-xs text-text-primary hover:bg-bg-hover"
    >
      {formatTimecode(time, fps)}
    </button>
  );
}
