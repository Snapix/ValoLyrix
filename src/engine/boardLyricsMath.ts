import type {
  AudioTrim,
  Board2DLyricLine,
  Board2DLyricWord,
  Clip,
  TimedWord,
} from '../types/project';
import { sanitizeLyricText } from './lyricText';

/** Return true if text contains any Devanagari Unicode characters. */
export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/** Font fallback stack covering Latin and Devanagari scripts cleanly. */
export function buildLyricFontStack(font: string): string {
  const safe = (font || 'Plus Jakarta Sans').replace(/["']/g, '');
  return `"${safe}", "Noto Sans", "Noto Sans Devanagari", "Plus Jakarta Sans", Inter, system-ui, sans-serif`;
}

/**
 * Split a line's duration evenly across its words when only line timing exists.
 * Marks every generated word as `estimated: true`.
 */
export function splitLineIntoEstimatedWords(text: string, start: number, end: number): Board2DLyricWord[] {
  const clean = sanitizeLyricText(text);
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.25, end);
  const span = safeEnd - safeStart;
  const perWord = span / tokens.length;
  return tokens.map((word, idx) => ({
    text: word,
    start: Number((safeStart + idx * perWord).toFixed(3)),
    end: Number((safeStart + (idx + 1) * perWord).toFixed(3)),
    estimated: true,
  }));
}

/**
 * Shift untrimmed TimedWord[] into trimmed video time where video t=0 equals trim.start.
 * Words completely outside [trim.start, trim.end] are dropped.
 */
export function shiftTimedWordsByTrim(words: TimedWord[], trim: AudioTrim): TimedWord[] {
  const start = Math.max(0, trim.start);
  const end = Math.max(start + 0.5, trim.end);
  const out: TimedWord[] = [];
  for (const w of words) {
    if (w.end <= start + 0.01 || w.start >= end - 0.01) continue;
    const ns = Math.max(0, Number((w.start - start).toFixed(3)));
    const ne = Math.max(ns + 0.05, Number((Math.min(end, w.end) - start).toFixed(3)));
    out.push({ ...w, start: ns, end: ne });
  }
  return out;
}

/** Group TimedWord[] into Board2DLyricLine[] ready for 3D rendering or trimmer preview. */
export function buildLyricLinesFromTimedWords(
  words: TimedWord[],
  timingType?: 'word' | 'line' | 'estimated' | 'plain',
): Board2DLyricLine[] {
  const grouped = new Map<string, TimedWord[]>();
  for (const w of words) {
    const clean = sanitizeLyricText(w.text);
    if (!clean) continue;
    const list = grouped.get(w.lineId) ?? [];
    list.push({ ...w, text: clean });
    grouped.set(w.lineId, list);
  }
  const estimated = timingType === 'line' || timingType === 'estimated' || timingType === 'plain';
  const lines: Board2DLyricLine[] = [];
  for (const [lineId, group] of grouped.entries()) {
    const sorted = [...group].sort((a, b) => a.start - b.start);
    const start = sorted[0].start;
    const end = Math.max(...sorted.map((w) => w.end));
    const text = sanitizeLyricText(sorted.map((w) => w.text).join(' '));
    if (!text) continue;
    lines.push({
      lineId,
      text,
      words:
        sorted.length > 1 && !estimated
          ? sorted.map((w) => ({ text: w.text, start: w.start, end: w.end, estimated: false }))
          : splitLineIntoEstimatedWords(text, start, end),
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      hidden: false,
      estimatedTiming: estimated || sorted.length <= 1,
    });
  }
  lines.sort((a, b) => a.start - b.start);
  return lines;
}

/**
 * Build Board2DLyricLine entries from project text clips.
 * Newly loaded lines start `hidden: true` so the user reveals them with
 * "Show lyric here", "Show all", or toggling a line.
 */
export function buildLyricLinesFromTracks(
  clips: Clip[],
  existing: Board2DLyricLine[] = [],
  songTimingType?: 'word' | 'line' | 'estimated' | 'plain',
): Board2DLyricLine[] {
  const prevById = new Map(existing.map((l) => [l.lineId, l]));
  const grouped = new Map<string, Clip[]>();
  for (const clip of clips) {
    if (clip.type !== 'text') continue;
    const raw = sanitizeLyricText(clip.text || clip.name || '');
    if (!raw) continue;
    const id = clip.lineId || clip.id;
    const list = grouped.get(id) ?? [];
    list.push(clip);
    grouped.set(id, list);
  }

  const lines: Board2DLyricLine[] = [];
  for (const [lineId, group] of grouped.entries()) {
    const sorted = [...group].sort((a, b) => a.start - b.start);
    const start = sorted[0].start;
    const end = Math.max(...sorted.map((c) => c.start + c.duration));
    const hasIndividualWordClips = sorted.length > 1;
    const fullText = sanitizeLyricText(sorted.map((c) => c.text || c.name || '').join(' '));
    if (!fullText) continue;

    let words: Board2DLyricWord[];
    let estimatedTiming =
      songTimingType === 'line' || songTimingType === 'estimated' || songTimingType === 'plain';
    if (hasIndividualWordClips && !estimatedTiming) {
      words = sorted
        .map((c) => ({
          text: sanitizeLyricText(c.text || c.name || ''),
          start: Number(c.start.toFixed(3)),
          end: Number((c.start + c.duration).toFixed(3)),
          estimated: false,
        }))
        .filter((w) => w.text.length > 0);
    } else {
      estimatedTiming = true;
      words = splitLineIntoEstimatedWords(fullText, start, end);
    }

    const prev = prevById.get(lineId);
    lines.push({
      lineId,
      text: fullText,
      words,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      hidden: prev ? prev.hidden : true,
      estimatedTiming,
      custom: false,
      styleOverride: prev?.styleOverride,
      placed3d: prev?.placed3d,
      x: prev?.x,
      y: prev?.y,
      z: prev?.z,
      rotX: prev?.rotX,
      rotY: prev?.rotY,
      rotZ: prev?.rotZ,
      scale: prev?.scale,
    });
  }

  for (const line of existing) {
    if (line.custom) lines.push(line);
  }

  lines.sort((a, b) => a.start - b.start);
  return lines;
}

/** Return the active (non-hidden) lyric line containing `time`. */
export function getActiveBoard2DLyricLine(
  lines: Board2DLyricLine[],
  time: number,
  includeHidden = false,
): Board2DLyricLine | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!includeHidden && line.hidden) continue;
    if (time >= line.start && time <= line.end) return line;
  }
  return null;
}

/** Return the lyric line at `time`, or the next upcoming line if between lines. */
export function getLyricLineAtOrNext(lines: Board2DLyricLine[], time: number): Board2DLyricLine | null {
  const active = getActiveBoard2DLyricLine(lines, time, true);
  if (active) return active;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].start >= time) return lines[i];
  }
  return lines[lines.length - 1] ?? null;
}
