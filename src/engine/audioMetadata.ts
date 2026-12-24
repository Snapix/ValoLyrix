import { parseBlob } from 'music-metadata';
import type { TimedWord } from '../types/project';
import { sanitizeLyricText } from './lyricText';
import { parseLrc } from './lyricImport';

export interface ParsedAudioMeta {
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverArtUrl?: string;
  words: TimedWord[];
  timingType: 'word' | 'line' | 'plain';
  hasEmbeddedLyrics: boolean;
  source: string;
}

/** Infer clean title and artist from a filename like "Artist - Song Title.mp3". */
export function parseSongFromFilename(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(' - ').trim(),
    };
  }
  return { title: base, artist: '' };
}

function extractStringRecursive(val: unknown): string {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) return val.map(extractStringRecursive).filter(Boolean).join('\n');
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    return extractStringRecursive(obj.text ?? obj.lyrics ?? obj.value ?? obj.data ?? '');
  }
  return '';
}

/** Detect ID3 SYLT synchronized lyric entries (returns TimedWord[] when present). */
function extractSyltWords(nativeTags: Array<{ id?: string; value?: unknown }>): {
  words: TimedWord[];
  wordTimed: boolean;
} | null {
  for (const tag of nativeTags) {
    if (!/^SYLT$/i.test(String(tag.id ?? ''))) continue;
    const val = tag.value as any;
    const entries: any[] = Array.isArray(val?.syncText) ? val.syncText : [];
    if (!entries.length) continue;

    const words: TimedWord[] = [];
    let lineIdx = 0;
    let avgTokensPerEntry = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const raw = sanitizeLyricText(String(e?.text ?? ''));
      if (!raw) continue;
      if (/\n/.test(String(e?.text ?? ''))) lineIdx++;
      const t = Math.max(0, Number(e?.timestamp ?? 0) / 1000);
      const nextT = entries[i + 1] ? Math.max(t + 0.08, Number(entries[i + 1].timestamp ?? 0) / 1000) : t + 0.45;
      const tokens = raw.split(/\s+/).filter(Boolean);
      avgTokensPerEntry += tokens.length;
      const lineId = `sylt-${lineIdx}`;
      tokens.forEach((tok, ti) => {
        const span = nextT - t;
        words.push({
          text: tok,
          start: Number((t + (span * ti) / tokens.length).toFixed(3)),
          end: Number((t + (span * (ti + 1)) / tokens.length).toFixed(3)),
          lineId,
        });
      });
    }
    if (words.length > 0) {
      const isWordTimed = avgTokensPerEntry / entries.length <= 1.6;
      return { words, wordTimed: isWordTimed };
    }
  }
  return null;
}

/**
 * Read audio tags (title, artist, album, duration, cover) and embedded lyrics
 * (ID3 USLT/SYLT, Vorbis LYRICS, MP4 lyrics) entirely in the browser.
 * Does NOT make any network requests.
 */
export async function readAudioMetadataInBrowser(file: File): Promise<ParsedAudioMeta> {
  const fromName = parseSongFromFilename(file.name);
  try {
    const metadata = await parseBlob(file);
    const title = metadata.common.title?.trim() || fromName.title;
    const artist = metadata.common.artist?.trim() || fromName.artist;
    const album = metadata.common.album?.trim() || '';
    const duration = metadata.format.duration || 0;

    let coverArtUrl: string | undefined;
    const pic = metadata.common.picture?.[0];
    if (pic && pic.data) {
      const blob = new Blob([new Uint8Array(pic.data)], { type: pic.format || 'image/jpeg' });
      coverArtUrl = URL.createObjectURL(blob);
    }

    // 1. Check ID3 SYLT first for true synced timestamps
    const nativeTags = metadata.native ? Object.values(metadata.native).flat() : [];
    const sylt = extractSyltWords(nativeTags);
    if (sylt && sylt.words.length > 0) {
      return {
        title,
        artist,
        album,
        duration,
        coverArtUrl,
        words: sylt.words,
        timingType: sylt.wordTimed ? 'word' : 'line',
        hasEmbeddedLyrics: true,
        source: 'Embedded SYLT tags',
      };
    }

    // 2. Check USLT / Vorbis LYRICS / MP4 ©lyr
    let rawLyrics = extractStringRecursive(metadata.common.lyrics).trim();
    if (!rawLyrics) {
      for (const tag of nativeTags) {
        if (/^(USLT|LYRICS|©lyr|UNSYNCEDLYRICS)$/i.test(String(tag?.id ?? '')) || /lyric/i.test(String(tag?.id ?? ''))) {
          const val = extractStringRecursive(tag?.value).trim();
          if (val) {
            rawLyrics = val;
            break;
          }
        }
      }
    }

    if (rawLyrics) {
      const parsed = parseLrc(rawLyrics, duration || 180);
      if (parsed.words.length > 0) {
        return {
          title,
          artist,
          album,
          duration,
          coverArtUrl,
          words: parsed.words,
          timingType: parsed.timingType,
          hasEmbeddedLyrics: true,
          source: 'Embedded audio tags',
        };
      }
    }

    return {
      title,
      artist,
      album,
      duration,
      coverArtUrl,
      words: [],
      timingType: 'plain',
      hasEmbeddedLyrics: false,
      source: '',
    };
  } catch {
    return {
      title: fromName.title,
      artist: fromName.artist,
      album: '',
      duration: 0,
      words: [],
      timingType: 'plain',
      hasEmbeddedLyrics: false,
      source: '',
    };
  }
}

export interface ClientLyricsFetchResult {
  words: TimedWord[];
  timingType: 'word' | 'line';
  source: string;
  wordTimed: boolean;
  matchScore: number;
  cached?: boolean;
}

const clientLyricsCache = new Map<string, ClientLyricsFetchResult>();

function makeSongCacheKey(title: string, artist: string, duration: number, skip?: string[]): string {
  const skipStr = skip && skip.length ? [...skip].sort().join(',') : '';
  return `${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}|${Math.round(duration || 0)}|${skipStr}`;
}

export async function fetchLyricsUnified(params: {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  skipSources?: string[];
  signal?: AbortSignal;
}): Promise<ClientLyricsFetchResult> {
  const key = makeSongCacheKey(params.title, params.artist, params.duration || 0, params.skipSources);
  const hit = clientLyricsCache.get(key);
  if (hit) return { ...hit, cached: true };

  const qs = new URLSearchParams({ title: params.title.trim() });
  if (params.artist.trim()) qs.set('artist', params.artist.trim());
  if (params.album?.trim()) qs.set('album', params.album.trim());
  if (params.duration && params.duration > 0) qs.set('duration', String(Math.round(params.duration)));
  if (params.skipSources?.length) qs.set('skip', params.skipSources.join(','));

  const res = await fetch(`/api/lyrics?${qs.toString()}`, { signal: params.signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.reason || (res.status === 404 ? 'no lyrics found' : res.status >= 500 ? 'API error' : 'network error');
    const err = new Error(data.error || `Lyrics fetch failed (${reason}).`) as Error & { reason?: string };
    err.reason = reason;
    throw err;
  }

  const words: TimedWord[] = Array.isArray(data.words) ? data.words : [];
  const wordTimed = Boolean(data.wordTimed);
  const result: ClientLyricsFetchResult = {
    words,
    timingType: wordTimed ? 'word' : 'line',
    source: String(data.source || 'Online lyrics'),
    wordTimed,
    matchScore: Number(data.matchScore ?? 0.8),
  };
  if (words.length > 0) {
    clientLyricsCache.set(key, result);
  }
  return result;
}
