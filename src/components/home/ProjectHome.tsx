import React, { useMemo, useState } from 'react';
import {
  Clock3,
  Contrast,
  Film,
  Moon,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  Search,
  Square,
  Sun,
  Trash2,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { AspectRatio, Project, ThemeMode } from '../../types/project';

const FORMATS: { aspect: AspectRatio; title: string; detail: string; icon: React.ReactNode }[] = [
  { aspect: '9:16', title: 'Vertical', detail: 'Reels, Shorts & TikTok', icon: <RectangleVertical className="h-5 w-5" /> },
  { aspect: '1:1', title: 'Square', detail: 'Feed posts & loops', icon: <Square className="h-5 w-5" /> },
  { aspect: '16:9', title: 'Landscape', detail: 'YouTube & widescreen', icon: <RectangleHorizontal className="h-5 w-5" /> },
];

const THEMES: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { id: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" /> },
  { id: 'amoled', label: 'AMOLED', icon: <Contrast className="h-4 w-4" /> },
  { id: 'light', label: 'Light', icon: <Sun className="h-4 w-4" /> },
];

function projectTitle(project: Project) {
  return project.song?.title?.trim() || project.name || 'Untitled Project';
}

function projectSubtitle(project: Project) {
  const artist = project.song?.artist?.trim();
  return artist && artist !== 'Unknown Artist' ? artist : project.mode === 'board' ? 'Board project' : 'Lyric video';
}

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.round(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatEdited(timestamp: number) {
  if (!timestamp) return 'Recently edited';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(timestamp);
}

export function ProjectHome() {
  const recentProjects = useProjectStore((s) => s.recentProjects);
  const openProject = useProjectStore((s) => s.openProject);
  const startNewProject = useProjectStore((s) => s.startNewProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const themeMode = useProjectStore((s) => s.themeMode);
  const setThemeMode = useProjectStore((s) => s.setThemeMode);

  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = useMemo(
    () =>
      recentProjects.filter((project) =>
        `${projectTitle(project)} ${projectSubtitle(project)} ${project.mode}`.toLowerCase().includes(query.toLowerCase())
      ),
    [recentProjects, query]
  );

  const pendingDelete = recentProjects.find((p) => p.id === confirmDeleteId) ?? null;

  return (
    <main className="h-[100dvh] overflow-y-auto bg-[var(--m3-surface-dim)] text-[var(--m3-on-surface)]">
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-4 py-6 sm:px-8 sm:py-10">
        <header className="mb-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--m3-primary-container)] font-display text-sm font-extrabold text-[var(--m3-on-primary-container)]">
              VL
            </div>
            <div>
              <div className="font-display text-lg font-bold tracking-tight">ValoLyrix</div>
              <div className="text-xs text-[var(--m3-on-surface-variant)]">Lyric video studio</div>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[var(--m3-surface-container-low)] p-1 border border-[var(--m3-outline-variant)]" role="group" aria-label="Theme mode">
            {THEMES.map((t) => {
              const active = themeMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThemeMode(t.id)}
                  aria-label={`${t.label} theme`}
                  aria-pressed={active}
                  title={t.label}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-0 transition-all ${
                    active
                      ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] rounded-[12px]'
                      : 'bg-transparent text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                  }`}
                >
                  {t.icon}
                </button>
              );
            })}
          </div>
        </header>

        <section className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Your Studio</h1>
            <p className="mt-1.5 text-sm text-[var(--m3-on-surface-variant)]">
              Turn songs, lyrics, and photos into beat-synced videos.
            </p>
          </div>
          <button
            type="button"
            data-testid="new-project-btn"
            onClick={() => setShowCreate((v) => !v)}
            className="m3-btn m3-btn-primary h-12 self-start px-6 sm:self-auto"
          >
            <Plus className="h-5 w-5" /> New Project
          </button>
        </section>

        {showCreate && (
          <section className="m3-card m3-card-elevated mb-8 p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold">Choose video format</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="m3-btn m3-btn-text min-h-[36px] px-3 text-xs">
                Cancel
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {FORMATS.map((format) => (
                <button
                  key={format.aspect}
                  type="button"
                  data-testid={`create-aspect-${format.aspect}`}
                  onClick={() => void startNewProject(format.aspect)}
                  className="m3-card m3-card-interactive flex min-h-[84px] items-center gap-3.5 border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] p-4 text-left hover:border-[var(--m3-primary)]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                    {format.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-sm font-bold">{format.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--m3-on-surface-variant)]">{format.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="min-h-0 flex-1 pb-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
              <h2 className="font-display text-sm font-bold">Recent Projects</h2>
              <span className="rounded-full bg-[var(--m3-surface-container-high)] px-2 py-0.5 text-[11px] font-semibold text-[var(--m3-on-surface-variant)]">
                {recentProjects.length}
              </span>
            </div>
            {recentProjects.length > 0 && (
              <label className="flex h-11 items-center gap-2 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container)] px-4 sm:w-64">
                <Search className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects..."
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--m3-on-surface)] outline-none placeholder:text-[var(--m3-outline)]"
                />
              </label>
            )}
          </div>

          {filteredProjects.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => (
                <div
                  key={project.id}
                  className="m3-card m3-card-interactive group relative flex min-w-0 items-center gap-3 p-3"
                >
                  <button
                    type="button"
                    onClick={() => void openProject(project.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-left"
                  >
                    <div className="relative flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[var(--m3-surface-container-highest)]">
                      {project.song?.coverArtUrl ? (
                        <img src={project.song.coverArtUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Film className="h-5 w-5 text-[var(--m3-outline)]" />
                      )}
                      <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px] font-semibold text-white">
                        {project.aspect}
                      </span>
                    </div>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-sm font-bold text-[var(--m3-on-surface)]">
                        {projectTitle(project)}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--m3-on-surface-variant)]">
                        <span className="rounded-md bg-[var(--m3-secondary-container)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--m3-on-secondary-container)]">
                          {project.mode === 'board' ? 'Board' : 'Classic'}
                        </span>
                        <span className="tabular-nums">{formatDuration(project.duration)}</span>
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-[var(--m3-outline)]">
                        {formatEdited(project.updatedAt)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${projectTitle(project)}`}
                    onClick={() => setConfirmDeleteId(project.id)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-outline)] transition-colors hover:bg-[var(--m3-surface-container-highest)] hover:text-[var(--m3-error)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : recentProjects.length ? (
            <div className="m3-card px-4 py-12 text-center text-sm text-[var(--m3-on-surface-variant)]">
              No projects match "{query}".
            </div>
          ) : (
            <div className="m3-card flex flex-col items-center border border-dashed border-[var(--m3-outline-variant)] px-5 py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                <Film className="h-6 w-6" />
              </div>
              <h3 className="font-display text-base font-bold">No projects yet</h3>
              <p className="mt-1 max-w-xs text-xs text-[var(--m3-on-surface-variant)]">
                Start your first lyric video and it will appear right here.
              </p>
              <button type="button" onClick={() => setShowCreate(true)} className="m3-btn m3-btn-tonal mt-5">
                <Plus className="h-4 w-4" /> Create project
              </button>
            </div>
          )}
        </section>
      </div>

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete project confirmation"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-high)] p-6 text-[var(--m3-on-surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold">Delete project?</h3>
            <p className="mt-2 text-sm text-[var(--m3-on-surface-variant)]">
              "{projectTitle(pendingDelete)}" will be removed from this device. This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="m3-btn m3-btn-text">
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-project"
                onClick={() => {
                  void deleteProject(pendingDelete.id);
                  setConfirmDeleteId(null);
                }}
                className="m3-btn bg-[var(--m3-error)] text-[var(--m3-on-error)]"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
