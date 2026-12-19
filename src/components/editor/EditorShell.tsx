import React, { useEffect, useRef, useState } from 'react';
import { Sliders, Check } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { playbackClock } from '../../engine/playbackClock';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { TopBar } from './TopBar';
import { ToolRail, MENU_ITEMS } from './ToolRail';
import { LibraryPanel } from './LibraryPanel';
import { PreviewPanel } from './PreviewPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { TimelinePanel } from './TimelinePanel';
import { ImportModal } from '../import/ImportModal';
import { ExportModal } from './ExportModal';
import { RefineCutoutModal } from './RefineCutoutModal';

export function EditorShell() {
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const activeCategory = useProjectStore((s) => s.activeCategory);
  const toastMessage = useProjectStore((s) => s.toastMessage);
  const setToast = useProjectStore((s) => s.setToast);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const splitClipAtPlayhead = useProjectStore((s) => s.splitClipAtPlayhead);
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const copySelectedClip = useProjectStore((s) => s.copySelectedClip);
  const pasteClipAt = useProjectStore((s) => s.pasteClipAt);
  const project = useProjectStore((s) => s.project);

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Resizable desktop panel sizes
  const [leftWidth, setLeftWidth] = useState(272);
  const [rightWidth, setRightWidth] = useState(288);
  const [timelineHeight, setTimelineHeight] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 220 : 260
  );
  const resizeRef = useRef<{ target: 'left' | 'right' | 'timeline' | 'mobileTimeline'; startPos: number; initSize: number } | null>(null);

  // Mobile bottom sheet state ('none' | 'tool' | 'properties')
  const [mobileSheet, setMobileSheet] = useState<'none' | 'tool' | 'properties'>('none');


  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toastMessage, setToast]);

  // Global keyboard shortcuts (Space, S, Delete, Ctrl+Z/Y, Ctrl+C/V, Arrow frame nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        playbackClock.toggle();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelectedClip();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipAt(playbackClock.getTime());
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (selectedClipId) splitClipAtPlayhead(selectedClipId, playbackClock.getTime());
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selectedClipId) deleteClip(selectedClipId, e.shiftKey);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        playbackClock.seek(playbackClock.getTime() - 1 / Math.max(24, project.fps));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        playbackClock.seek(playbackClock.getTime() + 1 / Math.max(24, project.fps));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedClipId, undo, redo, splitClipAtPlayhead, deleteClip, copySelectedClip, pasteClipAt, project.fps]);

  const handleResizeMove = (e: React.PointerEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    if (r.target === 'left') {
      setLeftWidth(Math.max(220, Math.min(400, r.initSize + (e.clientX - r.startPos))));
    } else if (r.target === 'right') {
      setRightWidth(Math.max(240, Math.min(420, r.initSize - (e.clientX - r.startPos))));
    } else if (r.target === 'timeline') {
      setTimelineHeight(Math.max(160, Math.min(420, r.initSize - (e.clientY - r.startPos))));
    } else if (r.target === 'mobileTimeline') {
      setTimelineHeight(Math.max(170, Math.min(window.innerHeight * 0.48, r.initSize - (e.clientY - r.startPos))));
    }
  };

  const handleResizeUp = () => {
    resizeRef.current = null;
  };

  return (
    <div
      onPointerMove={handleResizeMove}
      onPointerUp={handleResizeUp}
      onPointerCancel={handleResizeUp}
      className="flex h-[100dvh] w-full flex-col overflow-hidden bg-bg-base text-text-primary"
    >
      <ErrorBoundary panelName="Top Bar">
        <TopBar />
      </ErrorBoundary>

      {isMobile ? (
        /* MOBILE SINGLE-COLUMN LAYOUT */
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ErrorBoundary panelName="Preview">
              <PreviewPanel />
            </ErrorBoundary>
          </div>

          {/* Context toolbar when a clip is selected */}
          {selectedClipId && (
            <div className="flex h-10 shrink-0 items-center justify-between border-y border-border bg-bg-base px-3">
              <span className="text-xs font-medium text-text-primary">Clip Selected</span>
              <button
                type="button"
                onClick={() => setMobileSheet('properties')}
                className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-2.5 py-1 text-xs font-semibold text-accent-contrast"
              >
                <Sliders className="h-3.5 w-3.5" />
                Edit Properties
              </button>
            </div>
          )}

          <div
            role="separator"
            aria-label="Resize preview and timeline"
            aria-orientation="horizontal"
            aria-valuenow={timelineHeight}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') setTimelineHeight((h) => Math.max(170, h - 20));
              if (e.key === 'ArrowDown') setTimelineHeight((h) => Math.min(window.innerHeight * 0.62, h + 20));
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              resizeRef.current = { target: 'mobileTimeline', startPos: e.clientY, initSize: timelineHeight };
            }}
            className="group flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-border bg-bg-base"
          >
            <span className="h-1 w-12 rounded-full bg-border-strong transition-colors group-hover:bg-accent" />
          </div>
          <div style={{ height: timelineHeight }} className="min-h-0 shrink-0 overflow-hidden">
            <ErrorBoundary panelName="Timeline">
              <TimelinePanel isMobile />
            </ErrorBoundary>
          </div>

          <ToolRail
            orientation="horizontal"
            onSelectCategory={() => setMobileSheet('tool')}
          />

          {/* Solid Half-Height Mobile Bottom Sheet */}
          {mobileSheet !== 'none' && (
            <>
            <button type="button" aria-label="Close editor panel" onClick={() => setMobileSheet('none')} className="absolute inset-0 z-30 bg-black/75" />
            <div className="absolute inset-x-0 bottom-0 z-40 flex max-h-[76dvh] min-h-[60dvh] flex-col border-t border-border-strong bg-black" style={{ paddingBottom: 'var(--sab)' }}>
              <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
                <div className="min-w-0"><div className="text-sm font-semibold capitalize text-text-primary">{mobileSheet === 'tool' ? MENU_ITEMS.find((item) => item.id === activeCategory)?.label || 'Tools' : 'Clip Properties'}</div><div className="text-[11px] text-text-muted">{mobileSheet === 'tool' ? 'Choose an action. Changes apply to the selected clip.' : 'Adjust the selected clip, then tap Done.'}</div></div>
                <button
                  type="button"
                  onClick={() => setMobileSheet('none')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast"
                >
                  <Check className="h-3.5 w-3.5" />
                  Done
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [touch-action:pan-y]">
                {mobileSheet === 'tool' ? (
                  <ErrorBoundary panelName="Tool Drawer">
                    <LibraryPanel />
                  </ErrorBoundary>
                ) : (
                  <ErrorBoundary panelName="Properties">
                    <PropertiesPanel />
                  </ErrorBoundary>
                )}
              </div>
            </div>
            </>
          )}
        </main>
      ) : (
        /* DESKTOP 5-ZONE RESIZABLE WORKSPACE */
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <ToolRail orientation="vertical" />

            {/* Left Library Panel */}
            <div style={{ width: leftWidth }} className="min-h-0 shrink-0 overflow-hidden border-r border-border">
              <ErrorBoundary panelName="Library Panel">
                <LibraryPanel />
              </ErrorBoundary>
            </div>

            {/* Left Resize Handle */}
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                resizeRef.current = { target: 'left', startPos: e.clientX, initSize: leftWidth };
              }}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-accent"
            />

            {/* Center Preview */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <ErrorBoundary panelName="Preview">
                <PreviewPanel />
              </ErrorBoundary>
            </div>

            {/* Right Resize Handle */}
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                resizeRef.current = { target: 'right', startPos: e.clientX, initSize: rightWidth };
              }}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-accent"
            />

            {/* Right Properties Panel */}
            <div style={{ width: rightWidth }} className="min-h-0 shrink-0 overflow-hidden border-l border-border">
              <ErrorBoundary panelName="Properties Panel">
                <PropertiesPanel />
              </ErrorBoundary>
            </div>
          </div>

          {/* Horizontal Timeline Resize Handle */}
          <div
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              resizeRef.current = { target: 'timeline', startPos: e.clientY, initSize: timelineHeight };
            }}
            className="h-1 shrink-0 cursor-row-resize bg-transparent hover:bg-accent"
          />

          {/* Bottom Timeline */}
          <div style={{ height: timelineHeight }} className="min-h-0 shrink-0 overflow-hidden">
            <ErrorBoundary panelName="Timeline">
              <TimelinePanel />
            </ErrorBoundary>
          </div>
        </main>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-14 left-1/2 z-50 -translate-x-1/2 border border-border-strong bg-black px-3.5 py-2 text-xs font-medium text-text-primary"
        >
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      <ImportModal />
      <ExportModal />
      <RefineCutoutModal />
    </div>
  );
}
