import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Kinetic3DConfig, KineticWordOverride } from '../../types/project';
import {
  DEFAULT_KINETIC_CONFIG,
  KINETIC_NEON_COLORS,
  KINETIC_PERSPECTIVE,
  buildKineticFontStack,
  buildKineticWordLayout,
  createInitialKineticCamera,
  findKineticActiveIndex,
  resolveKineticConfig,
  stepKineticCameraState,
  type KineticLyricWord,
  type KineticPositionedWord,
} from '../../engine/kineticLyrics3d';
import { ensureKineticFontsLoaded } from '../../constants/fonts';

export interface KineticLyrics3DProps {
  words: KineticLyricWord[];
  currentTime: number;
  isPlaying?: boolean;
  accentColor?: string;
  config?: Partial<Kinetic3DConfig> | null;
  overrides?: Record<string, KineticWordOverride> | null;
  selectedWordKey?: string | null;
  onSelectWord?: (wordKey: string) => void;
  className?: string;
}

// ============================================================================
// Zero-Dependency StrokeText (rAF)
// ============================================================================
const stGetWipeFrames = (box: { x: number; y: number; width: number; height: number }, wipeFrom: string) => {
  const end = { x: box.x, y: box.y, width: box.width, height: box.height };
  if (wipeFrom === 'right') return { start: { ...end, x: box.x + box.width, width: 0 }, end };
  if (wipeFrom === 'top') return { start: { ...end, height: 0 }, end };
  if (wipeFrom === 'bottom') return { start: { ...end, y: box.y + box.height, height: 0 }, end };
  return { start: { ...end, width: 0 }, end };
};

const stEaseOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const stEaseInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const StrokeText: React.FC<{
  text: string;
  strokeColor: string;
  textColor: string;
  fontStack: string;
  fontWeight: number;
  letterSpacing: number;
  strokeWidth: number;
  wipeFrom: string;
  fontSize?: number;
}> = ({
  text,
  strokeColor,
  textColor,
  fontStack,
  fontWeight,
  letterSpacing,
  strokeWidth,
  wipeFrom,
  fontSize = 152,
}) => {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const strokeTextRef = useRef<SVGTextElement | null>(null);
  const wipeRectRef = useRef<SVGRectElement | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const wipeId = `st-wipe-${baseId}`;
  const characters = useMemo(() => Array.from(text), [text]);
  const dash = Math.max(fontSize * 7, 200);

  const fontStyle = useMemo(
    () => ({
      fontFamily: fontStack,
      fontSize: `${fontSize}px`,
      fontWeight,
      letterSpacing: `${letterSpacing}px`,
    }),
    [fontSize, fontStack, fontWeight, letterSpacing],
  );

  useLayoutEffect(() => {
    const measure = () => {
      if (!strokeTextRef.current) return;
      try {
        const bbox = strokeTextRef.current.getBBox();
        if (!bbox?.width) return;
        const pad = Math.max(strokeWidth + 4, fontSize * 0.12);
        setBox({ x: bbox.x - pad, y: bbox.y - pad, width: bbox.width + pad * 2, height: bbox.height + pad * 2 });
      } catch {
        // Ignore SVG measurement race before mount
      }
    };
    measure();
    document.fonts?.ready?.then(measure).catch(() => {});
  }, [characters, fontSize, strokeWidth, fontStack, fontWeight, letterSpacing]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !box) return undefined;
    const strokes = Array.from(root.querySelectorAll<SVGTSpanElement>('[data-stroke-char]'));
    const wipe = wipeRectRef.current;
    const frames = stGetWipeFrames(box, wipeFrom);
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      let done = true;
      strokes.forEach((el, idx) => {
        const p = Math.min(1, Math.max(0, (elapsed - idx * 0.04) / 0.72));
        if (p < 1) done = false;
        el.style.strokeDasharray = `${dash}`;
        el.style.strokeDashoffset = `${dash * (1 - stEaseOutQuad(p))}`;
      });
      if (wipe) {
        const fp = Math.min(1, Math.max(0, (elapsed - 0.45) / 0.38));
        if (fp < 1) done = false;
        const e = stEaseInOutQuad(fp);
        wipe.setAttribute('x', String(frames.start.x + (frames.end.x - frames.start.x) * e));
        wipe.setAttribute('y', String(frames.start.y + (frames.end.y - frames.start.y) * e));
        wipe.setAttribute('width', String(frames.start.width + (frames.end.width - frames.start.width) * e));
        wipe.setAttribute('height', String(frames.start.height + (frames.end.height - frames.start.height) * e));
      }
      if (!done) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [box, dash, wipeFrom]);

  const viewBox = box ? `${box.x} ${box.y} ${box.width} ${box.height}` : `0 ${-fontSize} 600 ${fontSize * 1.3}`;
  const wipeStart = box ? stGetWipeFrames(box, wipeFrom).start : null;

  return (
    <span ref={rootRef} className="block w-full leading-none">
      <svg className="mx-auto block h-auto w-full overflow-visible" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
        <defs>
          {wipeStart && (
            <clipPath id={wipeId} clipPathUnits="userSpaceOnUse">
              <rect ref={wipeRectRef} x={wipeStart.x} y={wipeStart.y} width={wipeStart.width} height={wipeStart.height} />
            </clipPath>
          )}
        </defs>
        <text
          ref={strokeTextRef}
          x="0"
          y="0"
          fill="none"
          stroke={strokeColor}
          strokeWidth={Math.max(0.8, strokeWidth)}
          strokeLinejoin="round"
          strokeLinecap="round"
          style={fontStyle}
        >
          {characters.map((c, i) => (
            <tspan data-stroke-char key={`s-${i}`}>
              {c}
            </tspan>
          ))}
        </text>
        <text x="0" y="0" fill={textColor} style={fontStyle} clipPath={wipeStart ? `url(#${wipeId})` : undefined}>
          {characters.map((c, i) => (
            <tspan key={`f-${i}`}>{c}</tspan>
          ))}
        </text>
      </svg>
    </span>
  );
};

