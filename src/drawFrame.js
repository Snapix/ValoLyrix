const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(t,name='linear')=>{t=clamp(t,0,1);if(name==='ease-in')return t*t;if(name==='ease-out')return 1-(1-t)*(1-t);if(name==='ease-in-out')return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;return t};
const baseTransform=clip=>({...clip.transform,...clip.props,...clip.props?.transform});
export function getClipTransformAt(clip,time){
 const base=baseTransform(clip),frames=[...(clip.keyframes||[])].sort((a,b)=>a.time-b.time),keys=['x','y','scale','rotation','opacity'];
 if(!frames.length)return base;
 const before=frames.filter(f=>f.time<=time).at(-1),after=frames.find(f=>f.time>time);
 if(!before)return {...base,...Object.fromEntries(keys.filter(k=>frames[0][k]!=null).map(k=>[k,frames[0][k]]))};
 if(!after)return {...base,...Object.fromEntries(keys.filter(k=>before[k]!=null).map(k=>[k,before[k]]))};
 const t=ease((time-before.time)/Math.max(.001,after.time-before.time),before.easing||'linear');
 return {...base,...Object.fromEntries(keys.filter(k=>before[k]!=null||after[k]!=null).map(k=>{const a=Number(before[k]??base[k]??(k==='opacity'?1:k==='scale'?100:0)),b=Number(after[k]??a);return[k,a+(b-a)*t]}))};
}
function cameraAt(project,time){const track=project?.tracks?.find(t=>t.type==='camera');const clip=track?.clips?.find(c=>time>=c.start&&time<=c.start+c.duration);if(!clip)return null;const frames=[...(clip.keyframes||[])].sort((a,b)=>a.time-b.time);if(!frames.length||time<frames[0].time||time>frames[frames.length-1].time)return null;const next=frames.findIndex(f=>f.time>=time);if(next<=0)return frames[0];const a=frames[next-1],b=frames[next],t=ease((time-a.time)/Math.max(.001,b.time-a.time),a.easing||'linear');return {zoom:Number(a.zoom??1)+(Number(b.zoom??1)-Number(a.zoom??1))*t,x:Number(a.x??50)+(Number(b.x??50)-Number(a.x??50))*t,y:Number(a.y??53)+(Number(b.y??53)-Number(a.y??53))*t};}
const transitionAt=(clip,time)=>{const spec=clip.transitionIn||clip.props?.transitionIn||{type:'cut',duration:0},duration=Math.max(0,Number(spec.duration||0));return {type:spec.type||'cut',progress:duration?ease((time-clip.start)/duration,spec.easing||'linear'):1}};
export function drawFrame(ctx,project,time,width,height,cache=new Map()){
 ctx.save();ctx.clearRect(0,0,width,height);ctx.fillStyle='#11131a';ctx.fillRect(0,0,width,height);const camera=cameraAt(project,time);if(camera&&camera.zoom>1.001){const fx=Number(camera.x??50)/100*width,fy=Number(camera.y??53)/100*height;ctx.translate(width/2,height/2);ctx.scale(camera.zoom,camera.zoom);ctx.translate(-fx,-fy)}
 for(const track of [...(project?.tracks||[])].reverse()){
  if(track.type==='audio'||track.type==='camera')continue;
  const orderedClips=track.type==='media'?[...(track.clips||[])].sort((a,b)=>a.start-b.start):(track.clips||[]);
  for(const clip of orderedClips){
   const nextClip=track.type==='media'?orderedClips.find(item=>item.start>=clip.start+clip.duration-.001):null;const nextTransition=nextClip?.transitionIn||{duration:0};const holdEnd=nextClip&&nextClip.start<=clip.start+clip.duration+.05?nextClip.start+Math.max(0,Number(nextTransition.duration||0)):clip.start+clip.duration;if(time<clip.start||time>=holdEnd)continue;
   const p=clip.props||{},isText=track.type==='lyrics'||track.type==='text'||p.mediaType==='text';
   if(p.visible===false)continue;
   const linkedPhoto=track.type==='person'&&clip.linkedTo?project.tracks.flatMap(t=>t.clips).find(c=>c.id===clip.linkedTo):null;const tr=getClipTransformAt(clip,time);if(linkedPhoto)Object.assign(tr,getClipTransformAt(linkedPhoto,time));const transition=transitionAt(linkedPhoto||clip,time),elapsed=time-clip.start;
   let alpha=clamp(Number(tr.opacity??1),0,1),dx=0,dy=0,scale=Number(tr.scale??100)/100;
   if(transition.type==='crossfade')alpha*=transition.progress;
   if(transition.type==='slide')dx=(1-transition.progress)*width*.18;
   if(transition.type==='zoom')scale*=.82+.18*transition.progress;
   const motionPreset=linkedPhoto?.motionPreset||clip.motionPreset;if(motionPreset&&motionPreset!=='none'){
    const t=clamp(elapsed/Math.max(.01,clip.duration),0,1),motion=motionPreset;
    if(motion==='zoom-in')scale*=1+.18*t;else if(motion==='zoom-out')scale*=1.18-.18*t;
    else if(motion==='pan-left')dx+=width*.12*(.5-t);else if(motion==='pan-right')dx+=width*.12*(t-.5);
    else if(motion==='drift'){dx+=Math.sin(t*Math.PI*2)*width*.025;dy+=Math.cos(t*Math.PI*2)*height*.02}
   }
   const x=Number(tr.x??50)/100*width+dx,y=Number(tr.y??50)/100*height+dy,rotation=Number(tr.rotation||0)*Math.PI/180;
   ctx.save();ctx.globalAlpha=alpha;
   if(isText){
    const original=String(p.text||p.label||'');if(!original){ctx.restore();continue}
    const progress=clamp(elapsed/Math.max(.001,clip.duration),0,1),mode=p.highlightMode||'karaoke';
    const text=mode==='typewriter'?original.slice(0,Math.max(1,Math.ceil(original.length*progress))):original;if(mode==='pop-in'&&progress<.2)alpha*=clamp(progress/.2,0,1);if(mode==='fade')alpha*=clamp(progress/.2,0,1);ctx.globalAlpha=alpha;
    const fontSize=Math.max(18,Number(p.size||54)*2*scale);
    ctx.translate(x,y);ctx.rotate(rotation);ctx.font=String(p.weight||800)+' '+fontSize+'px "'+(p.font||'Inter')+'"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    const measured=ctx.measureText(text).width,pad=['glass','blur','translucent'].includes(p.style)?34:0,boxW=Math.min(width*.95,measured+pad*2),boxH=Math.max(42,fontSize*1.1)+(pad?24:0),radius=Math.min(26,boxH*.22);
    if(['glass','blur','translucent'].includes(p.style)){
     ctx.save();ctx.shadowBlur=0;ctx.fillStyle=p.fillColor?(p.fillColor+(p.style==='glass'?'29':p.style==='blur'?'21':'3d')):'rgba(255,255,255,'+(p.style==='glass'?.16:p.style==='blur'?.13:.24)+')';ctx.beginPath();ctx.roundRect(-boxW/2,-boxH/2,boxW,boxH,radius);ctx.fill();if(p.style==='glass'){ctx.strokeStyle='rgba(255,255,255,.36)';ctx.lineWidth=2;ctx.stroke()}ctx.restore();
    }
    if(p.glow>0){ctx.shadowColor=p.glowColor||'#a78bfa';ctx.shadowBlur=Number(p.glow)*2}else{ctx.shadowColor=p.shadow===false?'transparent':(p.shadowColor||'#000');ctx.shadowBlur=p.shadow===false?0:Number(p.shadowBlur??18)}
    const fill=p.gradient?ctx.createLinearGradient(-measured/2,0,measured/2,0):null;if(fill){fill.addColorStop(0,p.gradientStart||'#fff');fill.addColorStop(1,p.gradientEnd||'#a78bfa')}
    ctx.fillStyle=fill||p.color||'#fff';if(p.outline){ctx.strokeStyle=p.outlineColor||'#171717';ctx.lineWidth=Number(p.outlineWidth||2)*2;ctx.strokeText(text,0,0,width*.9)}ctx.fillText(text,0,0,width*.9);
    if(mode==='karaoke'){ctx.save();ctx.beginPath();ctx.rect(-measured/2,-fontSize/2,measured*progress,fontSize);ctx.clip();ctx.shadowBlur=0;ctx.fillStyle=p.highlightColor||'#c4b5fd';ctx.fillText(text,0,0,width*.9);ctx.restore()}
   }else{
    const src=clip.src||p.src||p.url;if(!src){ctx.restore();continue}
    let image=cache.get(src);if(!image){image=new Image();image.onload=()=>cache.onLoad?.();image.src=src;cache.set(src,image)}
    if(!image.complete||!image.naturalWidth){ctx.restore();continue}
    const iw=image.naturalWidth,ih=image.naturalHeight,fit=track.type==='person'||clip.layerMode==='contain'?Math.min(width/iw,height/ih):Math.max(width/iw,height/ih),w=iw*fit*scale,h=ih*fit*scale;
    ctx.translate(x,y);ctx.rotate(rotation);ctx.filter=Number(p.blur||0)>0?'blur('+Number(p.blur)+'px)':'none';
    if(transition.type==='wipe'){ctx.beginPath();ctx.rect(-w/2,-h/2,w*transition.progress,h);ctx.clip()}
    ctx.drawImage(image,-w/2,-h/2,w,h);ctx.filter='none';
   }
   ctx.restore();
  }
 }
 ctx.restore();
}
