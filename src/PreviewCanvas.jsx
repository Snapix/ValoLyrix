import React, { useEffect, useRef } from 'react';
import { useProjectStore } from './projectStore';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export default function PreviewCanvas({ portrait = true, onTransform }) {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const imageCache = useRef(new Map());
  const gesture = useRef(null);
  const pointers = useRef(new Map());
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const playing = useProjectStore((s) => s.playing);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const updateClipPropsLive = useProjectStore((s) => s.updateClipPropsLive);
  const beginTransaction = useProjectStore((s) => s.beginTransaction);
  const commitTransaction = useProjectStore((s) => s.commitTransaction);
  const width = portrait ? 1080 : 1920;
  const height = portrait ? 1920 : 1080;
  const clips = project.tracks.flatMap((track) => track.clips.map((clip) => ({ ...clip, trackType: track.type })));
  const selected = clips.find((clip) => clip.id === selectedClipId && playhead >= clip.start && playhead < clip.start + clip.duration);
  const props = selected?.props || {};
  const x = Number(props.x ?? 50), y = Number(props.y ?? 50), scale = Number(props.scale ?? 100), rotation = Number(props.rotation || 0);
  const isText = props.mediaType === 'text' || selected?.trackType === 'lyrics';
  const boxWidth = isText ? Math.max(18, Math.min(90, String(props.text || props.label || '').length * 3.2)) : 82 * scale / 100;
  const boxHeight = isText ? 10 * scale / 100 : 82 * scale / 100;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    canvas.width = width;
    canvas.height = height;
    let raf = 0, last = 0;
    const draw = (stamp) => {
      const state = useProjectStore.getState();
      if (state.playing && last && !document.querySelector('audio')) {
        state.setPlayhead(state.playhead + Math.min(0.08, (stamp - last) / 1000));
      }
      last = stamp;
      ctx.fillStyle = '#11131a';
      ctx.fillRect(0, 0, width, height);
      const now = useProjectStore.getState().playhead;
      const layers = useProjectStore.getState().project.tracks.flatMap((track) => track.clips.map((clip) => ({ ...clip, trackType: track.type })))
        .filter((clip) => now >= clip.start && now < clip.start + clip.duration)
        .sort((a, b) => (a.trackType === 'media' ? 0 : a.trackType === 'lyrics' ? 1 : 2) - (b.trackType === 'media' ? 0 : b.trackType === 'lyrics' ? 1 : 2));
      for (const clip of layers) {
        const p = clip.props || {};
        if (clip.trackType === 'audio' || p.visible === false) continue;
        if (p.mediaType === 'text' || clip.trackType === 'lyrics') {
          const text = p.text || p.label || '';
          if (!text) continue;
          ctx.save();
          ctx.translate((Number(p.x ?? 50) / 100) * width, (Number(p.y ?? 53) / 100) * height);
          ctx.rotate((Number(p.rotation) || 0) * Math.PI / 180);
          ctx.scale(Number(p.scale ?? 100) / 100, Number(p.scale ?? 100) / 100);
          ctx.globalAlpha = Number(p.opacity ?? 1);
          ctx.font = String(p.weight || 800) + ' ' + Math.max(18, Number(p.size || 54) * 2) + 'px "' + (p.font || 'Inter') + '"';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.shadowColor = p.shadow === false ? 'transparent' : '#000';
          ctx.shadowBlur = p.shadow === false ? 0 : 22;
          ctx.fillStyle = p.color || '#fff';
          ctx.fillText(text, 0, 0, width * 0.9);
          ctx.restore();
          continue;
        }
        const src = p.src || p.url;
        if (!src || (p.mediaType !== 'image' && p.mediaType !== 'subject')) continue;
        let image = imageCache.current.get(src);
        if (!image) { image = new Image(); image.src = src; imageCache.current.set(src, image); }
        if (!image.complete || !image.naturalWidth) continue;
        const s = Number(p.scale ?? 100) / 100;
        const px = Number(p.x ?? 50) / 100 * width, py = Number(p.y ?? 50) / 100 * height;
        const fit = p.mediaType === 'subject' ? Math.min(width / image.width, height / image.height) : Math.max(width / image.width, height / image.height);
        const w = image.width * fit * s, h = image.height * fit * s;
        ctx.save(); ctx.translate(px, py); ctx.rotate((Number(p.rotation) || 0) * Math.PI / 180);
        ctx.globalAlpha = Number(p.opacity ?? 1); ctx.drawImage(image, -w / 2, -h / 2, w, h); ctx.restore();
      }
      ctx.save(); ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2; ctx.setLineDash([12, 10]);
      ctx.strokeRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8);
      ctx.strokeStyle = '#ffffff24'; ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.9); ctx.restore();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [width, height]);

  const startGesture = (event, mode) => {
    if (!selected) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const rect = stageRef.current.getBoundingClientRect();
    if (!gesture.current) beginTransaction();
    gesture.current = { id: selected.id, mode, sx: event.clientX, sy: event.clientY, x, y, scale, rotation, width: rect.width, height: rect.height, initialDistance: 0, initialAngle: 0 };
  };
  const moveGesture = (event) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2) {
      const points = [...pointers.current.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const angle = Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x) * 180 / Math.PI;
      if (!g.initialDistance) { g.initialDistance = distance; g.initialAngle = angle; g.initialScale = g.scale; g.initialRotation = g.rotation; }
      applyTransform(g.id, { scale: clamp(g.initialScale * distance / Math.max(1, g.initialDistance), 10, 400), rotation: g.initialRotation + angle - g.initialAngle });
      return;
    }
    const dx = (event.clientX - g.sx) / g.width * 100;
    const dy = (event.clientY - g.sy) / g.height * 100;
    if (g.mode === 'move') applyTransform(g.id, { x: clamp(g.x + dx, -50, 150), y: clamp(g.y + dy, -50, 150) });
    if (g.mode === 'scale') applyTransform(g.id, { scale: clamp(g.scale + dx * 2, 10, 400) });
    if (g.mode === 'rotate') applyTransform(g.id, { rotation: g.rotation + dx * 3 });
  };
  const applyTransform = (id, patch) => { updateClipPropsLive(id, patch); if (onTransform) onTransform(id, patch); };
  const endGesture = (event) => { pointers.current.delete(event.pointerId); if (!pointers.current.size) { gesture.current = null; commitTransaction(); } };

  return <div className={"preview-canvas-stage " + (portrait ? "portrait" : "landscape")} ref={stageRef} onPointerDown={(e) => { if (e.pointerType === "touch" && selected && e.target === canvasRef.current) startGesture(e, "move"); }} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture}>
    <canvas ref={canvasRef} className="preview-render-canvas" aria-label="Video preview canvas" />
    {selected && <div className="transform-box" style={{ left: x + '%', top: y + '%', width: boxWidth + '%', height: boxHeight + '%', transform: 'translate(-50%,-50%) rotate(' + rotation + 'deg)' }} onPointerDown={(e) => startGesture(e, 'move')}>
      <button className="transform-handle rotate" aria-label="Rotate selected layer" onPointerDown={(e) => startGesture(e, 'rotate')} onPointerMove={moveGesture} onPointerUp={endGesture}>↻</button>
      <button className="transform-handle scale" aria-label="Scale selected layer" onPointerDown={(e) => startGesture(e, 'scale')} onPointerMove={moveGesture} onPointerUp={endGesture}>↗</button>
    </div>}
    <div className="safe-guide-label">SAFE AREA</div>
  </div>;
}
