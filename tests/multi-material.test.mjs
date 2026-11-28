import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {paintTarget,validatePaint} from "../src/composition/material-weights.ts";
import {parseBrushPreset} from "../src/composition/brush-preset.ts";
const mat=id=>({kind:"atlas-surface",ref:{kind:"asset",id,archive_sha256:"a".repeat(64)},coverage_m:[2,2]});
const selection=[mat("grass"),mat("soil"),mat("rock")],settings={strength:1,falloff:0,pattern:{kind:"value-noise/1",seed:17,scale_m:4,amount:0}};
const mix={mode:"mix",balance:.5,transition:.3,selection,proportions:[.6,.25,.15]};
test("multi-material normalized weights, deterministic pattern partitions, zero contributors",()=>{
 validatePaint(mix,settings);assert.deepEqual(paintTarget(mix,settings,[0,0,0],[2,3,4]),[0,0,6000,2500,1500]);
 const pattern={...mix,mode:"pattern",proportions:[.6,0,.4]};
 for(let x=-20;x<=20;x++){const w=paintTarget(pattern,settings,[x,2,0],[2,3,4]);assert.equal(w.reduce((a,b)=>a+b,0),10000);assert.equal(w[3]??0,0);assert.ok(w.every(n=>n>=0));}
 assert.throws(()=>validatePaint({...mix,proportions:[.5,.5,.5]},settings));assert.throws(()=>validatePaint({...mix,selection:[selection[0],selection[0],selection[1]]},settings));
});
test("multi-material recipes remain one transaction and restore exact bindings",()=>{
 const w=new TerrainWorld(),initial=w.snapshot();
 const recipe=parseBrushPreset({schema:"atlas-worlds-brush/5",tool:"builder",name:"Meadow",mode:"paint",radius_m:3,settings,paint:mix,palette:"atlas/1"},1);
 assert.deepEqual(recipe.paint,mix);w.begin("paint",3,settings,mix);w.dab([0,0,0]);assert.deepEqual(w.materialSample([0,0,0]),[0,0,6000,2500,1500]);w.finish(true);
 const after=w.snapshot();assert.deepEqual(TerrainWorld.restore(after).snapshot(),after);w.replay(true);assert.deepEqual(w.snapshot(),initial);w.replay(false);assert.deepEqual(w.snapshot(),after);
});