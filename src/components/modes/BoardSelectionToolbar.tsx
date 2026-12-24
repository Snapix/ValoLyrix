import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Eye,
  EyeOff,
  Grid,
  Move,
  RotateCcw,
  RotateCw,
  Scaling,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Board2DLyricLine,
  Board2DLyricStyle,
  Board3DPhoto,
  BoardFrameStyle,
  BoardGizmoMode,
  BoardLyricAlign,
  BoardLyricPosition,
  BoardLyricReveal,
} from '../../types/project';

const LYRIC_COLORS = ['#FFFFFF', '#D0BCFF', '#FACC15', '#EFB8C8', '#38BDF8', '#141218'];
const LYRIC_FONTS = [
  'Plus Jakarta Sans',
  'Montserrat',
  'Noto Sans Devanagari',
  'Playfair Display',
  'Space Grotesk',
];

const REVEAL_OPTIONS: Array<{ id: BoardLyricReveal; label: string }> = [
  { id: 'pop', label: 'Pop' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'highlight', label: 'Highlight' },
  { id: 'typewriter', label: 'Typewriter' },
];

interface BoardSelectionToolbarProps {
  selectedPhoto: Board3DPhoto | null;
  selectedLyric: Board2DLyricLine | null;
  baseLyricStyle: Board2DLyricStyle;
  gizmoMode: BoardGizmoMode;
  gizmoSnap: boolean;
  lyricScope: 'line' | 'all';
  onSetGizmoMode: (mode: BoardGizmoMode) => void;
  onToggleSnap: () => void;
  onSetLyricScope: (scope: 'line' | 'all') => void;
  onUpdatePhoto: (id: string, patch: Partial<Board3DPhoto>, recordHistory?: boolean, label?: string) => void;
  onDuplicatePhoto: (id: string) => void;
  onDeletePhoto: (id: string) => void;
  onUpdateLyricLine: (id: string, patch: Partial<Board2DLyricLine>, label?: string) => void;
  onResetLyricInFrontOfCamera?: (id: string) => void;
  onDeleteLyricLine: (id: string) => void;
  onUpdateLyricStyle: (
    patch: Partial<Board2DLyricStyle>,
    scope: 'line' | 'all',
    lineId: string | null,
    recordHistory?: boolean,
  ) => void;
  onClose: () => void;
}