// ============================================================================
// WebGL2 NeonLogo Component (Heat-Map Glow)
// ============================================================================
const NL_FLOOR = 34;
const NL_MAX_RENDER_DIM = 1800;
const NL_GROW_SECONDS = 0.65;
const NL_FLARE_LEAD = 1;
const NL_FLARE_HOLD = 0.95;
const NL_FLARE_SECONDS = 2.2;

const NL_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const NL_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform sampler2D uPalette;
uniform vec2 uRes;
uniform vec3 uBase;
uniform float uGain;
uniform float uGrow;
uniform vec3 uHand;
uniform vec3 uRadii;
uniform float uCool;
uniform float uSwell;
uniform float uLit;
uniform vec4 uFlare;
uniform float uFlareWidth;
uniform float uOpacity;
out vec4 outColor;

void main() {
  vec2 frag = gl_FragCoord.xy;
  float f = min(texture(uField, frag / uRes).r * uGain, 1.0) * uGrow;
  vec2 dv = frag - uHand.xy;
  float d2 = dot(dv, dv);
  float on = uHand.z;
  float m = uLit;
  if (on > 0.002) {
    f = min(f * (1.0 + uSwell * on * exp(-d2 / (uRadii.z * uRadii.z))), 1.0);
    float r = sqrt(d2) / uRadii.x;
    float k = r < 0.45 ? mix(1.0, 0.6, r / 0.45) : mix(0.6, 0.0, clamp((r - 0.45) / 0.55, 0.0, 1.0));
    f *= 1.0 - uCool * on * k;
    float t = clamp(1.0 - d2 / (uRadii.y * uRadii.y), 0.0, 1.0);
    m = max(m, on * t * t * (3.0 - 2.0 * t));
  }
  if (uFlare.z > 0.0) {
    float fd = length(frag - uFlare.xy);
    float lead = clamp((uFlare.z - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    float trail = clamp((uFlare.w - fd) / uFlareWidth + 0.5, 0.0, 1.0);
    lead = lead * lead * (3.0 - 2.0 * lead);
    trail = trail * trail * (3.0 - 2.0 * trail);
    m = max(m, lead * (1.0 - trail));
  }
  vec4 heat = texture(uPalette, vec2((f * 255.0 + 0.5) / 256.0, 0.5));
  float grey = clamp((f * 255.0 - 70.0) / 45.0, 0.0, 1.0);
  vec3 rgb = mix(uBase, heat.rgb, m);
  float alpha = mix(grey, heat.a, m) * uOpacity;
  outColor = vec4(rgb * alpha, alpha);
}`;

const NL_UNIFORMS = [
  'uField',
  'uPalette',
  'uRes',
  'uBase',
  'uGain',
  'uGrow',
  'uHand',
  'uRadii',
  'uCool',
  'uSwell',
  'uLit',
  'uFlare',
  'uFlareWidth',
  'uOpacity',
] as const;

const nlClamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const nlCompileShader = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

const nlCreateProgram = (gl: WebGL2RenderingContext) => {
  const vertex = nlCompileShader(gl, gl.VERTEX_SHADER, NL_VERTEX);
  const fragment = nlCompileShader(gl, gl.FRAGMENT_SHADER, NL_FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of NL_UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
};

const nlMakeTexture = (gl: WebGL2RenderingContext) => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return texture;
};

const nlBuildField = (
  canvas: HTMLCanvasElement,
  text: string,
  fontFamily: string,
  fontWeight: number,
  scale: number,
  softness: number,
  width: number,
  height: number,
) => {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  const boxW = width * scale;
  const boxH = height * scale;
  const cx = width / 2;
  const cy = height / 2;
  ctx.font = `${fontWeight} 100px ${fontFamily}`;
  const m = ctx.measureText(text);
  const left = m.actualBoundingBoxLeft || 0;
  const right = m.actualBoundingBoxRight || m.width;
  const ascent = m.actualBoundingBoxAscent || 72;
  const descent = m.actualBoundingBoxDescent || 0;
  const mw = Math.max(1, left + right);
  const mh = Math.max(1, ascent + descent);
  const k = Math.min(boxW / mw, boxH / mh);
  const drawW = mw * k;
  const drawH = mh * k;
  const x = cx - drawW / 2 + left * k;
  const y = cy + ((ascent - descent) / 2) * k;
  const offset = width * 3 + 64;
  const unit = Math.sqrt(Math.max(drawW * drawH, 1)) / 139;

  ctx.shadowColor = '#fff';
  ctx.shadowBlur = Math.min(28, (5 + softness * 14) * unit);
  ctx.shadowOffsetX = offset;
  ctx.shadowOffsetY = 0;
  ctx.font = `${fontWeight} ${100 * k}px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x - offset, y);
  ctx.fillText(text, x - offset, y);
  ctx.shadowColor = 'transparent';
  return { unit, box: [cx, cy, drawW, drawH] as [number, number, number, number] };
};

