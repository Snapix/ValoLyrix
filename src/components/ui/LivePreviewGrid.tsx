import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, XCircle } from 'lucide-react';
import type {
  HighlightMode,
  MotionPreset,
  SavedStylePreset,
  SceneEffect,
  TextAnimation,
  TextEffect,
  TextStyle,
  TransitionType,
} from '../../types/project';
import {
  GOOGLE_FONTS,
  getRecentFonts,
  loadGoogleFont,
  pushRecentFont,
  registerCustomFontFile,
  type FontCategory,
  type FontItem,
} from '../../constants/fonts';
import {
  BUILTIN_LOOKS,
  MOTION_PRESETS,
  SCENE_EFFECT_PRESETS,
  TEXT_ANIMATION_PRESETS,
  TEXT_EFFECT_PRESETS,
  TRANSITION_PRESETS,
  type TemplateCategory,
} from '../../constants/presets';

/* ---------- Lazy Font Tile (loads Google Font as it scrolls into view) ---------- */
function FontTile({
  item,
  selected,
  onSelect,
}: {
  item: FontItem;
  selected: boolean;
  onSelect: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (item.isCustom) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      loadGoogleFont(item.family);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadGoogleFont(item.family);
          obs.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [item.family, item.isCustom]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      title={item.family}
      className={`flex h-14 flex-col items-center justify-center overflow-hidden rounded-md border px-2 text-center transition-colors ${
        selected
          ? 'border-2 border-text-primary bg-bg-active text-text-primary'
          : 'border-border bg-bg-elevated text-text-primary hover:border-border-strong hover:bg-bg-hover'
      }`}
    >
      <span
        className="w-full truncate text-[14px] leading-tight"
        style={{ fontFamily: `"${item.family}", Inter, sans-serif` }}
      >
        {item.family}
      </span>
    </button>
  );
}

