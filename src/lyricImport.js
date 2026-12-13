export const makeWordId = () => globalThis.crypto?.randomUUID?.() ?? `word-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function parseLrc(raw, fallbackDuration = 180) {
  const rows = [];
  const lines = String(raw || '').replace(/\uFEFF/g, '').split(/\r?\n/);
  let lineIndex = 0;
  for (const line of lines) {
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2}(?:[.,]\d{1,3})?)\]/g)];
    const text = line.replace(/\[[^\]]+\]/g, '').trim();
    if (!text || /^\[(ar|ti|al|by|re|ve|length|offset):/i.test(line)) continue;
    const words = text.split(/\s+/).filter(Boolean);
    if (stamps.length) {
      for (const stamp of stamps) rows.push({ start: Number(stamp[1]) * 60 + Number(stamp[2].replace(',', '.')), text, words, lineId: `lrc-${lineIndex}` });
    } else {
      rows.push({ start: null, text, words, lineId: `lrc-${lineIndex}` });
    }
    lineIndex++;
  }
  rows.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  const timed = rows.filter((r) => Number.isFinite(r.start));
  if (!timed.length) {
    const plain = rows.filter((r) => r.words?.length);
    const totalWords = plain.reduce((n, r) => n + r.words.length, 0);
    if (!totalWords) return [];
    const step = fallbackDuration / totalWords;
    let cursor = 0;
    return plain.flatMap((row) => row.words.map((text) => {
      const start = cursor; cursor += step;
      return { text, start, end: cursor, lineId: row.lineId };
    }));
  }
  return timed.flatMap((row, index) => {
    const next = timed[index + 1]?.start;
    const lineEnd = Number.isFinite(next) && next > row.start ? next : row.start + Math.max(1.8, row.words.length * 0.42);
    const span = Math.max(0.1, lineEnd - row.start);
    return row.words.map((text, wordIndex) => ({
      text,
      start: row.start + span * wordIndex / row.words.length,
      end: row.start + span * (wordIndex + 1) / row.words.length,
      lineId: row.lineId,
    }));
  });
}

export function parseTimedLines(lines = []) {
  const rows = Array.isArray(lines) ? lines : lines?.lyrics || lines?.lines || lines?.content || [];
  const valid = rows.map((line, index) => {
    const startMs = Number(line.startTimeMs ?? line.start_time_ms ?? line.timestamp ?? line.start ?? line.time ?? 0);
    const endMs = Number(line.endTimeMs ?? line.end_time_ms ?? line.endtime ?? line.end ?? (startMs + Number(line.durationMs ?? line.duration ?? 2500)));
    const start = startMs > 100000 ? startMs / 1000 : startMs > 1000 ? startMs / 1000 : startMs;
    const end = endMs > 100000 ? endMs / 1000 : endMs > 1000 ? endMs / 1000 : endMs;
    return { text: String(line.text ?? line.lyric ?? ''), start, end: Math.max(start + 0.05, end), lineId: String(line.id ?? `timed-${index}`) };
  }).filter((line) => line.text.trim() && Number.isFinite(line.start) && Number.isFinite(line.end));
  return valid.flatMap((line) => {
    const words = line.text.trim().split(/\s+/).filter(Boolean);
    const span = Math.max(0.05, line.end - line.start);
    return words.map((text, index) => ({ text, start: line.start + span * index / words.length, end: line.start + span * (index + 1) / words.length, lineId: line.lineId }));
  });
}

export function extractEmbeddedLyrics(metadata) {
  const candidates = [
    metadata?.common?.lyrics,
    metadata?.native?.ID3v2?.USLT,
    metadata?.native?.ID3v2?.SYLT,
    metadata?.native?.vorbis?.LYRICS,
    metadata?.native?.vorbis?.UNSYNCEDLYRICS,
    metadata?.native?.['iTunes']?.lyrics,
  ].flat(Infinity).filter(Boolean);
  for (const item of candidates) {
    const value = typeof item === 'string' ? item : item.text ?? item.lyrics ?? item.value ?? item.data;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function extractEmbeddedTimedLyrics(metadata) {
  const frames = [metadata?.native?.ID3v2?.SYLT, metadata?.common?.lyrics].flat(Infinity).filter(Boolean);
  for (const frame of frames) {
    const entries = Array.isArray(frame) ? frame : frame.text ?? frame.lyrics ?? frame.content ?? [];
    if (!Array.isArray(entries) || !entries.length) continue;
    const timed = entries.map((entry, index) => {
      if (typeof entry === 'string') return null;
      const text = String(entry.text ?? entry.value ?? '').trim();
      const startMs = Number(entry.timestamp ?? entry.timeStamp ?? entry.start ?? entry.time ?? NaN);
      const nextMs = Number(entries[index + 1]?.timestamp ?? entries[index + 1]?.timeStamp ?? NaN);
      const endMs = Number(entry.end ?? entry.endTime ?? (Number.isFinite(nextMs) ? nextMs : startMs + 350));
      if (!text || !Number.isFinite(startMs)) return null;
      const words = text.split(/\s+/).filter(Boolean);
      return words.map((word, wordIndex) => ({
        text: word,
        start: (startMs + (endMs - startMs) * wordIndex / words.length) / 1000,
        end: (startMs + (endMs - startMs) * (wordIndex + 1) / words.length) / 1000,
        lineId: 'embedded-' + index,
      }));
    }).filter(Boolean).flat();
    if (timed.length) return timed;
  }
  return [];
}
