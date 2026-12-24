import type { BoardCameraKeyframe, BoardScene, CameraState, Clip, Project, TextStyle, Transform } from '../types/project';
import { ASPECT_DIMENSIONS, DEFAULT_TEXT_STYLE } from '../types/project';
import { evaluateEasing } from '../constants/easings';
import { sanitizeLyricText } from './lyricText';

export interface ImageCache {
  get(src: string): ImageBitmap | Promise<ImageBitmap> | undefined;
  set(src: string, value: ImageBitmap | Promise<ImageBitmap>): void;
  delete(src: string): boolean;
  onLoad?: () => void;
}

const defaultImageCache: ImageCache = new Map();
const textLayoutCache = new WeakMap<Clip, Map<string, { measured: number; pad: number; boxW: number; boxH: number }>>();
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function getClipTransformAt(clip: Clip, time: number): Transform {
  const base = clip.transform;
  const frames = clip.keyframes;
  if (!frames || !frames.length) return base;

  const sorted = [...frames].sort((a, b) => a.time - b.time);
  // Before the first keyframe, retain the clip's base transform. Applying the
  // first keyframe retroactively makes a layer jump as soon as it is selected.
  if (time < sorted[0].time) return base;
  if (time === sorted[0].time) {
    return {
      x: sorted[0].x ?? base.x,
      y: sorted[0].y ?? base.y,
      scale: sorted[0].scale ?? base.scale,
      rotation: sorted[0].rotation ?? base.rotation,
      opacity: sorted[0].opacity ?? base.opacity,
    };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return {
      x: last.x ?? base.x,
      y: last.y ?? base.y,
      scale: last.scale ?? base.scale,
      rotation: last.rotation ?? base.rotation,
      opacity: last.opacity ?? base.opacity,
    };
  }

  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid].time <= time) low = mid + 1;
    else high = mid;
  }
  const a = sorted[low - 1];
  const b = sorted[low];
  const rawProgress = (time - a.time) / Math.max(0.001, b.time - a.time);
  const p = evaluateEasing(rawProgress, a.easing || 'linear', a.cubicBezier);

  const lerp = (k: keyof Transform) => {
    const vA = a[k] ?? base[k];
    const vB = b[k] ?? vA;
    return vA + (vB - vA) * p;
  };

  return { x: lerp('x'), y: lerp('y'), scale: lerp('scale'), rotation: lerp('rotation'), opacity: lerp('opacity') };
}

export function getCameraAt(project: Project, time: number): CameraState {
  const neutral: CameraState = { x: 50, y: 50, zoom: 1, rotation: 0 };
  const camTrack = project.tracks.find((t) => t.type === 'camera');
  const camClip = camTrack?.clips[0];
  if (!camClip || !camClip.keyframes.length) return neutral;

  const frames = [...camClip.keyframes].sort((a, b) => a.time - b.time);
  if (time < frames[0].time) return neutral;
  if (time === frames[0].time) {
    return {
      x: frames[0].x ?? neutral.x,
      y: frames[0].y ?? neutral.y,
      zoom: frames[0].zoom ?? neutral.zoom,
      rotation: frames[0].rotation ?? neutral.rotation,
    };
  }
  const last = frames[frames.length - 1];
  if (time >= last.time) {
    return {
      x: last.x ?? neutral.x,
      y: last.y ?? neutral.y,
      zoom: last.zoom ?? neutral.zoom,
      rotation: last.rotation ?? neutral.rotation,
    };
  }

  let low = 0;
  let high = frames.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (frames[mid].time <= time) low = mid + 1;
    else high = mid;
  }
  const a = frames[low - 1];
  const b = frames[low];
  const rawProgress = (time - a.time) / Math.max(0.001, b.time - a.time);
  const p = evaluateEasing(rawProgress, a.easing || 'linear', a.cubicBezier);

  const lerp = (k: keyof CameraState) => {
    const vA = a[k] ?? neutral[k];
    const vB = b[k] ?? vA;
    return vA + (vB - vA) * p;
  };

  return { x: lerp('x'), y: lerp('y'), zoom: Math.max(0.05, lerp('zoom')), rotation: lerp('rotation') };
}

