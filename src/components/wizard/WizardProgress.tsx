import React from 'react';
import type { WizardStep } from '../../types/project';

const STEPS: Array<{ id: WizardStep; label: string }> = [
  { id: 'import', label: 'Music & Lyrics' },
  { id: 'trim', label: 'Trim song' },
  { id: 'video-type', label: 'Video type' },
  { id: 'editor', label: 'Editor' },
];

export function WizardProgress({ current }: { current: WizardStep }) {
  const activeIdx = Math.max(0, STEPS.findIndex((s) => s.id === current));
  return (
    <nav aria-label="Setup steps" className="mb-5 flex w-full items-center gap-1.5 overflow-x-auto pb-1">
      {STEPS.map((step, idx) => {
        const done = idx < activeIdx;
        const active = idx === activeIdx;
        return (
          <React.Fragment key={step.id}>
            <div
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                active
                  ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                  : done
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)]'
              }`}
              aria-current={active ? 'step' : undefined}
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-black/15 text-[10px]">
                {idx + 1}
              </span>
              <span>{step.label}</span>
            </div>
            {idx < STEPS.length - 1 && (
              <span className="h-px w-4 shrink-0 bg-[var(--m3-outline-variant)]" aria-hidden="true" />
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
