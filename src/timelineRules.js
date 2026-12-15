export const TRACK_TYPES = Object.freeze({ media: 'image', text: 'text', person: 'subject', audio: 'audio' });
export const clampTime = value => Math.max(0, Number(value) || 0);
export const pointerToTime = (pointerX, trackLeft, scrollLeft, pixelsPerSecond) => clampTime((pointerX - trackLeft + scrollLeft) / Math.max(.001, pixelsPerSecond));
export const timeToPixels = (start, pixelsPerSecond) => Math.max(0, Number(start) || 0) * pixelsPerSecond;
export function acceptsDrop(trackType, item) {
  if (trackType === 'media') return item?.kind === 'external' ? String(item.mime || '').startsWith('image/') : item?.type === 'media';
  if (trackType === 'audio') return item?.kind === 'external' ? String(item.mime || '').startsWith('audio/') : item?.type === 'audio';
  if (trackType === 'text') return item?.type === 'text';
  if (trackType === 'person') return item?.type === 'person';
  return false;
}
export function overlaps(a,b) {
  const aStart=Number(a.start)||0,aEnd=aStart+Math.max(0,Number(a.duration)||0);
  const bStart=Number(b.start)||0,bEnd=bStart+Math.max(0,Number(b.duration)||0);
  const overlap=Math.min(aEnd,bEnd)-Math.max(aStart,bStart);
  if(overlap<=0)return false;
  const transitionDuration=spec=>spec&&spec.type&&spec.type!=='cut'?Math.max(0,Number(spec.duration)||0):0;
  const transition=Math.max(transitionDuration(a.transitionIn),transitionDuration(a.transitionOut),transitionDuration(b.transitionIn),transitionDuration(b.transitionOut));
  return overlap>transition+.001;
}
export function nearestFreeStart(trackClips, desiredStart, duration, movingId=null, transitionDuration=0) {
  const desired=clampTime(desiredStart),span=Math.max(.05,Number(duration)||.05),others=trackClips.filter(c=>c.id!==movingId).slice().sort((a,b)=>a.start-b.start);
  const candidates=[desired,...others.flatMap(c=>[Math.max(0,c.start-span),c.start+c.duration-Math.min(transitionDuration,Math.max(0,transitionDuration))])].sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired));
  for(const candidate of candidates){
    const probe={start:candidate,duration:span,transitionIn:{duration:transitionDuration}};
    if(!others.some(c=>overlaps(probe,c)))return candidate;
  }
  let cursor=desired;
  for(const clip of others){if(cursor+span<=clip.start)return cursor;cursor=Math.max(cursor,clip.start+clip.duration)}
  return cursor;
}
export function snapTime(value, candidates, pixelsPerSecond, thresholdPx=7, disabled=false) {
  if(disabled)return clampTime(value);
  let best=value,bestDistance=thresholdPx;
  for(const candidate of candidates){const distance=Math.abs(candidate-value)*pixelsPerSecond;if(distance<=bestDistance){bestDistance=distance;best=candidate}}
  return clampTime(best);
}
export function placeExternalDrop(track, file, start, id, url) {
  const item={kind:'external',mime:file?.type};
  if(!acceptsDrop(track.type,item))return {ok:false,reason:'This track only accepts '+(track.type==='media'?'photos':track.type==='audio'?'audio':'its own clip type')+'.'};
  const duration=track.type==='media'?5:Math.max(.1,Number(file.duration)||30);
  const clip={id,start:clampTime(start),duration,src:url,transform:{x:50,y:50,scale:100,rotation:0,opacity:1},keyframes:[],transitionIn:{type:'cut',duration:0},props:{label:file.name,src:url,mediaType:track.type==='media'?'image':'audio'}};
  const freeStart=nearestFreeStart(track.clips,clip.start,duration,null,0);
  return {ok:true,clip:{...clip,start:freeStart}};
}
export function removeLinkedClips(project,clipId) {
  const linked=new Set([clipId]);
  for(const track of project.tracks)for(const clip of track.clips)if(clip.linkedTo===clipId||clip.props?.parentId===clipId)linked.add(clip.id);
  for(const track of project.tracks)track.clips=track.clips.filter(c=>!linked.has(c.id));
}
export function moveLinkedClip(project,clipId,patch) {
  const source=project.tracks.flatMap(t=>t.clips).find(c=>c.id===clipId);
  if(!source)return;
  Object.assign(source,patch);
  if(source.type==='person'||source.linkedTo){
    const photoId=source.linkedTo||source.props?.parentId;
    const photo=project.tracks.flatMap(t=>t.clips).find(c=>c.id===photoId);
    if(photo)Object.assign(source,{start:photo.start,duration:photo.duration});
    return;
  }
  for(const track of project.tracks)for(const linked of track.clips)if(linked.linkedTo===clipId||linked.props?.parentId===clipId)Object.assign(linked,{start:source.start,duration:source.duration});
}
export function rippleStart(trackClips, clipId) {
  const target=trackClips.find(c=>c.id===clipId);if(!target)return null;
  return {start:target.start,duration:target.duration};
}

export function getDropStart(pointerX, trackLeft, scrollLeft, pixelsPerSecond, clipOffset = 0, candidates = [], altKey = false) {
  const raw = pointerToTime(pointerX, trackLeft, scrollLeft, pixelsPerSecond) - Math.max(0, Number(clipOffset) || 0);
  return snapTime(raw, candidates, pixelsPerSecond, 7, altKey);
}
export function hasTrackOverlaps(clips, movingId = null) {
  const ordered = (clips || []).filter(clip => clip.id !== movingId).slice().sort((a,b)=>a.start-b.start);
  for (let i=1;i<ordered.length;i++) if (overlaps(ordered[i-1], ordered[i])) return true;
  return false;
}
export function isValidDropPosition(clips, start, duration, movingId = null) {
  const candidate = { id: movingId || '__candidate__', start: clampTime(start), duration: Math.max(.05, Number(duration) || .05) };
  return !(clips || []).some(clip => clip.id !== movingId && overlaps(candidate, clip));
}