export async function preloadProjectImages(project: Project, cache: ImageCache = defaultImageCache): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  const srcs = new Set<string>();
  if (project.song?.coverArtUrl) srcs.add(project.song.coverArtUrl);
  for (const track of project.tracks) {
    if (track.type !== 'media' && track.type !== 'person') continue;
    for (const clip of track.clips) if (clip.src) srcs.add(clip.src);
  }
  for (const scene of project.board.scenes) {
    if (scene.photoUrl) srcs.add(scene.photoUrl);
    if (scene.cutoutUrl) srcs.add(scene.cutoutUrl);
  }
  for (const sceneClip of project.bakedBoard?.scenes ?? []) {
    if (sceneClip.scene.photoUrl) srcs.add(sceneClip.scene.photoUrl);
    if (sceneClip.scene.cutoutUrl) srcs.add(sceneClip.scene.cutoutUrl);
  }
  for (const src of srcs) {
    if (cache.get(src)) continue;
    const task = fetch(src)
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.blob(); })
      .then((blob) => createImageBitmap(blob))
      .then((bitmap) => { cache.set(src, bitmap); cache.onLoad?.(); return bitmap; })
      .catch(() => { cache.delete(src); });
    cache.set(src, task as Promise<ImageBitmap>);
    tasks.push(task);
  }
  await Promise.all(tasks);
}

export function getDefaultImageCache(): ImageCache { return defaultImageCache; }

function getTransitionProgress(clip: Clip, time: number): { type: string; progress: number } {
  const spec = clip.transitionIn;
  if (!spec || spec.type === 'cut' || spec.duration <= 0) return { type: 'cut', progress: 1 };
  const raw = clamp((time - clip.start) / spec.duration, 0, 1);
  return { type: spec.type, progress: evaluateEasing(raw, spec.easing || 'ease-in-out', spec.cubicBezier) };
}

function drawImageClip(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  clip: Clip,
  sourceClip: Clip,
  time: number,
  width: number,
  height: number,
  renderScale: number,
  cache: ImageCache
): void {
  const src = clip.src;
  if (!src) return;
  const cached = cache.get(src);
  if (!cached) {
    const task = fetch(src)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((bmp) => { cache.set(src, bmp); cache.onLoad?.(); return bmp; })
      .catch(() => { cache.delete(src); });
    cache.set(src, task as Promise<ImageBitmap>);
    return;
  }
  if (typeof (cached as Promise<ImageBitmap>).then === 'function') return;
  const img = cached as ImageBitmap;

  const tr = getClipTransformAt(sourceClip, time);
  const transition = getTransitionProgress(sourceClip, time);
  const elapsed = Math.max(0, time - sourceClip.start);
  const p = transition.progress;
  const entering = 1 - p;
  let alpha = clamp(tr.opacity, 0, 1);
  let dx = 0, dy = 0, scale = tr.scale / 100;
  let rotation = (tr.rotation * Math.PI) / 180;
  let filter = '';
  if (transition.type === 'crossfade') alpha *= p;
  if (transition.type === 'slide') dx += entering * width * 0.2;
  if (transition.type === 'slide-up') dy += entering * height * 0.22;
  if (transition.type === 'slide-down') dy -= entering * height * 0.22;
  if (transition.type === 'push-left') dx += entering * width * 0.35;
  if (transition.type === 'push-right') dx -= entering * width * 0.35;
  if (transition.type === 'zoom') scale *= 0.8 + 0.2 * p;
  if (transition.type === 'rotate') { rotation -= entering * 0.16; scale *= 0.9 + 0.1 * p; }
  if (transition.type === 'flip') scale *= Math.max(0.035, p);
  if (transition.type === 'blur') filter = `blur(${entering * 18 * renderScale}px)`;
  if (transition.type === 'glitch') dx += Math.sin(p * 52) * entering * width * 0.018;
  const motion = sourceClip.motionPreset;
  if (motion && motion !== 'none') {
    const mp = evaluateEasing(clamp(elapsed / Math.max(0.01, sourceClip.duration), 0, 1), sourceClip.motionEasing || 'linear');
    if (motion === 'zoom-in') scale *= 1 + 0.18 * mp;
    else if (motion === 'zoom-out') scale *= 1.18 - 0.18 * mp;
    else if (motion === 'pan-left') dx += width * 0.12 * (0.5 - mp);
    else if (motion === 'pan-right') dx += width * 0.12 * (mp - 0.5);
    else if (motion === 'ken-burns') {
      scale *= 1 + 0.16 * mp;
      dx += width * 0.06 * (mp - 0.5);
      dy += height * 0.04 * (0.5 - mp);
    } else if (motion === 'pulse-beat') {
      scale *= 1 + Math.abs(Math.sin(elapsed * Math.PI * 2.2)) * 0.09;
    } else if (motion === 'drift') { dx += Math.sin(mp * Math.PI * 2) * width * 0.025; dy += Math.cos(mp * Math.PI * 2) * height * 0.02; }
  }
  const fit = sourceClip.fitMode === 'contain' ? Math.min(width / img.width, height / img.height) : Math.max(width / img.width, height / img.height);
  const drawW = img.width * fit * scale, drawH = img.height * fit * scale;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate((tr.x / 100) * width + dx, (tr.y / 100) * height + dy);
  ctx.rotate(rotation);
  if (clip.type === 'media' && sourceClip.blur && sourceClip.blur > 0) filter = `blur(${sourceClip.blur * renderScale}px) ${filter}`.trim();
  if (filter) ctx.filter = filter;
  if (transition.type === 'wipe' || transition.type === 'reveal') {
    ctx.beginPath(); ctx.rect(-drawW / 2, -drawH / 2, drawW * p, drawH); ctx.clip();
  } else if (transition.type === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, Math.max(drawW, drawH) * 0.72 * p, 0, Math.PI * 2); ctx.clip();
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.filter = 'none';
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
    }
  }
  return `rgba(255,255,255,${clamp(alpha, 0, 1)})`;
}