const nlMeasureGain = (canvas: HTMLCanvasElement) => {
  const probe = document.createElement('canvas');
  const scale = Math.min(1, 256 / Math.max(canvas.width, canvas.height));
  probe.width = Math.max(1, Math.round(canvas.width * scale));
  probe.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 1;
  ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let peak = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > peak) peak = data[i];
  return peak > 0 ? nlClamp(235 / peak, 1, 4) : 1;
};

const NeonLogo: React.FC<{
  text: string;
  baseColor: string;
  fontStack: string;
  fontWeight: number;
  glowIntensity: number;
  colors?: readonly string[];
}> = ({ text, baseColor, fontStack, fontWeight, glowIntensity, colors = KINETIC_NEON_COLORS }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) return undefined;

    const surface = nlCreateProgram(gl);
    if (!surface) return undefined;

    const vao = gl.createVertexArray();
    const fieldTexture = nlMakeTexture(gl);
    const paletteTexture = nlMakeTexture(gl);
    const fieldCanvas = document.createElement('canvas');
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const probeCtx = probe.getContext('2d', { willReadFrequently: true });

    const toRgb = (value: string, fallback: [number, number, number]): [number, number, number] => {
      if (!probeCtx || !value) return fallback;
      probeCtx.clearRect(0, 0, 1, 1);
      probeCtx.fillStyle = '#000000';
      probeCtx.fillStyle = value;
      probeCtx.fillRect(0, 0, 1, 1);
      const [r, g, b] = probeCtx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };

    const stops = colors.map((c) => toRgb(c, [255, 255, 255]));
    if (stops.length === 1) stops.push(stops[0]);
    const table = new Uint8Array(256 * 4);
    for (let i = NL_FLOOR; i < 256; i++) {
      const x = ((i - NL_FLOOR) / (255 - NL_FLOOR)) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(x));
      const f = x - k;
      for (let c = 0; c < 3; c++) table[i * 4 + c] = Math.round(stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f);
      table[i * 4 + 3] = Math.round(255 * nlClamp((i - NL_FLOOR) / 26, 0, 1));
    }
    gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, table);

    const baseRgb = toRgb(baseColor, [168, 85, 247]).map((v) => v / 255) as [number, number, number];
    let ratio = 1;
    let unit = 1;
    let box: [number, number, number, number] = [0, 0, 0, 0];
    let gain = 1;
    let grow = 0;
    let drift = 0;
    let handX = 0;
    let handY = 0;
    let handPower = 0;
    let flare: { x: number; y: number; age: number } | null = null;
    let raf = 0;
    let last = 0;
    let alive = true;

    const rebuildField = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const longest = Math.max(w, h) * dpr;
      const r = longest > NL_MAX_RENDER_DIM ? (dpr * NL_MAX_RENDER_DIM) / longest : dpr;
      canvas.width = Math.max(1, Math.round(w * r));
      canvas.height = Math.max(1, Math.round(h * r));
      ratio = canvas.height / h;

      const built = nlBuildField(
        fieldCanvas,
        text,
        fontStack,
        fontWeight,
        0.78,
        0.22 * Math.max(0.25, glowIntensity),
        canvas.width,
        canvas.height,
      );
      if (!built) return;
      unit = built.unit;
      box = built.box;
      gain = nlMeasureGain(fieldCanvas);
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fieldCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    };

    const render = () => {
      const u = surface.uniforms;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(surface.program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fieldTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, paletteTexture);
      gl.uniform1i(u.uField, 0);
      gl.uniform1i(u.uPalette, 1);
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform3f(u.uBase, baseRgb[0], baseRgb[1], baseRgb[2]);
      gl.uniform1f(u.uGain, gain);
      gl.uniform1f(u.uGrow, grow * grow * (3 - 2 * grow));
      gl.uniform3f(u.uHand, handX * ratio, canvas.height - handY * ratio, handPower);
      gl.uniform3f(u.uRadii, 87.5 * unit * 1.5, 125.25 * unit * 1.5, 62 * unit * 1.5);
      gl.uniform1f(u.uCool, 0.65);
      gl.uniform1f(u.uSwell, 0.09 * Math.max(0.2, glowIntensity));
      gl.uniform1f(u.uLit, 0);
      const flareWidth = 70 * unit;
      if (flare) {
        const [cx, cy, bw, bh] = box;
        const fx = flare.x * ratio;
        const fy = flare.y * ratio;
        const reach =
          Math.max(
            Math.hypot(fx - (cx - bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy - bh / 2)),
            Math.hypot(fx - (cx - bw / 2), fy - (cy + bh / 2)),
            Math.hypot(fx - (cx + bw / 2), fy - (cy + bh / 2)),
          ) +
          flareWidth * 1.5;
        const lead = nlClamp(flare.age / NL_FLARE_LEAD, 0, 1);
        const trail = nlClamp((flare.age - NL_FLARE_HOLD) / (NL_FLARE_SECONDS - NL_FLARE_HOLD), 0, 1);
        gl.uniform4f(
          u.uFlare,
          fx,
          canvas.height - fy,
          Math.max(reach * (1 - (1 - lead) * (1 - lead)) - flareWidth, 0.001),
          trail > 0 ? reach * trail * trail * (3 - 2 * trail) - flareWidth : -1e6,
        );
      } else {
        gl.uniform4f(u.uFlare, 0, 0, 0, 0);
      }
      gl.uniform1f(u.uFlareWidth, flareWidth);
      gl.uniform1f(u.uOpacity, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };

    const tick = (now: number) => {
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      grow = Math.min(1, grow + dt / NL_GROW_SECONDS);
      drift += dt * 2.2;
      const [cx, cy, bw, bh] = box;
      const tx = (cx + Math.sin(drift * 0.53) * bw * 0.42) / (ratio || 1);
      const ty = (cy + Math.sin(drift * 0.79 + 0.6) * bh * 0.32) / (ratio || 1);
      handX += (tx - handX) * (1 - Math.pow(0.002, dt));
      handY += (ty - handY) * (1 - Math.pow(0.002, dt));
      handPower += (grow - handPower) * (1 - Math.pow(0.01, dt));
      if (flare) {
        flare.age += dt;
        if (flare.age >= NL_FLARE_SECONDS) flare = null;
      }
      render();
      raf = requestAnimationFrame(tick);
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      flare = { x: e.clientX - rect.left, y: e.clientY - rect.top, age: 0 };
    };

    const ro = new ResizeObserver(rebuildField);
    ro.observe(container);
    container.addEventListener('pointerdown', onPointerDown);
    rebuildField();
    raf = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteTexture(fieldTexture);
        gl.deleteTexture(paletteTexture);
        gl.deleteProgram(surface.program);
      }
    };
  }, [text, baseColor, fontStack, fontWeight, glowIntensity, colors]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" aria-hidden="true" />
    </div>
  );
};

