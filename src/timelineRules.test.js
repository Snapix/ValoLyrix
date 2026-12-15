import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptsDrop, nearestFreeStart, placeExternalDrop, getDropStart, hasTrackOverlaps, isValidDropPosition } from './timelineRules.js';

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
  assert.equal(nearestFreeStart(clips,11,2),8);
  assert.equal(nearestFreeStart([{id:'a',start:0,duration:5,transitionOut:{type:'crossfade',duration:1}}],4.5,2),4.5);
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

test('timeline clips do not overlap after automatic placement',()=>{
  const clips=[{id:'a',start:0,duration:4},{id:'b',start:8,duration:3}];
  const start=nearestFreeStart(clips,2,2);
  assert.equal(start,4);
  assert.equal(isValidDropPosition(clips,start,2),true);
  assert.equal(hasTrackOverlaps([...clips,{id:'c',start,duration:2}]),false);
});
test('overlap validation detects invalid placements',()=>{
  const clips=[{id:'a',start:2,duration:5},{id:'b',start:8,duration:2}];
  assert.equal(isValidDropPosition(clips,4,2),false);
  assert.equal(hasTrackOverlaps([...clips,{id:'c',start:6,duration:3}]),true);
});
test('drop position maps pointer coordinates, scroll and clip grab offset correctly',()=>{
  assert.equal(getDropStart(260,100,80,20,1.5),10.5);
  assert.equal(getDropStart(260,100,80,20,1.5,[10.4],false),10.4);
  assert.equal(getDropStart(260,100,80,20,1.5,[10],true),10.5);
});
