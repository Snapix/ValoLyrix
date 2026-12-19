import React from 'react';
import { EditorShell } from './components/editor/EditorShell';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ProjectHome } from './components/home/ProjectHome';
import { useProjectStore } from './store/useProjectStore';

export function App() {
  const isEditorOpen = useProjectStore((s) => s.isEditorOpen);
  const isHydrated = useProjectStore((s) => s.isHydrated);
  const hydrate = useProjectStore((s) => s.hydrate);
  React.useEffect(() => { void hydrate(); }, [hydrate]);

  if (!isHydrated) return <div className="flex h-[100dvh] items-center justify-center bg-bg-base text-xs text-text-muted">Loading projects…</div>;

  return (
    <ErrorBoundary panelName="ValoLyrix Studio">
      {isEditorOpen ? <EditorShell /> : <ProjectHome />}
    </ErrorBoundary>
  );
}

export default App;
