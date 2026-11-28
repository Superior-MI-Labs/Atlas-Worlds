import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {parseBrushPreset} from "../src/composition/brush-preset.ts";
const settings={strength:1,falloff:0,pattern:{kind:"value-noise/1",seed:17,scale_m:4,amount:0}};
const scatter={operation:"place",density:1,spacing_m:2};
const center=[0,0,0];
test("scatter preview, cancel, spacing, repeated stroke and undo use one world transaction",()=>{
 const w=new TerrainWorld(),initial=w.snapshot();
 w.begin("scatter",5,settings,undefined,scatter);w.dab(center);
 assert.equal(w.placements(false).length,0);assert.ok(w.placements().length>0);
 w.finish(false);assert.deepEqual(w.snapshot(),initial);
 w.begin("scatter",5,settings,undefined,scatter);w.dab(center);w.finish(true);
 const saved=w.snapshot(),p=w.placements();assert.ok(p.length>2);
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)assert.ok(Math.hypot(...p[i].position.map((v,k)=>v-p[j].position[k]))>=2);
 w.begin("scatter",5,settings,undefined,scatter);w.dab(center);w.finish(true);assert.deepEqual(w.snapshot(),saved);assert.equal(w.diagnostics.undo,1);
 w.replay(true);assert.deepEqual(w.snapshot(),initial);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);
 const bad=structuredClone(saved);bad.placements.push(bad.placements[0]);assert.throws(()=>TerrainWorld.restore(bad),/duplicate/);
});
test("scatter respects committed elevation, zero density, and supports removal plus paint",()=>{
 const w=new TerrainWorld();
 for(const [s,p] of [[{...settings,context:{elevation_m:{min:100,feather:0}}},scatter],[settings,{...scatter,density:0}]]){
  w.begin("scatter",5,s,undefined,p);w.dab(center);w.finish(true);assert.equal(w.diagnostics.undo,0);
 }
 w.begin("scatter",5,settings,{mode:"mix",balance:.5,transition:0},scatter);w.dab(center);w.finish(true);
 assert.ok(w.diagnostics.placed>0&&w.diagnostics.painted>0);assert.equal(w.diagnostics.undo,1);
 const saved=w.snapshot();w.begin("scatter",5,settings,undefined,{...scatter,operation:"remove"});w.dab(center);w.finish(true);assert.equal(w.diagnostics.placed,0);
 w.replay(true);assert.deepEqual(w.snapshot(),saved);
});
test("scatter recipe is versioned and rejects unsupported composition",()=>{
 const p={schema:"atlas-worlds-brush/2",name:"Markers",mode:"scatter",radius_m:4,settings,scatter};
 assert.deepEqual(parseBrushPreset(p,1),p);
 assert.throws(()=>parseBrushPreset({...p,schema:"atlas-worlds-brush/1"},1));
 assert.throws(()=>parseBrushPreset({...p,mode:"add"},1));
});

test("placements reopen at non-binary sample spacing",()=>{
 const w=new TerrainWorld(.7);w.begin("scatter",3.5,settings,undefined,scatter);w.dab([0,0,0]);w.finish(true);assert.ok(w.diagnostics.placed>0);const saved=w.snapshot();assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);
});
