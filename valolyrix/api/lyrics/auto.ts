import type { VercelRequest, VercelResponse } from '@vercel/node';
import YTMusic from 'ytmusic-api';

type TimedWord = { text: string; start: number; end: number; lineId: string };

let clientPromise: Promise<YTMusic> | null = null;
async function getClient(): Promise<YTMusic> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const client = new YTMusic();
      await client.initialize({ GL: 'IN', HL: 'en' });
      return client;
    })();
  }
  return clientPromise;
}

function parseTtml(ttml: string): TimedWord[] {
  const words: TimedWord[] = [];
  const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const seconds = (raw?: string) => {
    if (!raw) return null;
    const s = raw.trim();
    if (/^\d+(?:\.\d+)?ms$/.test(s)) return Number(s.slice(0, -2)) / 1000;
    if (/^\d+(?:\.\d+)?s$/.test(s)) return Number(s.slice(0, -1));
    const parts = s.split(':').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2 && parts.every(Number.isFinite)) return parts[0] * 60 + parts[1];
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  [...ttml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)].forEach((line, index) => {
    const attrs = line[1] || '';
    const lineId = attrs.match(/(?:xml:id|id)=["']([^"']+)/i)?.[1] || `apple-${index}`;
    const lineStart = seconds(attrs.match(/(?:begin|start)=["']([^"']+)/i)?.[1]);
    const lineEnd = seconds(attrs.match(/end=["']([^"']+)/i)?.[1]);
    const spans = [...line[2].matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi)];
    if (spans.length) {
      spans.forEach((span) => {
        const text = decode(span[2].replace(/<[^>]+>/g, ' ')).trim();
        const start = seconds(span[1].match(/begin=["']([^"']+)/i)?.[1]) ?? lineStart;
        const end = seconds(span[1].match(/end=["']([^"']+)/i)?.[1]) ?? (start == null ? null : start + 0.3);
        if (text && start != null && end != null && end > start) words.push({ text, start, end, lineId });
      });
    } else {
      const text = decode(line[2].replace(/<[^>]+>/g, ' ')).trim();
      const tokens = text.split(/\s+/).filter(Boolean);
      if (tokens.length && lineStart != null && lineEnd != null && lineEnd > lineStart) tokens.forEach((text, i) => words.push({ text, start: lineStart + (lineEnd - lineStart) * i / tokens.length, end: lineStart + (lineEnd - lineStart) * (i + 1) / tokens.length, lineId }));
    }
  });
  return words;
}

function normaliseYtLyrics(input: any): TimedWord[] {
  const rows = Array.isArray(input) ? input : input?.lyrics || input?.lines || input?.timed || input?.content || [];
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((line: any, index: number) => {
    const text = String(line.text ?? line.lyric ?? '').trim();
    const toSeconds = (v: any) => Number(v || 0) / 1000;
    const start = toSeconds(line.startTimeMs ?? line.start_time_ms ?? line.startTime ?? line.timestamp ?? line.start ?? line.time);
    const rawEnd = line.endTimeMs ?? line.end_time_ms ?? line.endTime ?? line.end_time ?? line.endtime ?? line.end;
    const end = rawEnd == null ? start + Number(line.durationMs ?? line.duration ?? 2500) / 1000 : toSeconds(rawEnd);
    const tokens = text.split(/\s+/).filter(Boolean);
    if (!text || !tokens.length || end <= start) return [];
    return tokens.map((token, i) => ({ text: token, start: start + (end - start) * i / tokens.length, end: start + (end - start) * (i + 1) / tokens.length, lineId: String(line.id ?? `ytm-${index}`) }));
  });
}

async function fetchJson(url: string, timeout = 2500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=600');
  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  const duration = Number(req.query.duration || 0);
  if (!title) return res.status(400).json({ error: 'A song title is needed. Add the title in song details and retry.' });

  const errors: string[] = [];
  // 1. LRCLIB: best source for synced LRC and plain lyrics.
  try {
    const params = new URLSearchParams({ track_name: title, artist_name: artist });
    if (duration > 0) params.set('duration', String(Math.round(duration)));
    const data = await fetchJson(`https://lrclib.net/api/get?${params.toString()}`);
    const raw = data?.syncedLyrics || data?.plainLyrics || '';
    if (raw.trim()) return res.status(200).json({ source: 'LRCLIB', lyrics: raw, timing: data.syncedLyrics ? 'synced' : 'plain', matchedTitle: data.trackName || title, matchedArtist: data.artistName || artist });
    if (!artist) {\n      const searchParams = new URLSearchParams({ q: title });\n      const matches = await fetchJson(`https://lrclib.net/api/search?${searchParams.toString()}`);\n      const candidates = Array.isArray(matches) ? matches : [];\n      const exact = candidates.find((item: any) => String(item.trackName || '').toLowerCase() === title.toLowerCase()) || candidates[0];\n      if (exact?.syncedLyrics || exact?.plainLyrics) return res.status(200).json({ source: 'LRCLIB', lyrics: exact.syncedLyrics || exact.plainLyrics, timing: exact.syncedLyrics ? 'synced' : 'plain', matchedTitle: exact.trackName || title, matchedArtist: exact.artistName || '' });\n    }\n    errors.push('LRCLIB: no match');
  } catch { errors.push('LRCLIB: unavailable'); }

  // 2. Apple Music catalogue lookup -> Zarz word-level timed lyrics.
  try {
    const term = encodeURIComponent(`${artist} ${title}`.trim());
    const lookup = await fetchJson(`https://itunes.apple.com/search?term=${term}&entity=song&limit=5`);
    const rows = Array.isArray(lookup?.results) ? lookup.results : [];
    const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const match = rows.find((row: any) => norm(row.trackName || '') === norm(title) && norm(row.artistName || '').includes(norm(artist))) || rows[0];
    if (match?.trackId) {
      const zarz = await fetchJson(`https://api.zarz.moe/apple-music/lyrics?id=${match.trackId}&variant=auto&format=json`);
      const ttml = zarz?.ttmlContent || zarz?.ttml || zarz?.data?.ttmlContent;
      const words = ttml ? parseTtml(String(ttml)) : [];
      if (words.length) return res.status(200).json({ source: 'Apple Music / Zarz', words, timing: 'word', matchedTitle: match.trackName, matchedArtist: match.artistName });
    }
    errors.push('Apple Music: no timed match');
  } catch { errors.push('Apple Music: unavailable'); }

  // 3. YouTube Music search + timed lyrics.
  try {
    const client = await getClient();
    const results = await client.searchSongs(`${artist} ${title}`.trim());
    const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const match: any = results.find((song: any) => norm(song.name || '') === norm(title) && (!artist || norm((song.artists || []).map((a: any) => a.name).join(' ')).includes(norm(artist)))) || results[0];
    if (match?.videoId) {
      const timed = await (client as any).getTimedLyrics(match.videoId);
      const words = normaliseYtLyrics(timed);
      if (words.length) return res.status(200).json({ source: 'YouTube Music', words, timing: 'line', matchedTitle: match.name, matchedArtist: (match.artists || []).map((a: any) => a.name).join(', ') });
    }
    errors.push('YouTube Music: no timed match');
  } catch { errors.push('YouTube Music: unavailable'); }

  return res.status(404).json({ error: 'No lyrics were found for this song. You can upload an LRC file or edit the song title and artist and retry.', attempts: errors });
}