export function BoardSelectionToolbar({
  selectedPhoto,
  selectedLyric,
  baseLyricStyle,
  gizmoMode,
  gizmoSnap,
  lyricScope,
  onSetGizmoMode,
  onToggleSnap,
  onSetLyricScope,
  onUpdatePhoto,
  onDuplicatePhoto,
  onDeletePhoto,
  onUpdateLyricLine,
  onResetLyricInFrontOfCamera,
  onDeleteLyricLine,
  onUpdateLyricStyle,
  onClose,
}: BoardSelectionToolbarProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!selectedPhoto && !selectedLyric) return null;

  const effectiveStyle: Board2DLyricStyle = selectedLyric
    ? { ...baseLyricStyle, ...(selectedLyric.styleOverride ?? {}) }
    : baseLyricStyle;

  return (
    <div
      className="b3d-selection-bar"
      role="toolbar"
      aria-label={selectedPhoto ? 'Photo options' : 'Lyric options'}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Photo controls */}
      {selectedPhoto && (
        <>
          <div className="b3d-sel-row">
            <div className="b3d-sel-group" aria-label="Move handles">
              <button
                type="button"
                onClick={() => onSetGizmoMode('translate')}
                aria-label="Move photo"
                title="Move handles: Move"
                className={`b3d-sel-btn ${gizmoMode === 'translate' ? 'is-active' : ''}`}
              >
                <Move className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onSetGizmoMode('rotate')}
                aria-label="Turn photo"
                title="Move handles: Turn"
                className={`b3d-sel-btn ${gizmoMode === 'rotate' ? 'is-active' : ''}`}
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onSetGizmoMode('scale')}
                aria-label="Resize photo"
                title="Move handles: Size"
                className={`b3d-sel-btn ${gizmoMode === 'scale' ? 'is-active' : ''}`}
              >
                <Scaling className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleSnap}
              aria-pressed={gizmoSnap}
              title="Snap"
              className={`b3d-sel-btn ${gizmoSnap ? 'is-active' : ''}`}
            >
              <Grid className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-pressed={showAdvanced}
              className={`b3d-sel-pill ${showAdvanced ? 'is-active' : ''}`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Advanced</span>
            </button>

            <button
              type="button"
              onClick={() => onDuplicatePhoto(selectedPhoto.id)}
              aria-label="Duplicate photo"
              className="b3d-sel-btn"
            >
              <Copy className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onDeletePhoto(selectedPhoto.id)}
              aria-label="Delete photo"
              className="b3d-sel-btn is-danger"
            >
              <Trash2 className="h-4 w-4" />
            </button>

            <button type="button" onClick={onClose} aria-label="Done" className="b3d-sel-btn ml-auto">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="b3d-sel-row b3d-sel-row-wrap">
            <label className="b3d-inline-slider">
              <span>Closer / Farther</span>
              <input
                type="range"
                min={-28}
                max={6}
                step={0.2}
                value={selectedPhoto.z}
                onChange={(e) => onUpdatePhoto(selectedPhoto.id, { z: Number(e.target.value) }, false)}
                onPointerUp={() => onUpdatePhoto(selectedPhoto.id, { z: selectedPhoto.z }, true, 'Move photo closer / farther')}
              />
            </label>

            <label className="b3d-inline-slider">
              <span>Tilt sideways</span>
              <input
                type="range"
                min={-35}
                max={35}
                step={1}
                value={selectedPhoto.rotZ}
                onChange={(e) => onUpdatePhoto(selectedPhoto.id, { rotZ: Number(e.target.value) }, false)}
                onPointerUp={() => onUpdatePhoto(selectedPhoto.id, { rotZ: selectedPhoto.rotZ }, true, 'Tilt photo sideways')}
              />
              <span className="tabular-nums w-8 text-right">{Math.round(selectedPhoto.rotZ)}°</span>
            </label>

            <div className="b3d-sel-group" aria-label="Frame">
              <span className="px-1.5 text-[11px] font-semibold text-[var(--m3-on-surface-variant)]">Frame</span>
              {(['none', 'thin', 'polaroid'] as BoardFrameStyle[]).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onUpdatePhoto(selectedPhoto.id, { frameStyle: style }, true, 'Change frame')}
                  className={`b3d-sel-pill capitalize ${selectedPhoto.frameStyle === style ? 'is-active' : ''}`}
                >
                  {style === 'none' ? 'None' : style === 'thin' ? 'Thin' : 'Polaroid'}
                </button>
              ))}
            </div>
          </div>

          {showAdvanced && (
            <div className="b3d-numeric-grid">
              {(
                [
                  { label: 'Left/Right', key: 'x', step: 0.2 },
                  { label: 'Up/Down', key: 'y', step: 0.2 },
                  { label: 'Closer/Farther', key: 'z', step: 0.2 },
                  { label: 'Size', key: 'scale', step: 0.05 },
                  { label: 'Tilt up/down', key: 'rotX', step: 1 },
                  { label: 'Turn', key: 'rotY', step: 1 },
                  { label: 'Tilt sideways', key: 'rotZ', step: 1 },
                ] as const
              ).map((field) => (
                <label key={field.key} className="b3d-num-field">
                  <span>{field.label}</span>
                  <input
                    type="number"
                    step={field.step}
                    value={Number(((selectedPhoto as any)[field.key] ?? 0).toFixed(2))}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      onUpdatePhoto(selectedPhoto.id, { [field.key]: val }, true, 'Adjust photo');
                    }}
                  />
                </label>
              ))}
            </div>
          )}
        </>
      )}

      {/* 3D Lyric controls */}
      {selectedLyric && (
        <>
          <div className="b3d-sel-row b3d-sel-row-wrap">
            <div className="b3d-sel-group" aria-label="Move handles">
              <button
                type="button"
                onClick={() => onSetGizmoMode('translate')}
                aria-label="Move lyric"
                title="Move handles: Move"
                className={`b3d-sel-btn ${gizmoMode === 'translate' ? 'is-active' : ''}`}
              >
                <Move className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onSetGizmoMode('rotate')}
                aria-label="Turn lyric"
                title="Move handles: Turn"
                className={`b3d-sel-btn ${gizmoMode === 'rotate' ? 'is-active' : ''}`}
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onSetGizmoMode('scale')}
                aria-label="Resize lyric"
                title="Move handles: Size"
                className={`b3d-sel-btn ${gizmoMode === 'scale' ? 'is-active' : ''}`}
              >
                <Scaling className="h-4 w-4" />
              </button>
            </div>

            {onResetLyricInFrontOfCamera && (
              <button
                type="button"
                onClick={() => onResetLyricInFrontOfCamera(selectedLyric.lineId)}
                className="b3d-sel-pill"
                title="Place this lyric in front of the current camera view"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>In front of camera</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-pressed={showAdvanced}
              className={`b3d-sel-pill ${showAdvanced ? 'is-active' : ''}`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Advanced</span>
            </button>

            <div className="b3d-sel-group">
              <button
                type="button"
                onClick={() => onSetLyricScope('line')}
                className={`b3d-sel-pill ${lyricScope === 'line' ? 'is-active' : ''}`}
              >
                This line
              </button>
              <button
                type="button"
                onClick={() => onSetLyricScope('all')}
                className={`b3d-sel-pill ${lyricScope === 'all' ? 'is-active' : ''}`}
              >
                All lines
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateLyricLine(
                  selectedLyric.lineId,
                  { hidden: !selectedLyric.hidden },
                  selectedLyric.hidden ? 'Show lyric' : 'Hide lyric'
                )
              }
              className={`b3d-sel-pill ${selectedLyric.hidden ? 'is-danger' : ''}`}
            >
              {selectedLyric.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{selectedLyric.hidden ? 'Show' : 'Hide'}</span>
            </button>

            <button
              type="button"
              onClick={() => onDeleteLyricLine(selectedLyric.lineId)}
              aria-label="Delete lyric line"
              className="b3d-sel-btn is-danger ml-auto"
            >
              <Trash2 className="h-4 w-4" />
            </button>

            <button type="button" onClick={onClose} aria-label="Done" className="b3d-sel-btn">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="b3d-sel-row b3d-sel-row-wrap">
            <input
              type="text"
              value={selectedLyric.text}
              onChange={(e) => onUpdateLyricLine(selectedLyric.lineId, { text: e.target.value }, 'Edit lyric text')}
              aria-label="Lyric text"
              className="b3d-type-input"
            />
            <label className="b3d-inline-slider">
              <span>Closer / Farther</span>
              <input
                type="range"
                min={-28}
                max={8}
                step={0.2}
                value={selectedLyric.z ?? 0}
                onChange={(e) =>
                  onUpdateLyricLine(selectedLyric.lineId, { placed3d: true, z: Number(e.target.value) }, 'Move lyric closer / farther')
                }
              />
            </label>
            <label className="b3d-inline-slider">
              <span>Tilt sideways</span>
              <input
                type="range"
                min={-35}
                max={35}
                step={1}
                value={selectedLyric.rotZ ?? 0}
                onChange={(e) =>
                  onUpdateLyricLine(selectedLyric.lineId, { placed3d: true, rotZ: Number(e.target.value) }, 'Tilt lyric sideways')
                }
              />
              <span className="w-8 text-right tabular-nums">{Math.round(selectedLyric.rotZ ?? 0)}°</span>
            </label>
          </div>

          {showAdvanced && (
            <div className="b3d-numeric-grid">
              {(
                [
                  { label: 'Left/Right', key: 'x', step: 0.2, fallback: 0 },
                  { label: 'Up/Down', key: 'y', step: 0.2, fallback: 0 },
                  { label: 'Closer/Farther', key: 'z', step: 0.2, fallback: 0 },
                  { label: 'Size', key: 'scale', step: 0.05, fallback: 1 },
                  { label: 'Tilt up/down', key: 'rotX', step: 1, fallback: 0 },
                  { label: 'Turn', key: 'rotY', step: 1, fallback: 0 },
                  { label: 'Tilt sideways', key: 'rotZ', step: 1, fallback: 0 },
                ] as const
              ).map((field) => (
                <label key={field.key} className="b3d-num-field">
                  <span>{field.label}</span>
                  <input
                    type="number"
                    step={field.step}
                    value={Number((((selectedLyric as any)[field.key] ?? field.fallback) as number).toFixed(2))}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      onUpdateLyricLine(selectedLyric.lineId, { placed3d: true, [field.key]: val }, 'Adjust 3D lyric');
                    }}
                  />
                </label>
              ))}
            </div>
          )}

          <div className="b3d-sel-row b3d-sel-row-wrap">
            <div className="b3d-sel-group" aria-label="Position">
              {(['top', 'center', 'bottom'] as BoardLyricPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onUpdateLyricStyle({ position: pos }, lyricScope, selectedLyric.lineId, true)}
                  className={`b3d-sel-pill capitalize ${effectiveStyle.position === pos ? 'is-active' : ''}`}
                >
                  {pos}
                </button>
              ))}
            </div>

            <select
              aria-label="Word reveal style"
              value={effectiveStyle.revealStyle}
              onChange={(e) =>
                onUpdateLyricStyle({ revealStyle: e.target.value as BoardLyricReveal }, lyricScope, selectedLyric.lineId, true)
              }
              className="b3d-sel-select"
            >
              {REVEAL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>

            <select
              aria-label="Font"
              value={effectiveStyle.font}
              onChange={(e) =>
                onUpdateLyricStyle({ font: e.target.value }, lyricScope, selectedLyric.lineId, true)
              }
              className="b3d-sel-select"
            >
              {LYRIC_FONTS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>

            <label className="b3d-inline-slider">
              <span>Size</span>
              <input
                type="range"
                min={28}
                max={92}
                step={2}
                value={effectiveStyle.fontSize}
                onChange={(e) =>
                  onUpdateLyricStyle({ fontSize: Number(e.target.value) }, lyricScope, selectedLyric.lineId, false)
                }
                onPointerUp={() =>
                  onUpdateLyricStyle({ fontSize: effectiveStyle.fontSize }, lyricScope, selectedLyric.lineId, true)
                }
              />
            </label>

            <div className="flex items-center gap-1">
              {LYRIC_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => onUpdateLyricStyle({ color: hex }, lyricScope, selectedLyric.lineId, true)}
                  className={`b3d-swatch ${effectiveStyle.color.toUpperCase() === hex ? 'is-active' : ''}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            <div className="b3d-sel-group" aria-label="Alignment">
              {(
                [
                  { id: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                  { id: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
                  { id: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
                ] as Array<{ id: BoardLyricAlign; icon: React.ReactNode }>
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  aria-label={`Align ${al.id}`}
                  onClick={() => onUpdateLyricStyle({ align: al.id }, lyricScope, selectedLyric.lineId, true)}
                  className={`b3d-sel-btn h-8 w-8 ${effectiveStyle.align === al.id ? 'is-active' : ''}`}
                >
                  {al.icon}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onUpdateLyricStyle({ outline: !effectiveStyle.outline }, lyricScope, selectedLyric.lineId, true)}
              className={`b3d-sel-pill ${effectiveStyle.outline ? 'is-active' : ''}`}
            >
              Outline
            </button>
            <button
              type="button"
              onClick={() => onUpdateLyricStyle({ shadow: !effectiveStyle.shadow }, lyricScope, selectedLyric.lineId, true)}
              className={`b3d-sel-pill ${effectiveStyle.shadow ? 'is-active' : ''}`}
            >
              Shadow
            </button>
          </div>
        </>
      )}
    </div>
  );
}
