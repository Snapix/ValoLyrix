import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  const trackName = String(req.query.track_name || '').trim();
  const artistName = String(req.query.artist_name || '').trim();
  const duration = Number(req.query.duration || 0);
  if (!trackName || !artistName) return res.status(400).json({ error: 'Track title and artist are required.' });
  const query = new URLSearchParams({ track_name: trackName, artist_name: artistName });
  if (Number.isFinite(duration) && duration > 0) query.set('duration', String(Math.round(duration)));
  try {
    const upstream = await fetch(`https://lrclib.net/api/get?${query.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'ValoLyrix/1.0 (lyrics lookup)' },
    });
    if (upstream.status === 404) return res.status(404).json({ error: 'LRCLIB has no matching lyrics.' });
    if (!upstream.ok) return res.status(upstream.status).json({ error: `LRCLIB returned HTTP ${upstream.status}.` });
    const data: any = await upstream.json();
    if (!data?.syncedLyrics && !data?.plainLyrics) return res.status(404).json({ error: 'LRCLIB returned no lyrics.' });
    return res.status(200).json({
      source: 'lrclib',
      syncedLyrics: data.syncedLyrics || '',
      plainLyrics: data.plainLyrics || '',
      trackName: data.trackName || trackName,
      artistName: data.artistName || artistName,
    });
  } catch (error: any) {
    return res.status(502).json({ error: `Could not reach LRCLIB: ${error?.message || 'network error'}` });
  }
}
