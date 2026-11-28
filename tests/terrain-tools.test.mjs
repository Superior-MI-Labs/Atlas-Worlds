import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {meshChunk} from "../src/terrain/mesh.ts";
const center=[0,0,0],settings={strength:1,falloff:0};
test("mask protects geometry and paint, unmask and clear participate in history",()=>{
 const w=new TerrainWorld(),initial=w.snapshot();
 w.begin("mask",4,settings);w.dab(center);assert.equal(w.protectionSample(center,false),0);assert.equal(w.protectionSample(center),1);w.finish(true);
 const protectedScene=w.snapshot();assert.ok(protectedScene.masks.length>0);
 const old=w.sample(center);w.begin("inflate",2,settings);w.dab(center);w.finish(true);assert.equal(w.sample(center),old);
 w.begin("paint",2,settings,{mode:"mix",balance:.5,transition:0});w.dab(center);w.finish(true);assert.equal(w.diagnostics.painted,0);
 w.begin("scatter",2,settings,undefined,{operation:"place",density:1,spacing_m:1});w.dab(center);w.finish(true);assert.equal(w.diagnostics.placed,0);
 assert.deepEqual(w.snapshot(),protectedScene);assert.equal(w.diagnostics.undo,1);
 w.begin("unmask",2,settings);w.dab(center);w.finish(true);assert.equal(w.protectionSample(center),0);
 const after=w.snapshot();w.replay(true);assert.deepEqual(w.snapshot(),protectedScene);w.replay(false);assert.deepEqual(w.snapshot(),after);
 assert.deepEqual(TerrainWorld.restore(w.snapshot()).snapshot(),after);
 w.clearProtection();assert.equal(w.diagnostics.masked,0);assert.deepEqual(w.snapshot(),initial);w.replay(true);assert.deepEqual(w.snapshot(),after);
});
test("new terrain operators preserve the same preview and history contract",()=>{
 for(const mode of ["inflate","deflate","trim","pinch","roughen"]){
  const w=new TerrainWorld(),initial=w.snapshot();
  w.begin(mode,3,settings);w.dab(center);assert.ok(w.diagnostics.preview>0,mode);assert.equal(w.diagnostics.edited,0);w.finish(false);assert.deepEqual(w.snapshot(),initial);
  w.begin(mode,3,settings);w.dab(center);w.finish(true);const saved=w.snapshot();assert.ok(saved.samples.length>0,mode);
  w.replay(true);assert.deepEqual(w.snapshot(),initial);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 }
});
test("grab is anchored to committed geometry, returning to anchor clears preview",()=>{
 const w=new TerrainWorld();w.begin("add",3);w.dab([0,0,2]);w.finish(true);const before=w.snapshot();
 w.begin("grab",4);w.dab([0,0,2]);assert.equal(w.diagnostics.preview,0);
 w.dab([1,0,2]);assert.ok(w.diagnostics.preview>0);const a=w.sample([1,0,2]);
 w.dab([2,0,2]);w.dab([1,0,2]);assert.equal(w.sample([1,0,2]),a);
 w.dab([0,0,2]);assert.equal(w.diagnostics.preview,0);w.finish(true);assert.deepEqual(w.snapshot(),before);
 w.begin("grab",4);w.dab([0,0,2]);w.dab([2,0,2]);w.finish(true);assert.notDeepEqual(w.snapshot(),before);
 w.replay(true);assert.deepEqual(w.snapshot(),before);
});
test("mask view data does not alter mesh geometry or ordinary material colors",()=>{
 const w=new TerrainWorld(),o=[0,0,0],before=meshChunk(w,o);
 w.begin("mask",4);w.dab([2,2,0]);const m=meshChunk(w,o);
 assert.deepEqual(m.positions,before.positions);assert.deepEqual(m.normals,before.normals);assert.deepEqual(m.colors,before.colors);assert.notDeepEqual(m.maskColors,before.maskColors);w.finish(false);
});
