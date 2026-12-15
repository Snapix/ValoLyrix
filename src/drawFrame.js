import { vzoomAt } from './vzoom.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(t,name='linear')=>{t=clamp(t,0,1);if(name==='ease-in')return t*t;if(name==='ease-out')return 1-(1-t)*(1-t);if(name==='ease-in-out')return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;return t};
const baseTransform=clip=>({...clip.transform,...clip.props,...clip.props?.transform});
export function getClipTransformAt(clip,time){
 const base=baseTransform(clip),frames=clip.keyframes||[],keys=['x','y','scale','rotation','opacity'];
 if(!frames.length)return base;
 let low=0,high=frames.length;
 while(low<high){const mid=(low+high)>>1;if(frames[mid].time<=time)low=mid+1;else high=mid}
 const before=frames[low-1],after=frames[low];
 if(!before)return {...base,...Object.fromEntries(keys.filter(k=>frames[0][k]!=null).map(k=>[k,frames[0][k]]))};
 if(!after)return {...base,...Object.fromEntries(keys.filter(k=>before[k]!=null).map(k=>[k,before[k]]))};
 const progress=ease((time-before.time)/Math.max(.001,after.time-before.time),before.easing||'linear');
 return {...base,...Object.fromEntries(keys.filter(k=>before[k]!=null||after[k]!=null).map(k=>{const a=Number(before[k]??base[k]??(k==='opacity'?1:k==='scale'?100:0)),b=Number(after[k]??a);return[k,a+(b-a)*progress]}))};
}
const preparedProjects=new WeakMap();
const decodedImages=new Map();
const textLayouts=new WeakMap();
export function preloadProjectImages(project, cache=decodedImages){
 const pending=[];
 for(const track of project?.tracks||[]) for(const clip of track.clips||[]){const src=clip.src||clip.props?.src||clip.props?.url;if(!src||cache.has(src))continue;const task=fetch(src).then(r=>{if(!r.ok)throw new Error('Image request failed: '+r.status);return r.blob()}).then(blob=>createImageBitmap(blob)).then(bitmap=>{cache.set(src,bitmap);cache.onLoad?.();return bitmap}).catch(error=>{cache.delete(src);console.warn('[ValoLyrix] Image decode failed',error)});cache.set(src,task);pending.push(task)}
 return Promise.all(pending);
}
export function prepareTextLayouts(ctx, project, width, height) {
 const outputWidth=project?.aspect==='16:9'?1920:1080;
 const renderScale=Math.max(.1,Math.min(1,width/outputWidth));
 for(const track of project?.tracks||[]) for(const clip of track.clips||[]) {
  const p=clip.props||{};
  if(!(track.type==='lyrics'||track.type==='text'||p.mediaType==='text'))continue;
  const text=String(p.text||p.label||'');if(!text)continue;
  const fontSize=Math.max(12,Number(p.size||54)*2*renderScale);
  ctx.font=String(p.weight||800)+' '+fontSize+'px "'+(p.font||'Inter')+'"';
  let layouts=textLayouts.get(clip);if(!layouts){layouts=new Map();textLayouts.set(clip,layouts)}
  const key=[text,ctx.font,renderScale,p.style].join('|');
  if(!layouts.has(key)){const measured=ctx.measureText(text).width,pad=['glass','blur','translucent'].includes(p.style)?34*renderScale:0;layouts.set(key,{measured,pad,boxW:Math.min(width*.95,measured+pad*2),boxH:Math.max(42*renderScale,fontSize*1.1)+(pad?24*renderScale:0)})}
 }
}
function prepareProject(project){
 const cached=preparedProjects.get(project);if(cached)return cached;
 const clipsById=new Map(),tracks=[];
 for(const track of project?.tracks||[]){
  const clips=[...(track.clips||[])].sort((a,b)=>a.start-b.start);
  let maxDuration=0,maxTransition=0;
  for(const clip of clips){
   clipsById.set(clip.id,clip);
   maxDuration=Math.max(maxDuration,Number(clip.duration||0));
   maxTransition=Math.max(maxTransition,Number(clip.transitionIn?.duration||clip.props?.transitionIn?.duration||0));
  }
  tracks.push({type:track.type,clips,maxSpan:maxDuration+maxTransition+.1});
 }
 const prepared={tracks:tracks.reverse(),clipsById};
 preparedProjects.set(project,prepared);return prepared;
}
const lowerBound=(clips,time)=>{
 let low=0,high=clips.length;
 while(low<high){const mid=(low+high)>>1;if(clips[mid].start<time)low=mid+1;else high=mid}
 return low;
};
function cameraAt(project,time){
 const track=project?.tracks?.find(t=>t.type==='camera'),clip=track?.clips?.find(c=>time>=c.start&&time<=c.start+c.duration);
 if(!clip)return null;
 const frames=clip.keyframes||[];if(!frames.length||time<frames[0].time||time>frames[frames.length-1].time)return null;
 let low=0,high=frames.length;while(low<high){const mid=(low+high)>>1;if(frames[mid].time<time)low=mid+1;else high=mid}
 if(low===0)return frames[0];
 const a=frames[low-1],b=frames[low]||a,p=ease((time-a.time)/Math.max(.001,b.time-a.time),a.easing||'linear');
 return {zoom:Number(a.zoom??1)+(Number(b.zoom??1)-Number(a.zoom??1))*p,x:Number(a.x??50)+(Number(b.x??50)-Number(a.x??50))*p,y:Number(a.y??53)+(Number(b.y??53)-Number(a.y??53))*p};
}
const transitionAt=(clip,time)=>{const spec=clip.transitionIn||clip.props?.transitionIn||{type:'cut',duration:0},duration=Math.max(0,Number(spec.duration||0));return {type:spec.type||'cut',progress:duration?ease((time-clip.start)/duration,spec.easing||'linear'):1}};
export function drawFrame(ctx,project,time,renderOptions={},legacyHeight,legacyCache){
 const legacy=typeof renderOptions==='number';
 const width=legacy?renderOptions:Number(renderOptions.width||ctx.canvas.width);
 const height=legacy?legacyHeight:Number(camera.height||ctx.canvas.height);
 const cache=legacy?(legacyCache||decodedImages):(renderOptions.cache||decodedImages);
 ctx.save();ctx.clearRect(0,0,width,height);ctx.fillStyle='#11131a';ctx.fillRect(0,0,width,height);
 const vz=vzoomAt(project,time),camera=vz?null:cameraAt(project,time);
 if(vz){const c=vz.camera;ctx.translate(width/2,height/2);ctx.rotate(-c.rot*Math.PI/180);ctx.scale(c.zoom,c.zoom);ctx.translate(-c.x/100*width,-c.y/100*height)}
 if(camera&&camera.zoom>1.001){const fx=Number(camera.x??50)/100*width,fy=Number(camera.y??53)/100*height;ctx.translate(width/2,height/2);ctx.scale(camera.zoom,camera.zoom);ctx.translate(-fx,-fy)}
 const prepared=prepareProject(project);
 const outputWidth=project?.aspect==='16:9'?1920:1080,renderScale=Math.max(.1,Math.min(1,width/outputWidth));
 for(const track of prepared.tracks){
  if(track.type==='audio'||track.type==='camera'||!track.clips.length)continue;
  const clips=track.clips,isVzoomTrack=vz&&(track.type==='lyrics'||track.type==='text'),startIndex=isVzoomTrack?0:lowerBound(clips,time-track.maxSpan);
  for(let index=startIndex;index<clips.length&&clips[index].start<=time;index++){
   const clip=clips[index],nextClip=track.type==='media'?clips[index+1]:null;
   const nextTransition=nextClip?.transitionIn||{duration:0};
   const holdEnd=nextClip&&nextClip.start<=clip.start+clip.duration+.05?nextClip.start+Math.max(0,Number(nextTransition.duration||0)):clip.start+clip.duration;
   const p=clip.props||{},isText=track.type==='lyrics'||track.type==='text'||p.mediaType==='text';
   const isVzoomWord=isVzoomTrack&&Boolean(p.lineId),shot=isVzoomWord?vz.words.get(clip.id):null;
   if(time<clip.start||time>=clip.start+clip.duration)continue;
   if(p.visible===false)continue;
   const linkedPhoto=track.type==='person'&&clip.linkedTo?prepared.clipsById.get(clip.linkedTo):null;
   const tr=getClipTransformAt(clip,time);if(linkedPhoto)Object.assign(tr,getClipTransformAt(linkedPhoto,time));
   const transition=transitionAt(linkedPhoto||clip,time),elapsed=time-clip.start;
   // V-Zoom transforms the camera only. Keep lyric layer transforms in world space.
   let alpha=clamp(Number(tr.opacity??1),0,1),dx=0,dy=0,scale=Number(tr.scale??100)/100;
   if(transition.type==='crossfade')alpha*=transition.progress;
   if(transition.type==='slide')dx=(1-transition.progress)*width*.18;
   if(transition.type==='zoom')scale*=.82+.18*transition.progress;
   const motion=linkedPhoto?.motionPreset||clip.motionPreset;
   if(motion&&motion!=='none'){
    const progress=clamp(elapsed/Math.max(.01,clip.duration),0,1);
    if(motion==='zoom-in')scale*=1+.18*progress;else if(motion==='zoom-out')scale*=1.18-.18*progress;
    else if(motion==='pan-left')dx+=width*.12*(.5-progress);else if(motion==='pan-right')dx+=width*.12*(progress-.5);
    else if(motion==='drift'){dx+=Math.sin(progress*Math.PI*2)*width*.025;dy+=Math.cos(progress*Math.PI*2)*height*.02}
   }
   const x=Number(tr.x??50)/100*width+dx,y=Number(tr.y??50)/100*height+dy,rotation=Number(tr.rotation||0)*Math.PI/180;
   ctx.save();ctx.globalAlpha=alpha;
   // V-Zoom is a footage camera move: keep lyric/text overlays screen-locked.
   if(vz&&isText)ctx.setTransform(1,0,0,1,0,0);
   if(isText){
    const original=String(p.text||p.label||'');if(!original){ctx.restore();continue}
    const progress=clamp(elapsed/Math.max(.001,clip.duration),0,1),mode=p.highlightMode||'fade';
    const text=mode==='typewriter'?original.slice(0,Math.max(1,Math.ceil(original.length*progress))):original;
    if(mode==='pop-in'&&progress<.2)ctx.globalAlpha*=clamp(progress/.2,0,1);if(mode==='fade')ctx.globalAlpha*=clamp(progress/.2,0,1);
    const fontSize=Math.max(12,Number(p.size||54)*2*renderScale*scale);
    ctx.translate(x,y);ctx.rotate(rotation);ctx.font=String(p.weight||800)+' '+fontSize+'px "'+(p.font||'Inter')+'"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    let layouts=textLayouts.get(clip);if(!layouts){layouts=new Map();textLayouts.set(clip,layouts)}const key=[text,ctx.font,renderScale,p.style].join('|');let layout=layouts.get(key);if(!layout){const measured=ctx.measureText(text).width,pad=['glass','blur','translucent'].includes(p.style)?34*renderScale:0;layout={measured,pad,boxW:Math.min(width*.95,measured+pad*2),boxH:Math.max(42*renderScale,fontSize*1.1)+(pad?24*renderScale:0)};layouts.set(key,layout)}const {measured,pad,boxW,boxH}=layout,radius=Math.min(26*renderScale,boxH*.22);
    if(['glass','blur','translucent'].includes(p.style)){ctx.save();ctx.shadowBlur=0;ctx.fillStyle=p.fillColor?(p.fillColor+(p.style==='glass'?'29':p.style==='blur'?'21':'3d')):'rgba(255,255,255,'+(p.style==='glass'?.16:p.style==='blur'?.13:.24)+')';ctx.beginPath();ctx.roundRect(-boxW/2,-boxH/2,boxW,boxH,radius);ctx.fill();if(p.style==='glass'){ctx.strokeStyle='rgba(255,255,255,.36)';ctx.lineWidth=2;ctx.stroke()}ctx.restore()}
    if(p.glow>0){ctx.shadowColor=p.glowColor||'#a78bfa';ctx.shadowBlur=Number(p.glow)*2*renderScale}else{ctx.shadowColor=p.shadow===false?'transparent':(p.shadowColor||'#000');ctx.shadowBlur=p.shadow===false?0:Number(p.shadowBlur??18)*renderScale}
    const fill=p.gradient?ctx.createLinearGradient(-measured/2,0,measured/2,0):null;if(fill){fill.addColorStop(0,p.gradientStart||'#fff');fill.addColorStop(1,p.gradientEnd||'#a78bfa')}
    ctx.fillStyle=fill||p.color||'#fff';if(p.outline){ctx.strokeStyle=p.outlineColor||'#171717';ctx.lineWidth=Number(p.outlineWidth||2)*2*renderScale;ctx.strokeText(text,0,0,width*.9)}ctx.fillText(text,0,0,width*.9);
    if(mode==='karaoke'){ctx.save();ctx.beginPath();ctx.rect(-measured/2,-fontSize/2,measured*progress,fontSize);ctx.clip();ctx.shadowBlur=0;ctx.fillStyle=p.highlightColor||'#c4b5fd';ctx.fillText(text,0,0,width*.9);ctx.restore()}
   }else{
    const src=clip.src||p.src||p.url;if(!src){ctx.restore();continue}
    let image=cache.get(src);if(!image){const pending=fetch(src).then(r=>{if(!r.ok)throw new Error('Image request failed');return r.blob()}).then(blob=>createImageBitmap(blob)).then(bitmap=>{cache.set(src,bitmap);cache.onLoad?.();return bitmap}).catch(error=>{cache.delete(src);console.warn('[ValoLyrix] Image decode failed',error)});cache.set(src,pending);ctx.restore();continue}
    if(typeof image.then==='function'){ctx.restore();continue}
    const iw=image.width,ih=image.height,fit=clip.layerMode==='contain'?Math.min(width/iw,height/ih):Math.max(width/iw,height/ih),w=iw*fit*scale,h=ih*fit*scale;
    ctx.translate(x,y);ctx.rotate(rotation);ctx.filter=Number(p.blur||0)>0?'blur('+(Number(p.blur)*renderScale)+'px)':'none';
    if(transition.type==='wipe'){ctx.beginPath();ctx.rect(-w/2,-h/2,w*transition.progress,h);ctx.clip()}
    ctx.drawImage(image,-w/2,-h/2,w,h);ctx.filter='none';
   }
   ctx.restore();
  }
 }
 ctx.restore();
}
