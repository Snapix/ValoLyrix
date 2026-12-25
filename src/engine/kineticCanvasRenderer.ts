import type { Kinetic3DConfig } from '../types/project';
import {
  KINETIC_NEON_COLORS,
  KINETIC_PERSPECTIVE,
  buildKineticFontStack,
  resolveKineticConfig,
  type KineticCameraState,
  type KineticPositionedWord,
} from './kineticLyrics3d';

const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

let dotPatternCanvas: HTMLCanvasElement | null = null;
function getDotPatternCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (dotPatternCanvas) return dotPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.beginPath();
  ctx.arc(1, 1, 1, 0, Math.PI * 2);
  ctx.fill();
  dotPatternCanvas = c;
  return c;
}

/** Zero-blur multi-layer glow rendering avoids CPU Gaussian blur stalls during MP4 encoding. */

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeAccent: string,
  cfg: Kinetic3DConfig,
): void {
  const cx = width * 0.5;
  const cy = height * 0.44;
  const r = Math.max(width, height) * 0.72;

  ctx.fillStyle = cfg.bgColor || '#000000';
  ctx.fillRect(0, 0, width, height);

  if (cfg.bgStyle === 'studio') {
    const baseGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    baseGrad.addColorStop(0, '#14141c');
    baseGrad.addColorStop(0.62, 'rgba(6,6,10,0.78)');
    baseGrad.addColorStop(1, '#000000');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (cfg.bgStyle === 'nebula') {
    const n1 = ctx.createRadialGradient(width * 0.28, height * 0.34, 0, width * 0.28, height * 0.34, r * 0.75);
    n1.addColorStop(0, `${activeAccent}38`);
    n1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = n1;
    ctx.fillRect(0, 0, width, height);

    const n2 = ctx.createRadialGradient(width * 0.74, height * 0.68, 0, width * 0.74, height * 0.68, r * 0.7);
    n2.addColorStop(0, '#38bdf82a');
    n2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = n2;
    ctx.fillRect(0, 0, width, height);
  } else if (cfg.bgStyle === 'vignette') {
    const baseGrad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 0.95);
    baseGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
    baseGrad.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);
  }

  if (cfg.ambientGlow) {
    const glowGrad = ctx.createRadialGradient(cx, height * 0.48, 0, cx, height * 0.48, Math.max(width, height) * 0.52);
    glowGrad.addColorStop(0, `${activeAccent}22`);
    glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, width, height);
  }

  if (cfg.showDotGrid) {
    const dot = getDotPatternCanvas();
    if (dot) {
      const pattern = ctx.createPattern(dot, 'repeat');
      if (pattern) {
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }
}

function getDisplayText(word: KineticPositionedWord): string {
  return word.uppercase ? word.text.toUpperCase() : word.text;
}

function measureTrackedWidth(ctx: CanvasRenderingContext2D, text: string, letterSpacingPx: number): number {
  if (Math.abs(letterSpacingPx) < 0.2) return ctx.measureText(text).width;
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
  }
  return total + letterSpacingPx * Math.max(0, chars.length - 1);
}

function drawTextWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number,
  mode: 'fill' | 'stroke',
  dx = 0,
  dy = 0,
): void {
  if (Math.abs(letterSpacingPx) < 0.2) {
    if (mode === 'stroke') ctx.strokeText(text, dx, dy);
    else ctx.fillText(text, dx, dy);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + letterSpacingPx * Math.max(0, chars.length - 1);
  let x = -totalW / 2 + dx;
  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') ctx.strokeText(chars[i], x, dy);
    else ctx.fillText(chars[i], x, dy);
    x += widths[i] + letterSpacingPx;
  }
  ctx.restore();
}

