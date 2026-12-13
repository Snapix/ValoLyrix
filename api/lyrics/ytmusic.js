import YTMusic from 'ytmusic-api';

let clientPromise;
async function getClient() {
  clientPromise ??= (async () => {
    const client = new YTMusic();
    await client.initialize({ GL: 'IN', HL: 'en' });
    return client;
  })();
  return clientPromise;
}
function toSeconds(value) { return Number(value || 0) / 1000; }
function normalise(lines) {
  const rows = Array.isArray(lines) ? lines : lines?.lyrics || lines?.lines || lines?.timed || lines?.content || [];
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((line, index) => {
    const text = String(line.text ?? line.lyric ?? '').trim();
    const start = toSeconds(line.startTimeMs ?? line.start_time_ms ?? line.startTime ?? line.timestamp ?? line.start ?? line.time ?? 0);
    const rawEnd = line.endTimeMs ?? line.end_time_ms ?? line.endTime ?? line.end_time ?? line.endtime ?? line.end;
    const end = rawEnd == null ? start + Number(line.durationMs ?? line.duration ?? 2500) / 1000 : toSeconds(rawEnd);
    const tokens = text.split(/\s+/).filter(Boolean);
    if (!text || !tokens.length || end <= start) return [];
    return tokens.map((token, wordIndex) => ({
      text: token, start: start + (end - start) * wordIndex / tokens.length,
      end: start + (end - start) * (wordIndex + 1) / tokens.length, lineId: String(line.id ?? `ytm-${index}`)
    }));
  });
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
  const videoId = String(req.query.videoId || '').trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return res.status(400).json({ error: 'Choose a valid YouTube Music song first.' });
  try {
    const client = await getClient();
    const timed = await client.getTimedLyrics(videoId);
    const words = normalise(timed);
    if (!words.length) return res.status(404).json({ error: 'YouTube Music has no timed lyrics for this song. Import an LRC file manually.', code: 'NO_YTM_TIMED_LYRICS' });
    return res.status(200).json({ source: 'ytmusic', timing: 'line-estimated-word', words });
  } catch (error) {
    console.error('YouTube Music timed lyrics failed:', error);
    const status = Number(error?.status);
    if (status === 404) return res.status(404).json({ error: 'YouTube Music has no timed lyrics for this song. Import an LRC file manually.', code: 'NO_YTM_TIMED_LYRICS' });
    if (status === 429) return res.status(429).json({ error: 'YouTube Music is rate-limiting requests. Wait and try again, or import an LRC file.' });
    if (status === 503 || status >= 500) return res.status(503).json({ error: 'YouTube Music timed lyrics are temporarily unavailable. Import an LRC file instead.' });
    return res.status(502).json({ error: 'Could not retrieve YouTube Music timed lyrics. Import an LRC file instead.' });
  }
}
