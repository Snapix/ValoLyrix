import React,{useEffect,useMemo,useState}from'react';
import{useProjectStore}from'./projectStore';
import{getCameraAt}from'./drawFrame';
import{getPlaybackTime}from'./playbackClock';
import{EASES,vzoomWords}from'./vzoom';

export default function VZoomPanel(){
 const project=useProjectStore(s=>s.project),playhead=useProjectStore(s=>s.playhead),setPlayhead=useProjectStore(s=>s.setPlayhead);
 const setCameraKeyframe=useProjectStore(s=>s.setCameraKeyframe),clearCameraKeyframes=useProjectStore(s=>s.clearCameraKeyframes),deleteCameraKeyframe=useProjectStore(s=>s.deleteCameraKeyframe),addAutoZoom=useProjectStore(s=>s.addAutoZoom);
 const [open,setOpen]=useState(false),[cameraMode,setCameraMode]=useState(false),[lineId,setLineId]=useState(''),[intensity,setIntensity]=useState(1.35),[easing,setEasing]=useState('ease in-out'),[zoomOutTime,setZoomOutTime]=useState(.5),[draft,setDraft]=useState(null),[copied,setCopied]=useState(null);
 const camera=getCameraAt(project,playhead),frames=project.tracks.find(t=>t.type==='camera')?.clips?.[0]?.keyframes||[];
 const nearestFrame=()=>frames.reduce((best,frame)=>!best||Math.abs(frame.time-getPlaybackTime())<Math.abs(best.time-getPlaybackTime())?frame:best,null);
 const words=vzoomWords(project),lines=useMemo(()=>{const map=new Map();for(const word of words){const id=word.props?.lineId||word.id;if(!map.has(id))map.set(id,word)}return [...map.entries()]},[words]);
 useEffect(()=>{if(!lineId&&lines.length)setLineId(lines[0][0])},[lineId,lines]);
 const values=draft||camera;
 const edit=(key,value)=>setDraft(v=>({... (v || camera), [key]:Number(value)}));
 const record=()=>{const at=getPlaybackTime(),live=getCameraAt(useProjectStore.getState().project,at);setCameraKeyframe(at,{...(draft||live),easing});setPlayhead(at);setDraft(null)};
 const reset=()=>{clearCameraKeyframes();setDraft(null)};
 const copy=()=>{const frame=nearestFrame();if(frame)setCopied({...frame})};
 const paste=()=>{if(copied){const at=getPlaybackTime();setCameraKeyframe(at,{x:copied.x,y:copied.y,zoom:copied.zoom,rotation:copied.rotation,easing:copied.easing});setPlayhead(at)}};
 const generate=()=>{if(!lineId)return;addAutoZoom(lineId,{intensity,easing,zoomOutTime});setDraft(null)};
 const slider=(label,key,min,max,step)=> <label className="vz-control">{label}<output>{Number(values[key]??camera[key]).toFixed(key==='zoom'?2:1)}</output><input type="range" min={min} max={max} step={step} value={values[key]??camera[key]} onChange={e=>edit(key,e.target.value)}/></label>;
 return <div className="camera-panel-wrap">
  <button className={'vz-toggle'+(cameraMode?' on':'')} aria-pressed={cameraMode} onClick={()=>{const next=!cameraMode;setCameraMode(next);window.dispatchEvent(new CustomEvent('valolyrix:camera-mode',{detail:{enabled:next}}));setOpen(true)}}>Camera</button>
  {open&&<section className="vz-panel camera-panel" role="dialog" aria-label="Global camera properties">
   <header><div><b>Global camera</b><small>One transform for photos, lyrics and cutouts</small></div><button onClick={()=>{setOpen(false);setCameraMode(false);window.dispatchEvent(new CustomEvent('valolyrix:camera-mode',{detail:{enabled:false}}))}}>Done</button></header>
   <div className="vz-section-title">CAMERA AT PLAYHEAD · {playhead.toFixed(2)}s</div>
   {slider('Horizontal position','x',-50,150,1)}
   {slider('Vertical position','y',-50,150,1)}
   {slider('Zoom','zoom',.1,5,.05)}
   {slider('Rotation','rotation',-180,180,1)}
   <label className="vz-control">Easing<select value={easing} onChange={e=>setEasing(e.target.value)}>{Object.keys(EASES).map(name=><option key={name}>{name}</option>)}</select></label>
   <div className="vz-word-actions"><button type="button" onClick={record}>Record keyframe</button><button type="button" onClick={()=>{setDraft(null);setCameraMode(!cameraMode);window.dispatchEvent(new CustomEvent('valolyrix:camera-mode',{detail:{enabled:!cameraMode}}))}}>{cameraMode?'Exit camera edit':'Edit in preview'}</button></div>
   <div className="vz-word-actions"><button type="button" disabled={!frames.length} onClick={()=>{const frame=nearestFrame();if(frame)setPlayhead(frame.time)}}>Go to keyframe</button><button type="button" disabled={!frames.length} onClick={()=>{const frame=nearestFrame();if(frame)deleteCameraKeyframe(frame.id)}}>Delete keyframe</button></div>
   <div className="vz-word-actions"><button type="button" disabled={!frames.length} onClick={copy}>Copy keyframe</button><button type="button" disabled={!copied} onClick={paste}>Paste at playhead</button></div>
   <button type="button" onClick={reset}>Reset camera · clear all keyframes</button>
   <div className="vz-section-title">V-ZOOM GENERATOR</div>
   <p className="camera-help">Generate ordinary camera keyframes from a lyric line. Every generated diamond remains editable on the Camera track.</p>
   <label className="vz-control">Lyric line<select value={lineId} onChange={e=>setLineId(e.target.value)}>{lines.map(([id,word])=><option key={id} value={id}>{word.props?.text||word.props?.label||id}</option>)}</select></label>
   <label className="vz-control">Zoom intensity<output>{intensity.toFixed(2)}×</output><input type="range" min="1.05" max="3" step=".05" value={intensity} onChange={e=>setIntensity(Number(e.target.value))}/></label>
   <label className="vz-control">Return duration<output>{zoomOutTime.toFixed(2)}s</output><input type="range" min=".1" max="3" step=".1" value={zoomOutTime} onChange={e=>setZoomOutTime(Number(e.target.value))}/></label>
   <button type="button" disabled={!lines.length} onClick={generate}>Generate camera keyframes</button>
   <small className="camera-count">{frames.length} camera keyframes · {lines.length} lyric lines</small>
  </section>}
 </div>;
}
