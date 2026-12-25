import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Film, Share2, XCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useProjectStore } from '../../store/useProjectStore';
import { exportProjectVideo, supportsWebCodecsMp4, type ExportProgress } from '../../engine/exporter';
import { exportBoard3DVideo } from '../../engine/boardExporter3d';
import type { ExportOptions } from '../../types/project';

export function ExportModal() {
  const open = useProjectStore((s) => s.showExportModal);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);
  const setToast = useProjectStore((s) => s.setToast);
  const project = useProjectStore((s) => s.project);

  const defaultPreset: ExportOptions['preset'] =
    project.aspect === '1:1' ? 'square' : project.aspect === '16:9' || project.aspect === '4:3' || project.aspect === '21:9' ? 'landscape' : 'story';

  const [preset, setPreset] = useState<ExportOptions['preset']>(defaultPreset);
  const [quality, setQuality] = useState<ExportOptions['quality']>('high');
  const [fps, setFps] = useState<number>(project.fps || 30);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneResult, setDoneResult] = useState<{ filename: string; blob: Blob } | null>(null);

  useEffect(() => {
    if (open && !exporting) {
      setPreset(defaultPreset);
    }
  }, [open, defaultPreset, exporting]);

  const abortRef = useRef<AbortController | null>(null);
  const hasWebCodecs = supportsWebCodecsMp4();

  const handleCancel = () => abortRef.current?.abort();

  const handleClose = () => {
    if (exporting) abortRef.current?.abort();
    setExporting(false);
    setShowExportModal(false);
  };

  const downloadResult = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleShare = async () => {
    if (!doneResult) return;
    try {
      const file = new File([doneResult.blob], doneResult.filename, {
        type: doneResult.blob.type || 'video/mp4',
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: project.name || 'ValoLyrix Video', files: [file] });
        setToast('Shared video');
      } else {
        downloadResult(doneResult.blob, doneResult.filename);
        setToast('Sharing unavailable on this browser — downloaded instead');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setToast('Could not open share sheet');
      }
    }
  };

  const handleStartExport = async (overrideQuality?: ExportOptions['quality']) => {
    const targetQuality = overrideQuality ?? quality;
    if (overrideQuality) setQuality(overrideQuality);
    setError(null);
    setDoneResult(null);
    setExporting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result =
        project.mode === 'board'
          ? await exportBoard3DVideo(project, { preset, quality: targetQuality, fps }, (p) => setProgress(p), controller.signal)
          : await exportProjectVideo(project, { preset, quality: targetQuality, fps }, (p) => setProgress(p), controller.signal);
      downloadResult(result.blob, result.filename);
      setDoneResult({ filename: result.filename, blob: result.blob });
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
      subtitle="Renders straight from the preview engine onto this device"
      maxWidthClass="max-w-md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {exporting ? (
            <button type="button" onClick={handleCancel} className="m3-btn m3-btn-danger min-h-[44px] px-4 text-xs">
              <XCircle className="h-4 w-4" /> Cancel
            </button>
          ) : (
            <button type="button" onClick={handleClose} className="m3-btn m3-btn-text min-h-[44px] px-4 text-xs">
              Close
            </button>
          )}
          <div className="flex items-center gap-2">
            {doneResult && !exporting && (
              <button
                type="button"
                data-testid="export-share-btn"
                onClick={() => void handleShare()}
                className="m3-btn m3-btn-tonal min-h-[44px] px-4 text-xs"
              >
                <Share2 className="h-4 w-4" /> Share
              </button>
            )}
            <button
              type="button"
              disabled={exporting}
              data-testid="export-start-btn"
              onClick={() => void handleStartExport()}
              className="m3-btn m3-btn-primary min-h-[44px] px-5 text-xs"
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Exporting...' : doneResult ? 'Download Again' : hasWebCodecs ? 'Export MP4' : 'Export WebM'}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!hasWebCodecs && (
          <div className="flex items-start gap-2 rounded-[14px] bg-[var(--m3-surface-container)] p-3 text-xs text-[var(--m3-on-surface-variant)] border border-[var(--m3-outline-variant)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--m3-tertiary)]" />
            <span>Your browser will export in real-time WebM format.</span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Format</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'story', label: '9:16 Reel', dim: '1080×1920' },
                { id: 'square', label: '1:1 Square', dim: '1080×1080' },
                { id: 'landscape', label: '16:9 Wide', dim: '1920×1080' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={exporting}
                onClick={() => setPreset(opt.id)}
                className={`m3-chip flex h-auto flex-col py-2.5 px-2 text-center ${preset === opt.id ? 'is-active' : ''}`}
              >
                <span className="text-xs font-semibold">{opt.label}</span>
                <span className="text-[10px] opacity-75">{opt.dim}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Quality</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['fast', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={exporting}
                  onClick={() => setQuality(q)}
                  className={`m3-chip capitalize ${quality === q ? 'is-active' : ''}`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Frame rate</span>
            <div className="grid grid-cols-2 gap-1.5">
              {[30, 60].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  disabled={exporting}
                  onClick={() => setFps(rate)}
                  className={`m3-chip ${fps === rate ? 'is-active' : ''}`}
                >
                  {rate} fps
                </button>
              ))}
            </div>
          </div>
        </div>

        {progress && (
          <div className="flex flex-col gap-2 rounded-[16px] bg-[var(--m3-surface-container)] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[var(--m3-on-surface)]">
                <Film className="h-4 w-4 text-[var(--m3-primary)]" />
                {progress.status}
              </span>
              <span className="tabular-nums font-semibold text-[var(--m3-on-surface-variant)]">{progress.percent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--m3-surface-container-highest)]">
              <div
                className="h-full rounded-full bg-[var(--m3-primary)] transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-[var(--m3-outline)]">
              <span className="tabular-nums">Frame {progress.currentFrame} / {progress.totalFrames}</span>
              {progress.etaSeconds != null && <span className="tabular-nums">~{Math.ceil(progress.etaSeconds)}s left</span>}
            </div>
          </div>
        )}

        {doneResult && (
          <div className="flex items-center gap-2 rounded-[14px] bg-[var(--m3-secondary-container)] p-3 text-xs font-medium text-[var(--m3-on-secondary-container)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Ready: {doneResult.filename}</span>
          </div>
        )}

        {error && (
          <div className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--m3-error)] bg-[var(--m3-surface-container)] p-3 text-xs text-[var(--m3-error)]">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {quality === 'high' && (
              <button
                type="button"
                onClick={() => void handleStartExport('fast')}
                className="m3-btn m3-btn-tonal self-start min-h-[38px] px-4 text-xs"
              >
                Retry with Fast quality
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
