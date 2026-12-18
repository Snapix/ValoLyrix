import React, { useState } from 'react';
import {
  Brush,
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
  XCircle,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { BUILTIN_LOOKS, LAYOUT_PRESETS, MOTION_PRESETS, TRANSITION_PRESETS } from '../../constants/presets';
import { NumericControl } from '../ui/NumericControl';
import { EasingPicker } from '../ui/EasingPicker';
import { EmptyState } from '../ui/EmptyState';
import { LayersPanel } from './LayersPanel';
import { playbackClock } from '../../engine/playbackClock';

export function LibraryPanel() {
  const activeCategory = useProjectStore((s) => s.activeCategory);
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const cutoutJobs = useProjectStore((s) => s.cutoutJobs);
  const autoKey = useProjectStore((s) => s.autoKey);
  const showSafeGuides = useProjectStore((s) => s.showSafeGuides);
  const savedPresets = useProjectStore((s) => s.savedPresets);

  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const importPhotoFiles = useProjectStore((s) => s.importPhotoFiles);
  const cancelCutoutJob = useProjectStore((s) => s.cancelCutoutJob);
  const setRefineClipId = useProjectStore((s) => s.setRefineClipId);
  const removeCutoutForPhoto = useProjectStore((s) => s.removeCutoutForPhoto);
  const addTextClipAt = useProjectStore((s) => s.addTextClipAt);
  const selectClip = useProjectStore((s) => s.selectClip);
  const setAutoKey = useProjectStore((s) => s.setAutoKey);
  const setShowSafeGuides = useProjectStore((s) => s.setShowSafeGuides);
  const setCameraAtTime = useProjectStore((s) => s.setCameraAtTime);
  const resetCamera = useProjectStore((s) => s.resetCamera);
  const updateVzoomSettings = useProjectStore((s) => s.updateVzoomSettings);
  const applyVzoom = useProjectStore((s) => s.applyVzoom);
  const applyLayoutPreset = useProjectStore((s) => s.applyLayoutPreset);
  const setClipMotion = useProjectStore((s) => s.setClipMotion);
  const setClipTransition = useProjectStore((s) => s.setClipTransition);
  const updateTextStyleScoped = useProjectStore((s) => s.updateTextStyleScoped);
  const removeStylePreset = useProjectStore((s) => s.removeStylePreset);

  const [confirmAllVzoom, setConfirmAllVzoom] = useState(false);
  const categoryHelp: Record<string, string> = { audio: 'Step 1 · Import your song and synced lyrics.', media: 'Step 2 · Add photos to build the visual background.', text: 'Step 3 · Style your lyrics, then select a word to fine-tune it.', camera: 'Create camera moves and automatic lyric zooms.', motion: 'Select a photo clip first, then choose how it moves.', transitions: 'Select a photo or lyric clip to choose how it enters.', effects: 'Select a lyric clip to apply a text look.' };

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;
  const mediaClips = project.tracks.find((t) => t.type === 'media')?.clips || [];
  const personClips = project.tracks.find((t) => t.type === 'person')?.clips || [];
  const firstTextClip = project.tracks.find((t) => t.type === 'text')?.clips[0] || null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-surface">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2.5">
        <div className="min-w-0"><div className="text-sm font-semibold capitalize text-text-primary">{activeCategory === 'text' ? 'Lyrics & Text' : activeCategory}</div><div className="text-[11px] text-text-muted">{categoryHelp[activeCategory] || 'Choose a tool to continue editing.'}</div></div>
        <button
          type="button"
          onClick={() => setShowSafeGuides(!showSafeGuides)}
          className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${
            showSafeGuides ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-muted'
          }`}
        >
          Safe Guides
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        {activeCategory === 'audio' && (
          <div className="flex flex-col gap-3">
            {project.song ? (
              <div className="rounded-sm border border-border bg-bg-base p-3">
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

        {activeCategory === 'media' && (
          <div className="flex flex-col gap-3">
            <label className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-sm bg-accent px-3 py-2 text-xs font-semibold text-accent-contrast hover:bg-accent-hover">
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
                description="Add one or more photos. Person cutout extraction runs automatically so lyrics sit behind you."
              />
            ) : (
              <div className="flex flex-col gap-2">
                {mediaClips.map((clip) => {
                  const job = cutoutJobs[clip.id];
                  const hasCutout = personClips.some((p) => p.linkedTo === clip.id);
                  const isRunning = job && (job.stage === 'downloading' || job.stage === 'processing' || job.stage === 'normalizing');

                  return (
                    <div
                      key={clip.id}
                      onClick={() => selectClip(clip.id)}
                      className={`flex flex-col gap-2 rounded-sm border p-2.5 cursor-pointer ${
                        selectedClipId === clip.id ? 'border-accent bg-bg-active' : 'border-border bg-bg-base hover:bg-bg-hover'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {clip.src && (
                          <img src={clip.src} alt="" className="h-11 w-11 shrink-0 rounded-sm object-cover border border-border" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-text-primary">{clip.name}</div>
                          <div className="font-mono text-[10px] text-text-muted">
                            {clip.start.toFixed(1)}s – {(clip.start + clip.duration).toFixed(1)}s
                          </div>
                        </div>
                      </div>

                      {/* Two-stage progress indicator for @imgly/background-removal */}
                      {isRunning && (
                        <div className="flex flex-col gap-1 rounded-sm border border-border bg-bg-surface p-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1.5 text-text-primary">
                              <Loader2 className="h-3 w-3 animate-spin text-accent" />
                              {job.stage === 'downloading'
                                ? `Downloading cutout model (~56MB)${job.progress != null ? ` ${job.progress}%` : '...'}`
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

        {activeCategory === 'text' && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => addTextClipAt(playbackClock.getTime())}
              className="touch-target flex items-center justify-center gap-1.5 rounded-sm bg-accent px-3 py-2 text-xs font-semibold text-accent-contrast hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" />
              Add Lyric Word at Playhead
            </button>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">World-Space Layout Presets</span>
              <div className="grid grid-cols-3 gap-1.5">
                {LAYOUT_PRESETS.map((lp) => (
                  <button
                    key={lp.id}
                    type="button"
                    onClick={() => applyLayoutPreset(lp.id)}
                    title={lp.description}
                    className="rounded-sm border border-border bg-bg-base py-1.5 text-xs font-medium text-text-primary hover:border-accent hover:bg-bg-hover"
                  >
                    {lp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">One-Tap Looks</span>
              <div className="flex flex-col gap-1.5">
                {BUILTIN_LOOKS.map((look) => (
                  <button
                    key={look.id}
                    type="button"
                    onClick={() => {
                      const targetId = selectedClip?.type === 'text' ? selectedClip.id : firstTextClip?.id;
                      if (targetId) updateTextStyleScoped(targetId, look.style);
                    }}
                    className="flex flex-col items-start rounded-sm border border-border bg-bg-base p-2.5 text-left hover:border-accent hover:bg-bg-hover"
                  >
                    <span className="text-xs font-semibold text-text-primary">{look.name}</span>
                    <span className="text-[11px] text-text-secondary">{look.description}</span>
                  </button>
                ))}
                {savedPresets.map((sp) => (
                  <div
                    key={sp.id}
                    className="flex items-center justify-between rounded-sm border border-border bg-bg-base px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = selectedClip?.type === 'text' ? selectedClip.id : firstTextClip?.id;
                        if (targetId) updateTextStyleScoped(targetId, sp.style);
                      }}
                      className="text-left text-xs font-medium text-text-primary hover:text-accent"
                    >
                      {sp.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeStylePreset(sp.id)}
                      className="text-text-muted hover:text-danger"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeCategory === 'camera' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-sm border border-border bg-bg-base p-2.5">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-accent" />
                <span className="text-xs font-semibold text-text-primary">Global Camera</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoKey(!autoKey)}
                  className={`rounded-sm border px-2 py-1 text-[11px] font-medium ${
                    autoKey ? 'border-accent bg-accent text-accent-contrast' : 'border-border bg-bg-elevated text-text-secondary'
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

            {/* Vzoom Generator (optional camera keyframe generator) */}
            <div className="flex flex-col gap-2.5 rounded-sm border border-border bg-bg-base p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                  <Sparkles className="h-3.5 w-3.5 text-accent" />
                  Vzoom Generator
                </span>
                <span className="text-[10px] text-text-muted">Creates editable keyframes</span>
              </div>

              <NumericControl
                label="Zoom Amount"
                value={project.vzoom.zoom}
                min={1.1}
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

              <label className="flex items-center justify-between text-xs text-text-secondary">
                <span>Keep neighbors visible</span>
                <input
                  type="checkbox"
                  checked={project.vzoom.keepNeighborsVisible}
                  onChange={(e) => updateVzoomSettings({ keepNeighborsVisible: e.target.checked })}
                  className="accent-accent"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => applyVzoom('selected')}
                  className="rounded-sm border border-border-strong bg-bg-elevated py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
                >
                  Apply to Selected
                </button>
                <button
                  type="button"
                  data-testid="vzoom-apply-all-btn"
                  onClick={() => setConfirmAllVzoom(true)}
                  className="rounded-sm bg-accent py-1.5 text-xs font-semibold text-accent-contrast hover:bg-accent-hover"
                >
                  Apply to All Lyrics
                </button>
              </div>

              {confirmAllVzoom && (
                <div className="flex flex-col gap-2 rounded-sm border border-warning bg-bg-surface p-2 text-xs">
                  <p className="text-text-primary">Replace camera keyframes across all lyrics? (Undoable in 1 step)</p>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmAllVzoom(false)}
                      className="rounded-sm border border-border bg-bg-base px-2 py-1 text-[11px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="vzoom-confirm-all-btn"
                      onClick={() => {
                        applyVzoom('all');
                        setConfirmAllVzoom(false);
                      }}
                      className="rounded-sm bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-contrast"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeCategory === 'motion' && (
          <div className="flex flex-col gap-2">
            {selectedClip && selectedClip.type === 'media' ? (
              <>
                <span className="text-xs font-medium text-text-secondary">
                  Photo Motion ({selectedClip.name})
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {MOTION_PRESETS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setClipMotion(selectedClip.id, m.id)}
                      className={`flex flex-col items-start rounded-sm border p-2 text-left ${
                        selectedClip.motionPreset === m.id
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary hover:bg-bg-hover'
                      }`}
                    >
                      <span className="text-xs font-medium">{m.label}</span>
                      <span className="text-[10px] text-text-muted">{m.description}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                icon={<Type className="h-6 w-6" />}
                title="Select a Photo Clip"
                description="Choose a photo on the timeline to apply one-tap zoom, pan, or drift motion."
              />
            )}
          </div>
        )}

        {activeCategory === 'transitions' && (
          <div className="flex flex-col gap-3">
            {selectedClip && (selectedClip.type === 'media' || selectedClip.type === 'text') ? (
              <>
                <div><div className="text-sm font-semibold text-text-primary">Entrance transition</div><div className="text-xs text-text-muted">Applied to {selectedClip.name}. Tap a style to apply it.</div></div>
                <div className="grid grid-cols-2 gap-2">
                  {TRANSITION_PRESETS.map((tr) => (
                    <button key={tr.id} type="button" onClick={() => setClipTransition(selectedClip.id, { type: tr.id })} className={`transition-preview-btn min-h-[58px] rounded-lg border px-3 py-2 text-left text-sm font-medium ${selectedClip.transitionIn.type === tr.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:bg-bg-hover'}`}>
                      <span className={`transition-preview transition-${tr.id} mb-1 block`}> </span>{tr.label}
                    </button>
                  ))}
                </div>
                {selectedClip.transitionIn.type !== 'cut' && (
                  <>
                    <NumericControl label="Duration" value={selectedClip.transitionIn.duration} min={0.1} max={2} step={0.05} defaultValue={0.4} unit="s" onChange={(duration) => setClipTransition(selectedClip.id, { duration })} />
                    <EasingPicker value={selectedClip.transitionIn.easing} cubicBezier={selectedClip.transitionIn.cubicBezier} onChange={(easing, cubicBezier) => setClipTransition(selectedClip.id, { easing, cubicBezier })} />
                  </>
                )}
              </>
            ) : (
              <EmptyState icon={<Type className="h-6 w-6" />} title="Select a Photo or Lyric Clip" description="Tap a photo or lyric on the timeline first. Then choose an entrance transition here." />
            )}
          </div>
        )}

        {activeCategory === 'effects' && (
          <div className="flex flex-col gap-3">
            {selectedClip?.type === 'text' ? (
              <>
                <div><div className="text-sm font-semibold text-text-primary">Text effects</div><div className="text-xs text-text-muted">Tap a look to apply it to the selected lyrics.</div></div>
                <div className="grid grid-cols-2 gap-2">
                  {([{id:'none',label:'None'},{id:'neon',label:'Neon'},{id:'soft-glow',label:'Soft Glow'},{id:'hard-shadow',label:'Hard Shadow'},{id:'outline-pop',label:'Outline Pop'},{id:'chromatic',label:'Chromatic'},{id:'emboss',label:'Emboss'},{id:'retro',label:'Retro'},{id:'hollow',label:'Hollow'},{id:'metal',label:'Metal'},{id:'soft-blur',label:'Soft Blur'}] as const).map(effect => (
                    <button key={effect.id} type="button" onClick={() => updateTextStyleScoped(selectedClip.id, { effect: effect.id })} className={`min-h-[66px] rounded-lg border px-3 py-2 text-left text-sm ${selectedClip.style?.effect === effect.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:bg-bg-hover'}`}>
                      <span className={`effect-preview effect-${effect.id} mb-1 block text-lg font-bold`}>Aa</span>{effect.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <EmptyState icon={<Sparkles className="h-6 w-6" />} title="Select a lyric clip" description="Choose a lyric word on the timeline to apply text effects. For photos, use the Motion and Transitions tools." />
                <LayersPanel />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