export function FontPreviewGrid({
  value,
  customFonts,
  onSelect,
  onImportCustomFont,
}: {
  value: string;
  customFonts: string[];
  onSelect: (family: string) => void;
  onImportCustomFont: (family: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | FontCategory>('All');
  const [recents, setRecents] = useState<string[]>(() => getRecentFonts());
  const [importErr, setImportErr] = useState<string | null>(null);

  const allFonts: FontItem[] = useMemo(() => {
    const customs: FontItem[] = customFonts.map((f) => ({ family: f, category: 'Custom', isCustom: true }));
    return [...customs, ...GOOGLE_FONTS];
  }, [customFonts]);

  const filtered = useMemo(() => {
    return allFonts.filter((f) => {
      const catOk = category === 'All' || f.category === category;
      const qOk = !search.trim() || f.family.toLowerCase().includes(search.toLowerCase());
      return catOk && qOk;
    });
  }, [allFonts, category, search]);

  const handlePick = (family: string) => {
    loadGoogleFont(family);
    setRecents(pushRecentFont(family));
    onSelect(family);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportErr(null);
    try {
      const family = await registerCustomFontFile(file);
      onImportCustomFont(family);
      handlePick(family);
    } catch {
      setImportErr('Could not load font file. Use .ttf, .otf, .woff, or .woff2.');
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Search + Category Filter Strip */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search fonts..."
          className="w-full rounded-md border border-border bg-bg-base py-1.5 pl-8 pr-2.5 text-xs text-text-primary outline-none focus:border-accent"
        />
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {(['All', 'Sans', 'Display', 'Serif', 'Script', 'Mono', ...(customFonts.length ? (['Custom'] as const) : [])] as const).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 rounded-sm px-2 py-1 text-[11px] font-medium ${
                category === cat
                  ? 'bg-bg-active text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {cat}
            </button>
          )
        )}
      </div>

      {recents.length > 0 && !search && category === 'All' && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <span className="shrink-0 text-[10px] font-medium uppercase text-text-muted">Recent</span>
          {recents.map((rf) => (
            <button
              key={rf}
              type="button"
              onClick={() => handlePick(rf)}
              className={`shrink-0 rounded-sm border px-2 py-0.5 text-[11px] ${
                value === rf
                  ? 'border-accent bg-bg-active text-accent'
                  : 'border-border bg-bg-base text-text-secondary hover:border-border-strong'
              }`}
            >
              {rf}
            </button>
          ))}
        </div>
      )}

      {importErr && <div className="text-[11px] text-danger">{importErr}</div>}

      {/* CapCut-style 3-column Font Box Grid starting with + Import */}
      <div className="grid grid-cols-3 gap-2">
        <label className="flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-border-strong bg-bg-elevated text-text-secondary hover:border-accent hover:text-text-primary">
          <Plus className="h-4 w-4" />
          <span className="text-[10px] font-medium">Import</span>
          <input
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            className="hidden"
            onChange={(e) => void handleFileChange(e)}
          />
        </label>

        {filtered.map((item) => (
          <FontTile
            key={item.family}
            item={item}
            selected={value === item.family}
            onSelect={() => handlePick(item.family)}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------- Template / Looks Visual Box Grid (CapCut-style) ---------- */
function getTemplatePreviewStyle(style: TextStyle): React.CSSProperties {
  const shadows: string[] = [];
  if (style.outline && style.outlineWidth > 0) {
    const c = style.outlineColor || '#000000';
    shadows.push(`-1px -1px 0 ${c}`, `1px -1px 0 ${c}`, `-1px 1px 0 ${c}`, `1px 1px 0 ${c}`);
  }
  if (style.glow > 0) {
    shadows.push(`0 0 10px ${style.glowColor || '#00d4c8'}`);
  } else if (style.shadow) {
    shadows.push(`0 2px 6px ${style.shadowColor || '#000000'}`);
  }
  if (style.effect === 'chromatic' || style.effect === 'glitch') {
    shadows.push(`-2px 0 #ff2e55`, `2px 0 #00d4c8`);
  }

  return {
    fontFamily: `"${style.font}", Inter, sans-serif`,
    fontWeight: style.weight,
    color: style.color,
    textTransform: style.uppercase ? 'uppercase' : 'none',
    textShadow: shadows.length ? shadows.join(', ') : undefined,
    backgroundColor:
      style.material !== 'none'
        ? style.material === 'glass'
          ? 'rgba(255,255,255,0.16)'
          : style.materialColor
        : undefined,
    border: style.material === 'glass' ? '1px solid rgba(255,255,255,0.35)' : undefined,
    padding: style.material !== 'none' ? '3px 8px' : undefined,
    borderRadius: style.material !== 'none' ? '4px' : undefined,
  };
}

export function TemplatePreviewGrid({
  activeFont,
  savedPresets,
  onApply,
  onDeletePreset,
}: {
  activeFont?: string;
  savedPresets: SavedStylePreset[];
  onApply: (style: TextStyle) => void;
  onDeletePreset: (id: string) => void;
}) {
  const [cat, setCat] = useState<'All' | TemplateCategory>('All');
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    BUILTIN_LOOKS.forEach((l) => loadGoogleFont(l.style.font));
  }, []);

  const items = useMemo(
    () => (cat === 'All' ? BUILTIN_LOOKS : BUILTIN_LOOKS.filter((l) => l.category === cat)),
    [cat]
  );

  return (
    <div className="flex flex-col gap-2.5">
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        {(['All', 'Trending', 'Bold', 'Script', 'Labels', 'Fun'] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`shrink-0 rounded-sm px-2 py-1 text-xs font-medium ${
              cat === c ? 'bg-bg-active text-text-primary' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {items.map((look) => {
          const selected = activeId === look.id || (!activeId && activeFont === look.style.font && look.id === 'look-default');
          return (
            <button
              key={look.id}
              type="button"
              onClick={() => {
                setActiveId(look.id);
                onApply(look.style);
              }}
              title={look.description}
              className={`flex h-20 flex-col items-center justify-center overflow-hidden rounded-md border p-2 text-center transition-colors ${
                selected
                  ? 'border-2 border-text-primary bg-bg-active'
                  : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
              }`}
            >
              <span
                className={`max-w-full truncate text-[15px] leading-tight ${
                  look.style.animation && look.style.animation !== 'none'
                    ? `vl-live vl-anim-${look.style.animation}`
                    : ''
                }`}
                style={getTemplatePreviewStyle(look.style)}
              >
                {look.sample}
              </span>
            </button>
          );
        })}
      </div>

      {savedPresets.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Saved Looks</span>
          <div className="grid grid-cols-3 gap-2">
            {savedPresets.map((sp) => (
              <div
                key={sp.id}
                className="relative flex h-16 items-center justify-center rounded-md border border-border bg-bg-elevated p-1.5"
              >
                <button
                  type="button"
                  onClick={() => onApply(sp.style)}
                  className="w-full truncate text-center text-xs font-semibold"
                  style={getTemplatePreviewStyle(sp.style)}
                >
                  {sp.name}
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(sp.id)}
                  aria-label={`Delete ${sp.name}`}
                  className="absolute right-1 top-1 text-text-muted hover:text-danger"
                >
                  <XCircle className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Text Effect Live Visual Box Grid ---------- */
function getTextEffectCss(effect: TextEffect): React.CSSProperties {
  switch (effect) {
    case 'neon':
      return { color: '#f0fdfa', textShadow: '0 0 8px #00d4c8, 0 0 16px #00d4c8' };
    case 'soft-glow':
      return { color: '#ffffff', textShadow: '0 0 12px rgba(255,255,255,0.9)' };
    case 'hard-shadow':
      return { color: '#facc15', textShadow: '3px 3px 0 #000000' };
    case 'outline-pop':
      return { color: '#ffffff', WebkitTextStroke: '1.5px #00d4c8' };
    case 'chromatic':
      return { color: '#ffffff', textShadow: '-2px 0 #ff2e55, 2px 0 #00d4c8' };
    case 'glitch':
      return { color: '#ffffff', textShadow: '-2px 1px #ff2e55, 2px -1px #00d4c8' };
    case 'fire':
      return { color: '#fef08a', textShadow: '0 -1px 4px #f97316, 0 -3px 10px #ef4444' };
    case 'ice':
      return { color: '#e0f2fe', textShadow: '0 0 8px #38bdf8, 0 0 16px #0284c7' };
    case 'gold-foil':
      return { color: '#fde047', textShadow: '0 1px 0 #a16207, 0 2px 6px rgba(250,204,21,0.5)' };
    case 'sticker':
      return { color: '#f43f5e', textShadow: '-2px -2px 0 #fff, 2px -2px 0 #fff, -2px 2px 0 #fff, 2px 2px 0 #fff' };
    case 'retro':
      return { color: '#fb7185', textShadow: '2px 2px 0 #38bdf8, 4px 4px 0 #1e1b4b' };
    case 'hollow':
      return { color: 'transparent', WebkitTextStroke: '1.5px #ffffff' };
    case 'metal':
      return { color: '#e2e8f0', textShadow: '0 1px 0 #475569, 0 -1px 2px #ffffff' };
    case 'emboss':
      return { color: '#cbd5e1', textShadow: '1px 1px 1px #000, -1px -1px 1px #fff' };
    case 'soft-blur':
      return { color: '#ffffff', filter: 'blur(0.9px)' };
    default:
      return { color: '#f5f7fa' };
  }
}

export function TextEffectPreviewGrid({
  value,
  onChange,
}: {
  value: TextEffect;
  onChange: (effect: TextEffect) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {TEXT_EFFECT_PRESETS.map((ef) => {
        const selected = value === ef.id;
        return (
          <button
            key={ef.id}
            type="button"
            onClick={() => onChange(ef.id)}
            className={`flex h-16 flex-col items-center justify-center gap-1 rounded-md border p-1.5 transition-colors ${
              selected
                ? 'border-2 border-accent bg-bg-active'
                : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
            }`}
          >
            <span
              className={`text-lg font-extrabold leading-none ${ef.id === 'glitch' ? 'vl-live vl-anim-glitch-in' : ''}`}
              style={getTextEffectCss(ef.id)}
            >
              {ef.sample}
            </span>
            <span className="truncate text-[10px] font-medium text-text-secondary">{ef.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Live Looping Text Animations + Highlight Modes Box Grid ---------- */
export function TextAnimationPreviewGrid({
  animation,
  highlightMode,
  onChangeAnimation,
  onChangeHighlight,
}: {
  animation: TextAnimation;
  highlightMode: HighlightMode;
  onChangeAnimation: (a: TextAnimation) => void;
  onChangeHighlight: (h: HighlightMode) => void;
}) {
  const highlights: { id: HighlightMode; label: string }[] = [
    { id: 'karaoke', label: 'Karaoke' },
    { id: 'pop-in', label: 'Pop-In' },
    { id: 'fade', label: 'Fade' },
    { id: 'typewriter', label: 'Typewriter' },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          Word Highlight (Live)
        </span>
        <div className="grid grid-cols-2 gap-2">
          {highlights.map((hl) => {
            const selected = highlightMode === hl.id;
            return (
              <button
                key={hl.id}
                type="button"
                onClick={() => onChangeHighlight(hl.id)}
                className={`flex h-14 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border p-1.5 ${
                  selected
                    ? 'border-2 border-accent bg-bg-active'
                    : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
                }`}
              >
                {hl.id === 'karaoke' ? (
                  <span
                    className="vl-live vl-hl-karaoke bg-gradient-to-r from-accent to-accent bg-no-repeat text-xs font-extrabold text-text-muted"
                    style={{
                      WebkitBackgroundClip: 'text',
                      backgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                      backgroundImage: 'linear-gradient(90deg, #00d4c8 0%, #00d4c8 100%)',
                      backgroundColor: '#5c6478',
                    }}
                  >
                    LYRIC
                  </span>
                ) : (
                  <span className={`vl-live vl-hl-${hl.id} text-xs font-extrabold text-text-primary`}>
                    LYRIC
                  </span>
                )}
                <span className="text-[10px] font-medium text-text-secondary">{hl.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          Entrance & Motion (Live)
        </span>
        <div className="grid grid-cols-3 gap-2">
          {TEXT_ANIMATION_PRESETS.map((an) => {
            const selected = animation === an.id;
            return (
              <button
                key={an.id}
                type="button"
                onClick={() => onChangeAnimation(an.id)}
                className={`flex h-16 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border p-1.5 ${
                  selected
                    ? 'border-2 border-accent bg-bg-active'
                    : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
                }`}
              >
                <span
                  className={`text-sm font-extrabold text-text-primary ${
                    an.id !== 'none' ? `vl-live vl-anim-${an.id}` : ''
                  }`}
                >
                  Aa
                </span>
                <span className="truncate text-[10px] font-medium text-text-secondary">{an.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Live Looping Photo Motion Box Grid ---------- */
export function MotionPreviewGrid({
  value,
  onChange,
}: {
  value: MotionPreset;
  onChange: (m: MotionPreset) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {MOTION_PRESETS.map((m) => {
        const selected = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onChange(m.id)}
            className={`flex flex-col items-center gap-1.5 rounded-md border p-2 ${
              selected
                ? 'border-2 border-accent bg-bg-active'
                : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
            }`}
          >
            <div className="relative h-10 w-full overflow-hidden rounded-sm border border-border bg-bg-base">
              <div
                className={`h-full w-full ${m.id !== 'none' ? `vl-live vl-mot-${m.id}` : ''}`}
                style={{
                  background:
                    'linear-gradient(135deg, #1b2234 0%, #243b55 45%, #00d4c8 100%)',
                }}
              >
                <div className="flex h-full w-full items-center justify-center">
                  <div className="h-4 w-4 rounded-sm border border-white/60 bg-white/20" />
                </div>
              </div>
            </div>
            <span className="text-[11px] font-medium text-text-primary">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Live Looping Transition A->B Box Grid ---------- */
export function TransitionPreviewGrid({
  value,
  onChange,
}: {
  value: TransitionType;
  onChange: (t: TransitionType) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {TRANSITION_PRESETS.map((tr) => {
        const selected = value === tr.id;
        return (
          <button
            key={tr.id}
            type="button"
            onClick={() => onChange(tr.id)}
            className={`flex flex-col items-center gap-1.5 rounded-md border p-1.5 ${
              selected
                ? 'border-2 border-accent bg-bg-active'
                : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
            }`}
          >
            <div className="relative h-9 w-full overflow-hidden rounded-sm border border-border bg-[#1b1f2a]">
              {/* Clip A background */}
              <div className="absolute inset-0 flex items-center justify-center font-mono text-[9px] text-text-muted">
                A
              </div>
              {/* Clip B animated transition overlay */}
              <div
                className={`absolute inset-0 flex items-center justify-center bg-accent/80 font-mono text-[10px] font-bold text-accent-contrast ${
                  tr.id !== 'cut' ? `vl-live vl-tr-${tr.id}` : ''
                }`}
              >
                B
              </div>
            </div>
            <span className="truncate text-[10px] font-medium text-text-primary">{tr.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Live Scene / Photo Color & Canvas Effects Box Grid ---------- */
function getScenePreviewStyle(effect: SceneEffect): React.CSSProperties {
  const base = 'linear-gradient(135deg, #1d263b 0%, #3b2645 55%, #00a89e 100%)';
  switch (effect) {
    case 'vignette':
      return { background: base, boxShadow: 'inset 0 0 14px 4px #000000' };
    case 'warm-sunset':
      return { background: base, filter: 'sepia(0.45) saturate(1.5) hue-rotate(-14deg)' };
    case 'cyber-cyan':
      return { background: base, filter: 'contrast(1.2) saturate(1.35) hue-rotate(25deg)' };
    case 'noir-bw':
      return { background: base, filter: 'grayscale(1) contrast(1.4)' };
    case 'dream-bloom':
      return { background: base, filter: 'brightness(1.18) saturate(1.25) contrast(0.92)' };
    case 'film-grain':
      return { background: base, filter: 'contrast(1.1) sepia(0.15)' };
    case 'vhs-scan':
      return {
        background: `repeating-linear-gradient(0deg, rgba(0,0,0,0.35) 0px, rgba(0,0,0,0.35) 1px, transparent 1px, transparent 3px), ${base}`,
      };
    case 'chromatic-edge':
      return { background: base, boxShadow: 'inset 2px 0 0 rgba(255,46,85,0.6), inset -2px 0 0 rgba(0,212,200,0.6)' };
    default:
      return { background: base };
  }
}

export function SceneEffectPreviewGrid({
  value,
  onChange,
}: {
  value: SceneEffect;
  onChange: (effect: SceneEffect) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {SCENE_EFFECT_PRESETS.map((ef) => {
        const selected = value === ef.id;
        return (
          <button
            key={ef.id}
            type="button"
            onClick={() => onChange(ef.id)}
            title={ef.description}
            className={`flex flex-col items-center gap-1 rounded-md border p-1.5 ${
              selected
                ? 'border-2 border-accent bg-bg-active'
                : 'border-border bg-bg-elevated hover:border-border-strong hover:bg-bg-hover'
            }`}
          >
            <div
              className="h-9 w-full rounded-sm border border-border"
              style={getScenePreviewStyle(ef.id)}
            />
            <span className="truncate text-[10px] font-medium text-text-primary">{ef.label}</span>
          </button>
        );
      })}
    </div>
  );
}
