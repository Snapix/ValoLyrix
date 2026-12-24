export interface NormalizedLyricWord {
  text: string;
  start: number;
  end: number;
  lineId: string;
}

export interface NormalizedLyricLine {
  lineId: string;
  text: string;
  start: number;
  end: number;
  words: NormalizedLyricWord[];
  wordTimed: boolean;
}

export interface NormalizedLyricsResult {
  lines: NormalizedLyricLine[];
  words: NormalizedLyricWord[];
  source: string;
  wordTimed: boolean;
  matchScore: number;
}

export interface LyricsQuery {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
}

export interface LyricsProviderConfig {
  id: string;
  name: string;
  hosts: string[];
  buildUrls: (q: LyricsQuery) => string[];
  parse: (payload: unknown, fallbackDuration: number) => { lines: NormalizedLyricLine[]; wordTimed: boolean } | null;
}

export const HEDGE_DELAY_MS = 1200;
export const PROVIDER_TIMEOUT_MS = 12000;
export const MAX_RESPONSE_BYTES = 1_500_000;

export const ALLOWED_LYRICS_HOSTS = new Set<string>([
  'api.lrcmux.dev',
  'api.betterlyrics.org',
  'lyrics-api.boidu.dev',
  'lyrics-api.binimum.org',
  'api.lastwave.app',
  'lrclib.net',
  'lyricsdb.kollod.dev',
  'api.zarz.moe',
]);

function cleanText(raw: string): string {
  return String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\uFFFC\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toSeconds(val: unknown): number | null {
  if (val == null) return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1000 ? val / 1000 : val;
  }
  const s = String(val).trim();
  if (/^\d+(?:\.\d+)?ms$/i.test(s)) return Number(s.slice(0, -2)) / 1000;
  if (/^\d+(?:\.\d+)?s$/i.test(s)) return Number(s.slice(0, -1));
  const parts = s.split(':').map((p) => Number(p.replace(',', '.')));
  if (parts.length === 3 && parts.every(Number.isFinite)) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2 && parts.every(Number.isFinite)) return parts[0] * 60 + parts[1];
  const n = Number(s);
  return Number.isFinite(n) ? (n > 1000 ? n / 1000 : n) : null;
}

function splitEvenly(text: string, start: number, end: number, lineId: string): NormalizedLyricWord[] {
  const tokens = cleanText(text).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const safeEnd = Math.max(start + 0.25, end);
  const per = (safeEnd - start) / tokens.length;
  return tokens.map((word, idx) => ({
    text: word,
    start: Number((start + idx * per).toFixed(3)),
    end: Number((start + (idx + 1) * per).toFixed(3)),
    lineId,
  }));
}

export function parseLrcText(
  raw: string,
  fallbackDuration = 180,
): { lines: NormalizedLyricLine[]; wordTimed: boolean } | null {
  const text = String(raw || '').replace(/\uFEFF/g, '');
  if (!text.trim()) return null;
  const rows = text.split(/\r?\n/);
  const lines: NormalizedLyricLine[] = [];
  let hasWordTags = false;
  const parseStamp = (m: string, s: string) => Number(m) * 60 + Number(s.replace(',', '.'));

  rows.forEach((row, idx) => {
    if (/^\[(ar|ti|al|by|re|ve|length|offset):/i.test(row)) return;
    const inline = [...row.matchAll(/<(\d{1,2}):(\d{2}(?:[.,]\d{1,3})?)>/g)];
    const lineId = `l-${idx}`;

    if (inline.length >= 2) {
      hasWordTags = true;
      const words: NormalizedLyricWord[] = [];
      for (let i = 0; i < inline.length; i++) {
        const start = parseStamp(inline[i][1], inline[i][2]);
        const segStart = (inline[i].index ?? 0) + inline[i][0].length;
        const segEnd = inline[i + 1]?.index ?? row.length;
        const segText = cleanText(row.slice(segStart, segEnd).replace(/\[[^\]]+\]/g, ''));
        if (!segText) continue;
        const end = inline[i + 1]
          ? Math.max(start + 0.05, parseStamp(inline[i + 1][1], inline[i + 1][2]))
          : start + 0.35;
        words.push({ text: segText, start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), lineId });
      }
      if (words.length) {
        lines.push({
          lineId,
          text: words.map((w) => w.text).join(' '),
          start: words[0].start,
          end: words[words.length - 1].end,
          words,
          wordTimed: true,
        });
      }
      return;
    }

    const stamps = [...row.matchAll(/\[(\d{1,2}):(\d{2}(?:[.,]\d{1,3})?)\]/g)];
    const body = cleanText(row.replace(/\[[^\]]+\]/g, '').replace(/<[^>]+>/g, ''));
    if (!body) return;
    if (stamps.length) {
      for (const st of stamps) {
        const t = parseStamp(st[1], st[2]);
        if (Number.isFinite(t)) {
          lines.push({
            lineId: `${lineId}-${Math.round(t * 100)}`,
            text: body,
            start: Number(t.toFixed(3)),
            end: Number((t + 2.6).toFixed(3)),
            words: [],
            wordTimed: false,
          });
        }
      }
    }
  });

  if (!lines.length) return null;
  lines.sort((a, b) => a.start - b.start);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.wordTimed) {
      const nextStart = lines[i + 1]?.start;
      const end =
        nextStart != null && nextStart > line.start + 0.2
          ? Math.min(nextStart, line.start + 8)
          : Math.min(fallbackDuration > line.start ? fallbackDuration : line.start + 3, line.start + 3);
      line.end = Number(Math.max(line.start + 0.35, end).toFixed(3));
      line.words = splitEvenly(line.text, line.start, line.end, line.lineId);
    }
  }
  return { lines, wordTimed: hasWordTags };
}

