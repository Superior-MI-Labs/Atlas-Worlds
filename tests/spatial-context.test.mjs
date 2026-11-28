import test from "node:test";import assert from "node:assert/strict";
import {contextInfluence,inclination,rangeInfluence,validateContext} from "../src/composition/spatial-context.ts";
import {TerrainWorld} from "../src/composition/world.ts";
import {sampleGradient} from "../src/terrain/field.ts";
test("physical ranges have hard or soft transitions and reject missing facts",()=>{
 const band={min:2,max:4,feather:2};validateContext({elevation_m:band});
 for(const [x,w] of [[0,0],[1,.5],[2,1],[3,1],[4,1],[5,.5],[6,0]])assert.equal(rangeInfluence(band,x),w);
 assert.equal(rangeInfluence({min:2,feather:0},1.99),0);
 assert.equal(rangeInfluence(band,undefined),undefined);
 assert.equal(contextInfluence({elevation_m:band,inclination_deg:{max:30,feather:10}},{elevation_m:1,inclination_deg:35}),.25);
 assert.equal(contextInfluence({inclination_deg:{max:90,feather:0}},{elevation_m:0}),undefined);
});
test("shared physical field gradient distinguishes upward, vertical and ceiling surfaces",()=>{
 const q=[0,0,0];assert.deepEqual(sampleGradient(p=>2*p[1],[0,0,0],.5),[0,4,0]);
 assert.equal(inclination(sampleGradient(p=>p[1],q,1)),0);
 assert.equal(inclination(sampleGradient(p=>p[0],q,1)),90);
 assert.equal(inclination(sampleGradient(p=>-p[1],q,1)),180);
 assert.ok(Math.abs(inclination(sampleGradient(p=>p[0]+p[1],q,1))-45)<1e-10);
 assert.equal(inclination([0,0,0]),undefined);
});
test("context masks compose with patterns and preserve committed history",()=>{
 const w=new TerrainWorld(),plain=new TerrainWorld(),pattern={kind:"value-noise/1",seed:17,scale_m:6,amount:.5};
 const context={elevation_m:{min:2,feather:0}};
 w.begin("add",3,{strength:1,falloff:0,pattern,context});context.elevation_m.min=20;
 w.dab([0,2,0]);assert.equal(w.diagnostics.edited,0);assert.ok(w.diagnostics.preview>0);w.finish(true);
 const saved=w.snapshot();assert.ok(saved.samples.every(p=>p[1]>=2));
 plain.begin("add",3,{strength:1,falloff:0,pattern});plain.dab([0,2,0]);plain.finish(true);
 assert.ok(plain.snapshot().samples.some(p=>p[1]<2));
 w.replay(true);assert.equal(w.diagnostics.edited,0);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 w.begin("add",2,{strength:1,falloff:0,context:{elevation_m:{min:100,feather:0}}});w.dab([0,2,0]);assert.equal(w.diagnostics.preview,0);w.finish(true);assert.equal(w.diagnostics.undo,1);
});
test("slope mask uses committed field and does not treat unknown or downward as flat",()=>{
 const top=new TerrainWorld(),bottom=new TerrainWorld(),settings={strength:1,falloff:0,context:{inclination_deg:{max:45,feather:0}}};
 top.begin("add",1,settings);top.dab([0,1,0]);assert.ok(top.diagnostics.preview>0);top.finish(false);
 bottom.begin("add",1,settings);bottom.dab([0,-6,0]);assert.equal(bottom.diagnostics.preview,0);bottom.finish(false);
});
test("invalid context is rejected before any transaction",()=>{
 const w=new TerrainWorld();
 for(const context of [{elevation_m:{min:2,max:1,feather:0}},{inclination_deg:{max:181,feather:0}},{elevation_m:{min:0,feather:NaN}},{unknown:{min:0,feather:0}}]){
  assert.throws(()=>w.begin("add",3,{strength:1,falloff:0,context}),/context/i);assert.equal(w.active,false);
 }
});
