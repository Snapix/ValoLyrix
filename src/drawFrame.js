const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(t,name='linear')=>{t=clamp(t,0,1);if(name==='ease-in')return t*t;if(name==='ease-out')return 1-(1-t)*(1-t);if(name==='ease-in-out')return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;return t};
const baseTransform=(clip)=>({...clip.transform,...clip.props,...clip.props?.transform});
function transformAt(clip,time){
 const base=baseTransform(clip),frames=[...(clip.keyframes||[])].sort((a,b)=>a.time-b.time);
 if(!frames.length)return base;
 const values=['x','y','scale','rotation','opacity'];
 const before=frames.filter(f=>f.time<=time).at(-1),after=frames.find(f=>f.time>time);
 if(!before)return {...base,...Object.fromEntries(values.filter(k=>frames[0][k]!=null).map(k=>[k,frames[0][k]]))};
 if(!after)return {...base,...Object.fromEntries(values.filter(k=>before[k]!=null).map(k=>[k,before[k]]))};
 const t=ease((time-before.time)/Math.max(.001,after.time-before.time),before.easing||'linear');
 return {...base,...Object.fromEntries(values.filter(k=>before[k]!=null||after[k]!=null).map(k=>{const a=Number(before[k]??base[k]??(k==='opacity'?1:k==='scale'?100:0)),b=Number(after[k]??a);return[k,a+(b-a)*t]}))};
}
const activeTransition=(clip,time)=>{const spec=clip.transitionIn||clip.props?.transitionIn||{type:'cut',duration:0};const d=Math.max(0,Number(spec.duration||0));return {type:spec.type||'cut',progress:d?clamp((time-clip.start)/d,0,1):1}};
export function drawFrame(ctx,project,time,width,height,cache=new Map()){
 ctx.save();ctx.clearRect(0,0,width,height);ctx.fillStyle='#11131a';ctx.fillRect(0,0,width,height);
 const tracks=[...(project?.tracks||[])].reverse();
 for(const track of tracks){
  if(track.type==='audio'||track.type==='camera')continue;
  for(const clip of track.clips||[]){
   if(time<clip.start||time>=clip.start+clip.duration)continue;
   const p=clip.props||{},isText=track.type==='lyrics'||track.type==='text'||p.mediaType==='text';
   if(p.visible===false)continue;
   const tr=transformAt(clip,time),transition=activeTransition(clip,time),elapsed=time-clip.start;
   let alpha=clamp(Number(tr.opacity??1),0,1),dx=0,dy=0,scale=Number(tr.scale??100)/100;
   if(transition.type==='crossfade')alpha*=transition.progress;
   if(transition.type==='slide')dx=(1-transition.progress)*width*.18;
   if(transition.type==='zoom')scale*=.82+.18*transition.progress;
   if(transition.type==='wipe'&&transition.progress<=0)continue;
   if(clip.motionPreset&&clip.motionPreset!=='none'){
    const t=clamp(elapsed/Math.max(.01,clip.duration),0,1),motion=clip.motionPreset;
    if(motion==='zoom-in')scale*=1+.18*t;else if(motion==='zoom-out')scale*=1.18-.18*t;else if(motion==='pan-left')dx+=width*.12*(.5-t);else if(motion==='pan-right')dx+=width*.12*(t-.5);else if(motion==='drift'){dx+=Math.sin(t*Math.PI*2)*width*.025;dy+=Math.cos(t*Math.PI*2)*height*.02}
   }
   if(track.type==='person'&&clip.linkedTo){const linked=project.tracks.flatMap(t=>t.clips).find(c=>c.id===clip.linkedTo);if(linked){const parent=transformAt(linked,time);tr.x=parent.x;tr.y=parent.y;tr.scale=parent.scale;tr.rotation=parent.rotation;}}\n   scale=Number(tr.scale??100)/100;const x=(Number(tr.x??50)/100)*width+dx,y=(Number(tr.y??50)/100)*height+dy,rotation=Number(tr.rotation||0)*Math.PI/180;
   ctx.save();ctx.globalAlpha=alpha;
   if(isText){
    const text=String(p.text||p.label||'');if(!text){ctx.restore();continue}
    const fontSize=Math.max(18,Number(p.size||54)*2*scale);ctx.translate(x,y);ctx.rotate(rotation);ctx.font=`${p.weight||800} ${fontSize}px "${p.font||'Inter'}"`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    if(p.shadow!==false){ctx.shadowColor=p.shadowColor||'#000';ctx.shadowBlur=Number(p.shadowBlur??18)}
    ctx.fillStyle=p.gradient?(()=>{const g=ctx.createLinearGradient(-ctx.measureText(text).width/2,0,ctx.measureText(text).width/2,0);g.addColorStop(0,p.gradientStart||'#fff');g.addColorStop(1,p.gradientEnd||'#a78bfa');return g})():(p.color||'#fff');
    if(p.outline){ctx.strokeStyle=p.outlineColor||'#171717';ctx.lineWidth=Number(p.outlineWidth||2)*2;ctx.strokeText(text,0,0,width*.9)}
    ctx.fillText(text,0,0,width*.9);
   }else{
    let src=clip.src||p.src||p.url;
    if(track.type==='person'&&clip.linkedTo){const linked=project.tracks.flatMap(t=>t.clips).find(c=>c.id===clip.linkedTo);if(linked){const parent=transformAt(linked,time);tr.x=parent.x;tr.y=parent.y;tr.scale=parent.scale;tr.rotation=parent.rotation;}}
    if(!src){ctx.restore();continue}
    let image=cache.get(src);if(!image){image=new Image();image.onload=()=>{};image.src=src;cache.set(src,image)}
    if(!image.complete||!image.naturalWidth){ctx.restore();continue}
    const iw=image.naturalWidth,ih=image.naturalHeight,fit=track.type==='person'?Math.min(width/iw,height/ih):Math.max(width/iw,height/ih),w=iw*fit*scale,h=ih*fit*scale;
    ctx.translate(x,y);ctx.rotate(rotation);
    if(transition.type==='wipe'){ctx.beginPath();ctx.rect(-w/2,-h/2,w*transition.progress,h);ctx.clip()}
    ctx.drawImage(image,-w/2,-h/2,w,h);
   }
   ctx.restore();
  }
 }
 ctx.restore();
}
