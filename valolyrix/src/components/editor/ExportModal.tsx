import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Film, XCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useProjectStore } from '../../store/useProjectStore';
import { exportProjectVideo, supportsWebCodecsMp4, type ExportProgress } from '../../engine/exporter';
import type { ExportOptions } from '../../types/project';

export function ExportModal() {
  const open = useProjectStore((s) => s.showExportModal);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);
  const project = useProjectStore((s) => s.project);

  const defaultPreset: ExportOptions['preset'] =
    project.aspect === '1:1' ? 'square' : project.aspect === '16:9' ? 'landscape' : 'story';

  const [preset, setPreset] = useState<ExportOptions['preset']>(defaultPreset);
  const [quality, setQuality] = useState<ExportOptions['quality']>('high');
  const [fps, setFps] = useState<number>(project.fps || 30);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneFile, setDoneFile] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const hasWebCodecs = supportsWebCodecsMp4();

  const handleCancel = () => abortRef.current?.abort();

  const handleClose = () => {
    if (exporting) abortRef.current?.abort();
    setExporting(false);
    setShowExportModal(false);
  };

  const handleStartExport = async () => {
    setError(null);
    setDoneFile(null);
    setExporting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportProjectVideo(project, { preset, quality, fps }, (p) => setProgress(p), controller.signal);
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setDoneFile(result.filename);
    } catch (err: any) {
      setError(err?.message || 'Export failed.');
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Export Video"
      subtitle="Renders frame-by-frame using the exact same engine as the live preview"
      maxWidthClass="max-w-md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {exporting ? (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 rounded-sm border border-danger bg-bg-elevated px-3 py-1.5 text-xs font-medium text-danger hover:bg-bg-hover"
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel Export
            </button>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="rounded-sm border border-border bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-hover"
            >
              Close
            </button>
          )}
          <button
            type="button"
            disabled={exporting}
            data-testid="export-start-btn"
            onClick={() => void handleStartExport()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-1.5 text-xs font-semibold text-accent-contrast hover:bg-accent-hover disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : hasWebCodecs ? 'Export MP4' : 'Export WebM'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!hasWebCodecs && (
          <div className="flex items-start gap-2 rounded-sm border border-warning bg-bg-base p-2.5 text-xs text-warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>WebCodecs is unavailable in this browser. Export will fall back to real-time MediaRecorder (WebM).</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-secondary">Format Preset</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'story', label: 'Story / Reel', dim: '1080×1920' },
                { id: 'square', label: 'Square', dim: '1080×1080' },
                { id: 'landscape', label: 'Landscape', dim: '1920×1080' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={exporting}
                onClick={() => setPreset(opt.id)}
                className={`flex flex-col items-center rounded-sm border p-2 text-center ${
                  preset === opt.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:bg-bg-hover'
                }`}
              >
                <span className="text-xs font-medium">{opt.label}</span>
                <span className="font-mono text-[10px] text-text-muted">{opt.dim}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-secondary">Quality</span>
            <div className="grid grid-cols-2 gap-1">
              {(['fast', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={exporting}
                  onClick={() => setQuality(q)}
                  className={`rounded-sm border py-1.5 text-xs font-medium capitalize ${
                    quality === q ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-secondary">Frame Rate</span>
            <div className="grid grid-cols-2 gap-1">
              {[30, 60].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  disabled={exporting}
                  onClick={() => setFps(rate)}
                  className={`rounded-sm border py-1.5 font-mono text-xs ${
                    fps === rate ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary'
                  }`}
                >
                  {rate} fps
                </button>
              ))}
            </div>
          </div>
        </div>

        {progress && (
          <div className="flex flex-col gap-1.5 rounded-sm border border-border bg-bg-base p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-text-primary">
                <Film className="h-3.5 w-3.5 text-accent" />
                {progress.status}
              </span>
              <span className="font-mono text-text-secondary">{progress.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-bg-elevated">
              <div className="h-full bg-accent transition-all duration-150" style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="flex justify-between text-[11px] text-text-muted">
              <span>Frame {progress.currentFrame} / {progress.totalFrames}</span>
              {progress.etaSeconds != null && <span>ETA: ~{Math.ceil(progress.etaSeconds)}s</span>}
            </div>
          </div>
        )}

        {doneFile && (
          <div className="flex items-center gap-2 rounded-sm border border-success bg-bg-base p-2.5 text-xs text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Downloaded {doneFile}</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-sm border border-danger bg-bg-base p-2.5 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
