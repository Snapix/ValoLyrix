export type FontCategory = 'Sans' | 'Display' | 'Serif' | 'Script' | 'Mono' | 'Custom';
export interface FontItem { family: string; category: FontCategory; isCustom?: boolean; }

export const GOOGLE_FONTS: FontItem[] = [
  // Sans
  { family: 'Inter', category: 'Sans' },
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

const loadedFonts = new Set<string>(['Inter']);

export function loadGoogleFont(family: string): void {
  if (typeof document === 'undefined' || !family || loadedFonts.has(family)) return;
  loadedFonts.add(family);
  const encoded = encodeURIComponent(family).replace(/%20/g, '+');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700;800&display=swap`;
  document.head.appendChild(link);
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
