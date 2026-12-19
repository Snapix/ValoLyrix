import type { VercelRequest, VercelResponse } from '@vercel/node';
import YTMusic from 'ytmusic-api';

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Enter a song title or artist to search.' });
  try {
    const client = await getClient();
    const songs = await client.searchSongs(q);
    if (!songs.length) return res.status(404).json({ error: 'No matching YouTube Music results.' });
    return res.status(200).json({
      songs: songs.slice(0, 20).map((song: any) => ({
        videoId: song.videoId,
        name: song.name,
        artists: song.artists || (song.artist ? [song.artist] : []),
        album: song.album,
        duration: song.duration,
        thumbnails: song.thumbnails || [],
      })),
    });
  } catch (error: any) {
    const status = Number(error?.status);
    if (status === 404) return res.status(404).json({ error: 'No matching YouTube Music results.' });
    if (status === 429) return res.status(429).json({ error: 'YouTube Music is rate-limiting searches.' });
    if (status === 503 || status >= 500) return res.status(503).json({ error: 'YouTube Music search is temporarily unavailable.' });
    return res.status(502).json({ error: 'YouTube Music metadata search failed.' });
  }
}
