import React,{useEffect,useRef}from'react';
import{useProjectStore}from'./projectStore';
import{drawFrame}from'./drawFrame';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export default function PreviewCanvas({portrait=true,onTransform}){
 const canvasRef=useRef(null),stageRef=useRef(null),cache=useRef(new Map()),gesture=useRef(null);
 const project=useProjectStore(s=>s.project),playhead=useProjectStore(s=>s.playhead),selectedClipId=useProjectStore(s=>s.selectedClipId),updateClipPropsLive=useProjectStore(s=>s.updateClipPropsLive),beginTransaction=useProjectStore(s=>s.beginTransaction),commitTransaction=useProjectStore(s=>s.commitTransaction);
 const width=portrait?1080:1920,height=portrait?1920:1080;
 const clips=project.tracks.flatMap(track=>track.clips.map(clip=>({...clip,trackType:track.type})));
 const selectedClip=clips.find(c=>c.id===selectedClipId&&playhead>=c.start&&playhead<c.start+c.duration&&c.trackType!=='audio');
 const selected=selectedClip?.trackType==='person'?clips.find(c=>c.id===selectedClip.linkedTo)||selectedClip:selectedClip;
 const tr=selected?(selected.transform||selected.props?.transform||selected.props||{}):{};
 const x=Number(tr.x??50),y=Number(tr.y??50),scale=Number(tr.scale??100),rotation=Number(tr.rotation??0);
 const isText=selected?.trackType==='lyrics'||selected?.props?.mediaType==='text';
 const boxWidth=isText?Math.max(18,Math.min(90,String(selected?.props?.text||selected?.props?.label||'').length*3.2)):82*scale/100;
 const boxHeight=isText?10*scale/100:82*scale/100;
 useEffect(()=>{const canvas=canvasRef.current;if(!canvas)return;canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d',{alpha:false});let raf=0,disposed=false;
  const draw=()=>{raf=0;if(disposed)return;const state=useProjectStore.getState();drawFrame(ctx,state.project,state.playhead,width,height,cache.current);if(state.playing)raf=requestAnimationFrame(draw)};
  const schedule=()=>{if(!disposed&&!raf)raf=requestAnimationFrame(draw)};cache.current.onLoad=schedule;
  const unsub=useProjectStore.subscribe((next,prev)=>{if(next.project!==prev.project||next.playhead!==prev.playhead||next.playing!==prev.playing){if(raf)cancelAnimationFrame(raf);schedule()}});
  draw();return()=>{disposed=true;unsub();if(raf)cancelAnimationFrame(raf)};
 },[width,height]);
 const patch=value=>{if(!selected)return;updateClipPropsLive(selected.id,value)};
 const start=(e,mode)=>{if(!selected)return;e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);beginTransaction();const rect=stageRef.current.getBoundingClientRect();gesture.current={mode,sx:e.clientX,sy:e.clientY,x,y,scale,rotation,w:rect.width,h:rect.height}};
 const move=e=>{const g=gesture.current;if(!g||!e.target.hasPointerCapture?.(e.pointerId))return;const dx=(e.clientX-g.sx)/g.w*100,dy=(e.clientY-g.sy)/g.h*100;if(g.mode==='move')patch({x:clamp(g.x+dx,-50,150),y:clamp(g.y+dy,-50,150)});if(g.mode==='scale')patch({scale:clamp(g.scale+dx*2,10,400)});if(g.mode==='rotate')patch({rotation:g.rotation+dx*3})};
 const end=()=>{if(!gesture.current)return;const id=selected?.id;commitTransaction();if(id){const clip=useProjectStore.getState().project.tracks.flatMap(t=>t.clips).find(c=>c.id===id);if(clip)onTransform?.(id,{x:clip.props?.x,y:clip.props?.y,scale:clip.props?.scale,rotation:clip.props?.rotation,opacity:clip.props?.opacity})}gesture.current=null};
 return <div ref={stageRef} className={'preview-canvas-stage '+(portrait?'portrait':'landscape')}><canvas ref={canvasRef} className="preview-render-canvas" role="img" aria-label="Live video preview"/>{selected&&<div className="transform-box" style={{left:x+'%',top:y+'%',width:boxWidth+'%',height:boxHeight+'%',transform:`translate(-50%,-50%) rotate(${rotation}deg)`}} onPointerDown={e=>start(e,'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><button className="transform-handle rotate" aria-label="Rotate selected layer" onPointerDown={e=>start(e,'rotate')}>↻</button><button className="transform-handle scale" aria-label="Scale selected layer" onPointerDown={e=>start(e,'scale')}>↗</button></div>}<div className="safe-guide-label">SAFE AREA</div></div>;
}