function parseGenericJson(
  payload: unknown,
  fallbackDuration: number,
): { lines: NormalizedLyricLine[]; wordTimed: boolean } | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, any>;

  // Direct enhanced/synced LRC fields
  const lrcStr =
    typeof obj.syncedLyrics === 'string'
      ? obj.syncedLyrics
      : typeof obj.lrc === 'string'
        ? obj.lrc
        : typeof obj.lyrics === 'string'
          ? obj.lyrics
          : typeof obj.data?.syncedLyrics === 'string'
            ? obj.data.syncedLyrics
            : null;

  // Structured lines array (BetterLyrics, Binimum, LRCMux, LRCLIB v2, LyricsDB)
  const rawLines: any[] =
    (Array.isArray(obj.lines) && obj.lines) ||
    (Array.isArray(obj.data?.lines) && obj.data.lines) ||
    (Array.isArray(obj.lyrics) && obj.lyrics) ||
    (Array.isArray(obj.content) && obj.content) ||
    [];

  if (rawLines.length > 0) {
    const hasWordSyncFlag = Boolean(obj.hasWordSync || obj.wordSynced || obj.wordTimed || obj.data?.hasWordSync);
    const lines: NormalizedLyricLine[] = [];
    let detectedWordTiming = hasWordSyncFlag;

    rawLines.forEach((raw, idx) => {
      const lineId = String(raw.id ?? raw.lineId ?? `l-${idx}`);
      const rawWords: any[] = Array.isArray(raw.words)
        ? raw.words
        : Array.isArray(raw.syllabus)
          ? raw.syllabus
          : Array.isArray(raw.syllables)
            ? raw.syllables
            : Array.isArray(raw.text)
              ? raw.text
              : [];
      const lineStart = toSeconds(raw.startTimeMs ?? raw.start ?? raw.startTime ?? raw.time ?? raw.timestamp) ?? 0;
      const lineEndRaw = toSeconds(raw.endTimeMs ?? raw.end ?? raw.endTime ?? raw.endtime);

      if (rawWords.length > 0) {
        const parsedWords: NormalizedLyricWord[] = [];
        for (const w of rawWords) {
          const wt = cleanText(typeof w === 'string' ? w : w.text ?? w.word ?? w.words ?? '');
          const ws = toSeconds(w.startTimeMs ?? w.start ?? w.startTime ?? w.timestamp ?? w.time);
          const we = toSeconds(w.endTimeMs ?? w.end ?? w.endTime ?? w.endtime);
          if (wt && ws != null) {
            parsedWords.push({
              text: wt,
              start: Number(Math.max(0, ws).toFixed(3)),
              end: Number(Math.max(ws + 0.05, we ?? ws + 0.28).toFixed(3)),
              lineId,
            });
          }
        }
        if (parsedWords.length > 0) {
          detectedWordTiming = true;
          lines.push({
            lineId,
            text: parsedWords.map((w) => w.text).join(' '),
            start: parsedWords[0].start,
            end: parsedWords[parsedWords.length - 1].end,
            words: parsedWords,
            wordTimed: true,
          });
          return;
        }
      }

      const txt = cleanText(raw.text ?? raw.words ?? raw.line ?? '');
      if (!txt) return;
      const end = lineEndRaw != null && lineEndRaw > lineStart ? lineEndRaw : lineStart + 2.6;
      lines.push({
        lineId,
        text: txt,
        start: Number(Math.max(0, lineStart).toFixed(3)),
        end: Number(Math.max(lineStart + 0.3, end).toFixed(3)),
        words: splitEvenly(txt, Math.max(0, lineStart), Math.max(lineStart + 0.3, end), lineId),
        wordTimed: false,
      });
    });

    if (lines.length > 0) {
      lines.sort((a, b) => a.start - b.start);
      const anyWordTimed = detectedWordTiming && lines.some((l) => l.wordTimed);
      return { lines, wordTimed: anyWordTimed };
    }
  }

  if (lrcStr) {
    return parseLrcText(lrcStr, fallbackDuration);
  }
  return null;
}

function encodeQueryParams(q: LyricsQuery, includeAlbum: boolean): URLSearchParams {
  const params = new URLSearchParams();
  if (q.title) params.set('track_name', q.title);
  if (q.artist) params.set('artist_name', q.artist);
  if (includeAlbum && q.album) params.set('album_name', q.album);
  if (q.duration && q.duration > 0) params.set('duration', String(Math.round(q.duration)));
  return params;
}

