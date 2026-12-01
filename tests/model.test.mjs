import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fromClient,nudge,distance,known,estimate,toRecord} from '../src/model.mjs';
const size={width:800,height:400};
const points=[{x:.125,y:.2},{x:.625,y:.2},{x:.25,y:.75},{x:.5,y:.75}];
const ctx={size,points,raw:'100',unit:'mm'};
test('known length ratio 400 px to 200 px',()=>{
  const r=estimate(ctx);
  assert.equal(r.state,'ready');assert.equal(r.reference,400);assert.equal(r.target,200);
  assert.equal(r.result,50);assert.equal(r.resultMm,50);
});
test('a non-square image scales axes independently and preserves a diagonal',()=>{
  assert.equal(distance({x:0,y:0},{x:.375,y:1},size),500);
});
test('coordinate transforms remain normalized across display size and scroll',()=>{
  for(const rect of [{left:10,top:210,width:400,height:200},{left:31,top:-200,width:160,height:80}]){
    assert.deepEqual(fromClient(rect.left+rect.width/4,rect.top+rect.height/2,rect),{x:.25,y:.5});
  }
  assert.deepEqual(fromClient(3,410,{left:10,top:20,width:200,height:120}),{x:0,y:1});
  assert.equal(fromClient(1,1,{left:0,top:0,width:0,height:100}),null);
});
test('keyboard nudge uses source pixels and bounds',()=>{
  assert.deepEqual(nudge({x:.5,y:.5},100,-100,size),{x:.625,y:.25});
  assert.deepEqual(nudge({x:.5,y:.5},1000,-1000,size),{x:1,y:0});
});
test('units and localized input',()=>{
  assert.equal(known(' １０．５ '),10.5);
  assert.equal(estimate({...ctx,raw:'10',unit:'cm'}).result,5);
  assert.equal(estimate({...ctx,raw:'.1',unit:'m'}).resultMm,50);
  for(const s of ['-1','0','NaN','Infinity','','1e400','1e-500','1,000'])assert.equal(known(s),null);
});
test('missing, overlapping, short, or remote values never report an unsupported length',()=>{
  assert.equal(estimate({...ctx,size:null}).state,'no-photo');
  assert.equal(estimate({...ctx,points:[...points.slice(0,3),null]}).state,'missing-points');
  assert.equal(estimate({...ctx,points:[points[0],points[0],...points.slice(2)]}).state,'short-reference');
  assert.equal(estimate({...ctx,points:[...points.slice(0,3),points[2]]}).state,'short-target');
  assert.equal(estimate({...ctx,raw:'0'}).state,'invalid-length');
  assert.equal(estimate({...ctx,raw:'1e308',unit:'m'}).state,'range');
  assert.equal(estimate({...ctx,points:[...points.slice(0,3),{x:.26,y:.75}]}).caution,true);
});
test('JSON only holds explicit numeric estimate and snapshot coordinates',()=>{
  const ctxWithPhoto={...ctx,fileName:'private.jpg',dataUrl:'data:image/jpeg',exif:{gps:123}};
  const record=toRecord(estimate(ctx),ctxWithPhoto);
  assert.equal(record.status,'estimate'); assert.equal(record.target.estimate,50);
  assert.doesNotMatch(JSON.stringify(record),/private\.jpg|data:image|gps/i);
  assert.deepEqual(record.shown_image_pixels,size);
  assert.throws(()=>toRecord({state:'missing'},ctx));
});
