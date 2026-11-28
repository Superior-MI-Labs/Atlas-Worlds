import test from "node:test";import assert from "node:assert/strict";
import {samplePattern,patternInfluence,validatePattern,transitionWeight} from "../src/composition/spatial-pattern.ts";
import {TerrainWorld} from "../src/composition/world.ts";
const p={kind:"value-noise/1",seed:17,scale_m:6,amount:1};
test("world-space noise is bounded, repeatable, continuous and seed-dependent",()=>{
 validatePattern(p);
 const points=Array.from({length:400},(_,i)=>[i*.23-45,Math.sin(i)*5,i*.17-30]);
 const a=points.map(q=>samplePattern(p,q));
 assert.ok(a.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.deepEqual(a,points.map(q=>samplePattern(p,q)));
 assert.notDeepEqual(a,points.map(q=>samplePattern({...p,seed:18},q)));
 for(const x of [-12,-6,0,6,12])assert.ok(Math.abs(samplePattern(p,[x-1e-5,2,3])-samplePattern(p,[x+1e-5,2,3]))<1e-6);
 assert.equal(patternInfluence({...p,amount:0},[1,2,3]),1);
 assert.equal(patternInfluence(undefined,[1,2,3]),1);
 assert.equal(patternInfluence(p,[1,2,3]),samplePattern(p,[1,2,3]));
});
test("shared transitions support hard patches and soft normalized mixing",()=>{
 assert.equal(transitionWeight(.49,.5,0),0);assert.equal(transitionWeight(.5,.5,0),1);
 assert.ok(transitionWeight(.3,.5,.4)<1e-12);assert.equal(transitionWeight(.5,.5,.4),.5);
 assert.ok(Math.abs(transitionWeight(.7,.5,.4)-1)<1e-12);
 let previous=0;
 for(let i=0;i<=100;i++){const w=transitionWeight(i/100,.5,.4);assert.ok(w>=previous&&w<=1);assert.equal((1-w)+w,1);previous=w;}
 assert.throws(()=>transitionWeight(NaN,.5,.4),/Invalid transition/);
 assert.throws(()=>transitionWeight(.5,.5,-1),/Invalid transition/);
});
test("patterned sculpt reuses preview, history and save, and freezes settings",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld(),plain=new TerrainWorld(),zero=new TerrainWorld();
 const mutable={...p};const center=[0,2,0];
 a.begin("add",3,{strength:1,falloff:0,pattern:mutable});mutable.seed=99;
 b.begin("add",3,{strength:1,falloff:0,pattern:p});
 plain.begin("add",3);zero.begin("add",3,{strength:1,falloff:0,pattern:{...p,amount:0}});
 for(const w of [a,b,plain,zero]){w.dab(center);assert.equal(w.diagnostics.edited,0);w.finish(true);}
 assert.deepEqual(a.snapshot(),b.snapshot());assert.notDeepEqual(a.snapshot(),plain.snapshot());assert.deepEqual(zero.snapshot(),plain.snapshot());
 const saved=a.snapshot();assert.ok(saved.samples.length>0);
 a.replay(true);assert.equal(a.diagnostics.edited,0);a.replay(false);assert.deepEqual(a.snapshot(),saved);
 assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);
 a.begin("carve",3,{strength:1,falloff:0,pattern:p});a.dab(center);a.finish(false);assert.deepEqual(a.snapshot(),saved);
});
test("invalid pattern rejected before starting a stroke",()=>{
 const w=new TerrainWorld();
 for(const pattern of [{...p,seed:-1},{...p,scale_m:NaN},{...p,scale_m:1},{...p,amount:1.1},{...p,kind:"unknown"}]){
  assert.throws(()=>w.begin("add",3,{strength:1,falloff:0,pattern}),/pattern/i);assert.equal(w.active,false);
 }
});
