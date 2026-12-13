const json = (res, status, body) => res.status(status).json(body);
const decode = (value) => String(value || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");

function toSeconds(value) {
  if (value == null) return null;
  const s = String(value).trim();
  if (/^\d+(?:\.\d+)?s$/.test(s)) return Number(s.slice(0, -1));
  if (/^\d+(?:\.\d+)?ms$/.test(s)) return Number(s.slice(0, -2)) / 1000;
  const parts = s.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  const n = Number(s);
  return Number.isFinite(n) ? (n > 1000 ? n / 1000 : n) : null;
}

function parseTtml(ttml) {
  const words = [];
  const lines = [...String(ttml || '').matchAll(/<p\\b([^>]*)>([\\s\\S]*?)<\\/p>/gi)];
  lines.forEach((line, lineIndex) => {
    const lineAttrs = line[1] || '';
    const lineId = lineAttrs.match(/(?:xml:id|id)=["']([^"']+)/i)?.[1] || `apple-${lineIndex}`;
    const spans = [...line[2].matchAll(/<span\\b([^>]*)>([\\s\\S]*?)<\\/span>/gi)];
    const lineStart = toSeconds(lineAttrs.match(/(?:begin|start)=["']([^"']+)/i)?.[1]);
    const lineEnd = toSeconds(lineAttrs.match(/end=["']([^"']+)/i)?.[1]);
    if (!spans.length) {
      const plain = decode(line[2].replace(/<[^>]+>/g, ' ')).trim();
      const tokens = plain.split(/\\s+/).filter(Boolean);
      if (tokens.length && lineStart != null && lineEnd != null && lineEnd > lineStart) {
        tokens.forEach((text, index) => words.push({ text, start: lineStart + (lineEnd - lineStart) * index / tokens.length, end: lineStart + (lineEnd - lineStart) * (index + 1) / tokens.length, lineId }));
      }
      return;
    }
    let pending = '';
    let pendingStart = null;
    let pendingEnd = null;
    const flush = () => {
      if (pending.trim() && pendingStart != null && pendingEnd != null && pendingEnd > pendingStart) {
        words.push({ text: pending.trim(), start: pendingStart, end: pendingEnd, lineId });
      }
      pending = ''; pendingStart = null; pendingEnd = null;
    };
    for (const span of spans) {
      const attrs = span[1] || '';
      const raw = decode(String(span[2] || '').replace(/<[^>]+>/g, ' ')).replace(/\\s+/g, ' ');
      const begin = attrs.match(/(?:begin|start)=["']([^"']+)/i)?.[1];
      const finish = attrs.match(/end=["']([^"']+)/i)?.[1];
      const dur = attrs.match(/dur=["']([^"']+)/i)?.[1];
      const start = toSeconds(begin) ?? lineStart;
      const end = toSeconds(finish) ?? (start == null ? null : start + (toSeconds(dur) ?? 0.28));
      if (!raw.trim() || start == null || end == null || end <= start) continue;
      const pieces = raw.match(/\\S+\\s*/g) || [];
      const tokens = pieces.map((piece) => piece.trim()).filter(Boolean);
      const spanDuration = end - start;
      let cursor = 0;
      for (let index = 0; index < pieces.length; index++) {
        const piece = pieces[index];
        const token = piece.trim();
        if (!token) continue;
        const tokenStart = start + spanDuration * cursor / Math.max(1, tokens.length);
        cursor++;
        const tokenEnd = start + spanDuration * cursor / Math.max(1, tokens.length);
        if (pendingStart == null) pendingStart = tokenStart;
        pending += token;
        pendingEnd = tokenEnd;
        if (/\\s$/.test(piece)) flush();
      }
    }
    flush();
  });
  return words;
}
function parseZarz(data) {
  const ttml = data?.ttmlContent || data?.ttml || data?.data?.ttmlContent;
  if (ttml) {
    const parsed = parseTtml(ttml);
    if (parsed.length) return parsed;
  }
  const content = data?.content || data?.data?.content || data?.lyrics?.content || [];
  const words = [];
  content.forEach((line, lineIndex) => {
    const lineId = String(line.id ?? line.lineId ?? `zarz-${lineIndex}`);
    const parts = Array.isArray(line.text) ? line.text : Array.isArray(line.words) ? line.words : [line];
    for (const part of parts) {
      const text = String(part.text ?? part.word ?? '').trim();
      const startRaw = Number(part.timestamp ?? part.start ?? part.startTime ?? line.timestamp ?? line.start ?? 0);
      const endRaw = Number(part.endtime ?? part.end ?? part.endTime ?? (startRaw + 300));
      const start = startRaw > 1000 ? startRaw / 1000 : startRaw;
      const end = endRaw > 1000 ? endRaw / 1000 : endRaw;
      if (text && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        text.split(/\s+/).filter(Boolean).forEach((token) => words.push({ text: token, start, end, lineId }));
      }
    }
  });
  return words;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=300');
  const q = String(req.query.q || '').trim();
  const requestedId = String(req.query.id || '').trim();
  if (!q && !requestedId) return json(res, 400, { error: 'Enter a song title and artist, or choose a YouTube Music result.' });
  try {
    let trackId = requestedId;
    let track = null;
    if (!trackId) {
      const lookup = await fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(q) + '&entity=song&limit=5&country=IN');
      if (!lookup.ok) return json(res, 502, { error: 'Apple Music catalogue lookup failed. Upload an LRC file to continue.' });
      const catalog = await lookup.json();
      track = catalog.results?.[0];
      trackId = track?.trackId ? String(track.trackId) : '';
    }
    if (!trackId) return json(res, 404, { error: 'No Apple Music match was found. Upload an LRC file to continue.', code: 'NO_APPLE_MATCH' });
    const upstream = await fetch('https://api.zarz.moe/apple-music/lyrics?id=' + encodeURIComponent(trackId) + '&v=1&variant=auto&format=json');
    if (upstream.status === 404) return json(res, 404, { error: 'Zarz has no timed lyrics for this track. Upload an LRC file or use YouTube Music line timing.', code: 'LYRICS_NOT_FOUND' });
    if (upstream.status === 429) return json(res, 429, { error: 'Zarz is rate-limiting requests. Wait a moment, then upload an LRC file or retry.', code: 'RATE_LIMITED' });
    if (upstream.status === 503) return json(res, 503, { error: 'Zarz is temporarily unavailable. Upload an LRC file or use YouTube Music line timing.', code: 'UPSTREAM_UNAVAILABLE' });
    if (!upstream.ok) return json(res, 502, { error: 'Zarz returned an unexpected error. You can upload an LRC file instead.', code: 'ZARZ_ERROR' });
    const data = await upstream.json();
    const words = parseZarz(data);
    if (!words.length) return json(res, 404, { error: 'Zarz returned no usable word/syllable timing. Upload an LRC file or use YouTube Music line timing.', code: 'NO_WORD_TIMING' });
    return json(res, 200, { source: 'zarz-apple-music', timing: 'native-word-or-syllable', words, track: track ? { id: track.trackId, title: track.trackName, artist: track.artistName, artwork: track.artworkUrl100 } : null });
  } catch (error) {
    console.error('Zarz lyrics request failed:', error);
    return json(res, 502, { error: 'Could not reach Zarz. Check your connection or upload an LRC file.', code: 'NETWORK_ERROR' });
  }
}
