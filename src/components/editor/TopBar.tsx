import React, { useState } from 'react';
import {
  ChevronLeft,
  Contrast,
  Download,
  FolderOpen,
  Layers,
  Moon,
  MoreHorizontal,
  Redo2,
  Save,
  Sun,
  Undo2,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { saveProjectToDb } from '../../engine/storage';
import type { AspectRatio, ThemeMode } from '../../types/project';

const ASPECTS: { id: AspectRatio; label: string }[] = [
  { id: '9:16', label: '9:16' },
  { id: '4:5', label: '4:5' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '16:9', label: '16:9' },
  { id: '21:9', label: '21:9' },
];

const THEMES: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
  { id: 'amoled', label: 'AMOLED', icon: <Contrast className="h-3.5 w-3.5" /> },
  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
];

export function TopBar({
  boardMode = false,
  extraMenuItems,
}: {
  boardMode?: boolean;
  extraMenuItems?: (closeMenu: () => void) => React.ReactNode;
}) {
  const project = useProjectStore((s) => s.project);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const themeMode = useProjectStore((s) => s.themeMode);
  const setThemeMode = useProjectStore((s) => s.setThemeMode);
  const setProjectName = useProjectStore((s) => s.setProjectName);
  const setAspect = useProjectStore((s) => s.setAspect);
  const setFps = useProjectStore((s) => s.setFps);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);
  const returnToProjects = useProjectStore((s) => s.returnToProjects);
  const returnToModePicker = useProjectStore((s) => s.returnToModePicker);
  const setToast = useProjectStore((s) => s.setToast);

  const [showMore, setShowMore] = useState(false);
  const [confirmSwitch, setConfirmSwitch] = useState(false);

  const save = async () => {
    await saveProjectToDb(project);
    setToast('Project saved');
    setShowMore(false);
  };

  const buildCommit = import.meta.env.VITE_BUILD_COMMIT || '';
  const versionLabel = buildCommit ? `v1.0.0 (${buildCommit.slice(0, 7)})` : 'v1.0.0';

  return (
    <>
      <header
        data-board-mode={boardMode ? 'true' : undefined}
        className="relative z-40 flex h-14 shrink-0 items-center gap-1 border-b border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] px-1.5 sm:gap-1.5 sm:px-3"
        style={{ paddingTop: 'var(--sat)' }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <button
            type="button"
            onClick={() => void returnToProjects()}
            title="All projects"
            aria-label="Back to projects"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] sm:h-11 sm:w-11"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <input
            type="text"
            value={project.name}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Project name"
            className="h-9 min-w-0 w-full max-w-[140px] truncate rounded-[12px] border border-transparent bg-transparent px-2 font-display text-sm font-bold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)] focus:border-[var(--m3-primary)] focus:bg-[var(--m3-surface-container)] focus:outline-none sm:h-10 sm:max-w-[240px]"
          />
          {boardMode && (
            <span
              data-testid="board3d-save-status"
              className="hidden shrink-0 text-[11px] font-medium text-[var(--m3-on-surface-variant)] md:inline"
            >
              {saveStatus === 'saving' ? 'Saving...' : 'Saved'}
            </span>
          )}
        </div>

        <div className={boardMode ? 'flex shrink-0 items-center gap-0.5' : 'hidden shrink-0 items-center gap-0.5 sm:flex'}>
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            data-testid="topbar-undo-btn"
            className="flex h-10 w-10 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            data-testid="topbar-redo-btn"
            className="flex h-10 w-10 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {!boardMode && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              data-testid="open-import-btn"
              title="Song and lyrics"
              className="hidden h-10 items-center gap-1.5 rounded-full border-0 bg-[var(--m3-surface-container-high)] px-3.5 text-xs font-semibold text-[var(--m3-on-surface)] sm:inline-flex"
            >
              <FolderOpen className="h-4 w-4" /> Song
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            data-testid="open-export-btn"
            className="m3-btn m3-btn-primary h-10 min-h-[40px] px-4 text-xs font-bold"
          >
            <Download className="h-4 w-4" />
            <span>Export</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-label="More options"
              aria-expanded={showMore}
              data-testid="topbar-more-btn"
              className="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>

            {showMore && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMore(false)} />
                <div
                  role="menu"
                  className="absolute right-0 top-12 z-50 flex max-h-[82vh] w-64 flex-col gap-1 overflow-y-auto rounded-[20px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-high)] p-2.5"
                >
                  {extraMenuItems ? (
                    <>
                      {extraMenuItems(() => setShowMore(false))}
                      <div className="my-1 border-t border-[var(--m3-outline-variant)]" />
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setShowImportModal(true);
                      setShowMore(false);
                    }}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-[12px] border-0 bg-transparent px-3 text-left text-sm font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)]"
                  >
                    <FolderOpen className="h-4 w-4 text-[var(--m3-on-surface-variant)]" /> Song & lyrics
                  </button>
                  <button
                    type="button"
                    onClick={() => void save()}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-[12px] border-0 bg-transparent px-3 text-left text-sm font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)]"
                  >
                    <Save className="h-4 w-4 text-[var(--m3-on-surface-variant)]" /> Save project
                  </button>
                  <button
                    type="button"
                    data-testid="switch-mode-btn"
                    onClick={() => {
                      setShowMore(false);
                      setConfirmSwitch(true);
                    }}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-[12px] border-0 bg-transparent px-3 text-left text-sm font-medium text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)]"
                  >
                    <Layers className="h-4 w-4 text-[var(--m3-on-surface-variant)]" /> Switch mode
                  </button>

                  <div className="my-1 border-t border-[var(--m3-outline-variant)]" />

                  <div className="px-2 py-1">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]">
                      Aspect ratio
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {ASPECTS.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setAspect(a.id)}
                          className={`m3-chip min-h-[36px] px-1 text-xs ${project.aspect === a.id ? 'is-active' : ''}`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="px-2 py-1">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]">
                      Frame rate
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {[30, 60].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setFps(rate)}
                          className={`m3-chip min-h-[36px] text-xs ${project.fps === rate ? 'is-active' : ''}`}
                        >
                          {rate} FPS
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="px-2 py-1">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-outline)]">
                      Theme
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          aria-pressed={themeMode === t.id}
                          onClick={() => setThemeMode(t.id)}
                          className={`m3-chip min-h-[36px] px-1 text-[11px] ${themeMode === t.id ? 'is-active' : ''}`}
                        >
                          {t.icon}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-1 border-t border-[var(--m3-outline-variant)] px-3 pt-2 pb-1 text-[11px] text-[var(--m3-outline)]" data-testid="build-stamp">
                    ValoLyrix {versionLabel}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {confirmSwitch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Switch mode confirmation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setConfirmSwitch(false)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-high)] p-6 text-[var(--m3-on-surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold">Switch mode?</h3>
            <p className="mt-2 text-sm text-[var(--m3-on-surface-variant)]">
              Your song, lyrics, and photos stay safe. Classic and Board keep separate animation settings.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmSwitch(false)} className="m3-btn m3-btn-text">
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-switch-mode"
                onClick={() => {
                  setConfirmSwitch(false);
                  void returnToModePicker();
                }}
                className="m3-btn m3-btn-primary"
              >
                Switch
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
