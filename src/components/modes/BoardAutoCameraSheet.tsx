import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type {
  Board3DAutoCameraConfig,
  Board3DPhoto,
  BoardAutoCameraSpeed,
  BoardAutoCameraStyle,
  BoardAutoCameraTiming,
} from '../../types/project';

interface BoardAutoCameraSheetProps {
  open: boolean;
  onClose: () => void;
  initialConfig?: Board3DAutoCameraConfig;
  existingSpotCount: number;
  photos: Board3DPhoto[];
  lyricCount: number;
  hasBeats: boolean;
  onGenerate: (config: Board3DAutoCameraConfig, mode: 'replace' | 'add') => void;
}

const DEFAULT_CONFIG: Board3DAutoCameraConfig = {
  target: 'both',
  photoTiming: 'even',
  lyricLeadIn: 0.4,
  closeness: 0.55,
  style: 'glide',
  speed: 'normal',
  selectedPhotoIds: [],
  variationSeed: 1,
  minGap: 0.6,
};

function closenessLabel(val: number): string {
  if (val < 0.36) return 'Wide';
  if (val < 0.72) return 'Medium';
  return 'Close';
}

export function BoardAutoCameraSheet({
  open,
  onClose,
  initialConfig,
  existingSpotCount,
  photos,
  lyricCount,
  hasBeats,
  onGenerate,
}: BoardAutoCameraSheetProps) {
  const [config, setConfig] = useState<Board3DAutoCameraConfig>({
    ...DEFAULT_CONFIG,
    ...(initialConfig ?? {}),
    speed: initialConfig?.speed ?? 'normal',
    selectedPhotoIds: initialConfig?.selectedPhotoIds ?? [],
    variationSeed: initialConfig?.variationSeed ?? 1,
  });
  const [photoScope, setPhotoScope] = useState<'all' | 'pick'>(
    initialConfig?.selectedPhotoIds?.length ? 'pick' : 'all'
  );
  const [mode, setMode] = useState<'replace' | 'add'>('replace');
  const [confirmReplace, setConfirmReplace] = useState(false);

  useEffect(() => {
    if (!open) return;
    const validPhotoSet = new Set(photos.map((p) => p.id));
    const prunedIds = (initialConfig?.selectedPhotoIds ?? []).filter((id) => validPhotoSet.has(id));
    setConfig({
      ...DEFAULT_CONFIG,
      ...(initialConfig ?? {}),
      speed: initialConfig?.speed ?? 'normal',
      selectedPhotoIds: prunedIds,
      variationSeed: initialConfig?.variationSeed ?? 1,
    });
    setPhotoScope(prunedIds.length > 0 ? 'pick' : 'all');
    setConfirmReplace(false);
  }, [open, initialConfig, photos]);

  const selectedIds = useMemo(
    () => new Set(config.selectedPhotoIds ?? []),
    [config.selectedPhotoIds]
  );

  if (!open) return null;

  const activePhotoCount = photoScope === 'all' ? photos.length : selectedIds.size;
  const canRun =
    (config.target === 'photos' && activePhotoCount > 0) ||
    (config.target === 'lyrics' && lyricCount > 0) ||
    (config.target === 'both' && (activePhotoCount > 0 || lyricCount > 0));

  const togglePhoto = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setConfig((c) => ({ ...c, selectedPhotoIds: Array.from(next) }));
  };

  const handleSubmit = () => {
    if (!canRun) return;
    if (mode === 'replace' && existingSpotCount > 0 && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setConfirmReplace(false);
    const finalConfig: Board3DAutoCameraConfig = {
      ...config,
      selectedPhotoIds: photoScope === 'pick' ? Array.from(selectedIds) : [],
      variationSeed: (config.variationSeed ?? 1) + 1,
    };
    onGenerate(finalConfig, mode);
    onClose();
  };

  return (
    <div className="b3d-sheet-backdrop" onClick={onClose}>
      <div
        className="b3d-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Auto camera path"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="b3d-sheet-head">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--m3-primary)]" />
            <h2 className="font-display text-base font-bold">Auto camera path</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="b3d-icon-btn">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="b3d-sheet-body">
          {/* Fly to */}
          <div className="b3d-field">
            <span className="b3d-field-label">Fly to</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'photos', label: `Photos (${photos.length})` },
                  { id: 'lyrics', label: `Lyrics (${lyricCount})` },
                  { id: 'both', label: 'Both' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setConfig((c) => ({ ...c, target: opt.id }));
                    setConfirmReplace(false);
                  }}
                  className={`m3-chip min-h-[44px] text-xs ${config.target === opt.id ? 'is-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Which photos */}
          {(config.target === 'photos' || config.target === 'both') && photos.length > 0 && (
            <div className="b3d-field">
              <span className="b3d-field-label">Which photos</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPhotoScope('all');
                    setConfig((c) => ({ ...c, selectedPhotoIds: [] }));
                  }}
                  className={`m3-chip min-h-[42px] text-xs ${photoScope === 'all' ? 'is-active' : ''}`}
                >
                  All ({photos.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoScope('pick');
                    if (selectedIds.size === 0) {
                      setConfig((c) => ({ ...c, selectedPhotoIds: photos.map((p) => p.id) }));
                    }
                  }}
                  className={`m3-chip min-h-[42px] text-xs ${photoScope === 'pick' ? 'is-active' : ''}`}
                >
                  Pick photos ({selectedIds.size})
                </button>
              </div>
              {photoScope === 'pick' && (
                <div className="b3d-photo-pick-list">
                  {photos.map((photo, idx) => {
                    const checked = selectedIds.has(photo.id);
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => togglePhoto(photo.id)}
                        className={`b3d-photo-pick-item ${checked ? 'is-selected' : ''}`}
                      >
                        {photo.thumbUrl || photo.photoUrl ? (
                          <img src={photo.thumbUrl || photo.photoUrl} alt="" className="h-8 w-8 rounded-[6px] object-cover" />
                        ) : (
                          <span className="h-8 w-8 rounded-[6px] bg-[var(--m3-surface-container-highest)]" />
                        )}
                        <span className="truncate text-xs font-medium">{photo.name || `Photo ${idx + 1}`}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Timing */}
          <div className="b3d-field">
            <span className="b3d-field-label">Timing</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'even', label: 'Spread evenly' },
                  { id: 'custom', label: 'Use my timing' },
                  { id: 'beat', label: 'Follow the beat' },
                ] as Array<{ id: BoardAutoCameraTiming; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, photoTiming: opt.id }))}
                  className={`m3-chip min-h-[44px] px-1.5 text-[11px] leading-tight ${config.photoTiming === opt.id ? 'is-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {config.photoTiming === 'beat' && !hasBeats && (
              <span className="text-[11px] text-[var(--m3-on-surface-variant)]">
                No song beats found yet, so spots will be spread evenly.
              </span>
            )}
          </div>

          {/* Closeness */}
          <div className="b3d-field">
            <div className="flex items-center justify-between">
              <span className="b3d-field-label">Closeness</span>
              <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                {closenessLabel(config.closeness)}
              </span>
            </div>
            <input
              type="range"
              min={0.15}
              max={0.92}
              step={0.05}
              value={config.closeness}
              onChange={(e) => setConfig((c) => ({ ...c, closeness: Number(e.target.value) }))}
              className="b3d-slider"
            />
            <div className="flex justify-between text-[11px] text-[var(--m3-outline)]">
              <span>Wide</span>
              <span>Medium</span>
              <span>Close</span>
            </div>
          </div>

          {/* Movement style */}
          <div className="b3d-field">
            <span className="b3d-field-label">Movement style</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'glide', label: 'Glide' },
                  { id: 'swoop', label: 'Swoop' },
                  { id: 'punch-in', label: 'Punch-in' },
                ] as Array<{ id: BoardAutoCameraStyle; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, style: opt.id }))}
                  className={`m3-chip min-h-[44px] text-xs ${config.style === opt.id ? 'is-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Speed */}
          <div className="b3d-field">
            <span className="b3d-field-label">Speed</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'slow', label: 'Slow' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'fast', label: 'Fast' },
                ] as Array<{ id: BoardAutoCameraSpeed; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, speed: opt.id }))}
                  className={`m3-chip min-h-[44px] text-xs ${config.speed === opt.id ? 'is-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode */}
          <div className="b3d-field">
            <span className="b3d-field-label">Current spots ({existingSpotCount})</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode('replace');
                  setConfirmReplace(false);
                }}
                className={`m3-chip min-h-[44px] text-xs ${mode === 'replace' ? 'is-active' : ''}`}
              >
                Replace my spots
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('add');
                  setConfirmReplace(false);
                }}
                className={`m3-chip min-h-[44px] text-xs ${mode === 'add' ? 'is-active' : ''}`}
              >
                Add to my spots
              </button>
            </div>
          </div>

          {confirmReplace && (
            <div className="rounded-[14px] border border-[var(--m3-error)] bg-[var(--m3-surface-container)] p-3 text-xs text-[var(--m3-on-surface)]">
              This will replace {existingSpotCount} saved camera spot{existingSpotCount === 1 ? '' : 's'}. You can Undo or press Keep / Try another right after.
            </div>
          )}
        </div>

        <div className="b3d-sheet-foot">
          <button type="button" onClick={onClose} className="m3-btn m3-btn-text min-h-[48px] px-4 text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={!canRun}
            onClick={handleSubmit}
            data-testid="board3d-autocam-generate"
            className="m3-btn m3-btn-primary min-h-[48px] flex-1 text-sm font-bold"
          >
            <Sparkles className="h-4 w-4" />
            {confirmReplace ? 'Yes, replace & preview' : 'Preview path'}
          </button>
        </div>
      </div>
    </div>
  );
}
