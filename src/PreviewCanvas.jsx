import React,{useEffect,useMemo,useRef}from'react';
import{useProjectStore}from'./projectStore';
import{drawFrame,getClipTransformAt}from'./drawFrame';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export default function PreviewCanvas({portrait=true,onTransform,audioRef}){
 const canvasRef=useRef(null),stageRef=useRef(null),cache=useRef(new Map()),gesture=useRef(null);
 const project=useProjectStore(s=>s.project),playhead=useProjectStore(s=>s.playhead),playing=useProjectStore(s=>s.playing),selectedClipId=useProjectStore(s=>s.selectedClipId),updateClipPropsLive=useProjectStore(s=>s.updateClipPropsLive),beginTransaction=useProjectStore(s=>s.beginTransaction),commitTransaction=useProjectStore(s=>s.commitTransaction);
 const width=portrait?540:960,height=portrait?960:540;
 const clips=useMemo(()=>project.tracks.flatMap(track=>track.clips.map(clip=>({...clip,trackType:track.type,trackId:track.id}))),[project]);
 const selectedClip=clips.find(c=>c.id===selectedClipId&&playhead>=c.start&&playhead<c.start+c.duration&&c.trackType!=='audio');
 const selected=selectedClip?.trackType==='person'?clips.find(c=>c.id===selectedClip.linkedTo)||selectedClip:selectedClip;
 const tr=selected?getClipTransformAt(selected,playhead):{};
 const x=Number(tr.x??50),y=Number(tr.y??50),scale=Number(tr.scale??100),rotation=Number(tr.rotation??0);
 const isText=selected?.trackType==='lyrics'||selected?.trackType==='text'||selected?.props?.mediaType==='text';
 const boxWidth=isText?Math.max(18,Math.min(90,String(selected?.props?.text||selected?.props?.label||'').length*5.2)):82*scale/100;
 const boxHeight=isText?8*scale/100:82*scale/100;
 useEffect(()=>{
  const canvas=canvasRef.current;if(!canvas)return;
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});if(!ctx)return;
  let raf=0,lastDraw=0,disposed=false;
  const draw=stamp=>{
   raf=0;if(disposed)return;
   const state=useProjectStore.getState();
   const interval=1000/30;
   if(!state.playing||!lastDraw||stamp-lastDraw>=interval){
    const audioTime=state.playing?Number(audioRef?.current?.currentTime):NaN;
    const frameTime=Number.isFinite(audioTime)?audioTime:state.playhead;
    drawFrame(ctx,state.project,frameTime,width,height,cache.current);
    lastDraw=stamp||performance.now();
   }
   if(state.playing)raf=requestAnimationFrame(draw);
  };
  const schedule=()=>{
   if(disposed||raf)return;
   raf=requestAnimationFrame(draw);
  };
  cache.current.onLoad=schedule;
  const unsubscribe=useProjectStore.subscribe((next,previous)=>{
   if(next.project!==previous.project||next.playhead!==previous.playhead||next.playing!==previous.playing){
    if(next.playing){schedule()}
    else{if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(draw)}
   }
  });
  draw(performance.now());
  return()=>{disposed=true;unsubscribe();if(raf)cancelAnimationFrame(raf);cache.current.onLoad=null};
 },[width,height,audioRef]);
 const patch=value=>{if(selected)updateClipPropsLive(selected.id,value)};
 const start=(event,mode)=>{
  if(!selected)return;event.preventDefault();event.stopPropagation();
  event.currentTarget.setPointerCapture(event.pointerId);beginTransaction();
  const rect=stageRef.current.getBoundingClientRect();
  gesture.current={mode,sx:event.clientX,sy:event.clientY,x,y,scale,rotation,w:rect.width,h:rect.height};
 };
 const move=event=>{
  const g=gesture.current;if(!g||!(event.currentTarget.hasPointerCapture?.(event.pointerId)||event.target.hasPointerCapture?.(event.pointerId)))return;
  const dx=(event.clientX-g.sx)/Math.max(1,g.w)*100,dy=(event.clientY-g.sy)/Math.max(1,g.h)*100;
  if(g.mode==='move')patch({x:clamp(g.x+dx,-50,150),y:clamp(g.y+dy,-50,150)});
  if(g.mode==='scale')patch({scale:clamp(g.scale+dx*2,10,400)});
  if(g.mode==='rotate')patch({rotation:g.rotation+dx*3});
 };
 const end=()=>{
  if(!gesture.current)return;const id=selected?.id;commitTransaction();
  if(id){const clip=useProjectStore.getState().project.tracks.flatMap(t=>t.clips).find(c=>c.id===id);if(clip)onTransform?.(id,{x:clip.props?.x,y:clip.props?.y,scale:clip.props?.scale,rotation:clip.props?.rotation,opacity:clip.props?.opacity})}
  gesture.current=null;
 };
 return <div ref={stageRef} className={'preview-canvas-stage '+(portrait?'portrait':'landscape')}>
  <canvas ref={canvasRef} className="preview-render-canvas" role="img" aria-label="Live video preview"/>
  {selected&&<div className="transform-box" style={{left:x+'%',top:y+'%',width:boxWidth+'%',height:boxHeight+'%',transform:`translate(-50%,-50%) rotate(${rotation}deg)`}} onPointerDown={event=>start(event,'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
   <button className="transform-handle rotate" aria-label="Rotate selected layer" onPointerDown={event=>start(event,'rotate')} onPointerMove={move} onPointerUp={end}>↻</button>
   <button className="transform-handle scale" aria-label="Scale selected layer" onPointerDown={event=>start(event,'scale')} onPointerMove={move} onPointerUp={end}>↗</button>
  </div>}
  <div className="safe-guide-label">SAFE AREA</div>
 </div>;
}
