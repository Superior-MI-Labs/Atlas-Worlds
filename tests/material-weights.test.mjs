import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {meshChunk} from "../src/terrain/mesh.ts";
import {blendWeights,paintTarget,TOTAL} from "../src/composition/material-weights.ts";
const pattern={kind:"value-noise/1",seed:17,scale_m:4,amount:0};
const settings={strength:1,falloff:0,pattern};
const paint={mode:"pattern",balance:.5,transition:.4};
test("weight mixing and shared pattern targets stay normalized",()=>{
 assert.deepEqual(blendWeights([0,0],[6000,4000],.5),[3000,2000]);
 const samples=Array.from({length:200},(_,i)=>paintTarget(paint,settings,[i/3,0,0]));
 assert.ok(samples.every(w=>w[0]+w[1]===TOTAL&&w.every(v=>v>=0)));
 assert.ok(samples.some(w=>w[0]>0&&w[1]>0));assert.ok(new Set(samples.map(w=>w.join())).size>2);
 assert.deepEqual(paintTarget({...paint,mode:"erase"},settings,[0,0,0]),[0,0]);
});
test("paint preview and history preserve geometry and normals",()=>{
 const w=new TerrainWorld(),origin=[0,0,0],before=meshChunk(w,origin),original=w.snapshot();
 w.begin("paint",3,settings,paint);w.dab([2,0,2]);
 assert.equal(w.diagnostics.painted,0);assert.ok(w.diagnostics.paintPreview>0);
 const preview=meshChunk(w,origin);assert.deepEqual(preview.positions,before.positions);assert.deepEqual(preview.normals,before.normals);assert.notDeepEqual(preview.colors,before.colors);
 w.finish(false);assert.deepEqual(w.snapshot(),original);assert.deepEqual(meshChunk(w,origin).colors,before.colors);
 w.begin("paint",3,settings,paint);w.dab([2,0,2]);w.finish(true);
 const saved=w.snapshot();assert.equal(saved.schema,"atlas-worlds-terrain/2");assert.equal(w.diagnostics.undo,1);
 assert.deepEqual(TerrainWorld.restore(JSON.parse(JSON.stringify(saved))).snapshot(),saved);
 w.replay(true);assert.deepEqual(w.snapshot(),original);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 const bad=structuredClone(saved);bad.materials.push(bad.materials[0]);assert.throws(()=>TerrainWorld.restore(bad),/duplicate/);
});
test("composite sculpt and paint share one transaction and context",()=>{
 const w=new TerrainWorld(),before=w.snapshot(),p={...paint,mode:"mix",balance:.25};
 w.begin("add",3,{...settings,context:{elevation_m:{min:1,feather:0}}},p);p.balance=1;
 w.dab([0,2,0]);w.finish(true);
 assert.equal(w.diagnostics.undo,1);assert.ok(w.diagnostics.edited>0&&w.diagnostics.painted>0);
 const saved=w.snapshot();assert.ok(saved.materials.every(row=>row[1]>=1&&row[3]===7500&&row[4]===2500));
 w.replay(true);assert.deepEqual(w.snapshot(),before);w.replay(false);assert.deepEqual(w.snapshot(),saved);
 assert.throws(()=>w.begin("paint",3,settings),/Paint/);assert.equal(w.active,false);
});
test("paint across chunk seams has identical shared vertex colors",()=>{
 const w=new TerrainWorld();w.begin("paint",4,settings,paint);w.dab([0,0,3]);w.finish(true);
 function seam(m){const out=new Map();for(let i=0;i<m.positions.length;i+=3){if(m.positions[i]!==0)continue;const k=[...m.positions.slice(i,i+3)].join(),v=[...m.colors.slice(i,i+3)];if(out.has(k))assert.deepEqual(out.get(k),v);out.set(k,v);}return [...out].sort((a,b)=>a[0].localeCompare(b[0]));}
 const a=seam(meshChunk(w,[-8,0,0])),b=seam(meshChunk(w,[0,0,0]));assert.ok(a.length>0);assert.deepEqual(a,b);
});
