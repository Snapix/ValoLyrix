import React, { useState } from 'react';
import { ChevronDown, ChevronLeft, Download, FolderOpen, MoreHorizontal, Redo2, RectangleHorizontal, RectangleVertical, Save, Square, Undo2 } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { saveProjectToDb } from '../../engine/storage';
import type { AspectRatio } from '../../types/project';

export function TopBar({ boardMode = false }: { boardMode?: boolean }) {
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
  const returnToModePicker = useProjectStore((s) => s.returnToModePicker);
  const [showFormatMenu, setShowFormatMenu] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const aspects: { id: AspectRatio; label: string; icon: React.ReactNode }[] = [
    { id: '9:16', label: '9:16 Reel', icon: <RectangleVertical className="h-4 w-4" /> },
    { id: '1:1', label: '1:1 Square', icon: <Square className="h-4 w-4" /> },
    { id: '16:9', label: '16:9 Wide', icon: <RectangleHorizontal className="h-4 w-4" /> },
  ];

  const save = async () => { await saveProjectToDb(project); };
  const switchMode = () => {
    setShowMore(false);
    setShowFormatMenu(false);
    if (window.confirm("Switching keeps your song and photos. Animation settings are saved separately for each mode.")) {
      void returnToModePicker();
    }
  };
  const buildCommit = import.meta.env.VITE_BUILD_COMMIT || 'local';
  const buildDate = import.meta.env.VITE_BUILD_DATE || 'unknown';
  const buildStamp = `Build: ${buildCommit} · ${buildDate}`;

  return (
    <header data-board-mode={boardMode ? "true" : undefined} className="relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-border-strong bg-black px-2 sm:px-3" style={{ paddingTop: 'var(--sat)' }}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button type="button" onClick={() => void returnToProjects()} title="All projects" aria-label="Back to projects" className="touch-target flex h-9 w-9 shrink-0 items-center justify-center">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <input type="text" value={project.name} onChange={(e) => setProjectName(e.target.value)} aria-label="Project name" className="h-9 min-w-0 w-full max-w-48 truncate border-transparent bg-transparent px-2 text-sm font-semibold hover:border-border-strong focus:border-accent" />
      </div>

      <div className="hidden shrink-0 items-center gap-1 sm:flex">
        <button type="button" onClick={undo} disabled={pastCount === 0} title="Undo (Ctrl+Z)" aria-label="Undo" className="touch-target flex h-9 w-9 items-center justify-center"><Undo2 className="h-4 w-4" /></button>
        <button type="button" onClick={redo} disabled={futureCount === 0} title="Redo (Ctrl+Y)" aria-label="Redo" className="touch-target flex h-9 w-9 items-center justify-center"><Redo2 className="h-4 w-4" /></button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={() => setShowImportModal(true)} data-testid="open-import-btn" title="Open audio and lyrics" className="touch-target inline-flex h-9 items-center justify-center gap-1.5 px-2.5 text-xs font-medium">
          <FolderOpen className="h-4 w-4" /><span className="hidden md:inline">Open</span>
        </button>
        <button type="button" onClick={() => void save()} title="Save project" aria-label="Save project" className="touch-target hidden h-9 items-center justify-center gap-1.5 px-2.5 text-xs font-medium sm:inline-flex">
          <Save className="h-4 w-4" /><span className="hidden lg:inline">Save</span>
        </button>
        <div className="relative hidden sm:block">
          <button type="button" onClick={() => setShowFormatMenu((v) => !v)} aria-expanded={showFormatMenu} className="touch-target inline-flex h-9 items-center gap-1 px-2 text-xs font-semibold">
            {project.aspect} <ChevronDown className="h-3 w-3" />
          </button>
          {showFormatMenu && (
            <div className="absolute right-0 top-11 z-50 flex w-48 flex-col gap-2 border border-border-strong bg-black p-2">
              <div className="flex flex-col gap-1">
                <span className="px-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Aspect ratio</span>
                {aspects.map((a) => <button key={a.id} type="button" onClick={() => { setAspect(a.id); setShowFormatMenu(false); }} className={`flex items-center gap-2 px-2 py-2 text-left text-xs ${project.aspect === a.id ? 'border-accent bg-bg-active text-white' : 'text-text-secondary'}`}>{a.icon}{a.label}</button>)}
              </div>
              <div className="border-t border-border-strong pt-2">
                <span className="mb-1 block px-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Frame rate</span>
                <div className="grid grid-cols-2 gap-1">{[30, 60].map((rate) => <button key={rate} type="button" onClick={() => { setFps(rate); setShowFormatMenu(false); }} className={`py-2 text-xs ${project.fps === rate ? 'border-accent bg-bg-active text-white' : 'text-text-secondary'}`}>{rate} FPS</button>)}</div>
                {boardMode && <button type="button" onClick={() => { setShowImportModal(true); setShowFormatMenu(false); }} className="min-h-11 w-full px-2 text-left text-xs font-medium text-text-primary">Open project</button>}
                <button type="button" onClick={switchMode} className="mt-2 min-h-11 w-full border-t border-border-strong px-2 pt-2 text-left text-xs font-medium text-text-primary">Switch mode</button>
              </div>
              <div className="border-t border-border-strong px-2 pt-2 text-[10px] text-text-muted" data-testid="build-stamp">{buildStamp}</div>
            </div>
          )}
        </div>
        <button type="button" onClick={() => setShowExportModal(true)} data-testid="open-export-btn" className="export-action touch-target inline-flex h-9 items-center gap-1.5 px-3 text-xs font-bold">
          <Download className="h-4 w-4" /><span>Export</span>
        </button>
        <div className="relative sm:hidden">
          <button type="button" onClick={() => setShowMore((v) => !v)} aria-label="More project actions" aria-expanded={showMore} className="touch-target flex h-9 w-9 items-center justify-center"><MoreHorizontal className="h-4 w-4" /></button>
          {showMore && <div className="absolute right-0 top-11 z-50 flex w-48 flex-col gap-1 border border-border-strong bg-black p-2">
            {boardMode && <button type="button" onClick={() => { setShowImportModal(true); setShowMore(false); }} className="min-h-11 px-3 py-2 text-left text-xs">Open project</button>}
            <button type="button" onClick={() => { undo(); setShowMore(false); }} disabled={pastCount === 0} className="min-h-11 px-3 py-2 text-left text-xs">Undo</button>
            <button type="button" onClick={() => { redo(); setShowMore(false); }} disabled={futureCount === 0} className="min-h-11 px-3 py-2 text-left text-xs">Redo</button>
            <button type="button" onClick={() => { void save(); setShowMore(false); }} className="min-h-11 px-3 py-2 text-left text-xs">Save project</button>
            <button type="button" onClick={switchMode} className="min-h-11 px-3 py-2 text-left text-xs">Switch mode</button>
            <div className="border-t border-border-strong px-1 pt-2"><span className="px-2 text-[10px] uppercase tracking-wide text-text-muted">Aspect</span><div className="grid grid-cols-3 gap-1">{aspects.map((a) => <button key={a.id} type="button" onClick={() => { setAspect(a.id); setShowMore(false); }} className={`px-1 py-2 text-[10px] ${project.aspect === a.id ? 'border-accent bg-bg-active text-white' : 'text-text-secondary'}`}>{a.id}</button>)}</div><span className="px-2 text-[10px] uppercase tracking-wide text-text-muted">FPS</span><div className="grid grid-cols-2 gap-1">{[30, 60].map((rate) => <button key={rate} type="button" onClick={() => { setFps(rate); setShowMore(false); }} className={`px-2 py-2 text-xs ${project.fps === rate ? 'border-accent bg-bg-active text-white' : 'text-text-secondary'}`}>{rate} FPS</button>)}</div></div>
            <div className="border-t border-border-strong px-2 pt-2 text-[10px] text-text-muted" data-testid="build-stamp">{buildStamp}</div>
          </div>}
        </div>
      </div>
    </header>
  );
}