function drawTextClip(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  clip: Clip,
  time: number,
  width: number,
  height: number,
  renderScale: number
): void {
  const original = sanitizeLyricText(clip.text || clip.name || '');
  if (!original) return;

  const style: TextStyle = { ...DEFAULT_TEXT_STYLE, ...clip.style };
  const tr = getClipTransformAt(clip, time);
  const elapsed = Math.max(0, time - clip.start);
  const progress = clamp(elapsed / Math.max(0.001, clip.duration), 0, 1);
  const textTransition = getTransitionProgress(clip, time);
  const transitionProgress = textTransition.progress;
  const transitionIn = 1 - transitionProgress;
  const intro = clamp(elapsed / Math.max(0.12, clip.transitionIn?.duration || 0.55), 0, 1);
  const easedIntro = evaluateEasing(intro, 'back-out');
  const textAnimation = style.animation || 'none';

  let text = style.uppercase ? original.toLocaleUpperCase() : original;
  let alpha = clamp(tr.opacity, 0, 1);
  let animScale = 1;
  let transitionX = 0, transitionY = 0, transitionRotation = 0;
  if (textTransition.type === 'crossfade') alpha *= transitionProgress;
  if (textTransition.type === 'slide' || textTransition.type === 'push-left') transitionX = transitionIn * width * 0.18;
  if (textTransition.type === 'push-right') transitionX = -transitionIn * width * 0.18;
  if (textTransition.type === 'slide-up') transitionY = transitionIn * height * 0.12;
  if (textTransition.type === 'slide-down') transitionY = -transitionIn * height * 0.12;
  if (textTransition.type === 'zoom') animScale *= 0.7 + 0.3 * transitionProgress;
  if (textTransition.type === 'flip') animScale *= Math.max(0.05, transitionProgress);
  if (textTransition.type === 'rotate') transitionRotation = -transitionIn * 0.2;
  if (textTransition.type === 'blur') alpha *= transitionProgress;

  if (style.highlightMode === 'typewriter') {
    text = original.slice(0, Math.max(1, Math.ceil(original.length * progress)));
  } else if (style.highlightMode === 'pop-in') {
    const p = clamp(progress / 0.22, 0, 1);
    const eased = evaluateEasing(p, 'back-out');
    animScale = 0.72 + 0.28 * eased;
    alpha *= clamp(progress / 0.12, 0, 1);
  } else if (style.highlightMode === 'fade') {
    alpha *= clamp(progress / 0.2, 0, 1);
  }

  let animX = 0, animY = 0, animRotation = 0;
  if (textAnimation === 'rise') animY = (1 - easedIntro) * height * 0.12;
  else if (textAnimation === 'drop') animY = -(1 - easedIntro) * height * 0.12;
  else if (textAnimation === 'slide-left') animX = (1 - easedIntro) * width * 0.18;
  else if (textAnimation === 'slide-right') animX = -(1 - easedIntro) * width * 0.18;
  else if (textAnimation === 'blur-in') alpha *= easedIntro;
  else if (textAnimation === 'scale-in') animScale *= 0.55 + 0.45 * easedIntro;
  else if (textAnimation === 'rotate-in') { animScale *= 0.75 + 0.25 * easedIntro; animRotation = (1 - easedIntro) * -0.18; }
  else if (textAnimation === 'bounce-in') animScale *= 0.5 + 0.5 * easedIntro;
  else if (textAnimation === 'wave') animY = Math.sin(progress * Math.PI * 5) * (1 - easedIntro) * 12 * renderScale;
  const fontSize = Math.max(12, style.size * 2 * renderScale * (tr.scale / 100) * animScale);
  const x = (tr.x / 100) * width + animX + transitionX;
  const y = (tr.y / 100) * height + animY + transitionY;
  const rot = (tr.rotation * Math.PI) / 180 + animRotation + transitionRotation;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  if (textAnimation === 'blur-in' || textTransition.type === 'blur') ctx.filter = `blur(${Math.max(textAnimation === 'blur-in' ? (1 - easedIntro) * 14 : 0, transitionIn * 14) * renderScale}px)`;
  if (textAnimation === 'tracking') ctx.scale(1 + (1 - easedIntro) * 0.1, 1);
  ctx.font = `${style.weight} ${fontSize}px "${style.font}", "Noto Sans", "Noto Sans Devanagari", "Plus Jakarta Sans", Inter, Roboto, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  let layouts = textLayoutCache.get(clip);
  if (!layouts) { layouts = new Map(); textLayoutCache.set(clip, layouts); }
  const cacheKey = `${text}|${ctx.font}|${renderScale}|${style.material}`;
  let layout = layouts.get(cacheKey);
  if (!layout) {
    const measured = ctx.measureText(text).width;
    const pad = style.material !== 'none' ? 30 * renderScale : 0;
    layout = {
      measured,
      pad,
      boxW: Math.min(width * 0.94, measured + pad * 2),
      boxH: Math.max(40 * renderScale, fontSize * 1.15) + (pad ? 22 * renderScale : 0),
    };
    layouts.set(cacheKey, layout);
  }

  // Text materials are applied to glyphs, not a panel behind the text.
  if (style.material !== 'none') {
    ctx.save();
    ctx.shadowBlur = 0;
    if (style.material === 'glass') {
      const glass = ctx.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.55);
      glass.addColorStop(0, '#ffffff');
      glass.addColorStop(0.42, style.materialColor || '#e8f4ff');
      glass.addColorStop(0.72, '#a9c8df');
      glass.addColorStop(1, '#ffffff');
      ctx.fillStyle = glass;
      ctx.shadowColor = 'rgba(180,220,255,0.8)';
      ctx.shadowBlur = 5 * renderScale;
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = Math.max(0.7, renderScale);
      ctx.strokeText(text, 0, 0, width * 0.92);
    } else {
      ctx.shadowColor = style.materialColor || 'rgba(255,255,255,0.7)';
      ctx.shadowBlur = (style.material === 'blur' ? 9 : 4) * renderScale;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.3 * renderScale;
      ctx.strokeText(text, 0, 0, width * 0.92);
    }
    ctx.restore();
  }

  if (style.glow > 0) {
    ctx.shadowColor = style.glowColor || '#7c5cff';
    ctx.shadowBlur = style.glow * 2 * renderScale;
  } else if (style.shadow) {
    ctx.shadowColor = style.shadowColor || '#000000';
    ctx.shadowBlur = style.shadowBlur * renderScale;
  } else {
    ctx.shadowBlur = 0;
  }

  if (style.material === 'glass') {
    const glassFill = ctx.createLinearGradient(0, -fontSize * 0.6, 0, fontSize * 0.6);
    glassFill.addColorStop(0, '#ffffff');
    glassFill.addColorStop(0.38, style.materialColor || '#eaf7ff');
    glassFill.addColorStop(0.72, '#a8c8df');
    glassFill.addColorStop(1, '#ffffff');
    ctx.fillStyle = glassFill;
  } else if (style.gradient) {
    const grad = ctx.createLinearGradient(-layout.measured / 2, 0, layout.measured / 2, 0);
    grad.addColorStop(0, style.gradientStart || '#ffffff');
    grad.addColorStop(1, style.gradientEnd || '#7c5cff');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = style.color;
  }

  if (textTransition.type === 'wipe' || textTransition.type === 'reveal') { ctx.beginPath(); ctx.rect(-width * 0.48, -fontSize, width * 0.96 * transitionProgress, fontSize * 2); ctx.clip(); }
  else if (textTransition.type === 'circle') { ctx.beginPath(); ctx.arc(0, 0, Math.max(width, fontSize) * 0.55 * transitionProgress, 0, Math.PI * 2); ctx.clip(); }
  if (style.outline && style.outlineWidth > 0) {
    ctx.strokeStyle = style.outlineColor || '#090a0d';
    ctx.lineWidth = style.outlineWidth * 2 * renderScale;
    ctx.strokeText(text, 0, 0, width * 0.92);
  }
  if (style.effect === 'chromatic') { ctx.save(); ctx.globalAlpha *= 0.5; ctx.fillStyle = '#ff3158'; ctx.fillText(text, -3 * renderScale, 0, width * 0.92); ctx.fillStyle = '#26d9ff'; ctx.fillText(text, 3 * renderScale, 0, width * 0.92); ctx.restore(); }
  if (style.effect === 'neon' || style.effect === 'soft-glow') { ctx.shadowColor = style.glowColor || style.highlightColor; ctx.shadowBlur = (style.effect === 'neon' ? 22 : 12) * renderScale; }
  if (style.effect === 'hard-shadow' || style.effect === 'retro') { ctx.shadowColor = style.effect === 'retro' ? '#ff4da6' : '#000000'; ctx.shadowBlur = 1 * renderScale; ctx.shadowOffsetX = (style.effect === 'retro' ? 4 : 3) * renderScale; ctx.shadowOffsetY = 4 * renderScale; }
  if (style.effect === 'outline-pop' || style.effect === 'emboss') { ctx.strokeStyle = style.effect === 'emboss' ? 'rgba(255,255,255,.8)' : (style.outlineColor || '#090a0d'); ctx.lineWidth = (style.effect === 'emboss' ? 1.5 : 3) * renderScale; ctx.strokeText(text, 0, 0, width * 0.92); }
  if (style.effect === 'hollow') { ctx.strokeStyle = style.color; ctx.lineWidth = 2 * renderScale; ctx.strokeText(text, 0, 0, width * 0.92); }
  if (style.effect === 'metal') { const metal = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2); metal.addColorStop(0, '#ffffff'); metal.addColorStop(.48, '#7d8793'); metal.addColorStop(.55, '#ffffff'); metal.addColorStop(1, '#59616d'); ctx.fillStyle = metal; }
  if (style.effect === 'soft-blur') ctx.filter = `blur(${1.2 * renderScale}px)`;
  ctx.fillText(text, 0, 0, width * 0.92);
  ctx.filter = 'none';

  if (style.highlightMode === 'karaoke') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-layout.measured / 2, -fontSize * 0.65, layout.measured * progress, fontSize * 1.3);
    ctx.clip();
    ctx.shadowBlur = 0;
    ctx.fillStyle = style.highlightColor || '#7c5cff';
    ctx.fillText(text, 0, 0, width * 0.92);
    ctx.restore();
  }

  ctx.restore();
}

export interface DrawFrameOptions {
  width?: number;
  height?: number;
  cache?: ImageCache;
  showSafeGuides?: boolean;
}

export function getBoardCameraAt(frames: BoardCameraKeyframe[], time: number): { x: number; y: number; scale: number; rotation: number } {
  const sorted = [...frames].sort((a, b) => a.time - b.time);
  const readZoom = (k: BoardCameraKeyframe) => Math.max(0.05, Number.isFinite(k.zoom) ? (k.zoom as number) : k.scale);
  if (!sorted.length) return { x: 0, y: 0, scale: 1, rotation: 0 };
  if (time <= sorted[0].time) return { x: sorted[0].x, y: sorted[0].y, scale: readZoom(sorted[0]), rotation: sorted[0].rotation };
  const last = sorted[sorted.length - 1];
  if (time >= last.time) return { x: last.x, y: last.y, scale: readZoom(last), rotation: last.rotation };
  const nextIndex = sorted.findIndex((frame) => frame.time > time);
  const a = sorted[nextIndex - 1];
  const b = sorted[nextIndex];
  const progress = evaluateEasing((time - a.time) / Math.max(0.001, b.time - a.time), a.easing || 'linear');
  return {
    x: a.x + (b.x - a.x) * progress,
    y: a.y + (b.y - a.y) * progress,
    scale: Math.max(0.05, readZoom(a) + (readZoom(b) - readZoom(a)) * progress),
    rotation: a.rotation + (b.rotation - a.rotation) * progress,
  };
}

interface BoardDrawableWord {
  id: string;
  text: string;
  lineId: string;
  start: number;
  end: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  layerMode: 'behind' | 'front';
  style: TextStyle;
}

function drawBoardSceneWithWords(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  scene: BoardScene,
  words: BoardDrawableWord[],
  time: number,
  cache: ImageCache,
  renderScale: number,
  opacity = 1,
): void {
  const image = scene.photoUrl ? cache.get(scene.photoUrl) : undefined;
  const cutout = scene.cutoutUrl ? cache.get(scene.cutoutUrl) : undefined;
  const behindWords = words.filter((w) => w.layerMode === 'behind');
  const frontWords = words.filter((w) => w.layerMode !== 'behind');

  ctx.save();
  ctx.translate(scene.x, scene.y);
  ctx.rotate((scene.rotation * Math.PI) / 180);
  ctx.scale(scene.scale, scene.scale);
  ctx.globalAlpha *= opacity;

  if (image && !(image instanceof Promise)) {
    ctx.drawImage(image, -scene.width / 2, -scene.height / 2, scene.width, scene.height);
  } else {
    ctx.fillStyle = '#1b1a22';
    ctx.fillRect(-scene.width / 2, -scene.height / 2, scene.width, scene.height);
  }

  const renderWord = (word: BoardDrawableWord) => {
    const wordClip: Clip = {
      id: word.id,
      type: 'text',
      name: word.text,
      start: word.start,
      duration: Math.max(0.01, word.end - word.start),
      visible: true,
      locked: true,
      transform: { x: word.x, y: word.y, scale: (word.scale || 1) * 100, rotation: word.rotation || 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'cut', duration: 0, easing: 'linear' },
      motionPreset: 'none',
      text: word.text,
      lineId: word.lineId,
      style: word.style,
    };
    ctx.save();
    ctx.translate(-scene.width / 2, -scene.height / 2);
    drawTextClip(ctx, wordClip, time, scene.width, scene.height, renderScale);
    ctx.restore();
  };

  for (const w of behindWords) renderWord(w);

  if (cutout && !(cutout instanceof Promise)) {
    ctx.drawImage(cutout, -scene.width / 2, -scene.height / 2, scene.width, scene.height);
  }

  for (const w of frontWords) renderWord(w);

  ctx.restore();
}

function drawBoardFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  project: Project,
  time: number,
  width: number,
  height: number,
  cache: ImageCache,
): void {
  const board = project.board;
  const baked = project.boardView === 'review' ? project.bakedBoard : null;
  const camera = getBoardCameraAt(baked?.cameraKeyframes ?? board.cameraKeyframes, time);
  const baseDim = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
  const worldScale = Math.max(0.05, Math.min(width / baseDim.width, height / baseDim.height)) * camera.scale;
  const wordRenderScale = Math.max(0.2, (width / baseDim.width) * 0.65);

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0c0b10';
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-camera.rotation * Math.PI) / 180);
  ctx.scale(worldScale, worldScale);
  ctx.translate(-camera.x, -camera.y);

  // Collect active words per scene so behind/front layering respects cutouts.
  const wordsByScene = new Map<string, BoardDrawableWord[]>();
  if (baked) {
    for (const word of baked.words) {
      if (time < word.start || time >= word.end) continue;
      const list = wordsByScene.get(word.sceneId) ?? [];
      list.push({
        id: word.id,
        text: word.text,
        lineId: word.lineId,
        start: word.start,
        end: word.end,
        x: word.x,
        y: word.y,
        scale: word.scale ?? 1,
        rotation: word.rotation ?? 0,
        layerMode: word.layerMode ?? 'front',
        style: word.style,
      });
      wordsByScene.set(word.sceneId, list);
    }
  } else {
    const wordClips = project.tracks.filter((track) => track.type === 'text').flatMap((track) => track.clips);
    for (const clip of wordClips) {
      const state = board.wordStates[clip.id];
      if (!state?.enabled || !state.sceneId || time < clip.start || time >= clip.start + clip.duration) continue;
      const list = wordsByScene.get(state.sceneId) ?? [];
      list.push({
        id: clip.id,
        text: clip.text ?? clip.name,
        lineId: clip.lineId ?? '',
        start: clip.start,
        end: clip.start + clip.duration,
        x: state.x,
        y: state.y,
        scale: state.scale ?? 1,
        rotation: state.rotation ?? 0,
        layerMode: state.layerMode ?? 'front',
        style: state.style,
      });
      wordsByScene.set(state.sceneId, list);
    }
  }

  // Frustum cull scenes outside the rotated camera viewport.
  const halfDiag = Math.hypot(width / 2, height / 2) / worldScale;
  const scenesToDraw = baked ? baked.scenes.map((c) => c.scene) : board.scenes;
  for (const scene of scenesToDraw) {
    const sceneRadius = Math.hypot(scene.width, scene.height) * 0.55 * scene.scale;
    if (Math.abs(scene.x - camera.x) > halfDiag + sceneRadius || Math.abs(scene.y - camera.y) > halfDiag + sceneRadius) {
      continue;
    }
    drawBoardSceneWithWords(ctx, scene, wordsByScene.get(scene.id) ?? [], time, cache, wordRenderScale, 1);
  }

  ctx.restore();
}

function drawFrameSharp(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  project: Project,
  time: number,
  options: DrawFrameOptions = {}
): void {
  const width = options.width ?? ctx.canvas.width;
  const height = options.height ?? ctx.canvas.height;
  const cache = options.cache ?? defaultImageCache;
  const baseDim = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
  const renderScale = Math.max(0.1, Math.min(2, width / baseDim.width));

  if (project.mode === 'board') {
    drawBoardFrame(ctx, project, time, width, height, cache);
    return;
  }

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#090a0d';
  ctx.fillRect(0, 0, width, height);

  // Blurred, enlarged copy of the active image fills exposed edges during camera zoom.
  const activeBackdrop = project.tracks
    .filter((track) => track.type === 'media' && track.visible)
    .flatMap((track) => track.clips)
    .find((clip) => clip.visible && time >= clip.start && time < clip.start + clip.duration && clip.src);
  const backdropSrc = activeBackdrop?.src || project.song?.coverArtUrl;
  if (backdropSrc) {
    const backdrop = cache.get(backdropSrc);
    if (backdrop && typeof (backdrop as Promise<ImageBitmap>).then !== 'function') {
      const bitmap = backdrop as ImageBitmap;
      const cover = Math.max(width / bitmap.width, height / bitmap.height) * 1.2;
      const bw = bitmap.width * cover, bh = bitmap.height * cover;
      ctx.save();
      ctx.globalAlpha = 0.62;
      ctx.filter = 'blur(' + Math.max(12, Math.round(Math.min(width, height) * 0.025)) + 'px) brightness(0.58)';
      ctx.drawImage(bitmap, (width - bw) / 2, (height - bh) / 2, bw, bh);
      ctx.restore();
    }
  }

  const camera = getCameraAt(project, time);
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-camera.rotation * Math.PI) / 180);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate((-camera.x / 100) * width, (-camera.y / 100) * height);

  const clipsById = new Map<string, Clip>();
  const mediaClips: Clip[] = [];
  const personClips: Clip[] = [];
  const textBehind: Clip[] = [];
  const textFront: Clip[] = [];

  for (const track of project.tracks) {
    if (!track.visible) continue;
    for (const clip of track.clips) {
      clipsById.set(clip.id, clip);
      if (!clip.visible) continue;
      if (time < clip.start || time >= clip.start + clip.duration) continue;

      if (track.type === 'media') mediaClips.push(clip);
      else if (track.type === 'person') personClips.push(clip);
      else if (track.type === 'text') {
        if (clip.layerMode === 'front') textFront.push(clip);
        else textBehind.push(clip);
      }
    }
  }

  if (mediaClips.length > 0) {
    for (const photo of mediaClips) {
      drawImageClip(ctx, photo, photo, time, width, height, renderScale, cache);
    }
  } else if (project.song?.coverArtUrl) {
    const fallbackClip: Clip = {
      id: '__cover__',
      type: 'media',
      name: 'Cover Art',
      start: 0,
      duration: Math.max(1, project.duration),
      src: project.song.coverArtUrl,
      visible: true,
      locked: true,
      transform: { x: 50, y: 50, scale: 100, rotation: 0, opacity: 0.7 },
      keyframes: [],
      transitionIn: { type: 'cut', duration: 0, easing: 'linear' },
      motionPreset: 'none',
      fitMode: 'cover',
      blur: 8,
    };
    drawImageClip(ctx, fallbackClip, fallbackClip, time, width, height, renderScale, cache);
  }

  for (const clip of textBehind) drawTextClip(ctx, clip, time, width, height, renderScale);

  for (const cutout of personClips) {
    const parent = cutout.linkedTo ? clipsById.get(cutout.linkedTo) : undefined;
    drawImageClip(ctx, cutout, parent || cutout, time, width, height, renderScale, cache);
  }

  for (const clip of textFront) drawTextClip(ctx, clip, time, width, height, renderScale);

  ctx.restore();


  // Global Scene Effect Post-Processing (shared by preview & MP4 export)
  const sceneFx = project.sceneEffect || 'none';
  const fxPower = clamp((project.sceneEffectIntensity ?? 75) / 100, 0, 1);
  if (sceneFx !== 'none' && fxPower > 0.01) {
    ctx.save();
    if (sceneFx === 'vignette') {
      const grad = ctx.createRadialGradient(
        width / 2, height / 2, Math.min(width, height) * 0.25,
        width / 2, height / 2, Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(0.75 * fxPower).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneFx === 'warm-sunset') {
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = `rgba(255, 132, 48, ${(0.35 * fxPower).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneFx === 'cyber-cyan') {
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = `rgba(0, 212, 200, ${(0.32 * fxPower).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneFx === 'noir-bw') {
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = `rgba(128, 128, 128, ${fxPower.toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneFx === 'dream-bloom') {
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(210, 235, 255, ${(0.18 * fxPower).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneFx === 'vhs-scan') {
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.24 * fxPower).toFixed(2)})`;
      const step = Math.max(3, Math.round(height / 180));
      for (let sy = 0; sy < height; sy += step * 2) {
        ctx.fillRect(0, sy, width, Math.max(1, step * 0.6));
      }
    } else if (sceneFx === 'film-grain') {
      const seed = Math.floor(time * 24);
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.08 * fxPower).toFixed(2)})`;
      for (let g = 0; g < 160; g++) {
        const gx = ((Math.sin(seed * 12.9898 + g * 78.233) * 43758.5453) % 1 + 1) % 1;
        const gy = ((Math.sin(seed * 39.346 + g * 11.135) * 24634.6345) % 1 + 1) % 1;
        ctx.fillRect(gx * width, gy * height, 2, 2);
      }
    } else if (sceneFx === 'chromatic-edge') {
      ctx.strokeStyle = `rgba(255, 46, 85, ${(0.35 * fxPower).toFixed(2)})`;
      ctx.lineWidth = Math.max(4, width * 0.012);
      ctx.strokeRect(2, 2, width - 4, height - 4);
      ctx.strokeStyle = `rgba(0, 212, 200, ${(0.35 * fxPower).toFixed(2)})`;
      ctx.strokeRect(6, 6, width - 12, height - 12);
    }
    ctx.restore();
  }

  if (options.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    const mx = width * 0.08;
    const mt = height * 0.12;
    const mb = height * 0.16;
    ctx.strokeRect(mx, mt, width - mx * 2, height - mt - mb);
    ctx.restore();
  }
}


/**
 * Render a global temporal motion-blur pass. Multiple nearby project times are
 * composited into one frame, so camera moves, Vzoom, moving photos and lyrics
 * all receive the same shutter treatment in preview and export.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  project: Project,
  time: number,
  options: DrawFrameOptions = {}
): void {
  const amount = clamp(project.motionBlur ?? 0, 0, 100);
  const width = options.width ?? ctx.canvas.width;
  const height = options.height ?? ctx.canvas.height;

  // Always render the exact playhead frame first. This guarantees a valid,
  // fully opaque image even if neighbouring samples cross clip boundaries.
  if (amount < 1) {
    drawFrameSharp(ctx, project, time, options);
    return;
  }

  const scratch = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement('canvas'), { width, height });
  const sampleCtx = scratch.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!sampleCtx) {
    drawFrameSharp(ctx, project, time, options);
    return;
  }

  // Reset the destination transform while compositing. Preview canvases may
  // carry a device-pixel-ratio transform; applying it twice can shift the
  // sampled frame outside the visible canvas (appearing as a black preview).
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawFrameSharp(ctx, project, time, { ...options, width, height });

  // Shutter duration scales non-linearly for useful control near the low end.
  // Maximum is 500 ms, with five samples for smoother trails on fast movement.
  const normalized = amount / 100;
  const shutterSeconds = 0.5 * normalized * normalized;
  if (shutterSeconds > 0.002) {
    const offsets = [-0.5, -0.25, 0.25, 0.5];
    const alphas = [0.10, 0.18, 0.18, 0.10];
    for (let i = 0; i < offsets.length; i++) {
      const sampleTime = clamp(
        time + offsets[i] * shutterSeconds,
        0,
        Math.max(0, project.duration)
      );
      // Render each sample independently, then blend it over the sharp
      // playhead frame. Never blend a cleared/transparent scratch frame.
      drawFrameSharp(sampleCtx, project, sampleTime, { ...options, width, height });
      ctx.globalAlpha = alphas[i] * normalized;
      ctx.drawImage(scratch as CanvasImageSource, 0, 0, width, height);
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