function encodeSimpleParams(q: LyricsQuery, includeAlbum: boolean): URLSearchParams {
  const params = new URLSearchParams();
  if (q.title) params.set('title', q.title);
  if (q.artist) params.set('artist', q.artist);
  if (includeAlbum && q.album) params.set('album', q.album);
  if (q.duration && q.duration > 0) params.set('duration', String(Math.round(q.duration)));
  return params;
}

/**
 * Ordered lyrics provider registry:
 * LRCMux -> BetterLyrics (+ mirror) -> lrc.red / Binimum -> LastWave -> LRCLIB -> LyricsDB
 */
export const LYRICS_PROVIDERS: LyricsProviderConfig[] = [
  {
    id: 'lrcmux',
    name: 'LRCMux',
    hosts: ['api.lrcmux.dev'],
    buildUrls: (q) => {
      const p1 = encodeSimpleParams(q, Boolean(q.album));
      const urls = [`https://api.lrcmux.dev/lyrics?${p1.toString()}`];
      if (q.album) {
        const p2 = encodeSimpleParams(q, false);
        urls.push(`https://api.lrcmux.dev/lyrics?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
  {
    id: 'betterlyrics',
    name: 'BetterLyrics',
    hosts: ['api.betterlyrics.org', 'lyrics-api.boidu.dev'],
    buildUrls: (q) => {
      const p1 = encodeSimpleParams(q, Boolean(q.album));
      const p2 = encodeSimpleParams(q, false);
      const urls = [
        `https://api.betterlyrics.org/getLyrics?${p1.toString()}`,
        `https://lyrics-api.boidu.dev/getLyrics?${p1.toString()}`,
      ];
      if (q.album) {
        urls.push(`https://api.betterlyrics.org/getLyrics?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
  {
    id: 'binimum',
    name: 'lrc.red / Binimum',
    hosts: ['lyrics-api.binimum.org'],
    buildUrls: (q) => {
      const p1 = encodeSimpleParams(q, Boolean(q.album));
      const urls = [`https://lyrics-api.binimum.org/?${p1.toString()}`];
      if (q.album) {
        const p2 = encodeSimpleParams(q, false);
        urls.push(`https://lyrics-api.binimum.org/?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
  {
    id: 'lastwave',
    name: 'LastWave Lyrics',
    hosts: ['api.lastwave.app'],
    buildUrls: (q) => {
      const p1 = encodeSimpleParams(q, Boolean(q.album));
      const urls = [`https://api.lastwave.app/v1/lyrics?${p1.toString()}`];
      if (q.album) {
        const p2 = encodeSimpleParams(q, false);
        urls.push(`https://api.lastwave.app/v1/lyrics?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
  {
    id: 'lrclib',
    name: 'LRCLIB',
    hosts: ['lrclib.net'],
    buildUrls: (q) => {
      const p1 = encodeQueryParams(q, Boolean(q.album));
      const urls = [`https://lrclib.net/api/get?${p1.toString()}`];
      if (q.album) {
        const p2 = encodeQueryParams(q, false);
        urls.push(`https://lrclib.net/api/get?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
  {
    id: 'lyricsdb',
    name: 'LyricsDB',
    hosts: ['lyricsdb.kollod.dev'],
    buildUrls: (q) => {
      const p1 = encodeSimpleParams(q, Boolean(q.album));
      const urls = [`https://lyricsdb.kollod.dev/lyrics?${p1.toString()}`];
      if (q.album) {
        const p2 = encodeSimpleParams(q, false);
        urls.push(`https://lyricsdb.kollod.dev/lyrics?${p2.toString()}`);
      }
      return urls;
    },
    parse: parseGenericJson,
  },
];

function tokenizeCompare(text: string): Set<string> {
  return new Set(
    cleanText(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .split(/\s+/)
      .filter((w) => w.length >= 2),
  );
}

/**
 * Reject a word-timed result if its opening lines or starting timestamps
 * clearly disagree with an already-found line-timed reference.
 */
export function wordTimedMatchesReference(
  wordLines: NormalizedLyricLine[],
  refLines: NormalizedLyricLine[],
): { ok: boolean; score: number } {
  if (!refLines.length || !wordLines.length) return { ok: true, score: 0.75 };
  const refOpen = refLines.slice(0, 4).map((l) => l.text).join(' ');
  const wordOpen = wordLines.slice(0, 4).map((l) => l.text).join(' ');
  const a = tokenizeCompare(refOpen);
  const b = tokenizeCompare(wordOpen);
  if (!a.size || !b.size) return { ok: true, score: 0.6 };

  let overlap = 0;
  for (const tok of a) {
    if (b.has(tok)) overlap++;
  }
  const jaccard = overlap / Math.max(1, a.size + b.size - overlap);
  const startDiff = Math.abs((wordLines[0]?.start ?? 0) - (refLines[0]?.start ?? 0));
  const ok = jaccard >= 0.25 && startDiff <= 12;
  return { ok, score: Number(Math.max(0, Math.min(1, jaccard * 0.8 + (startDiff <= 4 ? 0.2 : 0))).toFixed(2)) };
}
