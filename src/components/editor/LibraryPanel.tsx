import React, { useState } from 'react';
import {
  Brush,
  Check,
  ChevronDown,
  ChevronUp,
  Diamond,
  FolderOpen,
  ImagePlus,
  Loader2,
  Music,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Video,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { DEFAULT_TEXT_STYLE, type TextMaterial, type VzoomPreset } from '../../types/project';
import { LAYOUT_PRESETS } from '../../constants/presets';
import { NumericControl } from '../ui/NumericControl';
import { ColorPicker } from '../ui/ColorPicker';
import { EasingPicker } from '../ui/EasingPicker';
import { EmptyState } from '../ui/EmptyState';
import {
  FontPreviewGrid,
  MotionPreviewGrid,
  SceneEffectPreviewGrid,
  TemplatePreviewGrid,
  TextAnimationPreviewGrid,
  TextEffectPreviewGrid,
  TransitionPreviewGrid,
} from '../ui/LivePreviewGrid';
import { LayersPanel } from './LayersPanel';
import { playbackClock } from '../../engine/playbackClock';

type TextSubTab = 'templates' | 'fonts' | 'styles' | 'effects' | 'animations';

export function LibraryPanel() {
  const activeCategory = useProjectStore((s) => s.activeCategory);
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const cutoutJobs = useProjectStore((s) => s.cutoutJobs);
  const autoKey = useProjectStore((s) => s.autoKey);
  const showSafeGuides = useProjectStore((s) => s.showSafeGuides);
  const savedPresets = useProjectStore((s) => s.savedPresets);
  const customFonts = useProjectStore((s) => s.customFonts);

  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const importPhotoFiles = useProjectStore((s) => s.importPhotoFiles);
  const cancelCutoutJob = useProjectStore((s) => s.cancelCutoutJob);
  const runPersonCutout = useProjectStore((s) => s.runPersonCutout);
  const setRefineClipId = useProjectStore((s) => s.setRefineClipId);
  const removeCutoutForPhoto = useProjectStore((s) => s.removeCutoutForPhoto);
  const addTextClipAt = useProjectStore((s) => s.addTextClipAt);
  const updateClip = useProjectStore((s) => s.updateClip);
  const selectClip = useProjectStore((s) => s.selectClip);
  const setAutoKey = useProjectStore((s) => s.setAutoKey);
  const setShowSafeGuides = useProjectStore((s) => s.setShowSafeGuides);
  const setMotionBlur = useProjectStore((s) => s.setMotionBlur);
  const setSceneEffect = useProjectStore((s) => s.setSceneEffect);
  const setSceneEffectIntensity = useProjectStore((s) => s.setSceneEffectIntensity);
  const addCustomFont = useProjectStore((s) => s.addCustomFont);
  const setCameraAtTime = useProjectStore((s) => s.setCameraAtTime);
  const resetCamera = useProjectStore((s) => s.resetCamera);
  const updateVzoomSettings = useProjectStore((s) => s.updateVzoomSettings);
  const setVzoomPreset = useProjectStore((s) => s.setVzoomPreset);
  const applyVzoom = useProjectStore((s) => s.applyVzoom);
  const applyLayoutPreset = useProjectStore((s) => s.applyLayoutPreset);
  const setClipMotion = useProjectStore((s) => s.setClipMotion);
  const setClipTransition = useProjectStore((s) => s.setClipTransition);
  const updateTextStyleScoped = useProjectStore((s) => s.updateTextStyleScoped);
  const removeStylePreset = useProjectStore((s) => s.removeStylePreset);

  const [textTab, setTextTab] = useState<TextSubTab>('templates');
  const [quickText, setQuickText] = useState('');
  const [confirmAllVzoom, setConfirmAllVzoom] = useState(false);
  const [showVzoomFineTune, setShowVzoomFineTune] = useState(false);

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;
  const mediaClips = project.tracks.find((t) => t.type === 'media')?.clips || [];
  const personClips = project.tracks.find((t) => t.type === 'person')?.clips || [];
  const firstTextClip = project.tracks.find((t) => t.type === 'text')?.clips[0] || null;
  const activeTextClip = selectedClip?.type === 'text' ? selectedClip : firstTextClip;
  const activeTextStyle = { ...DEFAULT_TEXT_STYLE, ...activeTextClip?.style };

  const applyStyleToActiveText = (patch: Partial<typeof DEFAULT_TEXT_STYLE>) => {
    if (activeTextClip) {
      updateTextStyleScoped(activeTextClip.id, patch);
    } else {
      addTextClipAt(playbackClock.getTime(), quickText.trim() || 'New Lyric');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-surface">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {activeCategory}
        </span>
        <button
          type="button"
          onClick={() => setShowSafeGuides(!showSafeGuides)}
          className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${
            showSafeGuides
              ? 'border-accent bg-bg-active text-accent'
              : 'border-border bg-bg-base text-text-muted hover:text-text-primary'
          }`}
        >
          Safe Guides
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* AUDIO TAB */}
        {activeCategory === 'audio' && (
          <div className="flex flex-col gap-3">
            {project.song ? (
              <div className="rounded-md border border-border bg-bg-base p-3">
                <div className="flex items-center gap-2.5">
                  {project.song.coverArtUrl ? (
                    <img src={project.song.coverArtUrl} alt="" className="h-11 w-11 rounded-sm object-cover" />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-bg-elevated">
                      <Music className="h-5 w-5 text-accent" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-text-primary">{project.song.title}</div>
                    <div className="truncate text-[11px] text-text-secondary">{project.song.artist}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-text-muted">
                      {project.song.lyricsSource} · {project.song.timingType} timing
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="mt-3 w-full rounded-sm border border-border-strong bg-bg-elevated py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
                >
                  Replace Song or Lyrics
                </button>
              </div>
            ) : (
              <EmptyState
                icon={<Music className="h-7 w-7" />}
                title="No Song Loaded"
                description="Upload an audio file with .lrc or search YT Music metadata."
                action={
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-3 py-1.5 text-xs font-semibold text-accent-contrast"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Import Song & Lyrics
                  </button>
                }
              />
            )}
            <LayersPanel />
          </div>
        )}

        {/* MEDIA TAB */}
        {activeCategory === 'media' && (
          <div className="flex flex-col gap-3">
            <label className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-xs font-bold text-accent-contrast hover:bg-accent-hover">
              <ImagePlus className="h-4 w-4" />
              Import Photos (Photos Only)
              <input
                type="file"
                accept="image/*"
                multiple
                data-testid="photo-file-input"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length) void importPhotoFiles(files);
                  e.target.value = '';
                }}
              />
            </label>

            {mediaClips.length === 0 ? (
              <EmptyState
                icon={<ImagePlus className="h-7 w-7" />}
                title="No Photos Yet"
                description="Add photos to your video. Select Extract Person on any photo when you want a foreground cutout for layered lyrics."
              />
            ) : (
              <div className="flex flex-col gap-2">
                {mediaClips.map((clip) => {
                  const job = cutoutJobs[clip.id];
                  const hasCutout = personClips.some((p) => p.linkedTo === clip.id);
                  const isRunning =
                    job && (job.stage === 'downloading' || job.stage === 'processing' || job.stage === 'normalizing');

                  return (
                    <div
                      key={clip.id}
                      onClick={() => selectClip(clip.id)}
                      className={`flex cursor-pointer flex-col gap-2 rounded-md border p-2.5 ${
                        selectedClipId === clip.id
                          ? 'border-accent bg-bg-active'
                          : 'border-border bg-bg-base hover:bg-bg-hover'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {clip.src && (
                          <img
                            src={clip.src}
                            alt=""
                            className="h-11 w-11 shrink-0 rounded-sm border border-border object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-text-primary">{clip.name}</div>
                          <div className="font-mono text-[10px] text-text-muted">
                            {clip.start.toFixed(1)}s – {(clip.start + clip.duration).toFixed(1)}s
                          </div>
                        </div>
                      </div>

                      {isRunning && (
                        <div className="flex flex-col gap-1 rounded-sm border border-border bg-bg-surface p-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1.5 text-text-primary">
                              <Loader2 className="h-3 w-3 animate-spin text-accent" />
                              {job.stage === 'downloading'
                                ? `Downloading model (~56MB)${job.progress != null ? ` ${job.progress}%` : '...'}`
                                : 'Extracting person cutout...'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); cancelCutoutJob(clip.id); }}
                              className="text-danger hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-sm bg-bg-elevated">
                            {job.progress != null ? (
                              <div className="h-full bg-accent" style={{ width: `${job.progress}%` }} />
                            ) : (
                              <div className="h-full w-1/2 animate-pulse bg-accent" />
                            )}
                          </div>
                        </div>
                      )}

                      {job?.stage === 'no-person' && (
                        <div className="text-[11px] text-warning">{job.message}</div>
                      )}

                      <div className="flex items-center gap-1.5">
                        {!hasCutout && (
                          <button
                            type="button"
                            disabled={Boolean(isRunning) || !clip.src}
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                const response = await fetch(clip.src!);
                                if (!response.ok) throw new Error('Could not read this photo');
                                const blob = await response.blob();
                                await runPersonCutout(clip.id, blob, clip.assetKey || clip.id);
                              } catch (error) {
                                useProjectStore.getState().setToast(error instanceof Error ? error.message : 'Person extraction failed');
                              }
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-sm border border-accent/60 bg-bg-active py-1 text-[11px] font-medium text-accent hover:bg-bg-hover disabled:opacity-40"
                          >
                            <Sparkles className="h-3 w-3" />
                            {isRunning ? 'Extracting…' : 'Extract Person'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setRefineClipId(clip.id); }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-sm border border-border-strong bg-bg-elevated py-1 text-[11px] font-medium text-text-primary hover:bg-bg-hover"
                        >
                          <Brush className="h-3 w-3 text-accent" />
                          Refine Cutout
                        </button>
                        {hasCutout && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removeCutoutForPhoto(clip.id); }}
                            title="Remove cutout"
                            className="flex h-6 w-6 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-muted hover:text-danger"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <LayersPanel />
          </div>
        )}

        {/* TEXT STUDIO HUB — CapCut-style Enter Text + 5 Sub-Tabs with Live Box Grids */}
        {activeCategory === 'text' && (
          <div className="flex flex-col gap-3">
            {/* Inline Enter Text Bar matching screenshot */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={selectedClip?.type === 'text' ? selectedClip.text || '' : quickText}
                onChange={(e) => {
                  if (selectedClip?.type === 'text') {
                    updateClip(selectedClip.id, { text: e.target.value, name: e.target.value });
                  } else {
                    setQuickText(e.target.value);
                  }
                }}
                placeholder="Enter text or add lyric..."
                className="min-w-0 flex-1 rounded-md border border-border-strong bg-bg-elevated px-3 py-2 text-xs text-text-primary outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={() => {
                  if (selectedClip?.type !== 'text') {
                    addTextClipAt(playbackClock.getTime(), quickText.trim() || 'New Lyric');
                    setQuickText('');
                  }
                }}
                title={selectedClip?.type === 'text' ? 'Done editing' : 'Add lyric at playhead'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent text-accent-contrast hover:bg-accent-hover"
              >
                {selectedClip?.type === 'text' ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </button>
            </div>

            {/* 5-Tab Bar: Templates | Fonts | Styles | Effects | Animations */}
            <div className="no-scrollbar flex items-center gap-3 overflow-x-auto border-b border-border pb-1">
              {(
                [
                  { id: 'templates', label: 'Templates' },
                  { id: 'fonts', label: 'Fonts' },
                  { id: 'styles', label: 'Styles' },
                  { id: 'effects', label: 'Effects' },
                  { id: 'animations', label: 'Animations' },
                ] as { id: TextSubTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTextTab(t.id)}
                  className={`relative shrink-0 pb-1.5 text-xs font-semibold transition-colors ${
                    textTab === t.id ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                  }`}
                >
                  {t.label}
                  {textTab === t.id && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-sm bg-accent" />
                  )}
                </button>
              ))}
            </div>

            {textTab === 'templates' && (
              <TemplatePreviewGrid
                activeFont={activeTextStyle.font}
                savedPresets={savedPresets}
                onApply={(style) => applyStyleToActiveText(style)}
                onDeletePreset={(id) => void removeStylePreset(id)}
              />
            )}

            {textTab === 'fonts' && (
              <FontPreviewGrid
                value={activeTextStyle.font}
                customFonts={customFonts}
                onSelect={(font) => applyStyleToActiveText({ font })}
                onImportCustomFont={(family) => addCustomFont(family)}
              />
            )}

            {textTab === 'styles' && (
              <div className="flex flex-col gap-3">
                <ColorPicker
                  label="Text Color"
                  value={activeTextStyle.color}
                  onChange={(color) => applyStyleToActiveText({ color })}
                />
                <ColorPicker
                  label="Highlight Color"
                  value={activeTextStyle.highlightColor}
                  onChange={(highlightColor) => applyStyleToActiveText({ highlightColor })}
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-text-secondary">Canvas Material</span>
                  <div className="grid grid-cols-4 gap-1">
                    {(['none', 'glass', 'blur', 'translucent'] as TextMaterial[]).map((mat) => (
                      <button
                        key={mat}
                        type="button"
                        onClick={() => applyStyleToActiveText({ material: mat })}
                        className={`rounded-sm border py-1.5 text-[11px] capitalize ${
                          activeTextStyle.material === mat
                            ? 'border-accent bg-bg-active text-accent'
                            : 'border-border bg-bg-base text-text-secondary'
                        }`}
                      >
                        {mat}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-text-secondary">World-Space Layout</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {LAYOUT_PRESETS.map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        onClick={() => applyLayoutPreset(lp.id)}
                        title={lp.description}
                        className="rounded-sm border border-border bg-bg-elevated py-1.5 text-xs font-medium text-text-primary hover:border-accent"
                      >
                        {lp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {textTab === 'effects' && (
              <TextEffectPreviewGrid
                value={activeTextStyle.effect || 'none'}
                onChange={(effect) => applyStyleToActiveText({ effect })}
              />
            )}

            {textTab === 'animations' && (
              <TextAnimationPreviewGrid
                animation={activeTextStyle.animation || 'none'}
                highlightMode={activeTextStyle.highlightMode}
                onChangeAnimation={(animation) => applyStyleToActiveText({ animation })}
                onChangeHighlight={(highlightMode) => applyStyleToActiveText({ highlightMode })}
              />
            )}
          </div>
        )}

        {/* CAMERA & VZOOM TAB */}
        {activeCategory === 'camera' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-md border border-border bg-bg-base p-2.5">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-accent" />
                <span className="text-xs font-semibold text-text-primary">Global Camera</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoKey(!autoKey)}
                  className={`rounded-sm border px-2 py-1 text-[11px] font-medium ${
                    autoKey
                      ? 'border-accent bg-accent text-accent-contrast'
                      : 'border-border bg-bg-elevated text-text-secondary'
                  }`}
                >
                  Auto-Key {autoKey ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={resetCamera}
                  title="Clear all camera keyframes"
                  className="flex h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg-elevated text-text-secondary hover:text-danger"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  selectClip('camera-global');
                  setCameraAtTime(playbackClock.getTime(), {}, true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
              >
                <Diamond className="h-3.5 w-3.5 text-accent" />
                Add Keyframe
              </button>
              <button
                type="button"
                onClick={() => selectClip('camera-global')}
                className="rounded-sm border border-border bg-bg-base py-1.5 text-xs font-medium text-text-secondary hover:bg-bg-hover hover:text-text-primary"
              >
                Select Camera
              </button>
            </div>

            <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--m3-on-surface)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--m3-primary)]" />
                  Auto Lyric Zoom
                </span>
                <span className="text-[10px] font-medium text-[var(--m3-on-surface-variant)]">
                  Editable keyframes
                </span>
              </div>

              {/* Simple Strength Presets */}
              <div
                role="radiogroup"
                aria-label="Auto lyric zoom strength"
                className="grid grid-cols-4 gap-1.5"
              >
                {([
                  { id: 'off', label: 'Off' },
                  { id: 'low', label: 'Low' },
                  { id: 'medium', label: 'Medium' },
                  { id: 'high', label: 'High' },
                ] as { id: VzoomPreset; label: string }[]).map((p) => {
                  const active = (project.vzoom.preset || 'medium') === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`vzoom-preset-${p.id}`}
                      onClick={() => setVzoomPreset(p.id)}
                      className={`m3-chip min-h-[40px] justify-center px-1 text-xs font-semibold ${
                        active ? 'active' : ''
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick Apply Controls */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyVzoom('selected')}
                  className="m3-btn m3-btn-tonal min-h-[40px] px-2 text-xs font-semibold"
                >
                  Apply Selected
                </button>
                <button
                  type="button"
                  data-testid="vzoom-apply-all-btn"
                  onClick={() => setConfirmAllVzoom(true)}
                  className="m3-btn m3-btn-primary min-h-[40px] px-2 text-xs font-semibold"
                >
                  Apply All
                </button>
              </div>

              {confirmAllVzoom && (
                <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-high)] p-2.5 text-xs">
                  <p className="text-[var(--m3-on-surface)]">Replace camera keyframes across all lyrics? (Undoable in 1 step)</p>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmAllVzoom(false)}
                      className="m3-btn m3-btn-outlined min-h-[36px] px-3 text-[11px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="vzoom-confirm-all-btn"
                      onClick={() => { applyVzoom('all'); setConfirmAllVzoom(false); }}
                      className="m3-btn m3-btn-primary min-h-[36px] px-3 text-[11px] font-semibold"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              )}

              {/* Expandable Fine-Tuning Drawer */}
              <button
                type="button"
                aria-expanded={showVzoomFineTune}
                data-testid="vzoom-finetune-toggle"
                onClick={() => setShowVzoomFineTune((open) => !open)}
                className="flex min-h-[40px] w-full items-center justify-between rounded-[12px] bg-[var(--m3-surface-container-high)] px-3 text-xs font-medium text-[var(--m3-on-surface-variant)] transition-colors hover:text-[var(--m3-on-surface)]"
              >
                <span>Fine-tune zoom</span>
                {showVzoomFineTune ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showVzoomFineTune && (
                <div className="flex flex-col gap-2.5 border-t border-[var(--m3-outline-variant)] pt-2.5">
                  <NumericControl
                    label="Zoom Amount"
                    value={project.vzoom.zoom}
                    min={1.0}
                    max={3.5}
                    step={0.05}
                    defaultValue={1.85}
                    unit="x"
                    onChange={(v) => updateVzoomSettings({ zoom: v })}
                  />

                  <NumericControl
                    label="Lead Time"
                    value={project.vzoom.leadTime}
                    min={0.02}
                    max={0.6}
                    step={0.02}
                    defaultValue={0.14}
                    unit="s"
                    onChange={(v) => updateVzoomSettings({ leadTime: v })}
                  />

                  <NumericControl
                    label="Hold Duration"
                    value={project.vzoom.hold}
                    min={0}
                    max={1.0}
                    step={0.02}
                    defaultValue={0.12}
                    unit="s"
                    onChange={(v) => updateVzoomSettings({ hold: v })}
                  />

                  <EasingPicker
                    label="Move Easing"
                    value={project.vzoom.easing}
                    onChange={(easing) => updateVzoomSettings({ easing })}
                  />

                  <label className="flex min-h-[36px] cursor-pointer items-center justify-between text-xs text-[var(--m3-on-surface-variant)]">
                    <span>Keep neighbors visible</span>
                    <input
                      type="checkbox"
                      checked={project.vzoom.keepNeighborsVisible}
                      onChange={(e) => updateVzoomSettings({ keepNeighborsVisible: e.target.checked })}
                      className="m3-switch"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PHOTO MOTION TAB (Live Preview Boxes) */}
        {activeCategory === 'motion' && (
          <div className="flex flex-col gap-3">
            {selectedClip && selectedClip.type === 'media' ? (
              <>
                <span className="text-xs font-medium text-text-secondary">
                  Photo Motion · {selectedClip.name}
                </span>
                <MotionPreviewGrid
                  value={selectedClip.motionPreset}
                  onChange={(m) => setClipMotion(selectedClip.id, m)}
                />
              </>
            ) : (
              <EmptyState
                icon={<Type className="h-6 w-6" />}
                title="Select a Photo Clip"
                description="Tap a photo on the timeline to preview and apply live zoom, pan, drift, Ken Burns, or beat pulse."
              />
            )}
          </div>
        )}

        {/* TRANSITIONS TAB (15 Live A->B Preview Boxes) */}
        {activeCategory === 'transitions' && (
          <div className="flex flex-col gap-3">
            {selectedClip && selectedClip.type === 'media' ? (
              <>
                <span className="text-xs font-medium text-text-secondary">
                  Transition In · {selectedClip.name}
                </span>
                <TransitionPreviewGrid
                  value={selectedClip.transitionIn.type}
                  onChange={(type) => setClipTransition(selectedClip.id, { type })}
                />
                {selectedClip.transitionIn.type !== 'cut' && (
                  <>
                    <NumericControl
                      label="Duration"
                      value={selectedClip.transitionIn.duration}
                      min={0.1}
                      max={2.0}
                      step={0.05}
                      defaultValue={0.4}
                      unit="s"
                      onChange={(duration) => setClipTransition(selectedClip.id, { duration })}
                    />
                    <EasingPicker
                      value={selectedClip.transitionIn.easing}
                      cubicBezier={selectedClip.transitionIn.cubicBezier}
                      onChange={(easing, cubicBezier) => setClipTransition(selectedClip.id, { easing, cubicBezier })}
                    />
                  </>
                )}
              </>
            ) : (
              <EmptyState
                icon={<Type className="h-6 w-6" />}
                title="Select a Photo Clip"
                description="Choose a photo on the timeline to apply any of the 15 live transitions."
              />
            )}
          </div>
        )}

        {/* EFFECTS TAB (Live Scene Filters + Motion Blur + Layers) */}
        {activeCategory === 'effects' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Scene & Color Effects (Live)
              </span>
              <SceneEffectPreviewGrid
                value={project.sceneEffect || 'none'}
                onChange={(ef) => setSceneEffect(ef)}
              />
              {project.sceneEffect && project.sceneEffect !== 'none' && (
                <NumericControl
                  label="Effect Intensity"
                  value={project.sceneEffectIntensity ?? 75}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={75}
                  unit="%"
                  onChange={(v) => setSceneEffectIntensity(v)}
                />
              )}
            </div>

            <div className="rounded-md border border-border bg-bg-base p-3">
              <NumericControl
                label="Global Motion Blur"
                value={project.motionBlur ?? 0}
                min={0}
                max={100}
                step={1}
                defaultValue={0}
                unit="%"
                onChange={(v) => setMotionBlur(v)}
              />
            </div>

            <LayersPanel />
          </div>
        )}
      </div>
    </div>
  );
}
