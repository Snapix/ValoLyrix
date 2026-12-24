import type {
  Board2DLyricLine,
  Board2DLyricStyle,
  Board2DLyricWord,
  Board3DSettings,
  Clip,
} from '../types/project';
import { DEFAULT_BOARD2D_LYRIC_STYLE } from '../types/project';
import { sanitizeLyricText } from './lyricText';

/** Font fallback stack covering Latin and Devanagari scripts cleanly (no box glyphs). */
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
 * Build Board2DLyricLine entries from project text clips (single source of truth).
 * All newly loaded lines start `hidden: true` so the user reveals them with
 * "Show lyric here", "Show all", or by toggling an individual line.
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
    let estimatedTiming = songTimingType === 'line' || songTimingType === 'estimated' || songTimingType === 'plain';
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
      hidden: prev ? prev.hidden : true, // hidden by default until user reveals!
      estimatedTiming,
      custom: false,
      styleOverride: prev?.styleOverride,
    });
  }

  // Keep user-typed custom lyric lines intact
  for (const line of existing) {
    if (line.custom) lines.push(line);
  }

  lines.sort((a, b) => a.start - b.start);
  return lines;
}

/** Return the active (non-hidden) lyric line containing `time`. */
export function getActiveBoard2DLyricLine(lines: Board2DLyricLine[], time: number): Board2DLyricLine | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.hidden) continue;
    if (time >= line.start && time <= line.end) return line;
  }
  return null;
}

function resolveStyle(base: Board2DLyricStyle | undefined, line: Board2DLyricLine): Board2DLyricStyle {
  return {
    ...DEFAULT_BOARD2D_LYRIC_STYLE,
    ...(base || {}),
    ...(line.styleOverride || {}),
  };
}

interface WrappedWordRow {
  words: Board2DLyricWord[];
  width: number;
}

function wrapWordRows(
  ctx: CanvasRenderingContext2D,
  words: Board2DLyricWord[],
  maxWidth: number,
  spaceWidth: number,
): WrappedWordRow[] {
  const rows: WrappedWordRow[] = [];
  let current: Board2DLyricWord[] = [];
  let currentW = 0;
  for (const word of words) {
    const ww = ctx.measureText(word.text).width;
    const addW = current.length === 0 ? ww : spaceWidth + ww;
    if (current.length > 0 && currentW + addW > maxWidth) {
      rows.push({ words: current, width: currentW });
      current = [word];
      currentW = ww;
    } else {
      current.push(word);
      currentW += addW;
    }
  }
  if (current.length > 0) rows.push({ words: current, width: currentW });
  return rows;
}

/** Safe area margins matching Instagram/Reels UI (fraction of width/height). */
export const SAFE_AREA_MARGINS = {
  top: 0.14,
  bottom: 0.22,
  left: 0.08,
  right: 0.08,
};

/**
 * Shared 2D screen-layer lyric renderer used by BOTH the live Board preview
 * overlay canvas AND the frame-by-frame video exporter.
 * Lyrics are strictly screen-space — they never move with the 3D camera.
 */
