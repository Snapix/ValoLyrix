export type FontCategory = 'Sans' | 'Display' | 'Serif' | 'Script' | 'Mono' | 'Custom';
export interface FontItem { family: string; category: FontCategory; isCustom?: boolean; }

export const GOOGLE_FONTS: FontItem[] = [
  // Sans
  { family: 'Inter', category: 'Sans' },
  { family: 'Noto Sans', category: 'Sans' },
  { family: 'Noto Sans Devanagari', category: 'Sans' },
  { family: 'Montserrat', category: 'Sans' },
  { family: 'Space Grotesk', category: 'Sans' },
  { family: 'Poppins', category: 'Sans' },
  { family: 'Plus Jakarta Sans', category: 'Sans' },
  { family: 'DM Sans', category: 'Sans' },
  { family: 'Outfit', category: 'Sans' },
  { family: 'Sora', category: 'Sans' },
  { family: 'Manrope', category: 'Sans' },
  { family: 'Raleway', category: 'Sans' },
  { family: 'Urbanist', category: 'Sans' },
  { family: 'Rubik', category: 'Sans' },
  // Display (includes CapCut-style bold display faces)
  { family: 'Archivo Black', category: 'Display' },
  { family: 'Bebas Neue', category: 'Display' },
  { family: 'Anton', category: 'Display' },
  { family: 'Bangers', category: 'Display' },
  { family: 'Staatliches', category: 'Display' },
  { family: 'Black Ops One', category: 'Display' },
  { family: 'Germania One', category: 'Display' },
  { family: 'Syne', category: 'Display' },
  { family: 'Oswald', category: 'Display' },
  { family: 'Unbounded', category: 'Display' },
  { family: 'Righteous', category: 'Display' },
  { family: 'Orbitron', category: 'Display' },
  { family: 'Bungee', category: 'Display' },
  { family: 'Secular One', category: 'Display' },
  // Serif
  { family: 'DM Serif Display', category: 'Serif' },
  { family: 'Abril Fatface', category: 'Serif' },
  { family: 'Playfair Display', category: 'Serif' },
  { family: 'Cormorant Garamond', category: 'Serif' },
  { family: 'Instrument Serif', category: 'Serif' },
  { family: 'Bodoni Moda', category: 'Serif' },
  { family: 'Cinzel', category: 'Serif' },
  { family: 'Fraunces', category: 'Serif' },
  // Script
  { family: 'Pacifico', category: 'Script' },
  { family: 'Lobster', category: 'Script' },
  { family: 'Permanent Marker', category: 'Script' },
  { family: 'Caveat Brush', category: 'Script' },
  { family: 'Dancing Script', category: 'Script' },
  { family: 'Shadows Into Light', category: 'Script' },
  // Mono
  { family: 'JetBrains Mono', category: 'Mono' },
  { family: 'Space Mono', category: 'Mono' },
  { family: 'Fira Code', category: 'Mono' },
  { family: 'IBM Plex Mono', category: 'Mono' },
];

const loadedFonts = new Set<string>();
const fontLoadPromises = new Map<string, Promise<void>>();

/** Google Fonts that only ship a single weight (400) and return HTTP 400 if :wght@400;700;800 is requested. */
const SINGLE_WEIGHT_FONTS = new Set<string>([
  'Permanent Marker',
  'Caveat Brush',
  'Pacifico',
  'Lobster',
  'Shadows Into Light',
  'Rock Salt',
  'Sedgwick Ave Display',
  'Gloria Hallelujah',
  'Kaushan Script',
  'Satisfy',
  'Yellowtail',
  'Bangers',
  'Black Ops One',
  'Germania One',
  'Righteous',
  'Bungee',
  'Creepster',
  'Press Start 2P',
  'Monoton',
  'Audiowide',
  'Abril Fatface',
  'Rubik Wet Paint',
  'Secular One',
  'Staatliches',
  'Archivo Black',
  'Bebas Neue',
  'Anton',
]);

function appendFontStylesheet(href: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve(true);
    link.onerror = () => {
      link.remove();
      resolve(false);
    };
    document.head.appendChild(link);
  });
}

export function loadGoogleFont(family: string): Promise<void> {
  if (typeof document === 'undefined' || !family || loadedFonts.has(family)) return Promise.resolve();
  const existing = fontLoadPromises.get(family);
  if (existing) return existing;
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  const promise = (async () => {
    if (SINGLE_WEIGHT_FONTS.has(family)) {
      const ok = await appendFontStylesheet(`https://fonts.googleapis.com/css2?family=${encoded}&display=swap`);
      if (ok) loadedFonts.add(family);
      return;
    }
    const okMulti = await appendFontStylesheet(
      `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700;800&display=swap`,
    );
    if (okMulti) {
      loadedFonts.add(family);
      return;
    }
    const okSingle = await appendFontStylesheet(`https://fonts.googleapis.com/css2?family=${encoded}&display=swap`);
    if (okSingle) loadedFonts.add(family);
  })();
  fontLoadPromises.set(family, promise);
  return promise;
}

export async function ensureFontFamiliesLoaded(families: string[], weight = 700): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const requested = [...new Set([...families, 'Inter', 'Roboto', 'Noto Sans', 'Noto Sans Devanagari'].filter(Boolean))];
  await Promise.all(requested.map(async (family) => {
    try {
      await loadGoogleFont(family);
      await document.fonts.load(`${SINGLE_WEIGHT_FONTS.has(family) ? 400 : weight} 24px "${family}"`);
    } catch {
      // Keep the system fallback available if a remote font cannot be loaded.
    }
  }));
  await document.fonts.ready;
}

/** Load only the requested fancy fonts for the 3D Kinetic Lyrics editor (no forced Inter/Roboto/Noto Sans). */
export async function ensureKineticFontsLoaded(families: string[], weight = 400): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const requested = [...new Set(families.filter(Boolean))];
  await Promise.all(requested.map(async (family) => {
    try {
      await loadGoogleFont(family);
      const w = SINGLE_WEIGHT_FONTS.has(family) ? 400 : weight;
      await document.fonts.load(`${w} 32px "${family}"`);
    } catch {
      // Keep cursive/fantasy fallback if offline or font blocked.
    }
  }));
  await document.fonts.ready;
}

export function projectFontFamilies(project: import('../types/project').Project): string[] {
  const families = new Set<string>(['Inter']);
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.type === 'text' && clip.style?.font) families.add(clip.style.font);
    }
  }
  for (const state of Object.values(project.board?.wordStates ?? {})) {
    if (state.style?.font) families.add(state.style.font);
  }
  return [...families];
}

export async function registerCustomFontFile(file: File): Promise<string> {
  const family = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || `CustomFont-${Date.now()}`;
  const buffer = await file.arrayBuffer();
  const face = new FontFace(family, buffer);
  const loaded = await face.load();
  (document.fonts as any).add(loaded);
  loadedFonts.add(family);
  return family;
}

const RECENTS_KEY = 'valolyrix_recent_fonts';
export function getRecentFonts(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch { return []; }
}

export function pushRecentFont(family: string): string[] {
  const next = [family, ...getRecentFonts().filter((f) => f !== family)].slice(0, 8);
  try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch {}
  return next;
}
