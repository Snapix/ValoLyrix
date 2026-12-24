import React, { useState } from 'react';
import {
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Grid,
  Move,
  RotateCw,
  Scaling,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Board2DLyricStyle,
  Board2DLyricWord,
  Board3DPhoto,
  Board3DTextFacing,
  Board3DTextPreset,
  BoardFrameStyle,
  BoardGizmoMode,
  BoardLyricReveal,
} from '../../types/project';
import { TILT_PRESETS } from '../../engine/boardCamera3d';
import type { FlattenedBoardWord } from '../../engine/boardLyricsMath';

const TEXT_COLORS = ['#FFFFFF', '#D0BCFF', '#FACC15', '#EFB8C8', '#38BDF8', '#141218'];
const OUTLINE_COLORS = ['#000000', '#1D1B20', '#7C3AED', '#EC4899', '#0EA5E9', '#FFFFFF'];

const TEXT_FONTS = [
  'Plus Jakarta Sans',
  'Montserrat',
  'Noto Sans Devanagari',
  'Playfair Display',
  'Space Grotesk',
];

const TEXT_PRESETS: Array<{ id: Board3DTextPreset; label: string }> = [
  { id: 'clean', label: 'Clean' },
  { id: 'bold-outline', label: 'Bold outline' },
  { id: 'neon-glow', label: 'Neon glow' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'glass', label: 'Glass' },
  { id: '3d-thick', label: '3D thick' },
];

const REVEAL_OPTIONS: Array<{ id: BoardLyricReveal; label: string }> = [
  { id: 'pop', label: 'Pop' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'highlight', label: 'Highlight' },
  { id: 'typewriter', label: 'Typewriter' },
];

export type WordStyleScope = 'word' | 'line' | 'shown';

interface BoardSelectionToolbarProps {
  selectedPhoto: Board3DPhoto | null;
  selectedWord: FlattenedBoardWord | null;
  baseLyricStyle: Board2DLyricStyle;
  gizmoMode: BoardGizmoMode;
  gizmoSnap: boolean;
  wordScope: WordStyleScope;
  onSetGizmoMode: (mode: BoardGizmoMode) => void;
  onToggleSnap: () => void;
  onSetWordScope: (scope: WordStyleScope) => void;
  onUpdatePhoto: (id: string, patch: Partial<Board3DPhoto>, recordHistory?: boolean, label?: string) => void;
  onDuplicatePhoto: (id: string) => void;
  onDeletePhoto: (id: string) => void;
  onUpdateWord: (
    wordId: string,
    patch: Partial<Board2DLyricWord>,
    recordHistory?: boolean,
    label?: string,
  ) => void;
  onToggleWordShown: (wordId: string, shown?: boolean) => void;
  onShowWordHere: (wordId: string) => void;
  onUpdateWordStyle: (
    patch: Partial<Board2DLyricStyle>,
    scope: WordStyleScope,
    wordId: string | null,
    recordHistory?: boolean,
  ) => void;
  onClose: () => void;
}