export function drawBoard2DLyrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  board3d: Pick<Board3DSettings, 'lyricLines' | 'lyricStyle' | 'showSafeGuides'>,
  time: number,
  options?: { drawSafeGuides?: boolean },
) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Optional Instagram/Reels safe area guide overlay (preview only, never exported)
  if (options?.drawSafeGuides) {
    const sx = width * SAFE_AREA_MARGINS.left;
    const sy = height * SAFE_AREA_MARGINS.top;
    const sw = width * (1 - SAFE_AREA_MARGINS.left - SAFE_AREA_MARGINS.right);
    const sh = height * (1 - SAFE_AREA_MARGINS.top - SAFE_AREA_MARGINS.bottom);
    ctx.strokeStyle = 'rgba(208, 188, 255, 0.72)';
    ctx.lineWidth = Math.max(1.5, Math.min(width, height) * 0.003);
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(208, 188, 255, 0.9)';
    ctx.font = `600 ${Math.max(11, Math.round(height * 0.018))}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('Safe area', sx + 6, sy - 4);
  }

  const line = getActiveBoard2DLyricLine(board3d.lyricLines || [], time);
  if (!line) {
    ctx.restore();
    return;
  }

  const style = resolveStyle(board3d.lyricStyle, line);
  const words = line.words?.length ? line.words : splitLineIntoEstimatedWords(line.text, line.start, line.end);
  if (!words.length) {
    ctx.restore();
    return;
  }

  // Scale font cleanly to match preview and 1080p export identically
  const minDim = Math.min(width, height);
  const fontSize = Math.max(16, Math.round((style.fontSize / 1080) * minDim * 1.35));
  const lineHeight = fontSize * 1.28;
  const maxWidth = width * (1 - SAFE_AREA_MARGINS.left - SAFE_AREA_MARGINS.right);

  ctx.font = `800 ${fontSize}px ${buildLyricFontStack(style.font)}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const spaceWidth = ctx.measureText(' ').width;
  const rows = wrapWordRows(ctx, words, maxWidth, spaceWidth);
  const totalHeight = rows.length * lineHeight;

  let blockTopY: number;
  if (style.position === 'top') {
    blockTopY = height * SAFE_AREA_MARGINS.top + lineHeight * 0.6;
  } else if (style.position === 'center') {
    blockTopY = height * 0.5 - totalHeight / 2;
  } else {
    blockTopY = height * (1 - SAFE_AREA_MARGINS.bottom) - totalHeight;
  }

  const safeLeft = width * SAFE_AREA_MARGINS.left;
  const safeRight = width * (1 - SAFE_AREA_MARGINS.right);

  rows.forEach((row, rowIdx) => {
    const baseY = blockTopY + rowIdx * lineHeight + lineHeight * 0.5;
    let cursorX: number;
    if (style.align === 'left') {
      cursorX = safeLeft;
    } else if (style.align === 'right') {
      cursorX = safeRight - row.width;
    } else {
      cursorX = (width - row.width) / 2;
    }

    for (const word of row.words) {
      const cleanWord = sanitizeLyricText(word.text);
      const wordW = ctx.measureText(cleanWord).width;
      const started = time >= word.start;
      const elapsed = Math.max(0, time - word.start);
      const activeWord = time >= word.start && time <= word.end + 0.08;
      const wordDur = Math.max(0.08, word.end - word.start);

      let alpha = 1;
      let offsetY = 0;
      let scale = 1;
      let fill = style.color || '#FFFFFF';
      let drawText = cleanWord;

      switch (style.revealStyle) {
        case 'pop': {
          if (!started) {
            alpha = 0;
          } else {
            const p = Math.min(1, elapsed / 0.18);
            alpha = Math.min(1, p * 2.2);
            scale = p < 0.65 ? 0.6 + (p / 0.65) * 0.56 : 1.16 - ((p - 0.65) / 0.35) * 0.16;
          }
          break;
        }
        case 'fade': {
          alpha = !started ? 0 : Math.min(1, elapsed / 0.24);
          break;
        }
        case 'slide-up': {
          if (!started) {
            alpha = 0;
          } else {
            const p = Math.min(1, elapsed / 0.24);
            const eased = 1 - Math.pow(1 - p, 3);
            alpha = eased;
            offsetY = (1 - eased) * fontSize * 0.55;
          }
          break;
        }
        case 'typewriter': {
          if (!started) {
            alpha = 0;
          } else {
            const p = Math.min(1, elapsed / Math.max(0.08, wordDur * 0.85));
            const chars = Math.max(1, Math.ceil(cleanWord.length * p));
            drawText = cleanWord.slice(0, chars);
          }
          break;
        }
        case 'highlight':
        default: {
          if (!started) {
            alpha = 0.38;
          } else if (activeWord) {
            alpha = 1;
            fill = '#FACC15';
            scale = 1.06;
          } else {
            alpha = 1;
          }
          break;
        }
      }

      if (alpha > 0.01 && drawText.length > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        const cx = cursorX + wordW / 2;
        const cy = baseY + offsetY;
        ctx.translate(cx, cy);
        if (Math.abs(scale - 1) > 0.002) ctx.scale(scale, scale);

        if (style.shadow) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
          ctx.shadowBlur = Math.max(6, fontSize * 0.28);
          ctx.shadowOffsetY = Math.max(2, fontSize * 0.06);
        } else {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }

        if (style.outline) {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
          ctx.lineWidth = Math.max(2, fontSize * 0.14);
          ctx.strokeText(drawText, -wordW / 2, 0);
        }

        ctx.fillStyle = fill;
        ctx.fillText(drawText, -wordW / 2, 0);
        ctx.restore();
      }

      cursorX += wordW + spaceWidth;
    }
  });

  ctx.restore();
}
