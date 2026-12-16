import React, { useMemo, useState } from 'react';
import { Clock3, Film, FolderOpen, ImagePlus, LayoutGrid, Plus, RectangleHorizontal, RectangleVertical, Search, Square, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { AspectRatio, Project } from '../../types/project';

const formats: { aspect: AspectRatio; title: string; detail: string; icon: React.ReactNode }[] = [
  { aspect: '9:16', title: 'Portrait', detail: 'Reels, Shorts, TikTok and Stories', icon: <RectangleVertical className="h-5 w-5" /> },
  { aspect: '16:9', title: 'Landscape', detail: 'YouTube, widescreen and desktop', icon: <RectangleHorizontal className="h-5 w-5" /> },
  { aspect: '1:1', title: 'Square', detail: 'Square social posts', icon: <Square className="h-5 w-5" /> },
];

function projectTitle(project: Project) {
  return project.song?.title?.trim() || project.name || 'Untitled Project';
}

function projectSubtitle(project: Project) {
  const artist = project.song?.artist?.trim();
  return artist && artist !== 'Unknown Artist' ? artist : 'Lyric video project';
}

function formatEdited(timestamp: number) {
  if (!timestamp) return 'Recently edited';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
}

export function ProjectHome() {
  const recentProjects = useProjectStore((s) => s.recentProjects);
  const openProject = useProjectStore((s) => s.openProject);
  const startNewProject = useProjectStore((s) => s.startNewProject);
  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState('');
  const filteredProjects = useMemo(
    () => recentProjects.filter((project) => `${projectTitle(project)} ${projectSubtitle(project)}`.toLowerCase().includes(query.toLowerCase())),
    [recentProjects, query]
  );

  return (
    <main className="h-[100dvh] overflow-y-auto bg-bg-base text-text-primary">
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-7 sm:px-8 sm:py-10">
        <header className="mb-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-accent font-mono text-sm font-extrabold text-accent-contrast">VL</div>
          <div>
            <div className="text-lg font-semibold tracking-tight">ValoLyrix</div>
            <div className="text-xs text-text-muted">Lyric video studio</div>
          </div>
        </header>

        <section className="mb-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-accent">Your workspace</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">What are we creating?</h1>
            <p className="mt-2 max-w-xl text-sm text-text-secondary">Pick up where you left off or start a new lyric video.</p>
          </div>
          <button type="button" onClick={() => setShowCreate((v) => !v)} className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-md bg-accent px-4 text-sm font-semibold text-accent-contrast hover:bg-accent-hover sm:self-auto">
            <Plus className="h-4 w-4" /> New Project
          </button>
        </section>

        {showCreate && (
          <section className="mb-9 rounded-lg border border-border bg-bg-surface p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Choose your video format</h2>
                <p className="mt-1 text-xs text-text-muted">You can change the aspect ratio later in the editor.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="text-xs text-text-secondary hover:text-text-primary">Cancel</button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {formats.map((format) => (
                <button key={format.aspect} type="button" onClick={() => void startNewProject(format.aspect)} className="flex min-h-20 items-center gap-3 rounded-md border border-border bg-bg-base p-3 text-left hover:border-accent hover:bg-bg-hover">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-elevated text-accent">{format.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{format.title}</span>
                    <span className="mt-1 block text-xs text-text-muted">{format.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="min-h-0 flex-1">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-text-muted" />
              <h2 className="text-sm font-semibold">Recent Projects</h2>
              <span className="text-xs text-text-muted">{recentProjects.length}</span>
            </div>
            {recentProjects.length > 0 && (
              <label className="flex h-9 items-center gap-2 rounded-md border border-border bg-bg-surface px-3 sm:w-64">
                <Search className="h-3.5 w-3.5 text-text-muted" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a project..." className="min-w-0 flex-1 bg-transparent text-xs text-text-primary outline-none placeholder:text-text-muted" />
              </label>
            )}
          </div>

          {filteredProjects.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => (
                <button key={project.id} type="button" onClick={() => void openProject(project.id)} className="group flex min-w-0 items-center gap-3 rounded-lg border border-border bg-bg-surface p-3 text-left transition-colors hover:border-border-strong hover:bg-bg-elevated">
                  <div className="relative flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-bg-base">
                    {project.song?.coverArtUrl ? <img src={project.song.coverArtUrl} alt="" className="h-full w-full object-cover" /> : <Film className="h-5 w-5 text-text-muted" />}
                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px] text-white">{project.aspect}</span>
                  </div>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-text-primary">{projectTitle(project)}</span>
                    <span className="mt-1 block truncate text-xs text-text-secondary">{projectSubtitle(project)}</span>
                    <span className="mt-2 block truncate text-[10px] text-text-muted">{formatEdited(project.updatedAt)}</span>
                  </span>
                  <FolderOpen className="h-4 w-4 shrink-0 text-text-muted transition-colors group-hover:text-accent" />
                </button>
              ))}
            </div>
          ) : recentProjects.length ? (
            <div className="rounded-lg border border-border bg-bg-surface px-4 py-10 text-center text-sm text-text-muted">No projects match that search.</div>
          ) : (
            <div className="flex flex-col items-center rounded-lg border border-dashed border-border-strong bg-bg-surface px-5 py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg bg-bg-elevated text-text-muted"><ImagePlus className="h-5 w-5" /></div>
              <h3 className="text-sm font-semibold">No projects yet</h3>
              <p className="mt-1 max-w-sm text-xs text-text-muted">Your saved lyric videos will appear here. Start a project to import a song and begin editing.</p>
              <button type="button" onClick={() => setShowCreate(true)} className="mt-4 inline-flex h-9 items-center gap-2 rounded-md border border-border-strong bg-bg-elevated px-3 text-xs font-medium hover:bg-bg-hover"><Plus className="h-3.5 w-3.5" /> Create your first project</button>
            </div>
          )}
        </section>

        <footer className="mt-10 border-t border-border pt-4 text-[11px] text-text-muted">Projects are saved on this device in your browser storage.</footer>
      </div>
    </main>
  );
}
