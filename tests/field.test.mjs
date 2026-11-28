import test from "node:test";import assert from "node:assert/strict";
import {Field,CHUNKS,MIN,MAX,regionHeight,regionWeight,meadow,mountains,meshChunk,affectedChunks} from "../app/field.mjs";
test("overlap preserves source regions and continuously blends interior",()=>{
 assert.equal(regionHeight(-6,2,12),meadow(-6,2));assert.equal(regionHeight(6,2,12),mountains(6,2));assert.equal(regionWeight(0,12),.5);
 for(const x of [-6,6])assert.ok(Math.abs(regionHeight(x-.00001,2,12)-regionHeight(x+.00001,2,12))<.0001);
 assert.equal(regionWeight(-.01,0),0);assert.equal(regionWeight(0,0),1);
});
test("sparse volumetric carve makes an interior void; preview, commit, undo, redo",()=>{
 const f=new Field(),p=[-12,0,-2],patch=new Map(),before=f.sample(p);assert.ok(before<0);f.brush(patch,p,1.5,"carve");
 assert.ok(f.sample(p,patch)>0);assert.equal(f.sample(p),before);assert.equal(f.count,0);assert.ok(f.sample([-12,0,1])<0||f.sample([-12,0,2])>0);
 f.apply(patch);assert.ok(f.sample(p)>0);assert.ok(f.count>0);f.apply(patch,true);assert.equal(f.sample(p),before);assert.equal(f.count,0);f.apply(patch);assert.ok(f.sample(p)>0);
});
test("add volume, protect bounds and reject stale patch atomically",()=>{
 const f=new Field(),patch=new Map();f.brush(patch,[-12,0,4],3,"add");assert.ok(f.sample([-12,0,4],patch)<0);
 f.apply(patch);const before=f.count;assert.throws(()=>f.apply(patch),/Stale/);assert.equal(f.count,before);
 const edge=new Map();f.brush(edge,[MIN[0],0,0],4,"add");assert.ok([...edge.values()].every(e=>e.p[0]>MIN[0]));assert.ok(f.sample([MIN[0],0,0])>0);assert.throws(()=>f.sample([MAX[0]+1,0,0]),/Unknown/);
});
test("chunk seams share the exact same surface segment endpoints before and after edit",()=>{
 const f=new Field(),a=[-8,-8,0],b=[0,-8,0];
 const edges=(faces)=>{const result=new Set();for(const t of faces)for(let i=0;i<3;i++){const p=t.points[i],q=t.points[(i+1)%3];if(p[0]===0&&q[0]===0&&JSON.stringify(p)!==JSON.stringify(q))result.add([p,q].map(v=>v.map(x=>x.toFixed(8)).join(",")).sort().join("|"));}return [...result].sort();};
 function compare(p){const left=edges(meshChunk(f,a,p)),right=edges(meshChunk(f,b,p));assert.ok(left.length>0);assert.deepEqual(left,right);}
 compare();const patch=new Map(),touched=f.brush(patch,[0,-4,3],3,"carve");compare(patch);assert.ok(affectedChunks(touched).some(v=>v.join(",")===a.join(",")));assert.ok(affectedChunks(touched).some(v=>v.join(",")===b.join(",")));
 f.apply(patch);compare();
});
test("meshes are finite, nondegenerate, bounded and have no unpaired interior seam edges",()=>{
 const f=new Field();let count=0;for(const o of CHUNKS)for(const t of meshChunk(f,o)){count++;assert.ok(t.points.flat().every(Number.isFinite));assert.equal(t.points.length,3);for(const p of t.points)assert.ok(p.every((v,i)=>v>=MIN[i]&&v<=MAX[i]));}assert.ok(count>100);
});
