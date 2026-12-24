import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Film,
  Monitor,
  Smartphone,
  Square,
  RectangleVertical,
  RectangleHorizontal,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { AspectRatio, ProjectMode } from '../../types/project';
import { WizardProgress } from './WizardProgress';

interface FormatCardDef {
  aspect: AspectRatio;
  label: string;
  ratio: string;
  useCase: string;
  w: number;
  h: number;
  icon: React.ReactNode;
}

const FORMAT_CARDS: FormatCardDef[] = [
  {
    aspect: '9:16',
    label: 'Reel / Story',
    ratio: '9:16',
    useCase: 'Instagram Reels, Shorts, TikTok',
    w: 22,
    h: 38,
    icon: <Smartphone className="h-4 w-4" />,
  },
  {
    aspect: '4:5',
    label: 'Portrait post',
    ratio: '4:5',
    useCase: 'Instagram & Threads feed',
    w: 28,
    h: 35,
    icon: <RectangleVertical className="h-4 w-4" />,
  },
  {
    aspect: '1:1',
    label: 'Square',
    ratio: '1:1',
    useCase: 'Feeds, album promos, posts',
    w: 32,
    h: 32,
    icon: <Square className="h-4 w-4" />,
  },
  {
    aspect: '4:3',
    label: 'Classic',
    ratio: '4:3',
    useCase: 'Retro slides & tablets',
    w: 36,
    h: 27,
    icon: <RectangleHorizontal className="h-4 w-4" />,
  },
  {
    aspect: '16:9',
    label: 'Landscape',
    ratio: '16:9',
    useCase: 'YouTube & widescreen TV',
    w: 40,
    h: 22,
    icon: <Monitor className="h-4 w-4" />,
  },
  {
    aspect: '21:9',
    label: 'Cinema',
    ratio: '21:9',
    useCase: 'Ultrawide cinematic edits',
    w: 44,
    h: 19,
    icon: <Film className="h-4 w-4" />,
  },
];

export function VideoTypeStep() {
  const project = useProjectStore((s) => s.project);
  const setAspect = useProjectStore((s) => s.setAspect);
  const chooseMode = useProjectStore((s) => s.chooseMode);
  const setWizardStep = useProjectStore((s) => s.setWizardStep);

  const [selectedMode, setSelectedMode] = useState<ProjectMode>(project.mode || 'board');
  const hasAudio = Boolean(project.song?.audioSrc && project.song.duration > 5);

  return (
    <main className="flex min-h-[100dvh] flex-col overflow-y-auto bg-[var(--m3-surface-dim)] px-4 py-6 text-[var(--m3-on-surface)] sm:px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setWizardStep(hasAudio ? 'trim' : 'import')}
            className="m3-btn m3-btn-text min-h-[44px] px-3 text-xs"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
        </div>

        <WizardProgress current="video-type" />

        <div className="mb-6">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Video type
          </h1>
          <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
            {project.song?.title || project.name} — pick your shape and editing style.
          </p>
        </div>

        {/* Format (aspect ratio) cards */}
        <section className="mb-7" aria-label="Video shape">
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-[var(--m3-on-surface-variant)]">
            Format
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {FORMAT_CARDS.map((card) => {
              const active = project.aspect === card.aspect;
              return (
                <button
                  key={card.aspect}
                  type="button"
                  data-testid={`format-card-${card.aspect}`}
                  aria-pressed={active}
                  onClick={() => setAspect(card.aspect)}
                  className={`m3-card m3-card-interactive flex flex-col items-start gap-2.5 p-3.5 text-left border-2 ${
                    active
                      ? 'border-[var(--m3-primary)] bg-[var(--m3-surface-container-high)]'
                      : 'border-[var(--m3-outline-variant)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--m3-surface-container-highest)] text-[var(--m3-primary)]">
                      {card.icon}
                    </span>
                    <div
                      className="rounded-[4px] border-2 border-[var(--m3-primary)] bg-[var(--m3-primary-container)]"
                      style={{ width: card.w, height: card.h }}
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <div className="font-display text-sm font-bold">
                      {card.label} <span className="text-[var(--m3-outline)] font-semibold">{card.ratio}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--m3-on-surface-variant)]">
                      {card.useCase}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Style cards */}
        <section aria-label="Video style">
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-[var(--m3-on-surface-variant)]">
            Style
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              data-testid="choose-classic-btn"
              onClick={() => setSelectedMode('classic')}
              aria-pressed={selectedMode === 'classic'}
              className={`m3-card m3-card-interactive flex flex-col items-start gap-3 p-5 text-left border-2 ${
                selectedMode === 'classic'
                  ? 'border-[var(--m3-primary)] bg-[var(--m3-surface-container-high)]'
                  : 'border-[var(--m3-outline-variant)]'
              }`}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div>
                  <div className="font-display text-lg font-bold">Photo lyric video</div>
                  <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
                    Classic layered photos with word-synced lyrics and smooth zoom.
                  </p>
                </div>
                {selectedMode === 'classic' && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)]">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </div>
            </button>

            <button
              type="button"
              data-testid="choose-board-btn"
              onClick={() => setSelectedMode('board')}
              aria-pressed={selectedMode === 'board'}
              className={`m3-card m3-card-interactive flex flex-col items-start gap-3 p-5 text-left border-2 ${
                selectedMode === 'board'
                  ? 'border-[var(--m3-primary)] bg-[var(--m3-surface-container-high)]'
                  : 'border-[var(--m3-outline-variant)]'
              }`}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-bold">3D lyric video</span>
                    <span className="rounded-full bg-[var(--m3-secondary-container)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--m3-on-secondary-container)]">
                      Best on desktop
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
                    Fly a camera through your photos and 3D lyrics floating in space.
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--m3-outline)]">
                    Works on phones but may run slower.
                  </p>
                </div>
                {selectedMode === 'board' && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)]">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </div>
            </button>
          </div>
        </section>

        <div className="mt-auto flex items-center justify-between gap-3 pt-6">
          <button
            type="button"
            onClick={() => setWizardStep(hasAudio ? 'trim' : 'import')}
            className="m3-btn m3-btn-outlined min-h-[48px] px-5 text-sm"
          >
            Back
          </button>
          <button
            type="button"
            data-testid="video-type-next-btn"
            onClick={() => void chooseMode(selectedMode)}
            className="m3-btn m3-btn-primary min-h-[48px] px-7 text-sm font-bold"
          >
            Next <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </main>
  );
}
