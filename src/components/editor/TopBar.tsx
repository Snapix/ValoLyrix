import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  Download,
  FolderOpen,
  Redo2,
  RectangleHorizontal,
  RectangleVertical,
  Square,
  Undo2,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { AspectRatio } from '../../types/project';

export function TopBar() {
  const project = useProjectStore((s) => s.project);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const setProjectName = useProjectStore((s) => s.setProjectName);
  const setAspect = useProjectStore((s) => s.setAspect);
  const setFps = useProjectStore((s) => s.setFps);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);
  const returnToProjects = useProjectStore((s) => s.returnToProjects);
  const [showFormatMenu, setShowFormatMenu] = useState(false);

  const aspects: { id: AspectRatio; label: string; icon: React.ReactNode }[] = [
    { id: '9:16', label: '9:16 Reel', icon: <RectangleVertical className="h-3.5 w-3.5" /> },
    { id: '1:1', label: '1:1 Square', icon: <Square className="h-3.5 w-3.5" /> },
    { id: '16:9', label: '16:9 Wide', icon: <RectangleHorizontal className="h-3.5 w-3.5" /> },
  ];

  return (
    <header
      className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-bg-surface px-2.5 sm:px-3"
      style={{ paddingTop: 'var(--sat)' }}
    >
      {/* Left: Back to Projects + Title */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => void returnToProjects()}
          title="All Projects"
          aria-label="Back to Projects"
          className="touch-target flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <input
          type="text"
          value={project.name}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label="Project Name"
          className="w-24 truncate rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-xs font-semibold text-text-primary hover:border-border focus:border-accent focus:bg-bg-base focus:outline-none sm:w-44"
        />
      </div>

      {/* Center: Quick Undo / Redo */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={undo}
          disabled={pastCount === 0}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="touch-target flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={futureCount === 0}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="touch-target flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right: Song/Lyrics + 1080P Format Pill + Bright CapCut-style Export */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowImportModal(true)}
          data-testid="open-import-btn"
          title="Import Song & Lyrics"
          className="touch-target inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated px-2.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
        >
          <FolderOpen className="h-3.5 w-3.5 text-accent" />
          <span className="hidden md:inline">Song & Lyrics</span>
        </button>

        {/* 1080P Format & FPS Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowFormatMenu((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-sm border border-border-strong bg-bg-elevated px-2 text-[11px] font-semibold text-text-primary hover:bg-bg-hover"
          >
            <span>1080P</span>
            <ChevronDown className="h-3 w-3 text-text-secondary" />
          </button>

          {showFormatMenu && (
            <div className="absolute right-0 top-10 z-50 flex w-48 flex-col gap-2.5 rounded-md border border-border-strong bg-bg-surface p-2.5 shadow-xl">
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  Aspect Ratio
                </span>
                {aspects.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => { setAspect(a.id); setShowFormatMenu(false); }}
                    className={`flex items-center gap-2 rounded-sm px-2 py-1.5 text-xs font-medium ${
                      project.aspect === a.id
                        ? 'bg-bg-active text-accent'
                        : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
                    }`}
                  >
                    {a.icon}
                    {a.label}
                  </button>
                ))}
              </div>
              <div className="border-t border-border pt-2">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                  Frame Rate
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {[30, 60].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => { setFps(rate); setShowFormatMenu(false); }}
                      className={`rounded-sm border py-1 font-mono text-xs ${
                        project.fps === rate
                          ? 'border-accent bg-bg-active text-accent'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {rate} FPS
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowExportModal(true)}
          data-testid="open-export-btn"
          className="touch-target inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent px-3 text-xs font-bold text-accent-contrast hover:bg-accent-hover"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