export function BoardSelectionToolbar({
  selectedPhoto,
  selectedWord,
  baseLyricStyle,
  gizmoMode,
  gizmoSnap,
  wordScope,
  onSetGizmoMode,
  onToggleSnap,
  onSetWordScope,
  onUpdatePhoto,
  onDuplicatePhoto,
  onDeletePhoto,
  onUpdateWord,
  onToggleWordShown,
  onShowWordHere,
  onUpdateWordStyle,
  onClose,
}: BoardSelectionToolbarProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!selectedPhoto && !selectedWord) return null;

  const effectiveStyle: Board2DLyricStyle = selectedWord
    ? {
        ...baseLyricStyle,
        ...(selectedWord.line.styleOverride ?? {}),
        ...(selectedWord.word.styleOverride ?? {}),
      }
    : baseLyricStyle;

  const activePreset: Board3DTextPreset = effectiveStyle.preset ?? 'clean';
  const activeFacing: Board3DTextFacing = selectedWord?.word.facing ?? effectiveStyle.facing ?? 'fixed';
  const activeGlow = effectiveStyle.glow ?? (activePreset === 'neon-glow' ? 55 : 0);
  const activeThickness = effectiveStyle.thickness ?? (activePreset === '3d-thick' ? 50 : 0);
  const activeOpacity = effectiveStyle.opacity ?? 1;
  const activeOutlineColor = effectiveStyle.outlineColor ?? '#000000';

  const curRotX = selectedPhoto ? selectedPhoto.rotX : selectedWord?.word.rotX ?? 0;
  const curRotY = selectedPhoto ? selectedPhoto.rotY : selectedWord?.word.rotY ?? 0;
  const curRotZ = selectedPhoto ? selectedPhoto.rotZ : selectedWord?.word.rotZ ?? 0;

  const applyTiltPatch = (patch: { rotX?: number; rotY?: number; rotZ?: number }, record: boolean, label: string) => {
    if (selectedPhoto) {
      onUpdatePhoto(selectedPhoto.id, patch, record, label);
    } else if (selectedWord) {
      onUpdateWord(selectedWord.id, { placed3d: true, ...patch }, record, label);
    }
  };

  return (
    <div
      className="b3d-selection-bar"
      role="toolbar"
      aria-label={selectedPhoto ? 'Photo options' : 'Text options'}
      data-testid="board3d-selection-toolbar"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Primary 4 >=48px buttons + quick utility buttons */}
      <div className="b3d-sel-row b3d-sel-row-wrap">
        <div className="b3d-sel-group" aria-label="Move handles">
          <button
            type="button"
            onClick={() => onSetGizmoMode('translate')}
            title="Move (G)"
            data-testid="board3d-tool-move"
            className={`b3d-sel-btn-48 ${gizmoMode === 'translate' ? 'is-active' : ''}`}
          >
            <Move className="h-4 w-4" />
            <span>Move</span>
          </button>
          <button
            type="button"
            onClick={() => onSetGizmoMode('rotate')}
            title="Tilt (R)"
            data-testid="board3d-tool-tilt"
            className={`b3d-sel-btn-48 ${gizmoMode === 'rotate' ? 'is-active' : ''}`}
          >
            <RotateCw className="h-4 w-4" />
            <span>Tilt</span>
          </button>
          <button
            type="button"
            onClick={() => onSetGizmoMode('scale')}
            title="Size"
            data-testid="board3d-tool-size"
            className={`b3d-sel-btn-48 ${gizmoMode === 'scale' ? 'is-active' : ''}`}
          >
            <Scaling className="h-4 w-4" />
            <span>Size</span>
          </button>
        </div>

        {selectedWord ? (
          <button
            type="button"
            role="switch"
            aria-checked={selectedWord.shown}
            onClick={() => onToggleWordShown(selectedWord.id)}
            data-testid="board3d-word-show-toggle"
            className={`b3d-sel-btn-48 ${selectedWord.shown ? 'is-active' : ''}`}
          >
            {selectedWord.shown ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            <span>{selectedWord.shown ? 'Shown' : 'Hidden'}</span>
          </button>
        ) : selectedPhoto ? (
          <button
            type="button"
            onClick={() => onDeletePhoto(selectedPhoto.id)}
            aria-label="Delete photo"
            className="b3d-sel-btn-48 is-danger"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleSnap}
          aria-pressed={gizmoSnap}
          title="Snap"
          className={`b3d-sel-btn ${gizmoSnap ? 'is-active' : ''}`}
        >
          <Grid className="h-4 w-4" />
        </button>

        {selectedPhoto && (
          <button
            type="button"
            onClick={() => onDuplicatePhoto(selectedPhoto.id)}
            aria-label="Duplicate photo"
            className="b3d-sel-btn"
          >
            <Copy className="h-4 w-4" />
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

        <button type="button" onClick={onClose} aria-label="Done" className="b3d-sel-btn ml-auto">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Shared 3D Tilt presets + 3-axis sliders for BOTH Photos and Words */}
      <div className="b3d-sel-row b3d-sel-row-wrap">
        <span className="text-[11px] font-bold text-[var(--m3-on-surface-variant)]">3D Tilt</span>
        <div className="b3d-sel-group" aria-label="Tilt presets">
          {TILT_PRESETS.map((preset) => {
            const active =
              Math.abs(curRotX - preset.rotX) < 1 &&
              Math.abs(curRotY - preset.rotY) < 1 &&
              Math.abs(curRotZ - preset.rotZ) < 1;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  applyTiltPatch(
                    { rotX: preset.rotX, rotY: preset.rotY, rotZ: preset.rotZ },
                    true,
                    `Tilt: ${preset.label}`,
                  )
                }
                className={`b3d-sel-pill ${active ? 'is-active' : ''}`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="b3d-sel-row b3d-sel-row-wrap">
        <label className="b3d-inline-slider">
          <span>Tilt forward/back</span>
          <input
            type="range"
            min={-65}
            max={65}
            step={1}
            value={curRotX}
            onChange={(e) => applyTiltPatch({ rotX: Number(e.target.value) }, false, 'Tilt forward/back')}
            onPointerUp={() => applyTiltPatch({ rotX: curRotX }, true, 'Tilt forward/back')}
          />
          <span className="w-8 text-right tabular-nums">{Math.round(curRotX)}°</span>
        </label>

        <label className="b3d-inline-slider">
          <span>Lean left/right</span>
          <input
            type="range"
            min={-65}
            max={65}
            step={1}
            value={curRotY}
            onChange={(e) => applyTiltPatch({ rotY: Number(e.target.value) }, false, 'Lean left/right')}
            onPointerUp={() => applyTiltPatch({ rotY: curRotY }, true, 'Lean left/right')}
          />
          <span className="w-8 text-right tabular-nums">{Math.round(curRotY)}°</span>
        </label>

        <label className="b3d-inline-slider">
          <span>Spin</span>
          <input
            type="range"
            min={-65}
            max={65}
            step={1}
            value={curRotZ}
            onChange={(e) => applyTiltPatch({ rotZ: Number(e.target.value) }, false, 'Spin')}
            onPointerUp={() => applyTiltPatch({ rotZ: curRotZ }, true, 'Spin')}
          />
          <span className="w-8 text-right tabular-nums">{Math.round(curRotZ)}°</span>
        </label>
      </div>

      {/* Photo Frame & Depth */}
      {selectedPhoto && (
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
              onPointerUp={() =>
                onUpdatePhoto(selectedPhoto.id, { z: selectedPhoto.z }, true, 'Move photo closer / farther')
              }
            />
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
      )}

      {/* Rich 3D Text properties for selected Word */}
      {selectedWord && (
        <>
          <div className="b3d-sel-row b3d-sel-row-wrap">
            <input
              type="text"
              value={selectedWord.word.text}
              onChange={(e) => onUpdateWord(selectedWord.id, { text: e.target.value }, true, 'Edit word')}
              aria-label="Word text"
              className="b3d-type-input max-w-[160px]"
            />

            <button
              type="button"
              onClick={() => onShowWordHere(selectedWord.id)}
              className="b3d-sel-pill is-active"
              data-testid="board3d-word-show-here"
              title="Place this word at the center of the current camera view"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>Show here</span>
            </button>

            <div className="b3d-sel-group" aria-label="Style scope">
              {(
                [
                  { id: 'word', label: 'This word' },
                  { id: 'line', label: 'This line' },
                  { id: 'shown', label: 'All shown words' },
                ] as const
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSetWordScope(sc.id)}
                  className={`b3d-sel-pill ${wordScope === sc.id ? 'is-active' : ''}`}
                >
                  {sc.label}
                </button>
              ))}
            </div>

            <div className="b3d-sel-group" aria-label="Facing">
              <button
                type="button"
                onClick={() => onUpdateWordStyle({ facing: 'camera' }, wordScope, selectedWord.id, true)}
                className={`b3d-sel-pill ${activeFacing === 'camera' ? 'is-active' : ''}`}
              >
                Face camera
              </button>
              <button
                type="button"
                onClick={() => onUpdateWordStyle({ facing: 'fixed' }, wordScope, selectedWord.id, true)}
                className={`b3d-sel-pill ${activeFacing === 'fixed' ? 'is-active' : ''}`}
              >
                Fixed
              </button>
            </div>
          </div>

          {/* 6 Style presets */}
          <div className="b3d-sel-row b3d-sel-row-wrap">
            <span className="text-[11px] font-bold text-[var(--m3-on-surface-variant)]">Look</span>
            <div className="b3d-sel-group" aria-label="Text look presets">
              {TEXT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onUpdateWordStyle(
                      {
                        preset: p.id,
                        glow: p.id === 'neon-glow' ? Math.max(45, activeGlow) : activeGlow,
                        thickness: p.id === '3d-thick' ? Math.max(45, activeThickness) : activeThickness,
                      },
                      wordScope,
                      selectedWord.id,
                      true,
                    )
                  }
                  className={`b3d-sel-pill ${activePreset === p.id ? 'is-active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Main Sliders + Font + Swatches + Opacity + Reveal */}
          <div className="b3d-sel-row b3d-sel-row-wrap">
            <label className="b3d-inline-slider">
              <span>Size</span>
              <input
                type="range"
                min={28}
                max={96}
                step={2}
                value={effectiveStyle.fontSize}
                onChange={(e) =>
                  onUpdateWordStyle({ fontSize: Number(e.target.value) }, wordScope, selectedWord.id, false)
                }
                onPointerUp={() =>
                  onUpdateWordStyle({ fontSize: effectiveStyle.fontSize }, wordScope, selectedWord.id, true)
                }
              />
            </label>

            <label className="b3d-inline-slider">
              <span>Glow</span>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={activeGlow}
                onChange={(e) =>
                  onUpdateWordStyle({ glow: Number(e.target.value) }, wordScope, selectedWord.id, false)
                }
                onPointerUp={() =>
                  onUpdateWordStyle({ glow: activeGlow }, wordScope, selectedWord.id, true)
                }
              />
            </label>

            <label className="b3d-inline-slider">
              <span>Thickness</span>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={activeThickness}
                onChange={(e) =>
                  onUpdateWordStyle({ thickness: Number(e.target.value) }, wordScope, selectedWord.id, false)
                }
                onPointerUp={() =>
                  onUpdateWordStyle({ thickness: activeThickness }, wordScope, selectedWord.id, true)
                }
              />
            </label>

            <label className="b3d-inline-slider">
              <span>Opacity</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={activeOpacity}
                onChange={(e) =>
                  onUpdateWordStyle({ opacity: Number(e.target.value) }, wordScope, selectedWord.id, false)
                }
                onPointerUp={() =>
                  onUpdateWordStyle({ opacity: activeOpacity }, wordScope, selectedWord.id, true)
                }
              />
            </label>
          </div>

          <div className="b3d-sel-row b3d-sel-row-wrap">
            <select
              aria-label="Font"
              value={effectiveStyle.font}
              onChange={(e) => onUpdateWordStyle({ font: e.target.value }, wordScope, selectedWord.id, true)}
              className="b3d-sel-select"
            >
              {TEXT_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            <select
              aria-label="Reveal"
              value={effectiveStyle.revealStyle}
              onChange={(e) =>
                onUpdateWordStyle({ revealStyle: e.target.value as BoardLyricReveal }, wordScope, selectedWord.id, true)
              }
              className="b3d-sel-select"
            >
              {REVEAL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1" title="Text color">
              <span className="text-[10px] font-semibold text-[var(--m3-on-surface-variant)]">Fill</span>
              {TEXT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => onUpdateWordStyle({ color: hex }, wordScope, selectedWord.id, true)}
                  className={`b3d-swatch ${effectiveStyle.color.toUpperCase() === hex ? 'is-active' : ''}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1" title="Outline color">
              <span className="text-[10px] font-semibold text-[var(--m3-on-surface-variant)]">Edge</span>
              {OUTLINE_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Outline color ${hex}`}
                  onClick={() => onUpdateWordStyle({ outlineColor: hex }, wordScope, selectedWord.id, true)}
                  className={`b3d-swatch ${activeOutlineColor.toUpperCase() === hex ? 'is-active' : ''}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {showAdvanced && (
        <div className="b3d-numeric-grid">
          {(
            [
              { label: 'Left/Right', key: 'x', step: 0.2, fallback: 0 },
              { label: 'Up/Down', key: 'y', step: 0.2, fallback: 0 },
              { label: 'Closer/Farther', key: 'z', step: 0.2, fallback: 0 },
              { label: 'Size', key: 'scale', step: 0.05, fallback: 1 },
              { label: 'Tilt fwd/back', key: 'rotX', step: 1, fallback: 0 },
              { label: 'Lean L/R', key: 'rotY', step: 1, fallback: 0 },
              { label: 'Spin', key: 'rotZ', step: 1, fallback: 0 },
            ] as const
          ).map((field) => {
            const rawVal = selectedPhoto
              ? ((selectedPhoto as any)[field.key] as number | undefined)
              : ((selectedWord?.word as any)?.[field.key] as number | undefined);
            return (
              <label key={field.key} className="b3d-num-field">
                <span>{field.label}</span>
                <input
                  type="number"
                  step={field.step}
                  value={Number(((rawVal ?? field.fallback) as number).toFixed(2))}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    if (selectedPhoto) {
                      onUpdatePhoto(selectedPhoto.id, { [field.key]: val }, true, 'Adjust photo');
                    } else if (selectedWord) {
                      onUpdateWord(selectedWord.id, { placed3d: true, [field.key]: val }, true, 'Adjust word');
                    }
                  }}
                />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
