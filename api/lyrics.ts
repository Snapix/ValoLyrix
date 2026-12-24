import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  ALLOWED_LYRICS_HOSTS,
  HEDGE_DELAY_MS,
  LYRICS_PROVIDERS,
  MAX_RESPONSE_BYTES,
  PROVIDER_TIMEOUT_MS,
  wordTimedMatchesReference,
  type LyricsProviderConfig,
  type LyricsQuery,
  type NormalizedLyricLine,
  type NormalizedLyricsResult,
} from './lyricsProviders.ts';

function sendJson(res: VercelResponse, status: number, body: Record<string, unknown>) {
  return res.status(status).json(body);
}

function clampQueryStr(val: unknown, maxLen = 140): string {
  return String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function assertAllowedHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_LYRICS_HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchJsonSafe(url: string, timeoutMs: number): Promise<{ status: number; data: unknown | null; error?: string }> {
  const safeUrl = assertAllowedHttpsUrl(url);
  if (!safeUrl) return { status: 400, data: null, error: 'blocked host' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(safeUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain',
        'User-Agent': 'ValoLyrix/1.0',
      },
    });
    if (resp.status === 401 || resp.status === 404) {
      return { status: resp.status, data: null, error: 'no lyrics found' };
    }
    if (!resp.ok) {
      return { status: resp.status, data: null, error: `HTTP ${resp.status}` };
    }
    const len = Number(resp.headers.get('content-length') || 0);
    if (len > MAX_RESPONSE_BYTES) {
      return { status: 413, data: null, error: 'response too large' };
    }
    const text = await resp.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      return { status: 413, data: null, error: 'response too large' };
    }
    try {
      return { status: 200, data: JSON.parse(text) };
    } catch {
      // Some providers return raw LRC text directly
      return { status: 200, data: { syncedLyrics: text } };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { status: 504, data: null, error: 'timeout' };
    }
    return { status: 502, data: null, error: 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

interface ProviderAttempt {
  providerId: string;
  providerName: string;
  lines: NormalizedLyricLine[];
  wordTimed: boolean;
}

const serverCache = new Map<string, { at: number; body: Record<string, unknown> }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

async function queryProvider(
  provider: LyricsProviderConfig,
  query: LyricsQuery,
): Promise<{ result: ProviderAttempt | null; status: number; error?: string }> {
  const urls = provider.buildUrls(query);
  const fallbackDur = query.duration || 180;
  let lastStatus = 404;
  let lastErr = 'no lyrics found';

  for (const url of urls) {
    const res = await fetchJsonSafe(url, PROVIDER_TIMEOUT_MS);
    lastStatus = res.status;
    if (res.error) lastErr = res.error;
    if (res.status === 200 && res.data) {
      const parsed = provider.parse(res.data, fallbackDur);
      if (parsed && parsed.lines.length > 0) {
        return {
          result: {
            providerId: provider.id,
            providerName: provider.name,
            lines: parsed.lines,
            wordTimed: parsed.wordTimed,
          },
          status: 200,
        };
      }
    }
  }
  return { result: null, status: lastStatus, error: lastErr };
}

function buildResponseBody(
  best: ProviderAttempt,
  matchScore: number,
  tried: string[],
): NormalizedLyricsResult & { tried: string[] } {
  const words = best.lines.flatMap((l) => l.words);
  return {
    lines: best.lines,
    words,
    source: best.providerName,
    wordTimed: best.wordTimed,
    matchScore,
    tried,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  const title = clampQueryStr(req.query.title || req.query.track_name);
  const artist = clampQueryStr(req.query.artist || req.query.artist_name);
  const album = clampQueryStr(req.query.album || req.query.album_name);
  const skipSources = new Set(
    clampQueryStr(req.query.skip, 300)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const durationRaw = Number(req.query.duration);
  const duration = Number.isFinite(durationRaw) && durationRaw > 0 && durationRaw < 7200 ? durationRaw : 0;

  if (!title) {
    return sendJson(res, 400, {
      error: 'A song title is required.',
      code: 'TITLE_REQUIRED',
      reason: 'no lyrics found',
    });
  }

  const cacheKey = `${title.toLowerCase()}|${artist.toLowerCase()}|${Math.round(duration)}|${[...skipSources].sort().join(',')}`;
  const cached = serverCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return sendJson(res, 200, { ...cached.body, cached: true });
  }

  const query: LyricsQuery = { title, artist, album: album || undefined, duration: duration || undefined };
  const providers = LYRICS_PROVIDERS.filter((p) => !skipSources.has(p.id) && !skipSources.has(p.name.toLowerCase()));
  if (!providers.length) {
    return sendJson(res, 404, { error: 'No more lyrics sources to try.', reason: 'no lyrics found' });
  }

  const tried: string[] = [];
  let lineBest: ProviderAttempt | null = null;
  let wordBest: ProviderAttempt | null = null;
  let sawNetworkError = false;
  let sawApiError = false;

  // Hedged waterfall: start next provider after 1.2s if current hasn't resolved word-timed yet.
  await new Promise<void>((resolve) => {
    let idx = 0;
    let inFlight = 0;
    let settled = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      resolve();
    };

    const launchNext = () => {
      if (settled) return;
      if (idx >= providers.length) {
        if (inFlight === 0) finish();
        return;
      }
      const p = providers[idx++];
      tried.push(p.name);
      inFlight++;

      hedgeTimer = setTimeout(() => {
        if (!settled && !wordBest) launchNext();
      }, HEDGE_DELAY_MS);

      queryProvider(p, query)
        .then(({ result, status }) => {
          inFlight--;
          if (settled) return;
          if (status === 502 || status === 504) sawNetworkError = true;
          else if (status >= 500 || status === 429) sawApiError = true;

          if (result) {
            if (result.wordTimed) {
              if (!lineBest || wordTimedMatchesReference(result.lines, lineBest.lines).ok) {
                wordBest = result;
                finish();
                return;
              }
            } else if (!lineBest) {
              lineBest = result;
            }
          }

          if (idx < providers.length) {
            launchNext();
          } else if (inFlight === 0) {
            finish();
          }
        })
        .catch(() => {
          inFlight--;
          sawNetworkError = true;
          if (inFlight === 0 && idx >= providers.length) finish();
        });
    };

    launchNext();
  });

  const bestWord = wordBest as ProviderAttempt | null;
  const bestLine = lineBest as ProviderAttempt | null;

  if (bestWord) {
    const score = bestLine ? wordTimedMatchesReference(bestWord.lines, bestLine.lines).score : 0.95;
    const body = buildResponseBody(bestWord, score, tried) as unknown as Record<string, unknown>;
    serverCache.set(cacheKey, { at: Date.now(), body });
    return sendJson(res, 200, body);
  }

  if (bestLine) {
    const body = buildResponseBody(bestLine, 0.72, tried) as unknown as Record<string, unknown>;
    serverCache.set(cacheKey, { at: Date.now(), body });
    return sendJson(res, 200, body);
  }

  const reason = sawApiError ? 'API error' : sawNetworkError ? 'network error' : 'no lyrics found';
  return sendJson(res, 404, {
    error:
      reason === 'network error'
        ? 'Could not reach lyrics providers.'
        : reason === 'API error'
          ? 'Lyrics providers returned an error.'
          : 'No lyrics found for this song.',
    reason,
    tried,
  });
}
