import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Music,
  RotateCcw,
  Shuffle,
  Sliders,
  Sparkles,
  Type,
  Unlock,
} from 'lucide-react';
import type {
  AspectRatio,
  Kinetic3DConfig,
  KineticBgStyle,
  KineticColorMode,
  KineticEffectMode,
  KineticWipeDir,
  KineticWordOverride,
} from '../../types/project';
import {
  DEFAULT_KINETIC_CONFIG,
  KINETIC_ACCENT_PALETTE,
  KINETIC_CSS_EFFECTS,
  KINETIC_EFFECT_LABELS,
  KINETIC_FONT_GROUPS,
  KINETIC_FONTS,
  KINETIC_PRESETS,
  KINETIC_TEXT_PRESETS,
  buildKineticFontStack,
  buildKineticWordLayout,
  countProtectedWords,
  createWordProtectionSnapshot,
  formatKineticTime,
  type KineticLyricWord,
} from '../../engine/kineticLyrics3d';
import { ensureKineticFontsLoaded } from '../../constants/fonts';
import { NumericControl } from '../ui/NumericControl';

export type KineticPanelTab = 'all' | 'word' | 'scene';

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string }> = [
  { id: '9:16', label: '9:16' },
  { id: '4:5', label: '4:5' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '16:9', label: '16:9' },
  { id: '21:9', label: '21:9' },
];

const BG_STYLES: Array<{ id: KineticBgStyle; label: string }> = [
  { id: 'pure-black', label: 'Pitch Black' },
  { id: 'studio', label: 'Spotlight' },
  { id: 'nebula', label: 'Nebula' },
  { id: 'vignette', label: 'Dark Edge' },
];

const EFFECT_MODES: Array<{ id: KineticEffectMode; label: string }> = [
  { id: 'auto', label: 'Mix' },
  { id: 'css', label: 'Glow FX' },
  { id: 'stroke', label: 'Draw' },
  { id: 'neon', label: 'Neon' },
];

const COLOR_MODES: Array<{ id: KineticColorMode; label: string }> = [
  { id: 'palette', label: 'Rainbow' },
  { id: 'single', label: 'One Color' },
];

const WEIGHT_OPTIONS: Array<{ id: number; label: string }> = [
  { id: 400, label: 'Normal' },
  { id: 700, label: 'Bold' },
  { id: 800, label: 'Heavy' },
];

const WIPE_DIRS: Array<{ id: KineticWipeDir; label: string }> = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
];

function Section({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="k3d-section">
      <button
        type="button"
        className="k3d-section-head"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{title}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && <div className="k3d-section-body">{children}</div>}
    </div>
  );
}

