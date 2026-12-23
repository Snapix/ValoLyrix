import { parseBlob } from 'music-metadata';
import type { TimedWord } from '../types/project';
import { sanitizeLyricText } from './lyricText';

export interface ImportSummary {
  words: TimedWord[];
  lineCount: number;
  wordCount: number;
  timingType: 'word' | 'line' | 'plain';
  source: string;
  maxLyricTime: number;
  durationMismatch: boolean;
}

export function parseLrc(raw: string, fallbackDuration = 180): { words: TimedWord[]; timingType: 'word' | 'line' | 'plain' } {
  const rows: { start: number; text?: string; end?: number; words?: string[]; lineId: string }[] = [];
  const plainRows: { words: string[]; lineId: string }[] = [];
  const lines = String(raw || '').replace(/\uFEFF/g, '').split(/\r?\n/);
  let lineIndex = 0;
  let hasInlineWordTiming = false;

  const parseStamp = (min: string, sec: string) => Number(min) * 60 + Number(sec.replace(',', '.'));

  for (const line of lines) {
    if (/^\[(ar|ti|al|by|re|ve|length|offset):/i.test(line)) continue;
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2}(?:[.,]\d{1,3})?)\]/g)];
    const lineId = `lrc-${lineIndex++}`;
    const inline = [...line.matchAll(/<(\d{1,2}):(\d{2}(?:[.,]\d{1,3})?)>/g)];
    if (inline.length) {
      hasInlineWordTiming = true;
      inline.forEach((stamp, index) => {
        const start = parseStamp(stamp[1], stamp[2]);
        const segStart = (stamp.index ?? 0) + stamp[0].length;
        const segEnd = inline[index + 1]?.index ?? line.length;
        const segment = sanitizeLyricText(line.slice(segStart, segEnd).replace(/\[[^\]]+\]/g, ''));
        const tokens = segment.split(/\s+/).filter(Boolean);
        const end = inline[index + 1]
          ? parseStamp(inline[index + 1][1], inline[index + 1][2])
          : start + Math.max(0.25, tokens.length * 0.35);
        tokens.forEach((text, wordIndex) =>
          rows.push({
            text,
            start: start + ((end - start) * wordIndex) / tokens.length,
            end: start + ((end - start) * (wordIndex + 1)) / tokens.length,
            lineId,
          })
        );
      });
      continue;
    }

    const text = sanitizeLyricText(line.replace(/\[[^\]]+\]/g, ''));
    const words = text.split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    if (stamps.length) {
      for (const stamp of stamps) rows.push({ start: parseStamp(stamp[1], stamp[2]), words, lineId });
    } else {
      plainRows.push({ words, lineId });
    }
  }

  rows.sort((a, b) => a.start - b.start);
  const timed = rows.filter((row) => Number.isFinite(row.start));
  if (timed.length) {
    const words: TimedWord[] = timed.flatMap((row, index) => {
      if (row.text && row.end != null) {
        return [{ text: row.text, start: row.start, end: Math.max(row.start + 0.05, row.end), lineId: row.lineId }];
      }
      const next = timed[index + 1]?.start;
      const lineWords = row.words || [];
      const lineEnd = next != null && Number.isFinite(next) && next > row.start ? next : row.start + Math.max(1.8, lineWords.length * 0.42);
      const span = Math.max(0.1, lineEnd - row.start);
      return lineWords.map((text, wordIndex) => ({
        text,
        start: row.start + (span * wordIndex) / lineWords.length,
        end: row.start + (span * (wordIndex + 1)) / lineWords.length,
        lineId: row.lineId,
      }));
    });
    return { words, timingType: hasInlineWordTiming ? 'word' : 'line' };
  }

  const totalWords = plainRows.reduce((count, row) => count + row.words.length, 0);
  if (!totalWords) return { words: [], timingType: 'plain' };
  const step = fallbackDuration / totalWords;
  let cursor = 0;
  const words: TimedWord[] = plainRows.flatMap((row) =>
    row.words.map((text) => {
      const start = cursor;
      cursor += step;
      return { text, start, end: cursor, lineId: row.lineId };
    })
  );
  return { words, timingType: 'plain' };
}

export interface EmbeddedAudioResult {
  title: string;
  artist: string;
  duration: number;
  coverArtUrl?: string;
  words: TimedWord[];
  timingType: 'word' | 'line' | 'plain';
}

function readTagString(item: unknown): string {
  if (typeof item === 'string') return item;
  if (Array.isArray(item)) return item.map(readTagString).filter(Boolean).join('\n');
  if (item && typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    return readTagString(obj.text ?? obj.lyrics ?? obj.value ?? obj.data ?? '');
  }
  return '';
}