/** Fast neon halo pass using layered round-capped translucent strokes (zero shadowBlur stalls, smooth 10x+ export). */
function drawFastGlowPass(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number,
  glowColor: string,
  fontSize: number,
  glowIntensity: number,
  dx = 0,
  dy = 0,
): void {
  if (glowIntensity <= 0.02) return;
  const g = Math.min(1.8, glowIntensity);
  ctx.save();
  ctx.strokeStyle = glowColor;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const baseAlpha = ctx.globalAlpha;

  // Outer wide soft halo
  ctx.globalAlpha = baseAlpha * Math.min(0.14, 0.075 * g);
  ctx.lineWidth = Math.max(4, fontSize * 0.19 * g);
  drawTextWithTracking(ctx, text, letterSpacingPx, 'stroke', dx, dy);

  // Mid halo
  ctx.globalAlpha = baseAlpha * Math.min(0.24, 0.13 * g);
  ctx.lineWidth = Math.max(3, fontSize * 0.1 * g);
  drawTextWithTracking(ctx, text, letterSpacingPx, 'stroke', dx, dy);

  // Crisp inner rim
  ctx.globalAlpha = baseAlpha * Math.min(0.36, 0.2 * g);
  ctx.lineWidth = Math.max(2, fontSize * 0.042 * g);
  drawTextWithTracking(ctx, text, letterSpacingPx, 'stroke', dx, dy);
  ctx.restore();
}

function drawDropShadowIfEnabled(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacingPx: number,
  shadowDepth: number,
  fontSize: number,
): void {
  if (shadowDepth <= 0.04) return;
  ctx.save();
  const off = fontSize * 0.045 * shadowDepth;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  drawTextWithTracking(ctx, text, letterSpacingPx, 'fill', off, off * 1.15);
  ctx.restore();
}

function renderStrokeActiveWord(
  ctx: CanvasRenderingContext2D,
  word: KineticPositionedWord,
  text: string,
  fontSize: number,
  elapsedSec: number,
): void {
  const fontStack = buildKineticFontStack(word.font, text);
  ctx.font = `${word.fontWeight} ${fontSize}px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const ls = word.letterSpacing * (fontSize / 90);
  const measuredW = measureTrackedWidth(ctx, text, ls);
  const halfW = Math.max(fontSize * 0.6, measuredW * 0.56);
  const halfH = fontSize * 0.72;

  const strokeP = easeOutQuad(Math.min(1, Math.max(0, elapsedSec / 0.72)));
  ctx.save();
  ctx.strokeStyle = word.color;
  ctx.lineWidth = Math.max(1.2, fontSize * 0.012 * word.strokeWidth);
  ctx.setLineDash([Math.max(200, fontSize * 7), Math.max(200, fontSize * 7)]);
  ctx.lineDashOffset = Math.max(200, fontSize * 7) * (1 - strokeP);
  if (word.glowIntensity > 0.05) {
    ctx.save();
    ctx.globalAlpha *= Math.min(0.26, 0.14 * word.glowIntensity);
    ctx.lineWidth = Math.max(4, fontSize * 0.065 * word.glowIntensity);
    drawTextWithTracking(ctx, text, ls, 'stroke');
    ctx.restore();
  }
  drawTextWithTracking(ctx, text, ls, 'stroke');
  ctx.restore();

  const wipeP = easeInOutQuad(Math.min(1, Math.max(0, (elapsedSec - 0.35) / 0.42)));
  if (wipeP > 0.005) {
    ctx.save();
    ctx.beginPath();
    if (word.wipeFrom === 'right') {
      const w = halfW * 2 * wipeP;
      ctx.rect(halfW - w, -halfH, w, halfH * 2);
    } else if (word.wipeFrom === 'top') {
      const h = halfH * 2 * wipeP;
      ctx.rect(-halfW, -halfH, halfW * 2, h);
    } else if (word.wipeFrom === 'bottom') {
      const h = halfH * 2 * wipeP;
      ctx.rect(-halfW, halfH - h, halfW * 2, h);
    } else {
      const w = halfW * 2 * wipeP;
      ctx.rect(-halfW, -halfH, w, halfH * 2);
    }
    ctx.clip();
    drawDropShadowIfEnabled(ctx, text, ls, word.shadowDepth, fontSize);
    ctx.fillStyle = word.textColor || '#ffffff';
    drawTextWithTracking(ctx, text, ls, 'fill');
    ctx.restore();
  }
}

function renderNeonActiveWord(
  ctx: CanvasRenderingContext2D,
  word: KineticPositionedWord,
  text: string,
  fontSize: number,
  timeSec: number,
  elapsedSec: number,
): void {
  const fontStack = buildKineticFontStack(word.font, text);
  ctx.font = `${word.fontWeight} ${fontSize}px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const ls = word.letterSpacing * (fontSize / 90);
  const w = Math.max(fontSize, measureTrackedWidth(ctx, text, ls) * 1.12);
  const grow = Math.min(1, elapsedSec / 0.55);
  const smoothGrow = grow * grow * (3 - 2 * grow);

  const sweep = Math.sin(timeSec * 1.25) * 0.35;
  const grad = ctx.createLinearGradient(-w * (0.65 - sweep), -fontSize * 0.45, w * (0.65 + sweep), fontSize * 0.45);
  const stops = KINETIC_NEON_COLORS;
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(i / (stops.length - 1), stops[i]);
  }

  ctx.save();
  ctx.globalAlpha *= 0.55 + smoothGrow * 0.45;
  drawFastGlowPass(ctx, text, ls, '#ea6fe0', fontSize, word.glowIntensity * 1.1);
  drawFastGlowPass(ctx, text, ls, '#6fd6f7', fontSize, word.glowIntensity * 0.55);
  ctx.fillStyle = grad;
  drawTextWithTracking(ctx, text, ls, 'fill');
  ctx.restore();

  ctx.save();
  ctx.fillStyle = grad;
  ctx.globalAlpha *= 0.96;
  drawTextWithTracking(ctx, text, ls, 'fill');
  ctx.restore();
}

