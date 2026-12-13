import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptsDrop, nearestFreeStart, placeExternalDrop } from './timelineRules.js';

test('rule 3: tracks reject files and clips of the wrong type',()=>{
  assert.equal(acceptsDrop('media',{kind:'external',mime:'image/jpeg'}),true);
  assert.equal(acceptsDrop('media',{kind:'external',mime:'video/mp4'}),false);
  assert.equal(acceptsDrop('audio',{kind:'external',mime:'audio/mpeg'}),true);
  assert.equal(acceptsDrop('text',{type:'media'}),false);
  assert.equal(acceptsDrop('person',{type:'text'}),false);
});
test('rule 4: conflicting drops move to the nearest free slot',()=>{
  const clips=[{id:'a',start:0,duration:5},{id:'b',start:10,duration:5}];
  assert.equal(nearestFreeStart(clips,2,3),5);
  assert.equal(nearestFreeStart(clips,11,2),8);\n  assert.equal(nearestFreeStart([{id:'a',start:0,duration:5,transitionOut:{type:'crossfade',duration:1}}],4.5,2),4.5);
});
test('rule 8: dropping an external photo places it on the Media track at the requested time',()=>{
  const track={type:'media',clips:[]};
  const file={name:'photo.jpg',type:'image/jpeg'};
  const result=placeExternalDrop(track,file,12,'photo-1','blob:photo');
  assert.equal(result.ok,true);
  assert.equal(result.clip.start,12);
  assert.equal(result.clip.src,'blob:photo');
  assert.equal(result.clip.props.mediaType,'image');
  assert.equal(placeExternalDrop({type:'text',clips:[]},file,12,'bad','blob:photo').ok,false);
});
