import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';

function ClassicPreviewVisual() {
  return (
    <div className="relative flex h-28 w-full flex-col justify-between overflow-hidden rounded-[14px] bg-[var(--m3-surface-container-lowest)] p-3 border border-[var(--m3-outline-variant)]">
      <div className="flex items-center justify-center flex-1">
        <div className="flex h-12 w-20 items-center justify-center rounded-[8px] bg-[var(--m3-primary-container)] text-[10px] font-bold tracking-wide text-[var(--m3-on-primary-container)]">
          LYRIC
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex gap-1">
          <span className="h-2 w-10 rounded-full bg-[var(--m3-primary)]" />
          <span className="h-2 w-14 rounded-full bg-[var(--m3-secondary-container)]" />
          <span className="h-2 flex-1 rounded-full bg-[var(--m3-surface-container-highest)]" />
        </div>
        <div className="flex gap-1">
          <span className="h-2 w-20 rounded-full bg-[var(--m3-tertiary-container)]" />
          <span className="h-2 flex-1 rounded-full bg-[var(--m3-surface-container-high)]" />
        </div>
      </div>
    </div>
  );
}

function BoardPreviewVisual() {
  return (
    <div className="relative h-28 w-full overflow-hidden rounded-[14px] bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)]">
      <svg viewBox="0 0 240 112" className="h-full w-full" aria-hidden="true">
        <path
          d="M 42 64 C 90 22, 146 88, 200 44"
          fill="none"
          stroke="var(--m3-primary)"
          strokeWidth="2"
          strokeDasharray="5 4"
          opacity="0.7"
        />
        <rect x="20" y="34" width="52" height="58" rx="8" fill="var(--m3-surface-container-high)" stroke="var(--m3-outline-variant)" transform="rotate(-5 46 63)" />
        <rect x="92" y="18" width="56" height="62" rx="8" fill="var(--m3-primary-container)" stroke="var(--m3-primary)" strokeWidth="2" />
        <rect x="166" y="28" width="52" height="58" rx="8" fill="var(--m3-surface-container-high)" stroke="var(--m3-outline-variant)" transform="rotate(4 192 57)" />
        <text x="120" y="54" textAnchor="middle" fill="var(--m3-on-primary-container)" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
          CAM
        </text>
      </svg>
    </div>
  );
}

export function BoardModePicker() {
  const project = useProjectStore((s) => s.project);
  const chooseMode = useProjectStore((s) => s.chooseMode);
  const backToSongStep = useProjectStore((s) => s.backToSongStep);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center overflow-y-auto bg-[var(--m3-surface-dim)] px-4 py-8 text-[var(--m3-on-surface)]">
      <section className="w-full max-w-3xl">
        <button type="button" onClick={backToSongStep} className="m3-btn m3-btn-text mb-6 px-3">
          <ArrowLeft className="h-4 w-4" /> Back to song
        </button>

        <div className="mb-7">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Choose editing mode
          </h1>
          <p className="mt-1.5 text-sm text-[var(--m3-on-surface-variant)]">
            {project.song?.title || project.name} — switch anytime without losing your song or lyrics.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            data-testid="choose-classic-btn"
            onClick={() => void chooseMode('classic')}
            aria-pressed={project.mode === 'classic'}
            className={`m3-card m3-card-interactive flex flex-col items-start gap-4 p-5 text-left border-2 ${
              project.mode === 'classic'
                ? 'border-[var(--m3-primary)] bg-[var(--m3-surface-container-high)]'
                : 'border-[var(--m3-outline-variant)]'
            }`}
          >
            <ClassicPreviewVisual />
            <div className="flex w-full items-start justify-between gap-2">
              <div>
                <div className="font-display text-lg font-bold">Lyric video</div>
                <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
                  Beat-synced lyrics on a clean multi-track timeline.
                </p>
              </div>
              {project.mode === 'classic' && (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)]">
                  <Check className="h-4 w-4" />
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            data-testid="choose-board-btn"
            onClick={() => void chooseMode('board')}
            aria-pressed={project.mode === 'board'}
            className={`m3-card m3-card-interactive flex flex-col items-start gap-4 p-5 text-left border-2 ${
              project.mode === 'board'
                ? 'border-[var(--m3-primary)] bg-[var(--m3-surface-container-high)]'
                : 'border-[var(--m3-outline-variant)]'
            }`}
          >
            <BoardPreviewVisual />
            <div className="flex w-full items-start justify-between gap-2">
              <div>
                <div className="font-display text-lg font-bold">Board</div>
                <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
                  Spread photos on a canvas and glide the camera across them.
                </p>
              </div>
              {project.mode === 'board' && (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)]">
                  <Check className="h-4 w-4" />
                </span>
              )}
            </div>
          </button>
        </div>
      </section>
    </main>
  );
}
