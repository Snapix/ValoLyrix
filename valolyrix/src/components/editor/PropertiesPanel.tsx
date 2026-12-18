import React, { useMemo, useState } from 'react';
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
import { GOOGLE_FONTS, getRecentFonts, loadGoogleFont, pushRecentFont, type FontCategory } from '../../constants/fonts';
import { MOTION_PRESETS, TRANSITION_PRESETS } from '../../constants/presets';
import { NumericControl } from '../ui/NumericControl';
import { ColorPicker } from '../ui/ColorPicker';
import { EasingPicker } from '../ui/EasingPicker';
import { KeyframeToggle } from '../ui/KeyframeToggle';
import { EmptyState } from '../ui/EmptyState';
import { playbackClock } from '../../engine/playbackClock';
import { getCameraAt } from '../../engine/drawFrame';

interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

function CollapsibleSection({ title, defaultOpen = false, children }: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="sticky top-0 z-10 flex min-h-12 w-full items-center justify-between bg-bg-surface px-4 py-3 text-left text-sm font-semibold normal-case tracking-normal text-text-primary hover:bg-bg-hover hover:text-text-primary"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {open && <div className="flex flex-col gap-4 px-4 pb-5 pt-3">{children}</div>}
    </div>
  );
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedKeyframeId = useProjectStore((s) => s.selectedKeyframeId);
  const editScope = useProjectStore((s) => s.editScope);
  const setEditScope = useProjectStore((s) => s.setEditScope);

  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateClip = useProjectStore((s) => s.updateClip);
  const updateClipTransform = useProjectStore((s) => s.updateClipTransform);
  const updateTextStyleScoped = useProjectStore((s) => s.updateTextStyleScoped);
  const setTextLayerModeScoped = useProjectStore((s) => s.setTextLayerModeScoped);
  const setClipMotion = useProjectStore((s) => s.setClipMotion);
  const setClipTransition = useProjectStore((s) => s.setClipTransition);
  const addOrUpdateClipKeyframe = useProjectStore((s) => s.addOrUpdateClipKeyframe);
  const deleteClipKeyframe = useProjectStore((s) => s.deleteClipKeyframe);
  const updateClipKeyframe = useProjectStore((s) => s.updateClipKeyframe);
  const selectKeyframe = useProjectStore((s) => s.selectKeyframe);
  const setCameraAtTime = useProjectStore((s) => s.setCameraAtTime);
  const saveCurrentStyleAsPreset = useProjectStore((s) => s.saveCurrentStyleAsPreset);
  const setMotionBlur = useProjectStore((s) => s.setMotionBlur);

  const [fontSearch, setFontSearch] = useState('');
  const [fontCategory, setFontCategory] = useState<'All' | FontCategory>('All');
  const [recentFonts, setRecentFonts] = useState<string[]>(() => getRecentFonts());
  const [presetName, setPresetName] = useState('');

  const selectedClip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) || null;

  const filteredFonts = useMemo(() => {
    return GOOGLE_FONTS.filter((f) => {
      const catOk = fontCategory === 'All' || f.category === fontCategory;
      const qOk = !fontSearch.trim() || f.family.toLowerCase().includes(fontSearch.toLowerCase());
      return catOk && qOk;
    });
  }, [fontSearch, fontCategory]);

  if (!selectedClip) {
    return (
      <div className="flex h-full flex-col bg-bg-surface">
        <div className="border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">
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
    <div className="flex h-full min-h-0 flex-col bg-bg-surface text-sm">
      {/* Selected-State Clarity Header */}
      <div className="flex shrink-0 flex-col gap-3 border-b border-border px-4 py-3">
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

        {/* Scope toggle for text edits: this word / this line / all lyrics */}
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
                    ? 'bg-accent text-accent-contrast'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Sections in Locked Order: 1. Transform, 2. Style, 3. Animation, 4. Keyframes */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* 1. TRANSFORM */}
        <CollapsibleSection title="Transform" defaultOpen>
          {isCamera && camValues ? (
            <>
              <NumericControl
                label="Camera X"
                value={camValues.x}
                min={-100}
                max={200}
                step={0.5}
                defaultValue={50}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(x) => setCameraAtTime(now, { x }, true, false)}
              />
              <NumericControl
                label="Camera Y"
                value={camValues.y}
                min={-100}
                max={200}
                step={0.5}
                defaultValue={50}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(y) => setCameraAtTime(now, { y }, true, false)}
              />
              <NumericControl
                label="Zoom"
                value={camValues.zoom}
                min={0.25}
                max={4}
                step={0.05}
                defaultValue={1}
                unit="x"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(zoom) => setCameraAtTime(now, { zoom }, true, false)}
              />
              <NumericControl
                label="Rotation"
                value={camValues.rotation}
                min={-180}
                max={180}
                step={1}
                defaultValue={0}
                unit="°"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(rotation) => setCameraAtTime(now, { rotation }, true, false)}
              />
            </>
          ) : (
            <>
              <NumericControl
                label="Position X"
                value={selectedClip.transform.x}
                min={-100}
                max={200}
                step={0.5}
                defaultValue={DEFAULT_TRANSFORM.x}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(x) => updateClipTransform(selectedClip.id, { x }, now, false)}
              />
              <NumericControl
                label="Position Y"
                value={selectedClip.transform.y}
                min={-100}
                max={200}
                step={0.5}
                defaultValue={DEFAULT_TRANSFORM.y}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(y) => updateClipTransform(selectedClip.id, { y }, now, false)}
              />
              <NumericControl
                label="Scale"
                value={selectedClip.transform.scale}
                min={10}
                max={400}
                step={1}
                defaultValue={DEFAULT_TRANSFORM.scale}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(scale) => updateClipTransform(selectedClip.id, { scale }, now, false)}
              />
              <NumericControl
                label="Rotation"
                value={selectedClip.transform.rotation}
                min={-180}
                max={180}
                step={1}
                defaultValue={DEFAULT_TRANSFORM.rotation}
                unit="°"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(rotation) => updateClipTransform(selectedClip.id, { rotation }, now, false)}
              />
              <NumericControl
                label="Opacity"
                value={Math.round(selectedClip.transform.opacity * 100)}
                min={0}
                max={100}
                step={1}
                defaultValue={100}
                unit="%"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(pct) => updateClipTransform(selectedClip.id, { opacity: pct / 100 }, now, false)}
              />
            </>
          )}
        </CollapsibleSection>

        {isCamera && (
          <CollapsibleSection title="Global Motion Blur">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-text-primary">Motion blur</div>
                <div className="text-xs text-text-muted">Applies across the entire video, including Vzoom and moving lyrics.</div>
              </div>
              <span className="rounded-md bg-bg-elevated px-2 py-1 font-mono text-xs text-text-primary">{Math.round(project.motionBlur ?? 0)}%</span>
            </div>
            <input
              aria-label="Global motion blur amount"
              type="range"
              min="0"
              max="100"
              step="1"
              value={project.motionBlur ?? 0}
              onPointerDown={beginGesture}
              onPointerUp={commitGesture}
              onPointerCancel={commitGesture}
              onChange={(event) => setMotionBlur(Number(event.target.value))}
              className="w-full accent-accent"
            />
            <div className="flex justify-between text-[10px] text-text-muted"><span>Off</span><span>Subtle</span><span>Strong</span></div>
            <p className="text-[11px] leading-relaxed text-text-muted">Uses temporal frame blending, not a static blur filter. Keep it low for clean lyrics; increase it for fast camera moves.</p>
          </CollapsibleSection>
        )}

        {/* 2. STYLE */}
        <CollapsibleSection title="Style">
          {isText ? (
            <>
              {/* Word text editor */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-text-secondary">Lyric Text</label>
                <input
                  type="text"
                  value={selectedClip.text || ''}
                  onChange={(e) => updateClip(selectedClip.id, { text: e.target.value, name: e.target.value })}
                  className="rounded-lg border border-border bg-bg-base px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent"
                />
              </div>

              {/* Depth Layering: Behind person vs In front */}
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-text-secondary">Person Cutout Depth</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['behind', 'front'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTextLayerModeScoped(selectedClip.id, mode)}
                      className={`rounded-sm border py-1.5 text-xs font-medium capitalize ${
                        (selectedClip.layerMode || 'behind') === mode
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {mode === 'behind' ? 'Behind Person' : 'In Front'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-base p-3">
                <div><div className="text-sm font-semibold text-text-primary">Uppercase lyrics</div><div className="text-xs text-text-muted">Use the selected edit scope</div></div>
                <button type="button" role="switch" aria-checked={Boolean(style.uppercase)} onClick={() => updateTextStyleScoped(selectedClip.id, { uppercase: !style.uppercase })} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${style.uppercase ? 'bg-accent' : 'border border-border bg-bg-elevated'}`}>
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${style.uppercase ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              {/* Font Family Picker (40 Google Fonts, Categories, Search, Recents) */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Font Family</span>
                <input
                  type="text"
                  value={fontSearch}
                  onChange={(e) => setFontSearch(e.target.value)}
                  placeholder="Search fonts..."
                  className="min-h-11 rounded-md border border-border bg-bg-base px-3 py-2 text-sm text-text-primary outline-none focus:border-accent"
                />
                <div className="flex flex-wrap gap-1">
                  {(['All', 'Sans', 'Display', 'Serif', 'Script', 'Mono'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFontCategory(cat)}
                      className={`min-h-9 rounded-md border px-3 py-1.5 text-xs ${
                        fontCategory === cat
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-muted'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {recentFonts.length > 0 && !fontSearch && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-text-muted">Recent:</span>
                    {recentFonts.map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => {
                          updateTextStyleScoped(selectedClip.id, { font: rf });
                          setRecentFonts(pushRecentFont(rf));
                        }}
                        className="rounded-sm border border-border bg-bg-base px-1.5 py-0.5 text-[10px] text-text-secondary hover:border-accent"
                      >
                        {rf}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-border bg-bg-base p-1.5">
                  {filteredFonts.map((f) => (
                    <button key={f.family} type="button" onMouseEnter={() => loadGoogleFont(f.family)} onFocus={() => loadGoogleFont(f.family)} onClick={() => { loadGoogleFont(f.family); updateTextStyleScoped(selectedClip.id, { font: f.family }); setRecentFonts(pushRecentFont(f.family)); }} className={`min-w-0 min-h-[58px] rounded-md border px-2 py-2.5 text-left transition-colors ${style.font === f.family ? 'border-accent bg-bg-active text-text-primary' : 'border-transparent text-text-secondary hover:border-border hover:bg-bg-hover'}`}>
                      <span className="block truncate text-[13px]" style={{ fontFamily: `"${f.family}", sans-serif` }}>Aa {f.family}</span>
                      <span className="text-[9px] text-text-muted">{f.category}</span>
                    </button>
                  ))}
                </div>
              </div>

              <NumericControl
                label="Font Size"
                value={style.size}
                min={16}
                max={140}
                step={1}
                defaultValue={DEFAULT_TEXT_STYLE.size}
                unit="px"
                onGestureStart={beginGesture}
                onGestureEnd={commitGesture}
                onChange={(size) => updateTextStyleScoped(selectedClip.id, { size }, false)}
              />

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Weight</span>
                <div className="grid grid-cols-2 gap-1">
                  {([400, 800] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => updateTextStyleScoped(selectedClip.id, { weight: w })}
                      className={`rounded-sm border px-2.5 py-1 text-xs ${
                        style.weight === w
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {w === 400 ? 'Regular' : 'Bold'}
                    </button>
                  ))}
                </div>
              </div>

              <ColorPicker
                label="Text Color"
                value={style.color}
                onChange={(color) => updateTextStyleScoped(selectedClip.id, { color })}
              />

              <ColorPicker
                label="Karaoke Highlight"
                value={style.highlightColor}
                onChange={(highlightColor) => updateTextStyleScoped(selectedClip.id, { highlightColor })}
              />

              {/* Outline, Shadow, Glow, Gradient */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-text-secondary">Outline</span>
                <input
                  type="checkbox"
                  checked={style.outline}
                  onChange={(e) => updateTextStyleScoped(selectedClip.id, { outline: e.target.checked })}
                  className="accent-accent"
                />
              </div>
              {style.outline && (
                <>
                  <ColorPicker
                    label="Outline Color"
                    value={style.outlineColor}
                    onChange={(outlineColor) => updateTextStyleScoped(selectedClip.id, { outlineColor })}
                  />
                  <NumericControl
                    label="Outline Width"
                    value={style.outlineWidth}
                    min={1}
                    max={12}
                    step={0.5}
                    defaultValue={2}
                    unit="px"
                    onChange={(outlineWidth) => updateTextStyleScoped(selectedClip.id, { outlineWidth })}
                  />
                </>
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs text-text-secondary">Drop Shadow</span>
                <input
                  type="checkbox"
                  checked={style.shadow}
                  onChange={(e) => updateTextStyleScoped(selectedClip.id, { shadow: e.target.checked })}
                  className="accent-accent"
                />
              </div>

              <NumericControl
                label="Glow"
                value={style.glow}
                min={0}
                max={40}
                step={1}
                defaultValue={0}
                unit="px"
                onChange={(glow) => updateTextStyleScoped(selectedClip.id, { glow })}
              />
              {style.glow > 0 && (
                <ColorPicker
                  label="Glow Color"
                  value={style.glowColor}
                  onChange={(glowColor) => updateTextStyleScoped(selectedClip.id, { glowColor })}
                />
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs text-text-secondary">Gradient Fill</span>
                <input
                  type="checkbox"
                  checked={style.gradient}
                  onChange={(e) => updateTextStyleScoped(selectedClip.id, { gradient: e.target.checked })}
                  className="accent-accent"
                />
              </div>
              {style.gradient && (
                <div className="grid grid-cols-2 gap-2">
                  <ColorPicker
                    label="Start"
                    value={style.gradientStart}
                    onChange={(gradientStart) => updateTextStyleScoped(selectedClip.id, { gradientStart })}
                  />
                  <ColorPicker
                    label="End"
                    value={style.gradientEnd}
                    onChange={(gradientEnd) => updateTextStyleScoped(selectedClip.id, { gradientEnd })}
                  />
                </div>
              )}

              {/* Canvas-only Text Materials */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Canvas Material</span>
                <div className="grid grid-cols-4 gap-1">
                  {(['none', 'glass', 'blur', 'translucent'] as TextMaterial[]).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => updateTextStyleScoped(selectedClip.id, { material: mat })}
                      className={`rounded-lg border py-2 text-xs font-semibold capitalize ${
                        style.material === mat
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {mat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Save Style Preset */}
              <div className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name..."
                  className="min-w-0 flex-1 rounded-sm border border-border bg-bg-base px-2 py-1 text-xs text-text-primary"
                />
                <button
                  type="button"
                  onClick={() => {
                    void saveCurrentStyleAsPreset(presetName, style);
                    setPresetName('');
                  }}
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
                        (selectedClip.fitMode || 'cover') === fit
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {fit}
                    </button>
                  ))}
                </div>
              </div>
              <NumericControl
                label="Background Blur"
                value={selectedClip.blur || 0}
                min={0}
                max={30}
                step={1}
                defaultValue={0}
                unit="px"
                onChange={(blur) => updateClip(selectedClip.id, { blur })}
              />
            </>
          ) : (
            <div className="text-xs text-text-muted">No style options for {selectedClip.type} clips.</div>
          )}
        </CollapsibleSection>

        {/* 3. ANIMATION */}
        <CollapsibleSection title="Animation">
          {isText && (
            <>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">Text Entrance · 10 animations</span>
              <div className="grid grid-cols-2 gap-1">
                {([{id:'none',label:'None'},{id:'rise',label:'Rise'},{id:'drop',label:'Drop'},{id:'slide-left',label:'Slide Left'},{id:'slide-right',label:'Slide Right'},{id:'blur-in',label:'Blur In'},{id:'scale-in',label:'Scale In'},{id:'rotate-in',label:'Rotate In'},{id:'bounce-in',label:'Bounce In'},{id:'tracking',label:'Tracking'},{id:'wave',label:'Wave'}] as const).map(a => (
                  <button key={a.id} type="button" onClick={() => updateTextStyleScoped(selectedClip.id, { animation: a.id })} className={`motion-preview-btn min-h-[66px] rounded-lg border px-2 py-2.5 text-xs transition-colors ${style.animation === a.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:border-accent'}`}>
                    <span className={`motion-preview preview-${a.id} block text-sm font-bold`}>Aa</span><span>{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">Text Effects · 10 looks</span>
              <div className="grid grid-cols-2 gap-1">
                {([{id:'none',label:'None'},{id:'neon',label:'Neon'},{id:'soft-glow',label:'Soft Glow'},{id:'hard-shadow',label:'Hard Shadow'},{id:'outline-pop',label:'Outline Pop'},{id:'chromatic',label:'Chromatic'},{id:'emboss',label:'Emboss'},{id:'retro',label:'Retro'},{id:'hollow',label:'Hollow'},{id:'metal',label:'Metal'},{id:'soft-blur',label:'Soft Blur'}] as const).map(a => (
                  <button key={a.id} type="button" onClick={() => updateTextStyleScoped(selectedClip.id, { effect: a.id })} className={`min-h-[62px] rounded-lg border px-2 py-2.5 text-xs transition-colors ${style.effect === a.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:border-accent'}`}>
                    <span className={`effect-preview effect-${a.id} block text-sm font-bold`}>Aa</span><span>{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">Highlight Mode</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'karaoke', label: 'Karaoke Fill' },
                    { id: 'pop-in', label: 'Pop-In' },
                    { id: 'fade', label: 'Fade' },
                    { id: 'typewriter', label: 'Typewriter' },
                  ] as const
                ).map((hm) => (
                  <button
                    key={hm.id}
                    type="button"
                    onClick={() => updateTextStyleScoped(selectedClip.id, { highlightMode: hm.id })}
                    className={`rounded-sm border py-1.5 text-xs font-medium ${
                      style.highlightMode === hm.id
                        ? 'border-accent bg-bg-active text-text-primary'
                        : 'border-border bg-bg-base text-text-secondary'
                    }`}
                  >
                    {hm.label}
                  </button>
                ))}
              </div>
            </div>
            </>
          )}

          {isText && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">Text Transition In</span>
              <div className="grid grid-cols-2 gap-1">
                {TRANSITION_PRESETS.map((tr) => (
                  <button key={tr.id} type="button" onClick={() => setClipTransition(selectedClip.id, { type: tr.id })} className={`transition-preview-btn min-h-11 rounded-lg border px-2 py-2.5 text-xs transition-colors ${selectedClip.transitionIn.type === tr.id ? 'border-accent bg-bg-active text-text-primary' : 'border-border bg-bg-base text-text-secondary hover:border-accent'}`}>
                    <span className={`transition-preview transition-${tr.id} mr-1 inline-block`}>▰</span>{tr.label}
                  </button>
                ))}
              </div>
              {selectedClip.transitionIn.type !== 'cut' && (
                <>
                  <NumericControl label="Transition Duration" value={selectedClip.transitionIn.duration} min={0.1} max={2} step={0.05} defaultValue={0.4} unit="s" onChange={(duration) => setClipTransition(selectedClip.id, { duration })} />
                  <EasingPicker label="Transition Easing" value={selectedClip.transitionIn.easing} cubicBezier={selectedClip.transitionIn.cubicBezier} onChange={(easing, cubicBezier) => setClipTransition(selectedClip.id, { easing, cubicBezier })} />
                </>
              )}
            </div>
          )}

          {isMedia && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Photo Motion</span>
                <div className="grid grid-cols-2 gap-1">
                  {MOTION_PRESETS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setClipMotion(selectedClip.id, m.id)}
                      className={`rounded-sm border py-1.5 text-xs ${
                        selectedClip.motionPreset === m.id
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-text-secondary">Transition In</span>
                <div className="grid grid-cols-2 gap-1">
                  {TRANSITION_PRESETS.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => setClipTransition(selectedClip.id, { type: tr.id })}
                      className={`transition-preview-btn min-h-11 rounded-lg border px-2 py-2.5 text-xs transition-colors ${
                        selectedClip.transitionIn.type === tr.id
                          ? 'border-accent bg-bg-active text-text-primary'
                          : 'border-border bg-bg-base text-text-secondary'
                      }`}
                    >
                      {tr.label}
                    </button>
                  ))}
                </div>
                {selectedClip.transitionIn.type !== 'cut' && (
                  <>
                    <NumericControl
                      label="Transition Duration"
                      value={selectedClip.transitionIn.duration}
                      min={0.1}
                      max={2.0}
                      step={0.05}
                      defaultValue={0.4}
                      unit="s"
                      onChange={(duration) => setClipTransition(selectedClip.id, { duration })}
                    />
                    <EasingPicker
                      label="Transition Easing"
                      value={selectedClip.transitionIn.easing}
                      cubicBezier={selectedClip.transitionIn.cubicBezier}
                      onChange={(easing, cubicBezier) => setClipTransition(selectedClip.id, { easing, cubicBezier })}
                    />
                  </>
                )}
              </div>
            </>
          )}

          {!isText && !isMedia && (
            <div className="text-xs text-text-muted">Use keyframes below to animate {selectedClip.type}.</div>
          )}
        </CollapsibleSection>

        {/* 4. KEYFRAMES */}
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
            <div className="text-[11px] text-text-muted">
              No keyframes yet. Move the playhead and click Add Keyframe to animate smoothly.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {selectedClip.keyframes.map((kf) => {
                const isSel = kf.id === activeKf?.id;
                return (
                  <div
                    key={kf.id}
                    onClick={() => {
                      selectKeyframe(kf.id);
                      playbackClock.seek(kf.time);
                    }}
                    className={`flex flex-col gap-2 rounded-sm border p-2 cursor-pointer ${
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
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteClipKeyframe(selectedClip.id, kf.id);
                        }}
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
                        onChange={(easing, cubicBezier) =>
                          updateClipKeyframe(selectedClip.id, kf.id, { easing, cubicBezier })
                        }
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