export async function readAudioMetadataAndLyrics(file: File): Promise<EmbeddedAudioResult> {
  const fallbackTitle = file.name.replace(/\.[^.]+$/, '');
  try {
    const metadata = await parseBlob(file);
    const title = metadata.common.title || fallbackTitle;
    const artist = metadata.common.artist || 'Unknown Artist';
    const duration = metadata.format.duration || 0;

    let coverArtUrl: string | undefined;
    const pic = metadata.common.picture?.[0];
    if (pic && pic.data) {
      const blob = new Blob([new Uint8Array(pic.data)], { type: pic.format || 'image/jpeg' });
      coverArtUrl = URL.createObjectURL(blob);
    }

    let rawLyrics = readTagString(metadata.common.lyrics).trim();
    if (!rawLyrics && metadata.native) {
      const nativeTags = Object.values(metadata.native).flat();
      for (const tag of nativeTags) {
        if (/lyric/i.test(String(tag?.id ?? ''))) {
          const val = readTagString(tag?.value).trim();
          if (val) { rawLyrics = val; break; }
        }
      }
    }

    if (rawLyrics) {
      const parsed = parseLrc(rawLyrics, duration || 180);
      return { title, artist, duration, coverArtUrl, words: parsed.words, timingType: parsed.timingType };
    }
    return { title, artist, duration, coverArtUrl, words: [], timingType: 'plain' };
  } catch {
    return { title: fallbackTitle, artist: 'Unknown Artist', duration: 0, words: [], timingType: 'plain' };
  }
}

export function buildImportSummary(
  words: TimedWord[],
  timingType: 'word' | 'line' | 'plain',
  source: string,
  audioDuration: number
): ImportSummary {
  const lineIds = new Set(words.map((w) => w.lineId));
  const maxLyricTime = words.reduce((m, w) => Math.max(m, w.end), 0);
  const durationMismatch = audioDuration > 0 && maxLyricTime > audioDuration + 5;
  return { words, lineCount: lineIds.size, wordCount: words.length, timingType, source, maxLyricTime, durationMismatch };
}

export async function fetchZarzLyrics(appleMusicId: string): Promise<{ words: TimedWord[]; timingType: 'word'; source: string }> {
  const res = await fetch(`/api/lyrics?id=${encodeURIComponent(appleMusicId.trim())}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Zarz returned HTTP ${res.status}`);
  return { words: data.words || [], timingType: 'word', source: 'Zarz Apple Music' };
}

export async function fetchLrcLibLyrics(trackName: string, artistName: string, duration?: number): Promise<{ words: TimedWord[]; timingType: 'word' | 'line' | 'plain'; source: string }> {
  const params = new URLSearchParams({ track_name: trackName, artist_name: artistName });
  if (duration && duration > 0) params.set('duration', String(Math.round(duration)));
  const res = await fetch(`/api/lyrics/lrclib?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `LRCLIB returned HTTP ${res.status}`);
  const raw = data.syncedLyrics || data.plainLyrics || '';
  const parsed = parseLrc(raw, duration || 180);
  return { words: parsed.words, timingType: parsed.timingType, source: 'LRCLIB' };
}

export async function fetchYtMusicLyrics(videoId: string): Promise<{ words: TimedWord[]; timingType: 'line'; source: string }> {
  const res = await fetch(`/api/lyrics/ytmusic?videoId=${encodeURIComponent(videoId)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `YT Music returned HTTP ${res.status}`);
  return { words: data.words || [], timingType: 'line', source: 'YouTube Music' };
}


export async function fetchAutoLyrics(trackName: string, artistName: string, duration?: number): Promise<{ words: TimedWord[]; timingType: 'word' | 'line' | 'plain'; source: string }> {
  const params = new URLSearchParams({ title: trackName.trim(), artist: artistName.trim() });
  if (duration && duration > 0) params.set('duration', String(Math.round(duration)));
  const res = await fetch(`/api/lyrics/auto?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Automatic lyrics lookup failed (HTTP ${res.status})`);
  if (Array.isArray(data.words) && data.words.length) {
    return { words: data.words, timingType: data.timing === 'word' ? 'word' : 'line', source: data.source || 'Automatic lyrics lookup' };
  }
  const raw = String(data.lyrics || data.syncedLyrics || data.plainLyrics || '');
  if (raw.trim()) {
    const parsed = parseLrc(raw, duration || 180);
    if (parsed.words.length) return { words: parsed.words, timingType: parsed.timingType, source: data.source || 'Automatic lyrics lookup' };
  }
  throw new Error('No usable lyrics were returned for this song.');
}

export interface YtSearchSong {
  videoId: string;
  name: string;
  artists: { name: string }[];
  album?: { name: string };
  duration?: number;
  thumbnails: { url: string; width?: number; height?: number }[];
}

export async function searchYtMusic(query: string): Promise<YtSearchSong[]> {
  const res = await fetch(`/api/music/search?q=${encodeURIComponent(query.trim())}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Search failed (HTTP ${res.status})`);
  return data.songs || [];
}
