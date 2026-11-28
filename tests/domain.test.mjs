import test from "node:test";import assert from "node:assert/strict";
import {WorldDomain,legacyToZUp} from "../src/terrain/domain.ts";
import {TerrainWorld} from "../src/composition/world.ts";
import {meshChunk} from "../src/terrain/mesh.ts";
test("physical workspace dimensions are locked and independent of sample spacing",()=>{
 const a=new TerrainWorld(1,[32,32,16]),b=new TerrainWorld(2,[32,32,16]);
 assert.deepEqual(a.domain.dimensions_m,b.domain.dimensions_m);assert.ok(a.domain.chunks.length>b.domain.chunks.length);
 assert.ok(Object.isFrozen(a.domain)&&Object.isFrozen(a.domain.min));
 const triangles=w=>w.domain.chunks.reduce((n,o)=>n+meshChunk(w,o).positions.length/9,0);
 assert.ok(triangles(b)>0&&triangles(b)<triangles(a));
 assert.throws(()=>new WorldDomain(1,[31,32,16]),/align/);assert.throws(()=>new WorldDomain(.5,[64,64,64]),/budget/);
 a.begin("add",2);a.dab([0,0,2]);a.finish(true);assert.deepEqual(TerrainWorld.restore(a.snapshot()).snapshot(),a.snapshot());
});
test("legacy Y-up files migrate to right-handed Z-up without reinterpreting elevation",()=>{
 const old={schema:"atlas-worlds-terrain/1",base:"starter-island/1",spacing:1,samples:[[2,1,3,-.25]]};
 const w=TerrainWorld.restore(old);assert.deepEqual(legacyToZUp([2,1,3]),[2,-3,1]);assert.equal(w.sample([2,-3,1]),-.25);
 const scene=w.snapshot();assert.equal(scene.schema,"atlas-worlds-scene/2");assert.equal(scene.axes,"xyz-z-up");
 assert.deepEqual(scene.samples,[[2,-3,1,-.25]]);
 const painted={schema:"atlas-worlds-terrain/2",base:old.base,spacing:1,samples:old.samples,palette:"diagnostic/1",materials:[[2,1,3,2000,3000]]};
 const prior={schema:"atlas-worlds-scene/1",terrain:painted,placements:[{id:"marker:2,0,3",definition:"diagnostic-marker/1",position:[2,.5,3]}]};
 const next=TerrainWorld.restore(prior);assert.deepEqual(next.materialSample([2,-3,1]),[2000,3000]);assert.deepEqual(next.placements()[0].position,[2,-3,.5]);assert.equal(next.placements()[0].id,"marker:2,-3,0");
 assert.deepEqual(TerrainWorld.restore(next.snapshot()).snapshot(),next.snapshot());
});
