import React,{useEffect,useMemo,useRef,useState}from'react';
import{useProjectStore}from'./projectStore';
import{drawFrame,getClipTransformAt,getCameraAt,preloadProjectImages,prepareTextLayouts}from'./drawFrame';
import{subscribePlayback,getPlaybackTime}from'./playbackClock';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export default function PreviewCanvas({portrait=true,onTransform,audioRef}){
 const canvasRef=useRef(null),stageRef=useRef(null),cache=useRef(new Map()),gesture=useRef(null);
 const [cameraMode,setCameraMode]=useState(false);
 const project=useProjectStore(s=>s.project),playhead=useProjectStore(s=>s.playhead),selectedClipId=useProjectStore(s=>s.selectedClipId),updateClipPropsLive=useProjectStore(s=>s.updateClipPropsLive),updateCameraAtTimeLive=useProjectStore(s=>s.updateCameraAtTimeLive),beginTransaction=useProjectStore(s=>s.beginTransaction),commitTransaction=useProjectStore(s=>s.commitTransaction);
 const width=portrait?540:960,height=portrait?960:540;
 const clips=useMemo(()=>project.tracks.flatMap(track=>track.clips.map(clip=>({...clip,trackType:track.type,trackId:track.id}))),[project]);
 const selectedClip=clips.find(c=>c.id===selectedClipId&&playhead>=c.start&&playhead<c.start+c.duration&&c.trackType!=='audio'&&c.trackType!=='camera');
 const selected=selectedClip?.trackType==='person'?clips.find(c=>c.id===selectedClip.linkedTo)||selectedClip:selectedClip;
 const tr=selected?getClipTransformAt(selected,playhead):{};
 const x=Number(tr.x??50),y=Number(tr.y??53),scale=Number(tr.scale??100),rotation=Number(tr.rotation??0);
 const isText=selected?.trackType==='lyrics'||selected?.trackType==='text'||selected?.props?.mediaType==='text';
 const boxWidth=isText?Math.max(18,Math.min(90,String(selected?.props?.text||selected?.props?.label||'').length*5.2)):82*scale/100;
 const boxHeight=isText?8*scale/100:82*scale/100;
 const camera=getCameraAt(project,playhead);
 useEffect(()=>{const handler=e=>setCameraMode(Boolean(e.detail?.enabled));window.addEventListener('valolyrix:camera-mode',handler);return()=>window.removeEventListener('valolyrix:camera-mode',handler)},[]);
 useEffect(()=>{
  const canvas=canvasRef.current;if(!canvas)return;
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});if(!ctx)return;
  prepareTextLayouts(ctx,useProjectStore.getState().project,width,height);
  let raf=0,disposed=false,dirty=true,lastDraw=-1,playbackRunning=false;
  const schedule=()=>{dirty=true;if(!raf)raf=requestAnimationFrame(draw)};
  const draw=()=>{raf=0;if(disposed)return;const time=getPlaybackTime();if(dirty||time!==lastDraw){drawFrame(ctx,useProjectStore.getState().project,time,{width,height,cache:cache.current});dirty=false;lastDraw=time}if(!disposed&&playbackRunning)raf=requestAnimationFrame(draw)};
  const unsubscribeClock=subscribePlayback((time,state)=>{playbackRunning=state.playing;schedule()});
  cache.current.onLoad=schedule;
  const unsubscribeStore=useProjectStore.subscribe((next,previous)=>{if(next.project!==previous.project){prepareTextLayouts(ctx,next.project,width,height);preloadProjectImages(next.project,cache.current).then(schedule);schedule()}});
  preloadProjectImages(useProjectStore.getState().project,cache.current).then(schedule);schedule();
  return()=>{disposed=true;unsubscribeClock();unsubscribeStore();if(raf)cancelAnimationFrame(raf);cache.current.onLoad=null};
 },[width,height]);
 const start=(event,mode)=>{
  if(cameraMode){
   event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
   if(gesture.current?.camera&&event.pointerType==='touch'){
    const g=gesture.current;g.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const points=[...g.pointers.values()];if(points.length>=2){const dx=points[1].x-points[0].x,dy=points[1].y-points[0].y;g.pinch={distance:Math.max(1,Math.hypot(dx,dy)),midX:(points[0].x+points[1].x)/2,midY:(points[0].y+points[1].y)/2,zoom:g.zoom,x:g.x,y:g.y};}
    return;
   }
   beginTransaction();
   const rect=stageRef.current.getBoundingClientRect();
   gesture.current={camera:true,mode,pointerId:event.pointerId,capture:event.currentTarget,pointers:new Map([[event.pointerId,{x:event.clientX,y:event.clientY}]]),sx:event.clientX,sy:event.clientY,x:camera.x,y:camera.y,zoom:camera.zoom,rotation:camera.rotation,w:rect.width,h:rect.height};
   return;
  }
  if(!selected)return;event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);beginTransaction();
  const rect=stageRef.current.getBoundingClientRect();
  gesture.current={mode,pointerId:event.pointerId,capture:event.currentTarget,sx:event.clientX,sy:event.clientY,x,y,scale,rotation,w:rect.width,h:rect.height};
 };
 const move=event=>{
  const g=gesture.current;if(!g||g.pointerId!==event.pointerId)return;
  const dx=(event.clientX-g.sx)/Math.max(1,g.w)*100,dy=(event.clientY-g.sy)/Math.max(1,g.h)*100;
  if(g.camera){
   if(g.pointers?.has(event.pointerId)){
    g.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const points=[...g.pointers.values()];
    if(points.length>=2&&g.pinch){
     const dx=points[1].x-points[0].x,dy=points[1].y-points[0].y,dist=Math.max(1,Math.hypot(dx,dy)),midX=(points[0].x+points[1].x)/2,midY=(points[0].y+points[1].y)/2;
     updateCameraAtTimeLive(getPlaybackTime(),{zoom:clamp(g.pinch.zoom*dist/g.pinch.distance,.1,8),x:clamp(g.pinch.x-(midX-g.pinch.midX)/g.w*100,-100,200),y:clamp(g.pinch.y-(midY-g.pinch.midY)/g.h*100,-100,200)});
     return;
    }
   }
   if(g.mode==='move')updateCameraAtTimeLive(getPlaybackTime(),{x:clamp(g.x-dx,-100,200),y:clamp(g.y-dy,-100,200)});
   if(g.mode==='zoom')updateCameraAtTimeLive(getPlaybackTime(),{zoom:clamp(g.zoom+dx*.035,.1,8)});
   if(g.mode==='rotate')updateCameraAtTimeLive(getPlaybackTime(),{rotation:clamp(g.rotation+dx*2,-180,180)});
  }else{
   if(g.mode==='move')updateClipPropsLive(selected.id,{x:clamp(g.x+dx,-50,150),y:clamp(g.y+dy,-50,150)});
   if(g.mode==='scale')updateClipPropsLive(selected.id,{scale:clamp(g.scale+dx*2,10,400)});
   if(g.mode==='rotate')updateClipPropsLive(selected.id,{rotation:g.rotation+dx*3});
  }
 };
 const end=event=>{
  const g=gesture.current;if(!g||g.pointerId!==event.pointerId)return;
  if(g.capture?.hasPointerCapture(event.pointerId))g.capture.releasePointerCapture(event.pointerId);
  if(g.pointers)g.pointers.delete(event.pointerId);
  commitTransaction();
  if(!g.camera&&selected){const id=selected.id;const clip=useProjectStore.getState().project.tracks.flatMap(t=>t.clips).find(c=>c.id===id);if(clip)onTransform?.(id,{x:clip.props?.x,y:clip.props?.y,scale:clip.props?.scale,rotation:clip.props?.rotation,opacity:clip.props?.opacity})}
  gesture.current=null;
 };
 return <div ref={stageRef} className={'preview-canvas-stage '+(portrait?'portrait':'landscape')}>
  <canvas ref={canvasRef} className="preview-render-canvas" role="img" aria-label="Live video preview"/>
  {cameraMode?<div className="transform-box camera-transform-box" style={{left:camera.x+'%',top:camera.y+'%',width:'42%',height:'42%',transform:'translate(-50%,-50%) rotate('+camera.rotation+'deg)'}} onPointerDown={event=>start(event,'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} aria-label="Global camera controls">
   <button className="transform-handle rotate" aria-label="Rotate camera" onPointerDown={event=>start(event,'rotate')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>↻</button>
   <button className="transform-handle scale" aria-label="Zoom camera" onPointerDown={event=>start(event,'zoom')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>↗</button>
  </div>:selected&&<div className="transform-box" style={{left:x+'%',top:y+'%',width:boxWidth+'%',height:boxHeight+'%',transform:`translate(-50%,-50%) rotate(${rotation}deg)`}} onPointerDown={event=>start(event,'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
   <button className="transform-handle rotate" aria-label="Rotate selected layer" onPointerDown={event=>start(event,'rotate')} onPointerMove={move} onPointerUp={end}>↻</button>
   <button className="transform-handle scale" aria-label="Scale selected layer" onPointerDown={event=>start(event,'scale')} onPointerMove={move} onPointerUp={end}>↗</button>
  </div>}
  <div className="safe-guide-label">SAFE AREA</div>
 </div>;
}
