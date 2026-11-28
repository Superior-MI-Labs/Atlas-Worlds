import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
test("terrain-following instances preserve identity, preview, history and persistence",()=>{
 const w=new TerrainWorld();w.begin("scatter",3,{strength:1,falloff:0},undefined,{operation:"place",density:1,spacing_m:1});w.dab([0,0,0]);w.finish(true);
 const before=w.snapshot(),old=w.placements(false);assert.ok(old.length>0);
 w.begin("inflate",3);w.dab([0,0,0]);assert.ok(w.placements().some((p,i)=>p.position[2]>old[i].position[2]));assert.deepEqual(w.placements(false),old);w.finish(false);assert.deepEqual(w.snapshot(),before);
 w.begin("inflate",3);w.dab([0,0,0]);w.finish(true);const after=w.snapshot();assert.deepEqual(w.placements().map(p=>p.id),old.map(p=>p.id));assert.deepEqual(TerrainWorld.restore(after).snapshot(),after);
 w.replay(true);assert.deepEqual(w.snapshot(),before);w.replay(false);assert.deepEqual(w.snapshot(),after);
});