import React from 'react';
import { EditorShell } from './components/editor/EditorShell';
import { ErrorBoundary } from './components/ui/ErrorBoundary';

export function App() {
  return (
    <ErrorBoundary panelName="ValoLyrix Studio">
      <EditorShell />
    </ErrorBoundary>
  );
}

export default App;
