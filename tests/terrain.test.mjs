import test from "node:test";import assert from "node:assert/strict";
import {ScalarField,affectedChunks,chunkOrigins,MIN,MAX} from "../src/terrain/field.ts";
import {TerrainWorld} from "../src/composition/world.ts";
import {meshChunk} from "../src/terrain/mesh.ts";
test("independent physical field supports a cavity below a solid roof",()=>{
 const w=new TerrainWorld(),p=[-10,-3,0],roof=[-10,-1,0],before=w.sample(p);
 assert.ok(before<0&&w.sample(roof)<0);w.begin("carve",1.25);w.dab(p);
 assert.ok(w.sample(p)>0&&w.sample(p,false)===before&&w.sample(roof)<0);assert.equal(w.diagnostics.edited,0);
 w.finish(true);assert.ok(w.sample(p)>0&&w.diagnostics.edited>0);assert.equal(w.diagnostics.undo,1);
 w.replay(true);assert.equal(w.sample(p),before);assert.equal(w.diagnostics.edited,0);assert.equal(w.diagnostics.blocks,0);
 w.replay(false);assert.ok(w.sample(p)>0);
});
test("continuous stroke is one transaction; cancellation and redo branching",()=>{
 const w=new TerrainWorld(),p=[-6,2,0];assert.ok(w.sample(p)>0);
 w.begin("add",3);w.dab([-9,2,0]);w.dab([-3,2,0]);assert.ok(w.sample(p)<0);
 w.finish(false);assert.ok(w.sample(p)>0);assert.equal(w.diagnostics.undo,0);
 w.begin("add",3);w.dab([-9,2,0]);w.dab([-3,2,0]);w.finish(true);assert.ok(w.sample(p)<0);assert.equal(w.diagnostics.undo,1);
 w.replay(true);assert.ok(w.sample(p)>0);assert.equal(w.diagnostics.redo,1);
 w.begin("add",2);w.dab([6,2,0]);w.finish(true);assert.equal(w.diagnostics.redo,0);
});
test("stale patches are atomic and outer boundary stays empty",()=>{
 const f=new ScalarField(),patch=new Map();f.dab(patch,[-10,2,0],3,"add");f.apply(patch);
 const count=f.count;assert.throws(()=>f.apply(patch),/Stale/);assert.equal(f.count,count);
 const edge=new Map();f.dab(edge,[MIN[0],0,0],3,"add");assert.ok([...edge.values()].every(e=>e.point[0]>MIN[0]));assert.ok(f.sample([MIN[0],0,0])>0);
 assert.throws(()=>f.sample([MAX[0]+1,0,0]),/Unknown/);
});
test("meter spacing affects physical positions, not topology",()=>{
 const a=new ScalarField(1),b=new ScalarField(.5),origin=[-8,0,0];
 const x=meshChunk(a,origin).positions,y=meshChunk(b,origin).positions;
 assert.equal(x.length,y.length);assert.ok(x.length>0);
 for(let i=0;i<x.length;i++)assert.ok(Math.abs(x[i]*.5-y[i])<1e-6);
});
function seam(data,axis,value){
 const edges=new Set(),a=data.positions;
 for(let i=0;i<a.length;i+=9)for(let j=0;j<3;j++){
  const p=Array.from(a.slice(i+j*3,i+j*3+3)),k=(j+1)%3,q=Array.from(a.slice(i+k*3,i+k*3+3));
  if(p[axis]===value&&q[axis]===value&&p.join(",")!==q.join(","))edges.add([p.join(","),q.join(",")].sort().join("|"));
 }
 return [...edges].sort();
}
test("neighbor mesh boundaries agree exactly before, during, and after a crossing edit",()=>{
 const w=new TerrainWorld(),left=[-8,0,0],right=[0,0,0];
 const compare=()=>{const a=seam(meshChunk(w,left),0,0),b=seam(meshChunk(w,right),0,0);assert.ok(a.length>0);assert.deepEqual(a,b);};
 compare();w.begin("add",3);const changed=w.dab([0,2,4]);assert.ok(changed.some(o=>o.join(",")===left.join(",")));assert.ok(changed.some(o=>o.join(",")===right.join(",")));compare();w.finish(true);compare();w.replay(true);compare();
 assert.equal(affectedChunks([[0,0,0]]).length,8);
});
test("mesh output is finite, nondegenerate and bounded",()=>{
 const w=new TerrainWorld();let triangles=0;
 for(const o of chunkOrigins){const m=meshChunk(w,o);assert.equal(m.positions.length,m.colors.length);assert.equal(m.positions.length%9,0);
  for(let i=0;i<m.positions.length;i+=9){
   const a=m.positions.slice(i,i+3),b=m.positions.slice(i+3,i+6),c=m.positions.slice(i+6,i+9);
   const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>0);
   for(let j=0;j<9;j++)assert.ok(Number.isFinite(m.positions[i+j])&&m.positions[i+j]>=MIN[j%3]&&m.positions[i+j]<=MAX[j%3]);
   triangles++;
  }
 }assert.ok(triangles>100);
});
