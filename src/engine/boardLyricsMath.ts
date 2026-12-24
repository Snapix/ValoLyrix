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

/** Split a line's duration evenly across its words when only line timing exists. */
export function splitLineIntoEstimatedWords(
  text: string,
  start: number,
  end: number,
  lineId = 'line',
): Board2DLyricWord[] {
  const clean = sanitizeLyricText(text);
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.25, end);
  const span = safeEnd - safeStart;
  const perWord = span / tokens.length;
  return tokens.map((word, idx) => ({
    id: `${lineId}:w:${idx}`,
    text: word,
    start: Number((safeStart + idx * perWord).toFixed(3)),
    end: Number((safeStart + (idx + 1) * perWord).toFixed(3)),
    estimated: true,
    shown: false,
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

/**
 * Group TimedWord[] into Board2DLyricLine[] ready for 3D scene.
 * Every word exists from the start with `shown: false` (hidden in 3D preview until placed/shown).
 */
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
          ? sorted.map((w, idx) => ({
              id: `${lineId}:w:${idx}`,
              text: w.text,
              start: w.start,
              end: w.end,
              estimated: false,
              shown: false,
            }))
          : splitLineIntoEstimatedWords(text, start, end, lineId),
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      hidden: true,
      estimatedTiming: estimated || sorted.length <= 1,
    });
  }
  lines.sort((a, b) => a.start - b.start);
  return lines;
}

/**
 * Build Board2DLyricLine entries from project text clips.
 * Newly loaded words start `shown: false` (and lines `hidden: true`) so nothing
 * appears in the 3D scene until the user places or shows them.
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

    const prev = prevById.get(lineId);
    const prevWords = prev?.words ?? [];

    let words: Board2DLyricWord[];
    let estimatedTiming =
      songTimingType === 'line' || songTimingType === 'estimated' || songTimingType === 'plain';
    if (hasIndividualWordClips && !estimatedTiming) {
      words = sorted
        .map((c, idx) => {
          const prevW = prevWords[idx];
          return {
            id: prevW?.id || `${lineId}:w:${idx}`,
            text: sanitizeLyricText(c.text || c.name || ''),
            start: Number(c.start.toFixed(3)),
            end: Number((c.start + c.duration).toFixed(3)),
            estimated: false,
            shown: prevW ? Boolean(prevW.shown) : false,
            placed3d: prevW?.placed3d,
            x: prevW?.x,
            y: prevW?.y,
            z: prevW?.z,
            rotX: prevW?.rotX,
            rotY: prevW?.rotY,
            rotZ: prevW?.rotZ,
            scale: prevW?.scale,
            facing: prevW?.facing,
            styleOverride: prevW?.styleOverride,
          };
        })
        .filter((w) => w.text.length > 0);
    } else {
      estimatedTiming = true;
      words = splitLineIntoEstimatedWords(fullText, start, end, lineId).map((w, idx) => {
        const prevW = prevWords[idx];
        return prevW
          ? {
              ...w,
              id: prevW.id || w.id,
              shown: Boolean(prevW.shown),
              placed3d: prevW.placed3d,
              x: prevW.x,
              y: prevW.y,
              z: prevW.z,
              rotX: prevW.rotX,
              rotY: prevW.rotY,
              rotZ: prevW.rotZ,
              scale: prevW.scale,
              facing: prevW.facing,
              styleOverride: prevW.styleOverride,
            }
          : w;
      });
    }

    const anyShown = words.some((w) => w.shown);
    lines.push({
      lineId,
      text: fullText,
      words,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      hidden: !anyShown,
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

/** Ensure every word in every line has a stable `id` and boolean `shown` flag without mutating timing. */
export function ensureLineWordIds(lines: Board2DLyricLine[]): Board2DLyricLine[] {
  return lines.map((line) => {
    const rawWords =
      line.words && line.words.length > 0
        ? line.words
        : splitLineIntoEstimatedWords(line.text, line.start, line.end, line.lineId);
    const words = rawWords.map((w, idx) => ({
      ...w,
      id: w.id || `${line.lineId}:w:${idx}`,
      shown: w.shown === true,
    }));
    const anyShown = words.some((w) => w.shown);
    return {
      ...line,
      words,
      hidden: !anyShown,
    };
  });
}

export interface FlattenedBoardWord {
  id: string;
  lineId: string;
  wordIndex: number;
  text: string;
  lineText: string;
  start: number;
  end: number;
  shown: boolean;
  word: Board2DLyricWord;
  line: Board2DLyricLine;
}

/** Flatten all lyric lines into chronological per-word items for the Words lane & placement tools. */
export function flattenBoardWords(lines: Board2DLyricLine[]): FlattenedBoardWord[] {
  const out: FlattenedBoardWord[] = [];
  for (const line of lines) {
    const words =
      line.words && line.words.length > 0
        ? line.words
        : splitLineIntoEstimatedWords(line.text, line.start, line.end, line.lineId);
    words.forEach((word, idx) => {
      const id = word.id || `${line.lineId}:w:${idx}`;
      out.push({
        id,
        lineId: line.lineId,
        wordIndex: idx,
        text: sanitizeLyricText(word.text) || word.text,
        lineText: line.text,
        start: word.start,
        end: word.end,
        shown: word.shown === true,
        word: { ...word, id, shown: word.shown === true },
        line,
      });
    });
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

/** Count shown vs total words across all lyric lines. */
export function countShownWords(lines: Board2DLyricLine[]): { shown: number; total: number } {
  let shown = 0;
  let total = 0;
  for (const line of lines) {
    const words =
      line.words && line.words.length > 0
        ? line.words
        : splitLineIntoEstimatedWords(line.text, line.start, line.end, line.lineId);
    total += words.length;
    for (const w of words) {
      if (w.shown === true) shown += 1;
    }
  }
  return { shown, total };
}

/**
 * Find the hidden word active at `time` (or optionally the next hidden word after `time`
 * so consecutive T presses advance smoothly through upcoming hidden words).
 */
export function getActiveHiddenWordAtTime(
  lines: Board2DLyricLine[],
  time: number,
  fallbackNext = false,
): FlattenedBoardWord | null {
  const flat = flattenBoardWords(lines);
  if (!flat.length) return null;

  // Prefer a hidden word actually spanning the time marker
  const exact = flat.find((item) => !item.shown && time >= item.start - 0.06 && time <= item.end + 0.08);
  if (exact) return exact;

  // If the line spanning `time` has hidden words left, offer the first hidden word in that line
  const inLine = flat.find(
    (item) => !item.shown && time >= item.line.start - 0.08 && time <= item.line.end + 0.12 && item.end >= time - 0.08
  );
  if (inLine) return inLine;

  if (!fallbackNext) return null;
  return flat.find((item) => !item.shown && item.start >= time - 0.15) ?? flat.find((item) => !item.shown) ?? null;
}

/** Virtualize a chronological word list to only items overlapping [visibleStart, visibleEnd]. */
export function filterVisibleWordWindow<T extends { start: number; end: number }>(
  words: T[],
  visibleStart: number,
  visibleEnd: number,
): T[] {
  if (!words.length) return [];
  const loTime = Math.min(visibleStart, visibleEnd);
  const hiTime = Math.max(visibleStart, visibleEnd);
  return words.filter((w) => w.end >= loTime && w.start <= hiTime);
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
