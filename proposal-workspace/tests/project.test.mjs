import test from 'node:test';
import assert from 'node:assert/strict';
import { validPose,settings } from '../src/project.mjs';
const view={name:'Stage',position:[0,1,3],target:[0,1,0],source:'custom'};
const basic={title:'Framework',subtitle:'Review',sections:[{heading:'HSE',body:'Site checks'}],views:[view],images:[]};
const stored={views:[{...view,source:'blender'}],images:[{id:'a',ext:'jpg',kind:'render'},{id:'b',ext:'jpg',kind:'panorama'}]};
test('accepts finite, distinct camera coordinates',()=>{
  assert.ok(validPose(view));
  assert.equal(validPose({...view,position:view.target}),false);
  assert.equal(validPose({...view,position:[0,1,Infinity]}),false);
});
test('reorders and renames known assets while preserving metadata',()=>{
  const saved=settings({...basic,images:[{id:'b',title:'Revised',kind:'render'},{id:'a',title:'Entry'}]},stored);
  assert.deepEqual(saved.images.map(({id,kind,title})=>[id,kind,title]),[['b','panorama','Revised'],['a','render','Entry']]);
  assert.deepEqual(saved.views.map(v=>v.source),['blender','custom']);
});
test('rejects unknown image IDs, foreign camera sources and invalid technical sections',()=>{
  assert.throws(()=>settings({...basic,images:[{id:'unknown',title:'Unknown'}]},stored));
  assert.throws(()=>settings({...basic,images:[{id:'a',title:'A'},{id:'a',title:'B'}]},stored));
  assert.throws(()=>settings({...basic,views:[{...view,source:'blender'}]},stored));
  assert.throws(()=>settings({...basic,sections:[null]},stored));
});
