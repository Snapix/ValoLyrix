export type FontCategory = 'Sans' | 'Display' | 'Serif' | 'Script' | 'Mono';
export interface FontItem { family: string; category: FontCategory; }

export const GOOGLE_FONTS: FontItem[] = [
  { family: 'Inter', category: 'Sans' },
  { family: 'Montserrat', category: 'Sans' },
  { family: 'Poppins', category: 'Sans' },
  { family: 'Plus Jakarta Sans', category: 'Sans' },
  { family: 'DM Sans', category: 'Sans' },
  { family: 'Space Grotesk', category: 'Sans' },
  { family: 'Outfit', category: 'Sans' },
  { family: 'Sora', category: 'Sans' },
  { family: 'Manrope', category: 'Sans' },
  { family: 'Raleway', category: 'Sans' },
  { family: 'Urbanist', category: 'Sans' },
  { family: 'Rubik', category: 'Sans' },
  { family: 'Bebas Neue', category: 'Display' },
  { family: 'Anton', category: 'Display' },
  { family: 'Syne', category: 'Display' },
  { family: 'Oswald', category: 'Display' },
  { family: 'Archivo Black', category: 'Display' },
  { family: 'Bricolage Grotesque', category: 'Display' },
  { family: 'Unbounded', category: 'Display' },
  { family: 'Righteous', category: 'Display' },
  { family: 'Orbitron', category: 'Display' },
  { family: 'Syncopate', category: 'Display' },
  { family: 'Teko', category: 'Display' },
  { family: 'Bungee', category: 'Display' },
  { family: 'Playfair Display', category: 'Serif' },
  { family: 'Cormorant Garamond', category: 'Serif' },
  { family: 'Instrument Serif', category: 'Serif' },
  { family: 'Bodoni Moda', category: 'Serif' },
  { family: 'DM Serif Display', category: 'Serif' },
  { family: 'Cinzel', category: 'Serif' },
  { family: 'Fraunces', category: 'Serif' },
  { family: 'Caveat', category: 'Script' },
  { family: 'Pacifico', category: 'Script' },
  { family: 'Dancing Script', category: 'Script' },
  { family: 'Permanent Marker', category: 'Script' },
  { family: 'Shadows Into Light', category: 'Script' },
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

const RECENTS_KEY = 'valolyrix_recent_fonts';
export function getRecentFonts(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch { return []; }
}

export function pushRecentFont(family: string): string[] {
  const next = [family, ...getRecentFonts().filter((f) => f !== family)].slice(0, 6);
  try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch {}
  return next;
}