// ============================================================================
// Pure Pitch-Black 3D Flying Lyrics Stage (Zero Photos, Rock-Solid Camera Loop)
// ============================================================================
export const KineticLyrics3D: React.FC<KineticLyrics3DProps> = ({
  words: rawWords,
  currentTime,
  isPlaying = false,
  accentColor,
  config: configProp,
  overrides,
  selectedWordKey = null,
  onSelectWord,
  className = '',
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const wordRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: 480, h: 853 });

  const cfg = useMemo(
    () =>
      resolveKineticConfig(
        configProp ?? (accentColor ? { ...DEFAULT_KINETIC_CONFIG, accentColor } : null),
      ),
    [configProp, accentColor],
  );
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const positionedWords = useMemo(
    () => buildKineticWordLayout(rawWords, cfg, overrides),
    [rawWords, cfg, overrides],
  );
  const positionedWordsRef = useRef<KineticPositionedWord[]>(positionedWords);
  positionedWordsRef.current = positionedWords;

  // Load only the requested fancy fonts (never forcing Inter/Noto Sans)
  useEffect(() => {
    const fams = new Set<string>([cfg.font]);
    if (overrides) {
      Object.values(overrides).forEach((ov) => {
        if (ov?.font) fams.add(ov.font);
      });
    }
    const hasDevanagari = rawWords.some((w) => /[\u0900-\u097F]/.test(w.text));
    if (hasDevanagari) fams.add('Noto Sans Devanagari');
    void ensureKineticFontsLoaded([...fams], cfg.fontWeight);
  }, [cfg.font, cfg.fontWeight, overrides, rawWords]);

  // Track stage box size
  const stageScaleFactorRef = useRef(0.5);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const update = () => {
      const w = Math.max(120, el.clientWidth);
      const h = Math.max(120, el.clientHeight);
      setStageSize({ w, h });
      stageScaleFactorRef.current = Math.max(0.42, Math.min(w, h) / 780);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const camRef = useRef(createInitialKineticCamera(positionedWords, cfg));
  const lastWordCountRef = useRef(positionedWords.length);

  // Reset camera ONLY when the total number of words changes (never when editing sliders!)
  useEffect(() => {
    if (positionedWords.length !== lastWordCountRef.current) {
      lastWordCountRef.current = positionedWords.length;
      const found = findKineticActiveIndex(positionedWords, currentTimeRef.current, cfgRef.current.timingLeadSec);
      camRef.current = createInitialKineticCamera(positionedWords, cfgRef.current);
      camRef.current.activeIndex = found.index;
      camRef.current.wordElapsedMs = found.wordElapsedMs;
      setActiveIndex(found.index);
    } else if (camRef.current.activeIndex >= positionedWords.length) {
      camRef.current.activeIndex = Math.max(0, positionedWords.length - 1);
      setActiveIndex(camRef.current.activeIndex);
    }
  }, [positionedWords]);

  // Sync activeIndex when timeline time or timingLeadSec changes
  useEffect(() => {
    const wordsList = positionedWordsRef.current;
    if (!wordsList.length) return;
    const found = findKineticActiveIndex(wordsList, currentTime, cfg.timingLeadSec);
    if (found.index !== camRef.current.activeIndex) {
      camRef.current.activeIndex = found.index;
      camRef.current.wordElapsedMs = found.wordElapsedMs;
      setActiveIndex(found.index);
    } else {
      camRef.current.wordElapsedMs = found.wordElapsedMs;
    }
  }, [currentTime, cfg.timingLeadSec]);

  // Single persistent 60fps animation loop — NEVER torn down or restarted on slider edits!
  useEffect(() => {
    let rafId = 0;
    let lastPerf = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dtMs = Math.min(48, Math.max(1, now - lastPerf));
      const dtSec = dtMs / 1000;
      lastPerf = now;
      const wordsList = positionedWordsRef.current;
      if (!wordsList.length) return;

      const st = camRef.current;
      const currentCfg = cfgRef.current;
      const playing = isPlayingRef.current;

      // When paused/editing, snap camera cleanly onto the active word so property edits NEVER drift or snap back
      stepKineticCameraState(
        st,
        wordsList,
        currentTimeRef.current,
        dtSec,
        true,
        currentCfg,
        { snapWhileEditing: !playing },
      );

      for (let idx = 0; idx < wordsList.length; idx++) {
        const el = wordRefs.current[idx];
        if (!el) continue;
        const w = wordsList[idx];
        if (w.hidden) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          continue;
        }
        const relZ = w.z - st.camZ;
        const dz = -relZ;
        if (dz < -220 || dz > 6200) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
        } else {
          const sf = stageScaleFactorRef.current;
          const relX = (w.x - st.camX) * sf;
          const relY = (w.y - st.camY) * sf;
          const relZScaled = relZ * sf;
          const relRotX = w.rotX + st.camRotX;
          const relRotY = w.rotY + st.camRotY;
          const relRotZ = w.rotZ + st.camRotZ;
          el.style.transform = `translate3d(${relX.toFixed(2)}px, ${relY.toFixed(2)}px, ${relZScaled.toFixed(2)}px) translate(-50%, -50%) rotateZ(${relRotZ.toFixed(2)}deg) rotateY(${relRotY.toFixed(2)}deg) rotateX(${relRotX.toFixed(2)}deg) scale(${w.scale.toFixed(3)})`;
          const depthAlpha =
            idx === st.activeIndex
              ? 1
              : dz < 140
                ? Math.max(0, (dz + 220) / 360)
                : Math.max(0.28, 0.88 - (dz - 280) / 5800);
          el.style.visibility = 'visible';
          el.style.opacity = (depthAlpha * w.opacity).toFixed(3);
        }
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const activeWord = positionedWords[activeIndex] || positionedWords[0];
  const activeAccent = activeWord?.color || cfg.accentColor || '#a855f7';
  const stageFontStack = buildKineticFontStack(cfg.font);

  const baseFontPx = Math.max(38, Math.min(stageSize.w * 0.165, Math.max(stageSize.h * 0.145, 48)));
  const minDim = Math.min(stageSize.w, stageSize.h);
  const stageScaleFactor = Math.max(0.45, minDim / 780);
  const stagePerspective = KINETIC_PERSPECTIVE * stageScaleFactor;

  return (
    <div
      ref={stageRef}
      className={`relative h-full w-full overflow-hidden select-none text-white ${className}`}
      style={{ fontFamily: stageFontStack, backgroundColor: cfg.bgColor || '#000000' }}
      data-testid="kinetic-3d-stage"
    >
      <style>{`
        @keyframes shimmerSweep { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        @keyframes glowPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.88; } }
        @keyframes trackingBreathe { 0%, 100% { letter-spacing: var(--ls, 0px); } 50% { letter-spacing: calc(var(--ls, 0px) + 0.08em); } }
        @keyframes glitchFlash {
          0%, 100% { text-shadow: 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
          20% { text-shadow: -7px 0 #00f5ff, 7px 0 #ff00c8, 0 0 var(--glow-out) var(--accent); }
          60% { text-shadow: -4px 2px #ff00c8, 4px -2px #00f5ff, 0 0 var(--glow) var(--accent); }
        }
        @keyframes neonFlicker {
          0%, 19%, 21%, 23%, 25%, 54%, 56%, 100% { opacity: 1; text-shadow: 0 0 12px var(--k-text), 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
          20%, 24%, 55% { opacity: 0.45; text-shadow: 0 0 6px var(--accent); }
        }
        @keyframes rgbSlice {
          0%, 100% { text-shadow: -5px 0 rgba(0,245,255,0.9), 5px 0 rgba(255,0,180,0.9), 0 0 var(--glow) var(--accent); }
          50% { text-shadow: 7px -2px rgba(0,245,255,0.95), -7px 2px rgba(255,0,180,0.95), 0 0 var(--glow-out) var(--accent); }
        }
        @keyframes auroraFlow { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes echoStack {
          0%, 100% { text-shadow: 0 0 var(--glow) var(--accent), 0 10px 0 rgba(255,255,255,0.22), 0 20px 0 rgba(255,255,255,0.10); }
          50% { text-shadow: 0 0 var(--glow-out) var(--accent), 0 16px 0 rgba(255,255,255,0.28), 0 32px 0 rgba(255,255,255,0.12); }
        }
        @keyframes doubleVision {
          0%, 100% { text-shadow: -6px 0 rgba(255,255,255,0.32), 6px 0 var(--accent), 0 0 var(--glow) var(--accent); }
          50% { text-shadow: 8px 0 rgba(255,255,255,0.38), -8px 0 var(--accent), 0 0 var(--glow-out) var(--accent); }
        }
        @keyframes laserScan { 0% { background-position: 0% -180%; } 100% { background-position: 0% 280%; } }
        @keyframes electricPulse {
          0%, 100% { text-shadow: 0 0 10px var(--k-text), 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
          25% { text-shadow: 0 0 20px var(--k-text), 0 0 var(--glow-out) #00f5ff, 0 0 var(--glow-out) var(--accent); }
        }

        .fx-shimmer-sweep { background: linear-gradient(110deg, var(--k-text) 20%, var(--accent) 45%, var(--k-text) 55%, var(--accent) 80%); background-size: 220% auto; -webkit-background-clip: text; background-clip: text; color: transparent; animation: shimmerSweep 1.8s linear infinite; }
        .fx-chromatic-pop { color: var(--k-text); text-shadow: -5px 0 #00f0ff, 5px 0 #ff2a85, 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
        .fx-glow-pulse { color: var(--k-text); text-shadow: 0 0 12px var(--k-text), 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); animation: glowPulse 1.4s ease-in-out infinite; }
        .fx-tracking-breathe { color: var(--k-text); font-style: italic; text-shadow: 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); animation: trackingBreathe 1.6s ease-in-out infinite; }
        .fx-outline-ghost { color: transparent; -webkit-text-stroke: var(--stroke-w, 2px) var(--k-text); text-shadow: 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
        .fx-glitch-flash { color: var(--k-text); animation: glitchFlash 0.65s steps(2, end) infinite; }
        .fx-neon-flicker { color: var(--k-text); animation: neonFlicker 1.9s infinite; }
        .fx-rgb-slice { color: var(--k-text); animation: rgbSlice 1.1s ease-in-out infinite; }
        .fx-hollow-neon { color: transparent; -webkit-text-stroke: calc(var(--stroke-w, 2px) * 1.15) var(--accent); text-shadow: 0 0 12px var(--accent), 0 0 var(--glow) var(--accent), 0 0 var(--glow-out) var(--accent); }
        .fx-aurora-flow { background: linear-gradient(120deg, var(--k-text), #38bdf8, #a855f7, #ec4899, #34d399, var(--k-text)); background-size: 320% 320%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: auroraFlow 2.6s ease infinite; }
        .fx-echo-stack { color: var(--k-text); animation: echoStack 1.5s ease-in-out infinite; }
        .fx-double-vision { color: var(--k-text); animation: doubleVision 1.3s ease-in-out infinite; }
        .fx-laser-scan { background: linear-gradient(180deg, rgba(255,255,255,0.28) 0%, var(--k-text) 45%, var(--accent) 52%, rgba(255,255,255,0.28) 100%); background-size: 100% 240%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: laserScan 1.5s linear infinite; }
        .fx-electric-pulse { color: var(--k-text); font-style: italic; animation: electricPulse 1.1s steps(2, end) infinite; }
      `}</style>

      {/* Optional background style layers (default pure-black renders pure #000000) */}
      {cfg.bgStyle === 'studio' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'radial-gradient(circle at 50% 44%, #14141c 0%, rgba(6,6,10,0.78) 62%, #000000 100%)',
          }}
        />
      )}
      {cfg.bgStyle === 'nebula' && (
        <>
          <div
            className="pointer-events-none absolute inset-0 transition-all duration-700"
            style={{ background: `radial-gradient(circle at 28% 34%, ${activeAccent}38 0%, transparent 55%)` }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(circle at 74% 68%, rgba(56,189,248,0.18) 0%, transparent 52%)' }}
          />
        </>
      )}
      {cfg.bgStyle === 'vignette' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(circle at 50% 44%, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0.92) 95%)' }}
        />
      )}
      {cfg.ambientGlow && (
        <div
          className="pointer-events-none absolute inset-0 transition-all duration-700"
          style={{ background: `radial-gradient(circle at 50% 48%, ${activeAccent}22 0%, transparent 52%)` }}
        />
      )}
      {cfg.showDotGrid && (
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
            maskImage: 'radial-gradient(circle at 50% 50%, black 25%, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(circle at 50% 50%, black 25%, transparent 78%)',
          }}
        />
      )}

      {/* 3D Perspective Flying Text Stage */}
      <div
        className="relative flex h-full w-full items-center justify-center overflow-hidden"
        style={{ perspective: `${stagePerspective}px`, perspectiveOrigin: '50% 50%' }}
      >
        <div className="relative" style={{ width: 0, height: 0, transformStyle: 'preserve-3d' }}>
          {positionedWords.map((w, idx) => {
            const isActive = idx === activeIndex;
            const isSelected = Boolean(selectedWordKey && w.key === selectedWordKey);
            const displayText = w.uppercase ? w.text.toUpperCase() : w.text;
            const wordFontStack = buildKineticFontStack(w.font, displayText);
            const wGlow = Math.round(22 * w.glowIntensity);
            const wGlowOut = Math.round(54 * w.glowIntensity);
            const wLs = `${(w.letterSpacing * (baseFontPx / 90)).toFixed(1)}px`;
            const dropShadow =
              w.shadowDepth > 0.04
                ? `${Math.round(w.shadowDepth * 5)}px ${Math.round(w.shadowDepth * 6)}px 0 rgba(0,0,0,0.72)`
                : '';

            return (
              <div
                key={w.key}
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                onClick={
                  onSelectWord
                    ? (e) => {
                        e.stopPropagation();
                        onSelectWord(w.key);
                      }
                    : undefined
                }
                className={`absolute flex items-center justify-center ${isSelected && !isPlaying ? 'rounded-lg outline outline-1 outline-dashed outline-[#c4b5fd]/45' : ''}`}
                style={
                  {
                    left: 0,
                    top: 0,
                    width: w.isStroke || w.isNeon ? `${Math.round(stageSize.w * 0.84)}px` : undefined,
                    height: w.isNeon ? `${Math.round(Math.min(stageSize.h * 0.34, stageSize.w * 0.42))}px` : undefined,
                    transform: `translate3d(${w.x}px, ${w.y}px, ${w.z}px) translate(-50%, -50%) rotateZ(${w.rotZ}deg) rotateY(${w.rotY}deg) rotateX(${w.rotX}deg) scale(${w.scale})`,
                    transformStyle: 'preserve-3d',
                    willChange: 'transform, opacity',
                    opacity: 0,
                    pointerEvents: onSelectWord || (w.isNeon && isActive) ? 'auto' : 'none',
                    cursor: onSelectWord ? 'pointer' : undefined,
                    '--accent': w.color,
                    '--k-text': w.textColor || '#ffffff',
                    '--glow': `${wGlow}px`,
                    '--glow-out': `${wGlowOut}px`,
                    '--stroke-w': `${Math.max(1, w.strokeWidth)}px`,
                    '--ls': wLs,
                    fontFamily: wordFontStack,
                  } as React.CSSProperties
                }
              >
                {w.isStroke && isActive ? (
                  <StrokeText
                    key={`st-${w.key}-${activeIndex}`}
                    text={displayText}
                    strokeColor={w.color}
                    textColor={w.textColor || '#ffffff'}
                    fontStack={wordFontStack}
                    fontWeight={w.fontWeight}
                    letterSpacing={w.letterSpacing * (152 / 90)}
                    strokeWidth={w.strokeWidth}
                    wipeFrom={w.wipeFrom}
                  />
                ) : w.isNeon && isActive ? (
                  <NeonLogo
                    key={`nl-${w.key}-${activeIndex}`}
                    text={displayText}
                    baseColor={w.color}
                    fontStack={wordFontStack}
                    fontWeight={w.fontWeight}
                    glowIntensity={w.glowIntensity}
                  />
                ) : (
                  <span
                    className={`whitespace-nowrap leading-none ${isActive ? `fx-${w.effect}` : ''}`}
                    style={{
                      fontSize: `${Math.round(baseFontPx)}px`,
                      fontFamily: wordFontStack,
                      fontWeight: w.fontWeight,
                      letterSpacing: wLs,
                      color: isActive ? undefined : w.isNeon ? w.color : w.textColor || '#ffffff',
                      textShadow: isActive
                        ? undefined
                        : [
                            dropShadow,
                            w.glowIntensity > 0.05
                              ? `0 0 ${Math.round(20 * w.glowIntensity)}px ${w.color}aa, 0 0 ${Math.round(48 * w.glowIntensity)}px ${w.color}55`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(', ') || 'none',
                      filter: 'none',
                    }}
                  >
                    {displayText}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default KineticLyrics3D;
