import React from 'react';
import { ArrowLeft, PanelsTopLeft } from 'lucide-react';
import { TopBar } from '../editor/TopBar';
import { useProjectStore } from '../../store/useProjectStore';

export function BoardWorkspace() {
  const returnToModePicker = useProjectStore((s) => s.returnToModePicker);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-bg-base text-text-primary">
      <TopBar />
      <main className="flex min-h-0 flex-1 items-center justify-center px-5 py-8">
        <section className="flex w-full max-w-lg flex-col items-center border border-border-strong bg-bg-surface px-6 py-12 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center border border-border bg-bg-elevated text-accent"><PanelsTopLeft className="h-6 w-6" /></div>
          <h1 className="text-xl font-semibold">Board workspace</h1>
          <p className="mt-2 text-sm text-text-secondary">Coming next</p>
          <button type="button" onClick={returnToModePicker} className="mt-7 inline-flex min-h-11 items-center gap-2 border border-border-strong bg-bg-elevated px-4 text-sm font-medium hover:bg-bg-hover">
            <ArrowLeft className="h-4 w-4" /> Back to mode picker
          </button>
        </section>
      </main>
    </div>
  );
}
