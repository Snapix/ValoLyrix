import YTMusic from 'ytmusic-api';

let client;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Enter a song title or artist to search.' });
  try {
    client ??= new YTMusic();
    await client.initialize({ GL: 'IN', HL: 'en' });
    const songs = await client.searchSongs(q, { limit: 20 });
    if (!songs.length) return res.status(404).json({ error: 'No matching YouTube Music results. Try a different search or upload audio and an LRC file.' });
    return res.status(200).json({
      songs: songs.map((song) => ({
        videoId: song.videoId,
        name: song.name,
        artists: song.artists,
        album: song.album,
        duration: song.duration,
        thumbnails: song.thumbnails,
      })),
    });
  } catch (error) {
    console.error('YouTube Music metadata search failed:', error);
    const status = Number(error?.status);
    if (status === 404) return res.status(404).json({ error: 'No matching YouTube Music results. Try a different search.' });
    if (status === 429) return res.status(429).json({ error: 'YouTube Music is rate-limiting searches. Wait a moment and retry.' });
    if (status === 503 || status >= 500) return res.status(503).json({ error: 'YouTube Music search is temporarily unavailable. You can still upload audio and an LRC file.' });
    return res.status(502).json({ error: 'YouTube Music metadata search failed. Upload audio and an LRC file to continue.' });
  }
}