function FontPickerGrid({
  value,
  onPick,
  allowGlobal,
}: {
  value: string;
  onPick: (font: string) => void;
  allowGlobal?: boolean;
}) {
  useEffect(() => {
    void ensureKineticFontsLoaded([...KINETIC_FONTS]);
  }, []);

  return (
    <div className="flex flex-col gap-2">
      {allowGlobal && (
        <button
          type="button"
          className={`k3d-fx-chip w-full ${!value ? 'is-active' : ''}`}
          onClick={() => onPick('')}
        >
          Use global font
        </button>
      )}
      {KINETIC_FONT_GROUPS.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--m3-on-surface-variant)] opacity-80">
            {group.label}
          </span>
          <div className="k3d-font-grid">
            {group.fonts.map((f) => (
              <button
                key={f}
                type="button"
                data-testid={`k3d-font-${f.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className={`k3d-font-card ${value === f ? 'is-active' : ''}`}
                onClick={() => onPick(f)}
                style={{ fontFamily: buildKineticFontStack(f) }}
                title={f}
              >
                <span className="truncate">{f}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface KineticPropertiesPanelProps {
  activeTab: KineticPanelTab;
  onTabChange: (tab: KineticPanelTab) => void;
  config: Kinetic3DConfig;
  onUpdateConfig: (patch: Partial<Kinetic3DConfig>, recordHistory?: boolean) => void;
  onResetConfig: () => void;
  words: KineticLyricWord[];
  overrides: Record<string, KineticWordOverride>;
  selectedWordKey: string | null;
  onSelectWord: (wordKey: string, seek?: boolean) => void;
  onUpdateWordOverride: (wordKey: string, patch: Partial<KineticWordOverride> | null, recordHistory?: boolean) => void;
  onResetAllOverrides: () => void;
  aspect: AspectRatio;
  onSetAspect: (aspect: AspectRatio) => void;
  onOpenSongModal: () => void;
  onCloseMobile?: () => void;
}

export const KineticPropertiesPanel: React.FC<KineticPropertiesPanelProps> = ({
  activeTab,
  onTabChange,
  config,
  onUpdateConfig,
  onResetConfig,
  words,
  overrides,
  selectedWordKey,
  onSelectWord,
  onUpdateWordOverride,
  onResetAllOverrides,
  aspect,
  onSetAspect,
  onOpenSongModal,
  onCloseMobile,
}) => {
  const overrideCount = Object.keys(overrides).length;
  const protectedCount = useMemo(() => countProtectedWords(overrides), [overrides]);

  const positionedWords = useMemo(
    () => buildKineticWordLayout(words, config, overrides),
    [words, config, overrides],
  );

  const selectedWordIdx = useMemo(() => {
    if (!words.length) return -1;
    if (selectedWordKey) {
      const idx = words.findIndex((w) => w.key === selectedWordKey);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [words, selectedWordKey]);

  const selectedWord = selectedWordIdx >= 0 ? words[selectedWordIdx] : null;
  const selectedPositioned = selectedWordIdx >= 0 ? positionedWords[selectedWordIdx] : null;
  const wordOv = selectedWord ? overrides[selectedWord.key] ?? {} : {};
  const isWordProtected = Boolean(
    selectedWord && overrides[selectedWord.key] && overrides[selectedWord.key].lockFromGlobal !== false,
  );

  /**
   * Edit a single word while AUTOMATICALLY locking it from future "All Text" changes.
   * On the first edit, snapshot every current resolved property (position, tilt, font, color,
   * scale, glow, spacing, caps, effect) so future global edits never move or restyle this word.
   */
  const editSingleWord = (
    patch: Partial<KineticWordOverride>,
    recordHistory = true,
  ) => {
    if (!selectedWord || !selectedPositioned) return;
    if (!isWordProtected) {
      const snapshot = createWordProtectionSnapshot(selectedPositioned);
      onUpdateWordOverride(selectedWord.key, { ...snapshot, ...patch }, recordHistory);
    } else {
      onUpdateWordOverride(selectedWord.key, { ...patch, lockFromGlobal: true }, recordHistory);
    }
  };

  const tabs: Array<{ id: KineticPanelTab; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'All Text', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'word', label: 'This Word', icon: <Type className="h-3.5 w-3.5" /> },
    { id: 'scene', label: 'Scene', icon: <Sparkles className="h-3.5 w-3.5" /> },
  ];

  const displayPosX = selectedPositioned?.x ?? 0;
  const displayPosY = selectedPositioned?.y ?? 0;
  const displayPosZ = selectedPositioned?.z ?? 0;
  const displayRotX = selectedPositioned?.rotX ?? 0;
  const displayRotY = selectedPositioned?.rotY ?? 0;
  const displayRotZ = selectedPositioned?.rotZ ?? 0;
  const displayScale = selectedPositioned?.scale ?? config.textScale;
  const displayOpacity = selectedPositioned?.opacity ?? config.opacity;
  const displayColor = selectedPositioned?.color ?? config.accentColor;
  const displayTextColor = selectedPositioned?.textColor ?? config.textColor;
  const displayFont = selectedPositioned?.font ?? config.font;
  const displayWeight = selectedPositioned?.fontWeight ?? config.fontWeight;
  const displayLetterSpacing = selectedPositioned?.letterSpacing ?? config.letterSpacing;
  const displayUppercase = selectedPositioned?.uppercase ?? config.uppercase;
  const displayGlow = selectedPositioned?.glowIntensity ?? config.glowIntensity;
  const displayStroke = selectedPositioned?.strokeWidth ?? config.strokeWidth;
  const displayShadow = selectedPositioned?.shadowDepth ?? config.shadowDepth;
  const displayEffectMode = selectedPositioned?.effectMode ?? config.effectMode;
  const displayEffect = selectedPositioned?.effect ?? config.globalEffect;

  return (
    <aside className="k3d-props-panel" data-testid="kinetic-props-panel">
      {/* Header tabs (3 clean tabs — no Photos!) */}
      <div className="k3d-props-header">
        <div className="k3d-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              data-testid={`k3d-tab-${tab.id}`}
              className={`k3d-tab ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => onTabChange(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
        {onCloseMobile && (
          <button
            type="button"
            className="k3d-mobile-close"
            onClick={onCloseMobile}
            aria-label="Close panel"
          >
            Done
          </button>
        )}
      </div>

      {/* Scrollable panel content */}
      <div className="k3d-props-scroll">
        {/* ================= ALL TEXT TAB ================= */}
        {activeTab === 'all' && (
          <div className="flex flex-col gap-3">
            {protectedCount > 0 && (
              <div className="k3d-lock-banner" data-testid="k3d-protected-banner">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {protectedCount} custom word{protectedCount === 1 ? ' stays locked and ignores' : 's stay locked and ignore'} All Text edits.
                </span>
              </div>
            )}

            <Section title="Layout & Space">
              <NumericControl
                label="Side-to-side spread"
                value={config.spread}
                min={0.2}
                max={2.4}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.spread}
                unit="x"
                onChange={(v) => onUpdateConfig({ spread: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Orbit width"
                value={config.radius}
                min={120}
                max={1200}
                step={10}
                defaultValue={DEFAULT_KINETIC_CONFIG.radius}
                unit="px"
                onChange={(v) => onUpdateConfig({ radius: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Space between words"
                value={config.depthStep}
                min={450}
                max={3000}
                step={50}
                defaultValue={DEFAULT_KINETIC_CONFIG.depthStep}
                unit="px"
                onChange={(v) => onUpdateConfig({ depthStep: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Up & down spread"
                value={config.verticalSpread}
                min={0}
                max={2.2}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.verticalSpread}
                unit="x"
                onChange={(v) => onUpdateConfig({ verticalSpread: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Random tilt"
                value={config.tiltAmount}
                min={0}
                max={2.2}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.tiltAmount}
                unit="x"
                onChange={(v) => onUpdateConfig({ tiltAmount: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Forward tilt"
                value={config.tiltX}
                min={-45}
                max={45}
                step={1}
                defaultValue={0}
                unit="°"
                onChange={(v) => onUpdateConfig({ tiltX: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <button
                type="button"
                className="k3d-action-btn w-full"
                onClick={() => onUpdateConfig({ layoutSeed: (config.layoutSeed % 99) + 1 }, true)}
                data-testid="k3d-shuffle-path-btn"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle 3D path (#{config.layoutSeed})</span>
              </button>
            </Section>

            <Section title="Camera & Timing">
              <NumericControl
                label="Camera zoom"
                value={config.zoomLevel}
                min={0.55}
                max={2.0}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.zoomLevel}
                unit="x"
                onChange={(v) => onUpdateConfig({ zoomLevel: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Zoom-in punch"
                value={config.glideDistance}
                min={0}
                max={240}
                step={5}
                defaultValue={DEFAULT_KINETIC_CONFIG.glideDistance}
                unit="px"
                onChange={(v) => onUpdateConfig({ glideDistance: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Glide speed"
                value={config.smoothness}
                min={0.1}
                max={1.2}
                step={0.02}
                defaultValue={DEFAULT_KINETIC_CONFIG.smoothness}
                unit="s"
                onChange={(v) => onUpdateConfig({ smoothness: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Gentle float"
                value={config.floatIntensity}
                min={0}
                max={2.5}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.floatIntensity}
                unit="x"
                onChange={(v) => onUpdateConfig({ floatIntensity: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Timing shift"
                value={config.timingLeadSec}
                min={-0.5}
                max={0.5}
                step={0.05}
                defaultValue={0}
                unit="s"
                onChange={(v) => onUpdateConfig({ timingLeadSec: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
            </Section>

            <Section title="Unique Fonts">
              <FontPickerGrid
                value={config.font}
                onPick={(f) => onUpdateConfig({ font: f }, true)}
              />
            </Section>

            <Section title="Size, Look & Colors">
              <NumericControl
                label="Text size"
                value={config.textScale}
                min={0.45}
                max={2.0}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.textScale}
                unit="x"
                onChange={(v) => onUpdateConfig({ textScale: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Letter spacing"
                value={config.letterSpacing}
                min={-8}
                max={24}
                step={1}
                defaultValue={0}
                unit="px"
                onChange={(v) => onUpdateConfig({ letterSpacing: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />

              <div className="flex items-center justify-between">
                <span className="k3d-label">All CAPS</span>
                <button
                  type="button"
                  className={`k3d-toggle ${config.uppercase ? 'is-on' : ''}`}
                  onClick={() => onUpdateConfig({ uppercase: !config.uppercase }, true)}
                  aria-pressed={config.uppercase}
                >
                  {config.uppercase ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="k3d-label">Boldness</span>
                <div className="k3d-seg">
                  {WEIGHT_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className={`k3d-seg-btn ${config.fontWeight === w.id ? 'is-active' : ''}`}
                      onClick={() => onUpdateConfig({ fontWeight: w.id }, true)}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="k3d-label">Look</span>
                <div className="k3d-seg">
                  {EFFECT_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`k3d-seg-btn ${config.effectMode === m.id ? 'is-active' : ''}`}
                      onClick={() => onUpdateConfig({ effectMode: m.id }, true)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {(config.effectMode === 'auto' || config.effectMode === 'css') && (
                <div className="flex flex-col gap-1.5">
                  <span className="k3d-label">Text effect</span>
                  <div className="k3d-fx-grid">
                    <button
                      type="button"
                      className={`k3d-fx-chip ${config.globalEffect === 'auto' ? 'is-active' : ''}`}
                      onClick={() => onUpdateConfig({ globalEffect: 'auto' }, true)}
                    >
                      Mix All
                    </button>
                    {KINETIC_CSS_EFFECTS.map((fx) => (
                      <button
                        key={fx}
                        type="button"
                        className={`k3d-fx-chip ${config.globalEffect === fx ? 'is-active' : ''}`}
                        onClick={() => onUpdateConfig({ globalEffect: fx }, true)}
                      >
                        {KINETIC_EFFECT_LABELS[fx]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <span className="k3d-label">Glow colors</span>
                <div className="k3d-seg">
                  {COLOR_MODES.map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      className={`k3d-seg-btn ${config.colorMode === cm.id ? 'is-active' : ''}`}
                      onClick={() => onUpdateConfig({ colorMode: cm.id }, true)}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="k3d-label">Accent color</span>
                  <input
                    type="color"
                    value={config.accentColor}
                    onChange={(e) => onUpdateConfig({ accentColor: e.target.value, colorMode: 'single' }, true)}
                    className="k3d-color-input"
                    aria-label="Custom accent color"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {KINETIC_ACCENT_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Accent ${hex}`}
                      className={`k3d-swatch ${config.colorMode === 'single' && config.accentColor.toLowerCase() === hex ? 'is-active' : ''}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => onUpdateConfig({ accentColor: hex, colorMode: 'single' }, true)}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="k3d-label">Text color</span>
                  <input
                    type="color"
                    value={config.textColor}
                    onChange={(e) => onUpdateConfig({ textColor: e.target.value }, true)}
                    className="k3d-color-input"
                    aria-label="Text color"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {KINETIC_TEXT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`k3d-mini-pill ${config.textColor.toLowerCase() === p.hex ? 'is-active' : ''}`}
                      onClick={() => onUpdateConfig({ textColor: p.hex }, true)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <NumericControl
                label="Glow strength"
                value={config.glowIntensity}
                min={0}
                max={2.0}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.glowIntensity}
                unit="x"
                onChange={(v) => onUpdateConfig({ glowIntensity: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Outline width"
                value={config.strokeWidth}
                min={0.5}
                max={8}
                step={0.1}
                defaultValue={DEFAULT_KINETIC_CONFIG.strokeWidth}
                unit="px"
                onChange={(v) => onUpdateConfig({ strokeWidth: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Shadow depth"
                value={config.shadowDepth}
                min={0}
                max={2.0}
                step={0.05}
                defaultValue={DEFAULT_KINETIC_CONFIG.shadowDepth}
                unit="x"
                onChange={(v) => onUpdateConfig({ shadowDepth: v }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
              <NumericControl
                label="Opacity"
                value={Math.round(config.opacity * 100)}
                min={20}
                max={100}
                step={1}
                defaultValue={100}
                unit="%"
                onChange={(v) => onUpdateConfig({ opacity: v / 100 }, false)}
                onGestureEnd={() => onUpdateConfig({}, true)}
              />
            </Section>

            <button
              type="button"
              className="k3d-reset-btn"
              onClick={onResetConfig}
              data-testid="k3d-reset-all-btn"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset All Text defaults</span>
            </button>
          </div>
        )}

        {/* ================= THIS WORD TAB ================= */}
        {activeTab === 'word' && (
          <div className="flex flex-col gap-3">
            {!selectedWord || !selectedPositioned ? (
              <div className="k3d-empty">No words loaded yet. Add a song with lyrics to customize individual words.</div>
            ) : (
              <>
                <div className="k3d-word-nav">
                  <button
                    type="button"
                    className="k3d-icon-btn"
                    aria-label="Previous word"
                    disabled={selectedWordIdx <= 0}
                    onClick={() => onSelectWord(words[selectedWordIdx - 1].key, true)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0 flex-1 text-center">
                    <div className="truncate text-sm font-bold text-[var(--m3-on-surface)]">
                      {wordOv.text || selectedWord.text}
                    </div>
                    <div className="text-[11px] text-[var(--m3-on-surface-variant)]">
                      Word {selectedWordIdx + 1} of {words.length}
                      {selectedWord.timeMs != null ? ` · ${formatKineticTime(selectedWord.timeMs / 1000)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="k3d-icon-btn"
                    aria-label="Next word"
                    disabled={selectedWordIdx >= words.length - 1}
                    onClick={() => onSelectWord(words[selectedWordIdx + 1].key, true)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Protection status card */}
                <button
                  type="button"
                  data-testid="k3d-word-lock-toggle"
                  className={`k3d-lock-card ${isWordProtected ? 'is-locked' : ''}`}
                  onClick={() => {
                    if (isWordProtected) {
                      onUpdateWordOverride(selectedWord.key, { lockFromGlobal: false, lockedPosition: false }, true);
                    } else {
                      const snap = createWordProtectionSnapshot(selectedPositioned);
                      onUpdateWordOverride(selectedWord.key, snap, true);
                    }
                  }}
                >
                  {isWordProtected ? <Lock className="h-4 w-4 shrink-0" /> : <Unlock className="h-4 w-4 shrink-0" />}
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-xs font-bold">
                      {isWordProtected ? 'Locked from All Text edits' : 'Follows All Text edits'}
                    </div>
                    <div className="text-[10px] opacity-80">
                      {isWordProtected
                        ? 'Editing All Text will skip this word. Tap to unlock.'
                        : 'Edit anything below to auto-lock this word.'}
                    </div>
                  </div>
                </button>

                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="k3d-label">Word text</span>
                    <input
                      type="text"
                      className="k3d-text-input"
                      data-testid="k3d-word-text-input"
                      value={wordOv.text ?? selectedWord.text}
                      onChange={(e) => editSingleWord({ text: e.target.value }, false)}
                      onBlur={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                    />
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={`k3d-action-btn flex-1 ${wordOv.hidden ? 'is-danger' : ''}`}
                      onClick={() => editSingleWord({ hidden: !wordOv.hidden }, true)}
                    >
                      {wordOv.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{wordOv.hidden ? 'Hidden' : 'Visible'}</span>
                    </button>
                    <button
                      type="button"
                      className="k3d-action-btn flex-1"
                      disabled={Object.keys(wordOv).length === 0}
                      onClick={() => onUpdateWordOverride(selectedWord.key, null, true)}
                      data-testid="k3d-reset-word-btn"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset word</span>
                    </button>
                  </div>
                </div>

                <Section title="Position & Tilt (Stays Locked)">
                  <NumericControl
                    label="Left / Right"
                    value={displayPosX}
                    min={-1500}
                    max={1500}
                    step={10}
                    defaultValue={0}
                    unit="px"
                    onChange={(v) => editSingleWord({ absX: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Up / Down"
                    value={displayPosY}
                    min={-900}
                    max={900}
                    step={10}
                    defaultValue={0}
                    unit="px"
                    onChange={(v) => editSingleWord({ absY: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Closer / Farther"
                    value={displayPosZ}
                    min={-30000}
                    max={3000}
                    step={20}
                    defaultValue={selectedPositioned.z}
                    unit="px"
                    onChange={(v) => editSingleWord({ absZ: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Tilt sideways"
                    value={displayRotZ}
                    min={-90}
                    max={90}
                    step={1}
                    defaultValue={0}
                    unit="°"
                    onChange={(v) => editSingleWord({ absRotZ: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Turn left / right"
                    value={displayRotY}
                    min={-75}
                    max={75}
                    step={1}
                    defaultValue={0}
                    unit="°"
                    onChange={(v) => editSingleWord({ absRotY: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Tilt forward / back"
                    value={displayRotX}
                    min={-60}
                    max={60}
                    step={1}
                    defaultValue={0}
                    unit="°"
                    onChange={(v) => editSingleWord({ absRotX: v, lockedPosition: true }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                </Section>

                <Section title="Size, Spacing & Style">
                  <NumericControl
                    label="Size"
                    value={Number(displayScale.toFixed(2))}
                    min={0.3}
                    max={2.6}
                    step={0.05}
                    defaultValue={1}
                    unit="x"
                    onChange={(v) => editSingleWord({ scale: v }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Opacity"
                    value={Math.round(displayOpacity * 100)}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={100}
                    unit="%"
                    onChange={(v) => editSingleWord({ opacity: v / 100 }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Letter spacing"
                    value={displayLetterSpacing}
                    min={-8}
                    max={24}
                    step={1}
                    defaultValue={0}
                    unit="px"
                    onChange={(v) => editSingleWord({ letterSpacing: v }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <div className="flex items-center justify-between">
                    <span className="k3d-label">All CAPS</span>
                    <button
                      type="button"
                      className={`k3d-toggle ${displayUppercase ? 'is-on' : ''}`}
                      onClick={() => editSingleWord({ uppercase: !displayUppercase }, true)}
                      aria-pressed={displayUppercase}
                    >
                      {displayUppercase ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="k3d-label">Boldness</span>
                    <div className="k3d-seg">
                      {WEIGHT_OPTIONS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className={`k3d-seg-btn ${displayWeight === w.id ? 'is-active' : ''}`}
                          onClick={() => editSingleWord({ fontWeight: w.id }, true)}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <NumericControl
                    label="Glow strength"
                    value={displayGlow}
                    min={0}
                    max={2.0}
                    step={0.05}
                    defaultValue={1}
                    unit="x"
                    onChange={(v) => editSingleWord({ glowIntensity: v }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Outline width"
                    value={displayStroke}
                    min={0.5}
                    max={8}
                    step={0.1}
                    defaultValue={2.2}
                    unit="px"
                    onChange={(v) => editSingleWord({ strokeWidth: v }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                  <NumericControl
                    label="Shadow depth"
                    value={displayShadow}
                    min={0}
                    max={2.0}
                    step={0.05}
                    defaultValue={0.4}
                    unit="x"
                    onChange={(v) => editSingleWord({ shadowDepth: v }, false)}
                    onGestureEnd={() => onUpdateWordOverride(selectedWord.key, {}, true)}
                  />
                </Section>

                <Section title="Word Font" defaultOpen={false}>
                  <FontPickerGrid
                    value={displayFont}
                    onPick={(f) => editSingleWord({ font: f }, true)}
                  />
                </Section>

                <Section title="Word Colors & Effect">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="k3d-label">Glow color</span>
                      <input
                        type="color"
                        value={displayColor}
                        onChange={(e) => editSingleWord({ color: e.target.value }, true)}
                        className="k3d-color-input"
                        aria-label="Word glow color"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {KINETIC_ACCENT_PALETTE.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Word color ${hex}`}
                          className={`k3d-swatch ${displayColor.toLowerCase() === hex ? 'is-active' : ''}`}
                          style={{ backgroundColor: hex }}
                          onClick={() => editSingleWord({ color: hex }, true)}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="k3d-label">Text color</span>
                      <input
                        type="color"
                        value={displayTextColor}
                        onChange={(e) => editSingleWord({ textColor: e.target.value }, true)}
                        className="k3d-color-input"
                        aria-label="Word text color"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {KINETIC_TEXT_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`k3d-mini-pill ${displayTextColor.toLowerCase() === p.hex ? 'is-active' : ''}`}
                          onClick={() => editSingleWord({ textColor: p.hex }, true)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="k3d-label">Look</span>
                    <div className="k3d-seg">
                      {EFFECT_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`k3d-seg-btn ${displayEffectMode === m.id ? 'is-active' : ''}`}
                          onClick={() => editSingleWord({ effectMode: m.id }, true)}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="k3d-label">Text effect</span>
                    <div className="k3d-fx-grid">
                      {KINETIC_CSS_EFFECTS.map((fx) => (
                        <button
                          key={fx}
                          type="button"
                          className={`k3d-fx-chip ${displayEffect === fx ? 'is-active' : ''}`}
                          onClick={() => editSingleWord({ effect: fx, effectMode: 'css' }, true)}
                        >
                          {KINETIC_EFFECT_LABELS[fx]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="k3d-label">Draw-in side</span>
                    <div className="k3d-seg">
                      {WIPE_DIRS.map((wd) => (
                        <button
                          key={wd.id}
                          type="button"
                          className={`k3d-seg-btn ${selectedPositioned.wipeFrom === wd.id ? 'is-active' : ''}`}
                          onClick={() => editSingleWord({ wipeFrom: wd.id }, true)}
                        >
                          {wd.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </Section>

                {overrideCount > 0 && (
                  <button
                    type="button"
                    className="k3d-reset-btn"
                    onClick={onResetAllOverrides}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Unlock & reset all words ({overrideCount})</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* ================= SCENE TAB ================= */}
        {activeTab === 'scene' && (
          <div className="flex flex-col gap-3">
            <Section title="Quick Styles">
              <div className="grid grid-cols-1 gap-1.5">
                {KINETIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="k3d-preset-card"
                    onClick={() => onUpdateConfig(preset.patch, true)}
                  >
                    <span className="text-xs font-bold text-[var(--m3-on-surface)]">{preset.label}</span>
                    <span className="text-[11px] text-[var(--m3-on-surface-variant)]">{preset.hint}</span>
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Video Shape">
              <div className="grid grid-cols-3 gap-1.5">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`k3d-fx-chip ${aspect === opt.id ? 'is-active' : ''}`}
                    onClick={() => onSetAspect(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Background">
              <div className="grid grid-cols-2 gap-1.5">
                {BG_STYLES.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    className={`k3d-fx-chip ${config.bgStyle === bg.id ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateConfig(
                        bg.id === 'pure-black'
                          ? { bgStyle: 'pure-black', bgColor: '#000000', showDotGrid: false, ambientGlow: false }
                          : { bgStyle: bg.id },
                        true,
                      )
                    }
                  >
                    {bg.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <span className="k3d-label">Base color</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="k3d-mini-pill"
                    onClick={() => onUpdateConfig({ bgColor: '#000000', bgStyle: 'pure-black' }, true)}
                  >
                    Pure Black
                  </button>
                  <input
                    type="color"
                    value={config.bgColor}
                    onChange={(e) => onUpdateConfig({ bgColor: e.target.value }, true)}
                    className="k3d-color-input"
                    aria-label="Background color"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="k3d-label">Dot grid</span>
                <button
                  type="button"
                  className={`k3d-toggle ${config.showDotGrid ? 'is-on' : ''}`}
                  onClick={() => onUpdateConfig({ showDotGrid: !config.showDotGrid }, true)}
                  aria-pressed={config.showDotGrid}
                >
                  {config.showDotGrid ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="k3d-label">Back glow</span>
                <button
                  type="button"
                  className={`k3d-toggle ${config.ambientGlow ? 'is-on' : ''}`}
                  onClick={() => onUpdateConfig({ ambientGlow: !config.ambientGlow }, true)}
                  aria-pressed={config.ambientGlow}
                >
                  {config.ambientGlow ? 'On' : 'Off'}
                </button>
              </div>
            </Section>

            <button
              type="button"
              className="k3d-action-btn w-full"
              onClick={onOpenSongModal}
            >
              <Music className="h-3.5 w-3.5" />
              <span>Change song & lyrics</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
