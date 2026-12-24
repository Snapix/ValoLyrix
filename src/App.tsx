import React from 'react';
import { EditorShell } from './components/editor/EditorShell';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ProjectHome } from './components/home/ProjectHome';
import { BoardModePicker } from './components/modes/BoardModePicker';
import { BoardWorkspace } from './components/modes/BoardWorkspace';
import { ImportModal } from './components/import/ImportModal';
import { SongTrimStep } from './components/wizard/SongTrimStep';
import { useProjectStore } from './store/useProjectStore';

export function App() {
  const isEditorOpen = useProjectStore((s) => s.isEditorOpen);
  const isModePickerOpen = useProjectStore((s) => s.isModePickerOpen);
  const isTrimStepOpen = useProjectStore((s) => s.isTrimStepOpen);
  const isHydrated = useProjectStore((s) => s.isHydrated);
  const mode = useProjectStore((s) => s.project.mode);
  const hydrate = useProjectStore((s) => s.hydrate);
  const toastMessage = useProjectStore((s) => s.toastMessage);
  const setToast = useProjectStore((s) => s.setToast);

  React.useEffect(() => {
    void hydrate();
  }, [hydrate]);

  React.useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toastMessage, setToast]);

  if (!isHydrated) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--m3-surface-dim)] text-xs font-medium text-[var(--m3-on-surface-variant)]">
        Loading projects…
      </div>
    );
  }

  return (
    <ErrorBoundary panelName="ValoLyrix Studio">
      {isTrimStepOpen ? <SongTrimStep /> :
        isModePickerOpen ? <BoardModePicker /> :
        isEditorOpen ? (mode === 'board' ? <BoardWorkspace /> : <EditorShell />) :
        <ProjectHome />}
      <ImportModal />
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="global-snackbar"
          style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
          className="m3-snackbar fixed left-1/2 z-[100] -translate-x-1/2 whitespace-nowrap px-4 py-2.5 text-xs font-medium shadow-none"
        >
          {toastMessage}
        </div>
      )}
    </ErrorBoundary>
  );
}

export default App;
