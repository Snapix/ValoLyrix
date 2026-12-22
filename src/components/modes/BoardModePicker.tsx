import React from 'react';
import { ArrowLeft, Film, PanelsTopLeft } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';

export function BoardModePicker() {
  const project = useProjectStore((s) => s.project);
  const chooseMode = useProjectStore((s) => s.chooseMode);
  const backToSongStep = useProjectStore((s) => s.backToSongStep);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center overflow-y-auto bg-bg-base px-4 py-8 text-text-primary">
      <section className="w-full max-w-3xl">
        <button type="button" onClick={backToSongStep} className="mb-8 inline-flex min-h-11 items-center gap-2 px-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to song
        </button>
        <div className="mb-7">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">Choose workspace</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">How do you want to create?</h1>
          <p className="mt-2 text-sm text-text-secondary">Choose an editing mode for {project.song?.title || project.name}.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => void chooseMode('classic')} aria-pressed={project.mode === 'classic'} className={`group flex min-h-40 flex-col items-start border p-5 text-left transition-colors ${project.mode === 'classic' ? 'border-accent bg-bg-active' : 'border-border-strong bg-bg-surface hover:border-accent'}`}>
            <span className="mb-5 flex h-11 w-11 items-center justify-center border border-border bg-bg-elevated text-accent"><Film className="h-5 w-5" /></span>
            <span className="text-base font-semibold">Lyric video</span>
            <span className="mt-1 text-sm text-text-secondary">Photos, lyrics and a full timeline.</span>
            <span className="mt-auto pt-4 text-xs font-semibold text-accent">{project.mode === 'classic' ? 'Selected' : 'Choose Classic'}</span>
          </button>
          <button type="button" onClick={() => void chooseMode('board')} aria-pressed={project.mode === 'board'} className={`group flex min-h-40 flex-col items-start border p-5 text-left transition-colors ${project.mode === 'board' ? 'border-accent bg-bg-active' : 'border-border-strong bg-bg-surface hover:border-accent'}`}>
            <span className="mb-5 flex h-11 w-11 items-center justify-center border border-border bg-bg-elevated text-accent"><PanelsTopLeft className="h-5 w-5" /></span>
            <span className="text-base font-semibold">Board (semi 3D)</span>
            <span className="mt-1 text-sm text-text-secondary">Place photos on a flat board and move the camera.</span>
            <span className="mt-auto pt-4 text-xs font-semibold text-accent">{project.mode === 'board' ? 'Selected' : 'Choose Board'}</span>
          </button>
        </div>
      </section>
    </main>
  );
}
