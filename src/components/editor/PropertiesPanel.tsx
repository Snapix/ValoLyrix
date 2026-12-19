import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Diamond,
  Plus,
  Save,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { DEFAULT_TEXT_STYLE, DEFAULT_TRANSFORM, type EditScope, type TextMaterial } from '../../types/project';
import { NumericControl } from '../ui/NumericControl';
import { ColorPicker } from '../ui/ColorPicker';
import { EasingPicker } from '../ui/EasingPicker';
import { KeyframeToggle } from '../ui/KeyframeToggle';
import { EmptyState } from '../ui/EmptyState';
import {
  FontPreviewGrid,
  MotionPreviewGrid,
  TextAnimationPreviewGrid,
  TextEffectPreviewGrid,
  TransitionPreviewGrid,
} from '../ui/LivePreviewGrid';
import { playbackClock } from '../../engine/playbackClock';
import { getCameraAt } from '../../engine/drawFrame';

function CollapsibleSection({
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
    <div className="border-b border-border">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="sticky top-0 z-10 flex w-full items-center justify-between bg-bg-surface px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-text-secondary hover:bg-bg-hover hover:text-text-primary"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {open && <div className="flex flex-col gap-3 px-3 pb-3.5 pt-1">{children}</div>}
    </div>
  );
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedKeyframeId = useProjectStore((s) => s.selectedKeyframeId);
  const editScope = useProjectStore((s) => s.editScope);
  const customFonts = useProjectStore((s) => s.customFonts);
  const setEditScope = useProjectStore((s) => s.setEditScope);

  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateClip = useProjectStore((s) => s.updateClip);
  const updateClipTransform = useProjectStore((s) => s.updateClipTransform);
  const updateTextStyleScoped = useProjectStore((s) => s.updateTextStyleScoped);
  const setTextLayerModeScoped = useProjectStore((s) => s.setTextLayerModeScoped);
  const setClipMotion = useProjectStore((s) => s.setClipMotion);
  const setClipTransition = useProjectStore((s) => s.setClipTransition);
  const addCustomFont = useProjectStore((s) => s.addCustomFont);
  const addOrUpdateClipKeyframe = useProjectStore((s) => s.addOrUpdateClipKeyframe);
  const deleteClipKeyframe = useProjectStore((s) => s.deleteClipKeyframe);
  const updateClipKeyframe = useProjectStore((s) => s.updateClipKeyframe);
  const selectKeyframe = useProjectStore((s) => s.selectKeyframe);
  const setCameraAtTime = useProjectStore((s) => s.setCameraAtTime);
  const saveCurrentStyleAsPreset = useProjectStore((s) => s.saveCurrentStyleAsPreset);

  const [presetName, setPresetName] = useState('');

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;

  if (!selectedClip) {
    return (
      <div className="flex h-full flex-col bg-bg-surface">
        <div className="border-b border-border px-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-text-secondary">
          Properties
        </div>
        <EmptyState
          icon={<Sliders className="h-7 w-7" />}
          title="Nothing Selected"
          description="Select a lyric word, photo, person cutout, or the Camera track to edit properties."
        />
      </div>
    );
  }

  const now = playbackClock.getTime();
  const isCamera = selectedClip.type === 'camera';
  const isText = selectedClip.type === 'text';
  const isMedia = selectedClip.type === 'media';
  const style = { ...DEFAULT_TEXT_STYLE, ...selectedClip.style };
  const camValues = isCamera ? getCameraAt(project, now) : null;
  const activeKf =
    selectedClip.keyframes.find((k) => k.id === selectedKeyframeId) ||
    selectedClip.keyframes.find((k) => Math.abs(k.time - now) < 0.04) ||
    null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-surface">
      {/* Selected-State Clarity Header */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-border px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-accent">
              Selected · {selectedClip.type}
            </div>
            <div className="truncate text-xs font-semibold text-text-primary">{selectedClip.name}</div>
          </div>
          <KeyframeToggle
            active={Boolean(activeKf)}
            onToggle={() => {
              if (activeKf) deleteClipKeyframe(selectedClip.id, activeKf.id);
              else addOrUpdateClipKeyframe(selectedClip.id, now);
            }}
          />
        </div>

        {isText && (
          <div className="grid grid-cols-3 gap-1 rounded-sm border border-border bg-bg-base p-0.5">
            {(
              [
                { id: 'word', label: 'This Word' },
                { id: 'line', label: 'This Line' },
                { id: 'all', label: 'All Lyrics' },
              ] as { id: EditScope; label: string }[]
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setEditScope(sc.id)}
                className={`rounded-sm py-1 text-[11px] font-medium ${
                  editScope === sc.id
                    ? 'bg-accent font-bold text-accent-contrast'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Locked Section Order: 1. Transform, 2. Style, 3. Animation, 4. Keyframes */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CollapsibleSection title="Transform">
          {isCamera && camValues ? (
            <>
              <NumericControl label="Camera X" value={camValues.x} min={-100} max={200} step={0.5} defaultValue={50} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(x) => setCameraAtTime(now, { x }, true, false)} />
              <NumericControl label="Camera Y" value={camValues.y} min={-100} max={200} step={0.5} defaultValue={50} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(y) => setCameraAtTime(now, { y }, true, false)} />
              <NumericControl label="Zoom" value={camValues.zoom} min={0.25} max={4} step={0.05} defaultValue={1} unit="x" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(zoom) => setCameraAtTime(now, { zoom }, true, false)} />
              <NumericControl label="Rotation" value={camValues.rotation} min={-180} max={180} step={1} defaultValue={0} unit="°" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(rotation) => setCameraAtTime(now, { rotation }, true, false)} />
            </>
          ) : (
            <>
              <NumericControl label="Position X" value={selectedClip.transform.x} min={-100} max={200} step={0.5} defaultValue={DEFAULT_TRANSFORM.x} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(x) => updateClipTransform(selectedClip.id, { x }, now, false)} />
              <NumericControl label="Position Y" value={selectedClip.transform.y} min={-100} max={200} step={0.5} defaultValue={DEFAULT_TRANSFORM.y} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(y) => updateClipTransform(selectedClip.id, { y }, now, false)} />
              <NumericControl label="Scale" value={selectedClip.transform.scale} min={10} max={400} step={1} defaultValue={DEFAULT_TRANSFORM.scale} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(scale) => updateClipTransform(selectedClip.id, { scale }, now, false)} />
              <NumericControl label="Rotation" value={selectedClip.transform.rotation} min={-180} max={180} step={1} defaultValue={DEFAULT_TRANSFORM.rotation} unit="°" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(rotation) => updateClipTransform(selectedClip.id, { rotation }, now, false)} />
              <NumericControl label="Opacity" value={Math.round(selectedClip.transform.opacity * 100)} min={0} max={100} step={1} defaultValue={100} unit="%" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(pct) => updateClipTransform(selectedClip.id, { opacity: pct / 100 }, now, false)} />
            </>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Style">
          {isText ? (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-text-secondary">Lyric Text</label>
                <input
                  type="text"
                  value={selectedClip.text || ''}
                  onChange={(e) => updateClip(selectedClip.id, { text: e.target.value, name: e.target.value })}
                  className="rounded-sm border border-border bg-bg-base px-2.5 py-1.5 text-xs text-text-primary outline-none focus:border-accent"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-text-secondary">Person Cutout Depth</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['behind', 'front'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTextLayerModeScoped(selectedClip.id, mode)}
                      className={`rounded-sm border py-1.5 text-xs font-medium ${
                        (selectedClip.layerMode || 'behind') === mode
                          ? 'border-accent bg-bg-active text-accent'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {mode === 'behind' ? 'Behind Person' : 'In Front'}
                    </button>
                  ))}
                </div>
              </div>

              <FontPreviewGrid
                value={style.font}
                customFonts={customFonts}
                onSelect={(font) => updateTextStyleScoped(selectedClip.id, { font })}
                onImportCustomFont={(family) => addCustomFont(family)}
              />

              <NumericControl label="Font Size" value={style.size} min={16} max={140} step={1} defaultValue={DEFAULT_TEXT_STYLE.size} unit="px" onGestureStart={beginGesture} onGestureEnd={commitGesture} onChange={(size) => updateTextStyleScoped(selectedClip.id, { size }, false)} />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-text-secondary">Case & Weight</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => updateTextStyleScoped(selectedClip.id, { uppercase: !style.uppercase })}
                    className={`rounded-sm border px-2 py-1 text-xs font-semibold ${
                      style.uppercase ? 'border-accent bg-bg-active text-accent' : 'border-border bg-bg-base text-text-secondary'
                    }`}
                  >
                    AA
                  </button>
                  {([400, 800] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => updateTextStyleScoped(selectedClip.id, { weight: w })}
                      className={`rounded-sm border px-2 py-1 text-xs ${
                        style.weight === w ? 'border-accent bg-bg-active text-accent' : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {w === 400 ? 'Reg' : 'Bold'}
                    </button>
                  ))}
                </div>
              </div>

              <ColorPicker label="Text Color" value={style.color} onChange={(color) => updateTextStyleScoped(selectedClip.id, { color })} />
              <ColorPicker label="Karaoke Highlight" value={style.highlightColor} onChange={(highlightColor) => updateTextStyleScoped(selectedClip.id, { highlightColor })} />

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Text Effect (Live)</span>
                <TextEffectPreviewGrid
                  value={style.effect || 'none'}
                  onChange={(effect) => updateTextStyleScoped(selectedClip.id, { effect })}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-text-secondary">Outline</span>
                <input type="checkbox" checked={style.outline} onChange={(e) => updateTextStyleScoped(selectedClip.id, { outline: e.target.checked })} className="accent-accent" />
              </div>
              {style.outline && (
                <>
                  <ColorPicker label="Outline Color" value={style.outlineColor} onChange={(outlineColor) => updateTextStyleScoped(selectedClip.id, { outlineColor })} />
                  <NumericControl label="Outline Width" value={style.outlineWidth} min={1} max={12} step={0.5} defaultValue={2} unit="px" onChange={(outlineWidth) => updateTextStyleScoped(selectedClip.id, { outlineWidth })} />
                </>
              )}

              <NumericControl label="Glow" value={style.glow} min={0} max={40} step={1} defaultValue={0} unit="px" onChange={(glow) => updateTextStyleScoped(selectedClip.id, { glow })} />
              {style.glow > 0 && <ColorPicker label="Glow Color" value={style.glowColor} onChange={(glowColor) => updateTextStyleScoped(selectedClip.id, { glowColor })} />}

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Canvas Material</span>
                <div className="grid grid-cols-4 gap-1">
                  {(['none', 'glass', 'blur', 'translucent'] as TextMaterial[]).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => updateTextStyleScoped(selectedClip.id, { material: mat })}
                      className={`rounded-sm border py-1 text-[11px] capitalize ${
                        style.material === mat ? 'border-accent bg-bg-active text-accent' : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {mat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-1.5 pt-1">
                <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Save look preset..." className="min-w-0 flex-1 rounded-sm border border-border bg-bg-base px-2 py-1 text-xs text-text-primary" />
                <button
                  type="button"
                  onClick={() => { void saveCurrentStyleAsPreset(presetName, style); setPresetName(''); }}
                  className="inline-flex items-center gap-1 rounded-sm border border-border-strong bg-bg-elevated px-2.5 py-1 text-xs font-medium text-text-primary hover:bg-bg-hover"
                >
                  <Save className="h-3 w-3 text-accent" />
                  Save
                </button>
              </div>
            </>
          ) : isMedia ? (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-text-secondary">Photo Fit</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['cover', 'contain'] as const).map((fit) => (
                    <button
                      key={fit}
                      type="button"
                      onClick={() => updateClip(selectedClip.id, { fitMode: fit })}
                      className={`rounded-sm border py-1.5 text-xs font-medium capitalize ${
                        (selectedClip.fitMode || 'cover') === fit ? 'border-accent bg-bg-active text-accent' : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {fit}
                    </button>
                  ))}
                </div>
              </div>
              <NumericControl label="Background Blur" value={selectedClip.blur || 0} min={0} max={30} step={1} defaultValue={0} unit="px" onChange={(blur) => updateClip(selectedClip.id, { blur })} />
            </>
          ) : (
            <div className="text-xs text-text-muted">No style options for {selectedClip.type} clips.</div>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Animation">
          {isText && (
            <TextAnimationPreviewGrid
              animation={style.animation || 'none'}
              highlightMode={style.highlightMode}
              onChangeAnimation={(animation) => updateTextStyleScoped(selectedClip.id, { animation })}
              onChangeHighlight={(highlightMode) => updateTextStyleScoped(selectedClip.id, { highlightMode })}
            />
          )}

          {isMedia && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Photo Motion (Live)</span>
                <MotionPreviewGrid value={selectedClip.motionPreset} onChange={(m) => setClipMotion(selectedClip.id, m)} />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Transition In (Live)</span>
                <TransitionPreviewGrid value={selectedClip.transitionIn.type} onChange={(type) => setClipTransition(selectedClip.id, { type })} />
                {selectedClip.transitionIn.type !== 'cut' && (
                  <>
                    <NumericControl label="Transition Duration" value={selectedClip.transitionIn.duration} min={0.1} max={2.0} step={0.05} defaultValue={0.4} unit="s" onChange={(duration) => setClipTransition(selectedClip.id, { duration })} />
                    <EasingPicker label="Transition Easing" value={selectedClip.transitionIn.easing} cubicBezier={selectedClip.transitionIn.cubicBezier} onChange={(easing, cubicBezier) => setClipTransition(selectedClip.id, { easing, cubicBezier })} />
                  </>
                )}
              </div>
            </>
          )}

          {!isText && !isMedia && (
            <div className="text-xs text-text-muted">Use keyframes below to animate {selectedClip.type}.</div>
          )}
        </CollapsibleSection>

        <CollapsibleSection title={`Keyframes (${selectedClip.keyframes.length})`}>
          <button
            type="button"
            onClick={() => addOrUpdateClipKeyframe(selectedClip.id, now)}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
          >
            <Plus className="h-3.5 w-3.5 text-accent" />
            Add / Update Keyframe at {now.toFixed(2)}s
          </button>

          {selectedClip.keyframes.length === 0 ? (
            <div className="text-[11px] text-text-muted">No keyframes yet. Move the playhead and click Add Keyframe.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {selectedClip.keyframes.map((kf) => {
                const isSel = kf.id === activeKf?.id;
                return (
                  <div
                    key={kf.id}
                    onClick={() => { selectKeyframe(kf.id); playbackClock.seek(kf.time); }}
                    className={`flex cursor-pointer flex-col gap-2 rounded-sm border p-2 ${
                      isSel ? 'border-accent bg-bg-active' : 'border-border bg-bg-base hover:bg-bg-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-text-primary">
                        <Diamond className="h-3 w-3 text-accent" fill="currentColor" />
                        {kf.time.toFixed(2)}s
                      </span>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); deleteClipKeyframe(selectedClip.id, kf.id); }}
                        className="text-text-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {isSel && (
                      <EasingPicker
                        label="Segment Easing"
                        value={kf.easing || 'linear'}
                        cubicBezier={kf.cubicBezier}
                        onChange={(easing, cubicBezier) => updateClipKeyframe(selectedClip.id, kf.id, { easing, cubicBezier })}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CollapsibleSection>
      </div>
    </div>
  );
}
