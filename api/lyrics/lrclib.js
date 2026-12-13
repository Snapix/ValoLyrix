const json = (res, status, body) => res.status(status).json(body);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  const trackName = String(req.query.track_name || '').trim();
  const artistName = String(req.query.artist_name || '').trim();
  const duration = Number(req.query.duration || 0);
  if (!trackName || !artistName) return json(res, 400, { error: 'Track title and artist are required.' });
  const query = new URLSearchParams({ track_name: trackName, artist_name: artistName });
  if (Number.isFinite(duration) && duration > 0) query.set('duration', String(Math.round(duration)));
  try {
    const upstream = await fetch('https://lrclib.net/api/get?' + query.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'ValoLyrix/0.2 (lyrics lookup)' },
    });
    if (upstream.status === 404) return json(res, 404, { error: 'LRCLIB has no matching lyrics.' });
    if (!upstream.ok) return json(res, upstream.status, { error: 'LRCLIB returned HTTP ' + upstream.status + '.' });
    const data = await upstream.json();
    if (!data?.syncedLyrics && !data?.plainLyrics) return json(res, 404, { error: 'LRCLIB returned no lyrics.' });
    return json(res, 200, {
      source: 'lrclib',
      syncedLyrics: data.syncedLyrics || '',
      plainSyncedLyrics: data.plainLyrics || '',
      trackName: data.trackName || trackName,
      artistName: data.artistName || artistName,
    });
  } catch (error) {
    console.error('[ValoLyrix LRCLIB] lookup failed:', error);
    return json(res, 502, { error: 'Could not reach LRCLIB: ' + (error?.message || 'network error') });
  }
}
