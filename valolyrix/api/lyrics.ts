import type { VercelRequest, VercelResponse } from '@vercel/node';

interface TimedWord { text: string; start: number; end: number; lineId: string; }

function sendJson(res: VercelResponse, status: number, body: Record<string, unknown>) {
  return res.status(status).json(body);
}

function decodeEntities(value: string): string {
  return String(value || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");
}

function toSeconds(value: unknown): number | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (/^\d+(?:\.\d+)?s$/.test(s)) return Number(s.slice(0, -1));
  if (/^\d+(?:\.\d+)?ms$/.test(s)) return Number(s.slice(0, -2)) / 1000;
  const parts = s.split(':').map(Number);
  if (parts.length === 3 && parts.every(Number.isFinite)) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2 && parts.every(Number.isFinite)) return parts[0] * 60 + parts[1];
  const n = Number(s);
  return Number.isFinite(n) ? (n > 1000 ? n / 1000 : n) : null;
}

function parseTtml(ttml: string): TimedWord[] {
  const words: TimedWord[] = [];
  const lineMatches = [...String(ttml || '').matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)];
  lineMatches.forEach((line, index) => {
    const attrs = line[1] || '';
    const id = attrs.match(/(?:xml:id|id)=["']([^"']+)/i)?.[1] || `apple-${index}`;
    const spans = [...line[2].matchAll(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi)];
    const start = toSeconds(attrs.match(/(?:begin|start)=["']([^"']+)/i)?.[1]);
    const end = toSeconds(attrs.match(/end=["']([^"']+)/i)?.[1]);
    if (!spans.length) {
      const text = decodeEntities(line[2].replace(/<[^>]+>/g, ' ')).trim();
      const tokens = text.split(/\s+/).filter(Boolean);
      if (tokens.length && start != null && end != null && end > start) {
        tokens.forEach((word, i) =>
          words.push({
            text: word,
            start: start + ((end - start) * i) / tokens.length,
            end: start + ((end - start) * (i + 1)) / tokens.length,
            lineId: id,
          })
        );
      }
      return;
    }
    spans.forEach((span) => {
      const text = decodeEntities(span[2].replace(/<[^>]+>/g, ' ')).trim();
      const beginAttr = span[1].match(/begin=["']([^"']+)/i)?.[1];
      const endAttr = span[1].match(/end=["']([^"']+)/i)?.[1];
      const st = toSeconds(beginAttr) ?? start;
      const en = toSeconds(endAttr) ?? (st == null ? null : st + 0.3);
      if (text && st != null && en != null && en > st) words.push({ text, start: st, end: en, lineId: id });
    });
  });
  return words;
}

function parseZarz(data: any): TimedWord[] {
  const ttml = data?.ttmlContent || data?.ttml || data?.data?.ttmlContent;
  if (ttml) {
    const parsed = parseTtml(String(ttml));
    if (parsed.length) return parsed;
  }
  const content = data?.content || data?.data?.content || data?.lyrics?.content || [];
  if (!Array.isArray(content)) return [];
  const words: TimedWord[] = [];
  content.forEach((line: any, lineIndex: number) => {
    const lineId = String(line.id ?? line.lineId ?? `zarz-${lineIndex}`);
    const parts = Array.isArray(line.text) ? line.text : Array.isArray(line.words) ? line.words : [line];
    for (const part of parts) {
      const text = String(part.text ?? part.word ?? '').trim();
      const startRaw = Number(part.timestamp ?? part.start ?? part.startTime ?? line.timestamp ?? line.start ?? 0);
      const endRaw = Number(part.endtime ?? part.end ?? part.endTime ?? startRaw + 300);
      const start = startRaw / 1000;
      const end = endRaw / 1000;
      if (text && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        const tokens = text.split(/\s+/).filter(Boolean);
        tokens.forEach((token, idx) =>
          words.push({
            text: token,
            start: start + ((end - start) * idx) / tokens.length,
            end: start + ((end - start) * (idx + 1)) / tokens.length,
            lineId,
          })
        );
      }
    }
  });
  return words;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query.id || '').trim();
  if (!/^\d+$/.test(id)) {
    return sendJson(res, 400, {
      error: 'A numeric Apple Music song ID is required. Enter the track ID or upload an LRC file.',
      code: 'APPLE_MUSIC_ID_REQUIRED',
    });
  }
  const upstreamUrl = `https://api.zarz.moe/apple-music/lyrics?id=${encodeURIComponent(id)}&variant=auto&format=json`;
  try {
    const upstream = await fetch(upstreamUrl, { headers: { Accept: 'application/json' } });
    const contentType = upstream.headers.get('content-type') || '(missing)';
    if (!upstream.ok) {
      const messages: Record<number, string> = {
        404: 'Zarz has no lyrics for this Apple Music track (HTTP 404). Upload an LRC file.',
        429: 'Zarz rate limit reached (HTTP 429). Wait and retry, or upload an LRC file.',
        503: 'Zarz is temporarily unavailable (HTTP 503). Upload an LRC file.',
      };
      return sendJson(res, upstream.status, {
        error: messages[upstream.status] || `Zarz returned HTTP ${upstream.status}. Upload an LRC file.`,
        code: 'ZARZ_HTTP_ERROR',
      });
    }
    if (!contentType.toLowerCase().includes('json')) {
      return sendJson(res, 502, { error: `Zarz returned ${contentType} instead of JSON. Upload an LRC file.` });
    }
    const data = await upstream.json();
    const words = parseZarz(data);
    if (!words.length) {
      return sendJson(res, 404, { error: 'Zarz returned no usable timed lyrics for this track. Upload an LRC file.' });
    }
    return sendJson(res, 200, { source: 'zarz-apple-music', timing: 'word', words });
  } catch (error: any) {
    return sendJson(res, 502, { error: `Could not reach Zarz: ${error?.message || 'network error'}. Upload an LRC file.` });
  }
}
