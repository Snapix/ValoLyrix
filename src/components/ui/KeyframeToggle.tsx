import React from 'react';
import { Diamond } from 'lucide-react';

interface KeyframeToggleProps { active: boolean; title?: string; onToggle: () => void; }

export function KeyframeToggle({ active, title = 'Toggle keyframe at playhead', onToggle }: KeyframeToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onToggle}
      className={`flex h-5 w-5 items-center justify-center rounded-sm border ${
        active ? 'border-accent bg-accent text-accent-contrast' : 'border-border bg-bg-elevated text-text-muted hover:text-text-primary'
      }`}
    >
      <Diamond className="h-3 w-3" fill={active ? 'currentColor' : 'none'} />
    </button>
  );
}
