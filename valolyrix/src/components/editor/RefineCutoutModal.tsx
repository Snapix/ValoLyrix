import React, { useEffect, useRef, useState } from 'react';
import { Brush, Eraser, Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { NumericControl } from '../ui/NumericControl';
import { useProjectStore } from '../../store/useProjectStore';

export function RefineCutoutModal() {
  const refineClipId = useProjectStore((s) => s.refineClipId);
  const setRefineClipId = useProjectStore((s) => s.setRefineClipId);
  const project = useProjectStore((s) => s.project);
  const updateCutoutFromRefine = useProjectStore((s) => s.updateCutoutFromRefine);

  const [mode, setMode] = useState<'erase' | 'restore'>('erase');
  const [brushSize, setBrushSize] = useState(28);
  const [saving, setSaving] = useState(false);

  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const cutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoImgRef = useRef<HTMLImageElement | null>(null);
  const paintingRef = useRef(false);

  const mediaClip = refineClipId
    ? project.tracks.find((t) => t.type === 'media')?.clips.find((c) => c.id === refineClipId)
    : null;
  const personClip = refineClipId
    ? project.tracks.find((t) => t.type === 'person')?.clips.find((c) => c.linkedTo === refineClipId)
    : null;

  const redrawDisplay = () => {
    const disp = displayCanvasRef.current;
    const cut = cutoutCanvasRef.current;
    const photo = photoImgRef.current;
    if (!disp || !cut || !photo) return;
    const ctx = disp.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, disp.width, disp.height);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(photo, 0, 0, disp.width, disp.height);
    ctx.restore();
    ctx.drawImage(cut, 0, 0, disp.width, disp.height);
  };

  useEffect(() => {
    if (!refineClipId || !mediaClip?.src) return;
    let cancelled = false;

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });

    void (async () => {
      try {
        const photo = await loadImg(mediaClip.src!);
        if (cancelled) return;
        photoImgRef.current = photo;

        const w = photo.naturalWidth;
        const h = photo.naturalHeight;
        const cut = document.createElement('canvas');
        cut.width = w;
        cut.height = h;
        const cutCtx = cut.getContext('2d')!;

        if (personClip?.src) {
          const cutoutImg = await loadImg(personClip.src);
          if (!cancelled) cutCtx.drawImage(cutoutImg, 0, 0, w, h);
        } else {
          cutCtx.drawImage(photo, 0, 0, w, h);
        }

        cutoutCanvasRef.current = cut;
        if (displayCanvasRef.current) {
          displayCanvasRef.current.width = w;
          displayCanvasRef.current.height = h;
        }
        redrawDisplay();
      } catch {}
    })();

    return () => { cancelled = true; };
  }, [refineClipId, mediaClip?.src, personClip?.src]);

  const paintAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const disp = displayCanvasRef.current;
    const cut = cutoutCanvasRef.current;
    const photo = photoImgRef.current;
    if (!disp || !cut || !photo) return;

    const rect = disp.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * cut.width;
    const y = ((e.clientY - rect.top) / rect.height) * cut.height;
    const radius = (brushSize / rect.width) * cut.width;

    const ctx = cut.getContext('2d')!;
    ctx.save();
    if (mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(photo, 0, 0, cut.width, cut.height);
    }
    ctx.restore();
    redrawDisplay();
  };

  const handleSave = async () => {
    if (!refineClipId || !cutoutCanvasRef.current) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        cutoutCanvasRef.current!.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode refined cutout'))),
          'image/png'
        );
      });
      await updateCutoutFromRefine(refineClipId, blob);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(refineClipId)}
      onClose={() => setRefineClipId(null)}
      title="Refine Person Cutout"
      subtitle="Paint with Erase to remove background or Restore to bring back hair & hands"
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setRefineClipId(null)}
            className="rounded-sm border border-border bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-1.5 text-xs font-semibold text-accent-contrast hover:bg-accent-hover disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Cutout'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3 rounded-sm border border-border bg-bg-base p-2.5">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setMode('erase')}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium ${
                mode === 'erase' ? 'border-accent bg-accent text-accent-contrast' : 'border-border bg-bg-elevated text-text-secondary'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              Erase
            </button>
            <button
              type="button"
              onClick={() => setMode('restore')}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium ${
                mode === 'restore' ? 'border-accent bg-accent text-accent-contrast' : 'border-border bg-bg-elevated text-text-secondary'
              }`}
            >
              <Brush className="h-3.5 w-3.5" />
              Restore
            </button>
          </div>
          <div className="min-w-[160px] flex-1">
            <NumericControl
              label="Brush Size"
              value={brushSize}
              min={6}
              max={90}
              step={2}
              defaultValue={28}
              unit="px"
              onChange={setBrushSize}
            />
          </div>
        </div>

        <div className="flex max-h-[55dvh] items-center justify-center overflow-hidden rounded-sm border border-border bg-bg-base p-2">
          <canvas
            ref={displayCanvasRef}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); paintingRef.current = true; paintAt(e); }}
            onPointerMove={(e) => { if (paintingRef.current) paintAt(e); }}
            onPointerUp={(e) => { e.currentTarget.releasePointerCapture(e.pointerId); paintingRef.current = false; }}
            className="max-h-[52dvh] max-w-full cursor-crosshair touch-none object-contain"
          />
        </div>
      </div>
    </Modal>
  );
}
