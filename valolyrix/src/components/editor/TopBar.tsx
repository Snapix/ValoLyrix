import React from 'react';
import {
  Download,
  FolderOpen,
  Undo2,
  Redo2,
  RectangleVertical,
  Square,
  RectangleHorizontal,
  Plus,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { AspectRatio } from '../../types/project';

export function TopBar() {
  const project = useProjectStore((s) => s.project);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const setProjectName = useProjectStore((s) => s.setProjectName);
  const setAspect = useProjectStore((s) => s.setAspect);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);
  const returnToProjects = useProjectStore((s) => s.returnToProjects);
  const startNewProject = useProjectStore((s) => s.startNewProject);
  const [showNewMenu, setShowNewMenu] = React.useState(false);
  const buildCommit = String((import.meta as any).env?.VITE_BUILD_COMMIT || 'local').slice(0, 7);

  const aspects: { id: AspectRatio; label: string; icon: React.ReactNode }[] = [
    { id: '9:16', label: '9:16', icon: <RectangleVertical className="h-3.5 w-3.5" /> },
    { id: '1:1', label: '1:1', icon: <Square className="h-3.5 w-3.5" /> },
    { id: '16:9', label: '16:9', icon: <RectangleHorizontal className="h-3.5 w-3.5" /> },
  ];

  return (
    <header
      className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-bg-surface px-3"
      style={{ paddingTop: 'var(--sat)' }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-accent font-mono text-xs font-extrabold text-accent-contrast">
          VL
        </div>
        <input
          type="text"
          value={project.name}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label="Project Name"
          className="w-28 truncate rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-xs font-semibold text-text-primary hover:border-border focus:border-accent focus:bg-bg-base focus:outline-none sm:w-44"
        />
      </div>

      {/* Aspect Ratio Switcher */}
      <div className="hidden items-center gap-1 rounded-sm border border-border bg-bg-base p-0.5 md:flex">
        {aspects.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setAspect(a.id)}
            className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-medium ${
              project.aspect === a.id
                ? 'bg-bg-elevated text-text-primary border border-border-strong'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {a.icon}
            {a.label}
          </button>
        ))}
      </div>

      <span title={`Build ${buildCommit}`} className="hidden select-none font-mono text-[9px] text-text-muted xl:inline">BUILD {buildCommit}</span>

      {/* Actions */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={undo}
          disabled={pastCount === 0}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="touch-target flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary disabled:opacity-35"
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

        <button type="button" onClick={() => setShowImportModal(true)} title="Import song and lyrics" aria-label="Import song and lyrics" className="touch-target inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-bg-elevated px-3 text-xs font-medium text-text-primary hover:bg-bg-hover">
          <FolderOpen className="h-3.5 w-3.5 text-accent" /><span className="hidden sm:inline">Song & Lyrics</span>
        </button>
        <button type="button" onClick={() => void returnToProjects()} title="All projects" aria-label="All projects" className="touch-target inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated px-2.5 text-xs font-medium text-text-primary hover:bg-bg-hover">
          <FolderOpen className="h-3.5 w-3.5 text-accent" /><span className="hidden sm:inline">Projects</span>
        </button>
        <div className="relative">
          <button type="button" onClick={() => setShowNewMenu((v) => !v)} aria-expanded={showNewMenu} className="touch-target inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated px-2.5 text-xs font-medium text-text-primary hover:bg-bg-hover">
            <Plus className="h-3.5 w-3.5" /><span className="hidden sm:inline">New</span>
          </button>
          {showNewMenu && (
            <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-md border border-border-strong bg-bg-surface p-1 shadow-xl">
              {([{ aspect: '9:16' as AspectRatio, label: 'Portrait (9:16)' }, { aspect: '16:9' as AspectRatio, label: 'Landscape (16:9)' }, { aspect: '1:1' as AspectRatio, label: 'Square (1:1)' }]).map((item) => (
                <button key={item.aspect} type="button" onClick={() => { setShowNewMenu(false); void startNewProject(item.aspect); }} className="block w-full rounded-sm px-3 py-2 text-left text-xs text-text-primary hover:bg-bg-hover">{item.label}</button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowExportModal(true)}
          data-testid="open-export-btn"
          className="touch-target inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast hover:bg-accent-hover"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
