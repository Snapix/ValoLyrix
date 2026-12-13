import React, { useEffect, useRef } from 'react';
import { useProjectStore } from './projectStore';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const easeValue = (t, easing = 'linear') => {
  const x = clamp(t, 0, 1);
  if (easing === 'ease-in') return x * x;
  if (easing === 'ease-out') return 1 - (1 - x) * (1 - x);
  if (easing === 'ease-in-out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  return x;
};
const cameraFramesCache = new WeakMap();
const cameraAt = (tracks, time) => {
  let activeClip = null;
  for (const track of tracks) {
    if (track.type !== 'camera') continue;
    activeClip = track.clips.find((clip) => time >= clip.start && time <= clip.start + clip.duration) || null;
    if (activeClip) break;
  }
  if (!activeClip) return null;
  let frames = cameraFramesCache.get(activeClip);
  if (!frames) { frames = (activeClip.keyframes || []).slice().sort((a, b) => a.time - b.time); cameraFramesCache.set(activeClip, frames); }
  if (!frames.length || time < frames[0].time || time > frames[frames.length - 1].time) return null;
  let nextIndex = frames.findIndex((frame) => frame.time >= time);
  if (nextIndex <= 0) return frames[0];
  const a = frames[nextIndex - 1], b = frames[nextIndex];
  const progress = easeValue((time - a.time) / Math.max(0.001, b.time - a.time), a.easing);
  return { zoom: a.zoom + (b.zoom - a.zoom) * progress, x: a.x + (b.x - a.x) * progress, y: a.y + (b.y - a.y) * progress };
};

export default function PreviewCanvas({ portrait = true, onTransform }) {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const imageCache = useRef(new Map());
  const videoCache = useRef(new Map());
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
  const selected = clips.find((clip) => clip.id === selectedClipId && clip.trackType !== 'camera' && playhead >= clip.start && playhead < clip.start + clip.duration);
  const props = selected?.props || {};
  const x = Number(props.x ?? 50), y = Number(props.y ?? 50), scale = Number(props.scale ?? 100), rotation = Number(props.rotation || 0);
  const isText = props.mediaType === 'text' || selected?.trackType === 'lyrics';
  const boxWidth = isText ? Math.max(18, Math.min(90, String(props.text || props.label || '').length * 3.2)) : 82 * scale / 100;
  const boxHeight = isText ? 10 * scale / 100 : 82 * scale / 100;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    canvas.width = width; canvas.height = height;
    let raf = 0, last = 0, disposed = false, cachedProject = null, cachedLayers = [];
    const draw = (stamp) => {
      raf = 0; if (disposed) return;
      const state = useProjectStore.getState();
      if (state.playing && last && !document.querySelector('audio')) state.setPlayhead(state.playhead + Math.min(0.08, (stamp - last) / 1000));
      last = stamp;
      const current = useProjectStore.getState();
      if (cachedProject !== current.project) {
        cachedProject = current.project;
        cachedLayers = current.project.tracks.flatMap(track => track.clips.map(clip => ({ ...clip, trackType: track.type }))).sort((a,b) => a.start-b.start || ({media:0,lyrics:1,cutout:2,camera:3,audio:4}[a.trackType]??5)-({media:0,lyrics:1,cutout:2,camera:3,audio:4}[b.trackType]??5));
      }
      ctx.fillStyle='#11131a';ctx.fillRect(0,0,width,height);ctx.save();
      const camera=cameraAt(current.project.tracks,current.playhead);
      if(camera&&camera.zoom>1.001){const fx=Number(camera.x??50)/100*width,fy=Number(camera.y??50)/100*height;ctx.translate(width/2,height/2);ctx.scale(camera.zoom,camera.zoom);ctx.translate(-fx,-fy);}
      const now=current.playhead;
      for(const clip of cachedLayers){
        if(clip.start>now)break;if(now>=clip.start+clip.duration)continue;
        const p=clip.props||{};if(clip.trackType==='audio'||clip.trackType==='camera'||p.visible===false)continue;
        if(p.mediaType==='text'||clip.trackType==='lyrics'){
          const originalText=p.text||p.label||'';if(!originalText)continue;
          const progress=clamp((now-clip.start)/Math.max(.001,clip.duration),0,1),mode=p.highlightMode||'karaoke';
          const text=mode==='typewriter'?originalText.slice(0,Math.max(1,Math.ceil(originalText.length*progress))):originalText;if(!text)continue;
          const cx=Number(p.x??50)/100*width,cy=Number(p.y??53)/100*height;
          ctx.save();ctx.font=String(p.weight||800)+' '+Math.max(18,Number(p.size||54)*2)+'px "'+(p.font||'Inter')+'"';
          const measured=Math.min(width*.9,ctx.measureText(text).width),pad=['glass','blur','translucent'].includes(p.style)?34:0,boxW=measured+pad*2,boxH=Math.max(42,Number(p.size||54)*2.2)+(pad?24:0),radius=Math.min(26,boxH*.22);
          if(['glass','blur'].includes(p.style)&&Number(p.blur||0)>0){try{const left=clamp(Math.round(cx-boxW/2),0,width-1),top=clamp(Math.round(cy-boxH/2),0,height-1),rw=Math.max(1,Math.min(width-left,Math.round(boxW))),rh=Math.max(1,Math.min(height-top,Math.round(boxH))),pixels=ctx.getImageData(left,top,rw,rh),source=document.createElement('canvas'),blurred=document.createElement('canvas');source.width=blurred.width=rw;source.height=blurred.height=rh;source.getContext('2d').putImageData(pixels,0,0);const bc=blurred.getContext('2d');bc.filter='blur('+Math.min(32,Number(p.blur||0)*1.4)+'px)';bc.drawImage(source,0,0);ctx.drawImage(blurred,left,top);}catch(_){}}
          ctx.save();ctx.globalAlpha=Number(p.opacity??1);
          if(['glass','blur','translucent'].includes(p.style)){const alpha=p.style==='glass'?.16:p.style==='blur'?.13:.24;ctx.fillStyle=p.fillColor?p.fillColor+Math.round(alpha*255).toString(16).padStart(2,'0'):'rgba(255,255,255,'+alpha+')';ctx.beginPath();ctx.roundRect(cx-boxW/2,cy-boxH/2,boxW,boxH,radius);ctx.fill();if(p.style==='glass'){ctx.strokeStyle='rgba(255,255,255,.36)';ctx.lineWidth=2;ctx.stroke();}}
          ctx.restore();ctx.translate(cx,cy);ctx.rotate((Number(p.rotation)||0)*Math.PI/180);
          let motionScale=1;if(mode==='pop-in')motionScale=.72+.28*clamp(progress/.2,0,1);if(mode==='fade')ctx.globalAlpha=clamp(progress/.2,0,1);
          ctx.globalAlpha*=Number(p.opacity??1);ctx.scale(Number(p.scale??100)/100*motionScale,Number(p.scale??100)/100*motionScale);
          ctx.font=String(p.weight||800)+' '+Math.max(18,Number(p.size||54)*2)+'px "'+(p.font||'Inter')+'"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
          if(p.glow>0){ctx.shadowColor=p.glowColor||'#a78bfa';ctx.shadowBlur=Number(p.glow)*2;}else{ctx.shadowColor=p.shadow===false?'transparent':(p.shadowColor||'#000');ctx.shadowBlur=p.shadow===false?0:Number(p.shadowBlur??18);}
          const fill=p.gradient?ctx.createLinearGradient(-measured/2,0,measured/2,0):null;if(fill){fill.addColorStop(0,p.gradientStart||'#fff');fill.addColorStop(1,p.gradientEnd||'#a78bfa');}ctx.fillStyle=fill||p.color||'#fff';
          if(p.outline){ctx.strokeStyle=p.outlineColor||'#171717';ctx.lineWidth=Number(p.outlineWidth||2)*2;ctx.strokeText(text,0,0,width*.9);}ctx.fillText(text,0,0,width*.9);
          if(mode==='karaoke'){const fw=ctx.measureText(text).width;ctx.save();ctx.beginPath();ctx.rect(-fw/2,-Number(p.size||54),fw*progress,Number(p.size||54)*2);ctx.clip();ctx.shadowBlur=0;ctx.fillStyle=p.highlightColor||'#c4b5fd';ctx.fillText(text,0,0,width*.9);ctx.restore();}
          ctx.restore();continue;
        }
        const src=p.src||p.url;if(!src||!['image','subject','video'].includes(p.mediaType))continue;
        let image;
        if(p.mediaType==='video'){
          let video=videoCache.current.get(src);
          if(!video){video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.onloadeddata=scheduleDraw;video.onerror=scheduleDraw;video.src=src;video.load();videoCache.current.set(src,video);}
          const targetTime=Math.max(0,now-clip.start);
          if(Number.isFinite(video.duration)&&Math.abs(video.currentTime-targetTime)>.25){try{video.currentTime=Math.min(targetTime,Math.max(0,video.duration-.04));}catch(_){}}
          if(current.playing&&video.paused)video.play().catch(()=>{});else if(!current.playing&&!video.paused)video.pause();
          if(video.readyState<2||!video.videoWidth)continue;
          image=video;
        }else{
          image=imageCache.current.get(src);
          if(!image){image=new Image();image.onload=scheduleDraw;image.onerror=scheduleDraw;image.src=src;imageCache.current.set(src,image);}
          if(!image.complete||!image.naturalWidth)continue;
        }
        const iw=image.videoWidth||image.width,ih=image.videoHeight||image.height,s=Number(p.scale??100)/100,px=Number(p.x??50)/100*width,py=Number(p.y??50)/100*height,fit=p.mediaType==='subject'?Math.min(width/iw,height/ih):Math.max(width/iw,height/ih),w=iw*fit*s,h=ih*fit*s;
        ctx.save();ctx.translate(px,py);ctx.rotate((Number(p.rotation)||0)*Math.PI/180);ctx.globalAlpha=Number(p.opacity??1);ctx.filter=Number(p.blur||0)>0?'blur('+Number(p.blur)+'px)':'none';ctx.drawImage(image,-w/2,-h/2,w,h);ctx.filter='none';ctx.restore();
      }
      ctx.save();ctx.strokeStyle='#ffffff55';ctx.lineWidth=2;ctx.setLineDash([12,10]);ctx.strokeRect(width*.1,height*.1,width*.8,height*.8);ctx.strokeStyle='#ffffff24';ctx.strokeRect(width*.05,height*.05,width*.9,height*.9);ctx.restore();ctx.restore();
      if(current.playing)raf=requestAnimationFrame(draw);
    };
    function scheduleDraw(){if(!disposed&&!raf)raf=requestAnimationFrame(draw);}
    const unsubscribe=useProjectStore.subscribe((next,previous)=>{if(next.project!==previous.project||next.playhead!==previous.playhead||next.selectedClipId!==previous.selectedClipId){if(!next.playing)scheduleDraw();}if(next.playing&&!previous.playing)scheduleDraw();});
    scheduleDraw();
    return()=>{disposed=true;unsubscribe();if(raf)cancelAnimationFrame(raf);for(const video of videoCache.current.values()){video.pause();video.removeAttribute('src');video.load();}videoCache.current.clear();};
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
    <canvas ref={canvasRef} className="preview-render-canvas" role="img" aria-label="Live video preview. Select a layer in the timeline to transform it." />
    {selected && <div className="transform-box" role="group" tabIndex={0} aria-label="Selected layer transform controls. Use arrow keys to move, Shift plus arrows to scale, and Alt plus arrows to rotate." onKeyDown={(event) => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -1 : 1;
      const patch = event.altKey ? { rotation: rotation + direction * 2 } : event.shiftKey ? { scale: clamp(scale + direction * 2, 10, 400) } : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? { x: clamp(x + direction, -50, 150) } : { y: clamp(y + direction, -50, 150) };
      useProjectStore.getState().updateClipProps(selected.id, patch);
      if (onTransform) onTransform(selected.id, patch);
    }} style={{ left: x + '%', top: y + '%', width: boxWidth + '%', height: boxHeight + '%', transform: 'translate(-50%,-50%) rotate(' + rotation + 'deg)' }} onPointerDown={(e) => startGesture(e, 'move')}>
      <button className="transform-handle rotate" aria-label="Rotate selected layer" onPointerDown={(e) => startGesture(e, 'rotate')} onPointerMove={moveGesture} onPointerUp={endGesture}>↻</button>
      <button className="transform-handle scale" aria-label="Scale selected layer" onPointerDown={(e) => startGesture(e, 'scale')} onPointerMove={moveGesture} onPointerUp={endGesture}>↗</button>
    </div>}
    <div className="safe-guide-label">SAFE AREA</div>
  </div>;
}