function renderActiveEffectWord(
  ctx: CanvasRenderingContext2D,
  word: KineticPositionedWord,
  text: string,
  fontSize: number,
  timeSec: number,
): void {
  const accent = word.color;
  const baseText = word.textColor || '#ffffff';
  const gMul = word.glowIntensity;
  const fontStack = buildKineticFontStack(word.font, text);
  const isItalic = word.effect === 'tracking-breathe' || word.effect === 'electric-pulse';
  ctx.font = `${isItalic ? 'italic ' : ''}${word.fontWeight} ${fontSize}px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const ls = word.letterSpacing * (fontSize / 90);
  const textW = Math.max(fontSize, measureTrackedWidth(ctx, text, ls));

  drawDropShadowIfEnabled(ctx, text, ls, word.shadowDepth, fontSize);

  switch (word.effect) {
    case 'shimmer-sweep': {
      const shift = ((timeSec / 1.8) % 1) * 2.4 - 1.2;
      const g = ctx.createLinearGradient(-textW + shift * textW, -fontSize * 0.3, textW + shift * textW, fontSize * 0.3);
      g.addColorStop(0.2, baseText);
      g.addColorStop(0.45, accent);
      g.addColorStop(0.55, baseText);
      g.addColorStop(0.8, accent);
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.6);
      ctx.fillStyle = g;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'chromatic-pop': {
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.7);
      ctx.fillStyle = '#00f0ff';
      drawTextWithTracking(ctx, text, ls, 'fill', -fontSize * 0.045, 0);
      ctx.fillStyle = '#ff2a85';
      drawTextWithTracking(ctx, text, ls, 'fill', fontSize * 0.045, 0);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'glow-pulse': {
      const pulse = 0.88 + 0.12 * Math.sin(timeSec * ((Math.PI * 2) / 1.4));
      ctx.globalAlpha *= pulse;
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 1.25);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'tracking-breathe': {
      const tr = ls + Math.sin(timeSec * ((Math.PI * 2) / 1.6)) * fontSize * 0.032;
      drawFastGlowPass(ctx, text, tr, accent, fontSize, gMul * 0.8);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, tr, 'fill');
      break;
    }
    case 'outline-ghost': {
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.75);
      ctx.strokeStyle = baseText;
      ctx.lineWidth = Math.max(1.2, fontSize * 0.012 * word.strokeWidth);
      drawTextWithTracking(ctx, text, ls, 'stroke');
      break;
    }
    case 'glitch-flash': {
      const step = Math.floor(timeSec * 3.1) % 3;
      const dx = step === 1 ? fontSize * 0.055 : step === 2 ? fontSize * 0.032 : 0;
      const dy = step === 2 ? fontSize * 0.016 : 0;
      if (dx > 0) {
        ctx.fillStyle = '#00f5ff';
        drawTextWithTracking(ctx, text, ls, 'fill', -dx, dy);
        ctx.fillStyle = '#ff00c8';
        drawTextWithTracking(ctx, text, ls, 'fill', dx, -dy);
      }
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.7);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'neon-flicker': {
      const phase = (timeSec % 1.9) / 1.9;
      const dim = (phase > 0.19 && phase < 0.21) || (phase > 0.23 && phase < 0.25) || (phase > 0.54 && phase < 0.56);
      ctx.globalAlpha *= dim ? 0.45 : 1;
      drawFastGlowPass(ctx, text, ls, accent, fontSize, dim ? 0.15 : gMul * 1.1);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'rgb-slice': {
      const s = Math.sin(timeSec * ((Math.PI * 2) / 1.1));
      const dx = fontSize * (0.04 + 0.02 * s);
      const dy = fontSize * 0.012 * s;
      ctx.fillStyle = 'rgba(0,245,255,0.92)';
      drawTextWithTracking(ctx, text, ls, 'fill', -dx, dy);
      ctx.fillStyle = 'rgba(255,0,180,0.92)';
      drawTextWithTracking(ctx, text, ls, 'fill', dx, -dy);
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.65);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'hollow-neon': {
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 1.15);
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1.4, fontSize * 0.013 * word.strokeWidth);
      drawTextWithTracking(ctx, text, ls, 'stroke');
      break;
    }
    case 'aurora-flow': {
      const p = Math.sin(timeSec * 1.2) * 0.4;
      const g = ctx.createLinearGradient(-textW * (0.6 - p), -fontSize * 0.3, textW * (0.6 + p), fontSize * 0.3);
      g.addColorStop(0, baseText);
      g.addColorStop(0.22, '#38bdf8');
      g.addColorStop(0.45, '#a855f7');
      g.addColorStop(0.68, '#ec4899');
      g.addColorStop(0.86, '#34d399');
      g.addColorStop(1, baseText);
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.5);
      ctx.fillStyle = g;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'echo-stack': {
      const step = fontSize * (0.09 + 0.03 * Math.sin(timeSec * ((Math.PI * 2) / 1.5)));
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      drawTextWithTracking(ctx, text, ls, 'fill', 0, step * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      drawTextWithTracking(ctx, text, ls, 'fill', 0, step);
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.6);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'double-vision': {
      const dx = fontSize * (0.065 + 0.02 * Math.sin(timeSec * ((Math.PI * 2) / 1.3)));
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      drawTextWithTracking(ctx, text, ls, 'fill', -dx, 0);
      ctx.fillStyle = accent;
      drawTextWithTracking(ctx, text, ls, 'fill', dx, 0);
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.55);
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'laser-scan': {
      const yOff = ((timeSec / 1.5) % 1) * 2.2 - 1.1;
      const g = ctx.createLinearGradient(0, -fontSize + yOff * fontSize, 0, fontSize + yOff * fontSize);
      g.addColorStop(0, 'rgba(255,255,255,0.3)');
      g.addColorStop(0.45, baseText);
      g.addColorStop(0.52, accent);
      g.addColorStop(1, 'rgba(255,255,255,0.3)');
      drawFastGlowPass(ctx, text, ls, accent, fontSize, gMul * 0.55);
      ctx.fillStyle = g;
      drawTextWithTracking(ctx, text, ls, 'fill');
      break;
    }
    case 'electric-pulse': {
      const flash = Math.floor(timeSec * 2.2) % 4 === 1;
      const tr = ls + (flash ? fontSize * 0.025 : -fontSize * 0.015);
      drawFastGlowPass(ctx, text, tr, flash ? '#00f5ff' : accent, fontSize, gMul * (flash ? 1.25 : 0.8));
      ctx.fillStyle = baseText;
      drawTextWithTracking(ctx, text, tr, 'fill');
      break;
    }
  }
}

/**
 * Deterministic, high-speed Canvas 2D frame renderer for 3D Kinetic Lyrics.
 * Pure pitch-black default, zero photo code, capped glow blur for smooth MP4 export.
 */
export function renderKineticFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  words: KineticPositionedWord[],
  camState: KineticCameraState,
  timeSec: number,
  config?: Partial<Kinetic3DConfig> | null,
): void {
  const cfg = resolveKineticConfig(config);
  const activeWord = words[camState.activeIndex] || words[0];
  const activeAccent = activeWord?.color || cfg.accentColor || '#a855f7';

  drawBackground(ctx, width, height, activeAccent, cfg);
  if (!words.length) return;

  const minDim = Math.min(width, height);
  const scaleFactor = Math.max(0.55, minDim / 780);
  const focal = KINETIC_PERSPECTIVE * scaleFactor;
  const baseFontPx = Math.max(58, Math.min(width * 0.165, Math.max(height * 0.145, 72)));

  const visible: Array<{
    idx: number;
    dz: number;
    relX: number;
    relY: number;
    relRotX: number;
    relRotY: number;
    relRotZ: number;
    opacity: number;
  }> = [];

  for (let idx = 0; idx < words.length; idx++) {
    const w = words[idx];
    if (w.hidden) continue;
    const relZ = w.z - camState.camZ;
    const dz = -relZ;
    if (dz < -220 || dz > 6200) continue;

    const depthAlpha =
      idx === camState.activeIndex
        ? 1
        : dz < 140
          ? Math.max(0, (dz + 220) / 360)
          : Math.max(0.28, 0.88 - (dz - 280) / 5800);
    const opacity = depthAlpha * w.opacity;

    if (opacity <= 0.01) continue;
    visible.push({
      idx,
      dz,
      relX: w.x - camState.camX,
      relY: w.y - camState.camY,
      relRotX: w.rotX + camState.camRotX,
      relRotY: w.rotY + camState.camRotY,
      relRotZ: w.rotZ + camState.camRotZ,
      opacity,
    });
  }

  visible.sort((a, b) => b.dz - a.dz);

  const cx = width / 2;
  const cy = height / 2;

  for (const item of visible) {
    const w = words[item.idx];
    const displayText = getDisplayText(w);
    const denom = Math.max(90, focal + item.dz);
    const persp = focal / denom;
    const sx = cx + item.relX * scaleFactor * persp;
    const sy = cy + item.relY * scaleFactor * persp;
    const drawScale = persp * w.scale;

    if (drawScale > 6.5 || drawScale < 0.03) continue;

    const rotXRad = (item.relRotX * Math.PI) / 180;
    const rotYRad = (item.relRotY * Math.PI) / 180;
    const cosX = Math.max(0.24, Math.cos(rotXRad));
    const cosY = Math.max(0.22, Math.cos(rotYRad));
    const skewY = Math.sin(rotYRad) * 0.09;
    const skewX = Math.sin(rotXRad) * 0.06;

    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.translate(sx, sy);
    ctx.rotate((item.relRotZ * Math.PI) / 180);
    ctx.transform(cosY, skewY, skewX, cosX, 0, 0);
    ctx.scale(drawScale, drawScale);

    const isActive = item.idx === camState.activeIndex;
    const elapsedSec = camState.wordElapsedMs / 1000;

    if (isActive && w.isStroke) {
      renderStrokeActiveWord(ctx, w, displayText, baseFontPx, elapsedSec);
    } else if (isActive && w.isNeon) {
      renderNeonActiveWord(ctx, w, displayText, baseFontPx, timeSec, elapsedSec);
    } else if (isActive) {
      renderActiveEffectWord(ctx, w, displayText, baseFontPx, timeSec);
    } else {
      const fontStack = buildKineticFontStack(w.font, displayText);
      const ls = w.letterSpacing * (baseFontPx / 90);
      ctx.font = `${w.fontWeight} ${baseFontPx}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawDropShadowIfEnabled(ctx, displayText, ls, w.shadowDepth, baseFontPx);
      if (w.glowIntensity > 0.05) {
        drawFastGlowPass(ctx, displayText, ls, w.color, baseFontPx, w.glowIntensity * 0.65);
      }
      ctx.fillStyle = w.isNeon ? w.color : w.textColor || '#ffffff';
      drawTextWithTracking(ctx, displayText, ls, 'fill');
    }

    ctx.restore();
  }
}
