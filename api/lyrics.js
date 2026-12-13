const json = (res, status, body) => res.status(status).json(body);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = String(req.query.id || '').trim();
  if (!/^\\d+$/.test(id)) {
    console.warn('[ValoLyrix lyrics API] rejected request: missing/invalid Apple Music song ID');
    return json(res, 400, { error: 'A numeric Apple Music song ID is required. Enter the track ID or upload an LRC file.', code: 'APPLE_MUSIC_ID_REQUIRED' });
  }
  const upstreamUrl = 'https://api.zarz.moe/apple-music/lyrics?id=' + encodeURIComponent(id) + '&variant=auto&format=json';
  try {
    const upstream = await fetch(upstreamUrl, { headers: { Accept: 'application/json' } });
    const contentType = upstream.headers.get('content-type') || '(missing)';
    console.info('[ValoLyrix lyrics API] Zarz status:', upstream.status, 'content-type:', contentType);
    if (!upstream.ok) {
      const messages = {
        404: 'Zarz has no lyrics for this Apple Music track (HTTP 404). Upload an LRC file.',
        429: 'Zarz rate limit reached (HTTP 429). Wait and retry, or upload an LRC file.',
        503: 'Zarz is temporarily unavailable (HTTP 503). Upload an LRC file.',
      };
      return json(res, upstream.status, { error: messages[upstream.status] || 'Zarz returned HTTP ' + upstream.status + '. Upload an LRC file.', code: 'ZARZ_HTTP_ERROR', upstreamStatus: upstream.status, responseType: contentType });
    }
    if (!contentType.toLowerCase().includes('json')) {
      const body = await upstream.text();
      console.error('[ValoLyrix lyrics API] unexpected response type:', contentType, 'body preview:', body.slice(0, 160));
      return json(res, 502, { error: 'Zarz returned ' + contentType + ' instead of JSON. Upload an LRC file.', code: 'INVALID_RESPONSE_TYPE', upstreamStatus: upstream.status, responseType: contentType });
    }
    const data = await upstream.json();
    const words = parseZarz(data);
    console.info('[ValoLyrix lyrics API] parsed word entries:', words.length);
    if (!words.length) return json(res, 404, { error: 'Zarz returned no usable timed lyrics for this track. Upload an LRC file.', code: 'NO_WORD_TIMING', upstreamStatus: upstream.status, responseType: 'JSON' });
    return json(res, 200, { source: 'zarz-apple-music', timing: 'native-word-or-syllable', words, upstreamStatus: upstream.status, responseType: 'JSON' });
  } catch (error) {
    console.error('[ValoLyrix lyrics API] request failed:', error);
    return json(res, 502, { error: 'Could not reach Zarz: ' + (error?.message || 'network error') + '. Upload an LRC file.', code: 'NETWORK_ERROR' });
  }
}

function parseZarz(data) {
  const ttml = data?.ttmlContent || data?.ttml || data?.data?.ttmlContent;
  if (ttml) {
    const parsed = parseTtml(ttml);
    if (parsed.length) return parsed;
  }
  const content = data?.content || data?.data?.content || data?.lyrics?.content || [];
  if (!Array.isArray(content)) return [];
  const words = [];
  content.forEach((line, lineIndex) => {
    const lineId = String(line.id ?? line.lineId ?? 'zarz-' + lineIndex);
    const parts = Array.isArray(line.text) ? line.text : Array.isArray(line.words) ? line.words : [line];
    for (const part of parts) {
      const text = String(part.text ?? part.word ?? '').trim();
      const startRaw = Number(part.timestamp ?? part.start ?? part.startTime ?? line.timestamp ?? line.start ?? 0);
      const endRaw = Number(part.endtime ?? part.end ?? part.endTime ?? startRaw + 300);
      const start = startRaw / 1000, end = endRaw / 1000;
      if (text && Number.isFinite(start) && Number.isFinite(end) && end > start) text.split(/\\s+/).filter(Boolean).forEach(token => words.push({ text: token, start, end, lineId }));
    }
  });
  return words;
}
function decode(value) { return String(value || '').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#39;/g,"'"); }
function toSeconds(value) {
  if (value == null) return null;
  const s = String(value).trim();
  if (/^\\d+(?:\\.\\d+)?s$/.test(s)) return Number(s.slice(0,-1));
  if (/^\\d+(?:\\.\\d+)?ms$/.test(s)) return Number(s.slice(0,-2))/1000;
  const parts=s.split(':').map(Number);
  if(parts.length===3)return parts[0]*3600+parts[1]*60+parts[2];
  if(parts.length===2)return parts[0]*60+parts[1];
  const n=Number(s);return Number.isFinite(n)?(n>1000?n/1000:n):null;
}
function parseTtml(ttml) {
  const words=[];
  [...String(ttml||'').matchAll(/<p\\b([^>]*)>([\\s\\S]*?)<\\/p>/gi)].forEach((line,index)=>{
    const attrs=line[1]||'', id=attrs.match(/(?:xml:id|id)=["']([^"']+)/i)?.[1]||'apple-'+index;
    const spans=[...line[2].matchAll(/<span\\b([^>]*)>([\\s\\S]*?)<\\/span>/gi)];
    const start=toSeconds(attrs.match(/(?:begin|start)=["']([^"']+)/i)?.[1]), end=toSeconds(attrs.match(/end=["']([^"']+)/i)?.[1]);
    if(!spans.length){const text=decode(line[2].replace(/<[^>]+>/g,' ')).trim(),tokens=text.split(/\\s+/).filter(Boolean);if(tokens.length&&start!=null&&end>start)tokens.forEach((word,i)=>words.push({text:word,start:start+(end-start)*i/tokens.length,end:start+(end-start)*(i+1)/tokens.length,lineId:id}));return;}
    spans.forEach((span,si)=>{const text=decode(span[2].replace(/<[^>]+>/g,' ')).trim(),a=span[1].match(/begin=["']([^"']+)/i)?.[1],b=span[1].match(/end=["']([^"']+)/i)?.[1],st=toSeconds(a)??start,en=toSeconds(b)??(st==null?null:st+.3);if(text&&st!=null&&en>st)words.push({text,start:st,end:en,lineId:id});});
  });
  return words;
}