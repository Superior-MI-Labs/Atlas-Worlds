import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {bindingKey} from "../src/composition/content-binding.ts";
const ref=id=>({kind:"asset",id,archive_sha256:"a".repeat(64)});
const mat=id=>({kind:"atlas-surface",ref:ref(id),coverage_m:[2,2]});
const sprite={kind:"atlas-sprite",ref:ref("fern"),height_m:1};
const settings={strength:1,falloff:0};
test("material bindings are immutable and commit atomically with normalized weights",()=>{
 const w=new TerrainWorld(),initial=w.snapshot(),a=mat("grass"),b=mat("rock");
 w.begin("paint",3,settings,{mode:"mix",balance:.25,transition:0,selection:[a,b]});a.coverage_m[0]=10;
 w.dab([0,0,0]);assert.equal(w.materialBindings(false).length,2);assert.equal(w.materialBindings().length,4);w.finish(false);assert.deepEqual(w.snapshot(),initial);
 w.begin("paint",3,settings,{mode:"mix",balance:.25,transition:0,selection:[mat("grass"),b]});w.dab([0,0,0]);w.finish(true);
 const saved=w.snapshot();assert.equal(saved.schema,"atlas-worlds-scene/3");assert.equal(saved.bindings[2].coverage_m[0],2);assert.deepEqual(w.materialSample([0,0,0]),[0,0,7500,2500]);
 w.replay(true);assert.deepEqual(w.snapshot(),initial);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);
 w.begin("paint",3,{strength:.5,falloff:0},{mode:"mix",balance:.5,transition:0,selection:[mat("sand"),mat("moss")]});w.dab([0,0,0]);w.finish(true);
 const mixed=w.materialSample([0,0,0]);assert.equal(mixed.reduce((a,b)=>a+b,0),10000);assert.ok(mixed.slice(2).every(v=>v>0));
 const stale=structuredClone(saved);stale.bindings.pop();assert.throws(()=>TerrainWorld.restore(stale),/binding|palette/i);
});
test("sprite bindings persist exact identity without altering terrain",()=>{
 const w=new TerrainWorld(),initial=w.snapshot();w.begin("scatter",3,settings,undefined,{operation:"place",density:1,spacing_m:1,asset:sprite});w.dab([0,0,0]);w.finish(true);
 assert.ok(w.placements().length>0);assert.ok(w.placements().every(p=>bindingKey(p.definition)===bindingKey(sprite)));
 const saved=w.snapshot();assert.equal(saved.schema,"atlas-worlds-scene/3");assert.deepEqual(saved.samples,initial.samples);
 assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);w.replay(true);assert.deepEqual(w.snapshot(),initial);
});
