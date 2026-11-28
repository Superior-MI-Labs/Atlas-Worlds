import test from "node:test";import assert from "node:assert/strict";
import {ScalarField,affectedChunks,DEFAULT_DOMAIN} from "../src/terrain/field.ts";
import {TerrainWorld} from "../src/composition/world.ts";
import {meshChunk} from "../src/terrain/mesh.ts";
const {min:MIN,max:MAX,chunks:chunkOrigins}=DEFAULT_DOMAIN;
test("independent physical field supports a cavity below a solid roof",()=>{
 const w=new TerrainWorld(),p=[-10,0,-3],roof=[-10,0,-1],before=w.sample(p);
 assert.ok(before<0&&w.sample(roof)<0);w.begin("carve",1.25);w.dab(p);
 assert.ok(w.sample(p)>0&&w.sample(p,false)===before&&w.sample(roof)<0);assert.equal(w.diagnostics.edited,0);
 w.finish(true);assert.ok(w.sample(p)>0&&w.diagnostics.edited>0);assert.equal(w.diagnostics.undo,1);
 w.replay(true);assert.equal(w.sample(p),before);assert.equal(w.diagnostics.edited,0);assert.equal(w.diagnostics.blocks,0);
 w.replay(false);assert.ok(w.sample(p)>0);
});
test("continuous stroke is one transaction; cancellation and redo branching",()=>{
 const w=new TerrainWorld(),p=[-6,0,2];assert.ok(w.sample(p)>0);
 w.begin("add",3);w.dab([-9,0,2]);w.dab([-3,0,2]);assert.ok(w.sample(p)<0);
 w.finish(false);assert.ok(w.sample(p)>0);assert.equal(w.diagnostics.undo,0);
 w.begin("add",3);w.dab([-9,0,2]);w.dab([-3,0,2]);w.finish(true);assert.ok(w.sample(p)<0);assert.equal(w.diagnostics.undo,1);
 w.replay(true);assert.ok(w.sample(p)>0);assert.equal(w.diagnostics.redo,1);
 w.begin("add",2);w.dab([6,0,2]);w.finish(true);assert.equal(w.diagnostics.redo,0);
});
test("stale patches are atomic and outer boundary stays empty",()=>{
 const f=new ScalarField(),patch=new Map();f.dab(patch,[-10,0,2],3,"add");f.apply(patch);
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
 compare();w.begin("add",3);const changed=w.dab([0,4,2]);assert.ok(changed.some(o=>o.join(",")===left.join(",")));assert.ok(changed.some(o=>o.join(",")===right.join(",")));compare();w.finish(true);compare();w.replay(true);compare();
 assert.equal(affectedChunks([[0,0,0]]).length,8);
});
test("mesh output is finite, nondegenerate and bounded",()=>{
 const w=new TerrainWorld();let triangles=0;
 for(const o of chunkOrigins){const m=meshChunk(w,o);assert.equal(m.positions.length,m.colors.length);assert.equal(m.positions.length,m.normals.length);assert.equal(m.positions.length%9,0);
  for(let i=0;i<m.positions.length;i+=9){
   const a=m.positions.slice(i,i+3),b=m.positions.slice(i+3,i+6),c=m.positions.slice(i+6,i+9);
   const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);assert.ok(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>0);
   for(let j=0;j<9;j++)assert.ok(Number.isFinite(m.positions[i+j])&&m.positions[i+j]>=MIN[j%3]&&m.positions[i+j]<=MAX[j%3]);
   triangles++;
  }
 }assert.ok(triangles>100);
});

test("strength and soft edge affect the same physical add command",()=>{
 const center=[-8,0,2],p=[-6,0,2],hard=new TerrainWorld(),soft=new TerrainWorld(),weak=new TerrainWorld();
 for(const [w,settings] of [[hard,{strength:1,falloff:0}],[soft,{strength:1,falloff:1}],[weak,{strength:.25,falloff:0}]]){
  w.begin("add",3,settings);w.dab(center);w.finish(true);
 }
 assert.ok(hard.sample(p)<soft.sample(p)&&hard.sample(center)<weak.sample(center));assert.equal(hard.sample(center),soft.sample(center));
 assert.throws(()=>hard.begin("smooth",3,{strength:0,falloff:0}),/settings/);
});
test("smooth uses a simultaneous neighborhood and flatten retains first stroke height",()=>{
 const w=new TerrainWorld();w.begin("add",3);w.dab([0,0,3]);w.finish(true);
 const p=[0,0,3],before=w.sample(p);const neighbors=[[1,0,3],[-1,0,3],[0,0,4],[0,0,2],[0,1,3],[0,-1,3]];
 const mean=neighbors.reduce((a,n)=>a+w.sample(n),0)/6;
 w.begin("smooth",2);w.dab(p);assert.equal(w.sample(p),mean);assert.equal(w.sample(p,false),before);w.finish(false);assert.equal(w.sample(p),before);
 w.begin("flatten",2);w.dab([0,0,1]);w.breakStroke();w.dab([6,0,2]);assert.equal(w.sample([6,0,2]),1);
 w.finish(true);w.replay(true);assert.equal(w.sample(p),before);
});
test("save and restore committed sparse samples exactly without mesh or history",()=>{
 const w=new TerrainWorld(.5);w.begin("carve",1.5);w.dab([0,0,-1]);assert.throws(()=>w.snapshot(),/active stroke/);w.finish(true);
 const data=JSON.parse(JSON.stringify(w.snapshot())),next=TerrainWorld.restore(data);
 assert.deepEqual(next.snapshot(),data);assert.equal(next.spacing,.5);assert.equal(next.diagnostics.undo,0);assert.equal(next.sample([0,0,-2]),w.sample([0,0,-2]));
 const bad=structuredClone(data);bad.samples.push(bad.samples[0]);assert.throws(()=>TerrainWorld.restore(bad),/duplicate/);
 assert.throws(()=>TerrainWorld.restore({...data,base:"unknown"}),/Invalid terrain save/);
 assert.throws(()=>TerrainWorld.restore({...data,samples:[[24,0,0,-1]]}),/Invalid or duplicate/);
 assert.throws(()=>TerrainWorld.restore({...data,samples:[[0,0,0,1e30]]}),/Invalid or duplicate/);
});

test("invalid first dab cannot poison the stroke's flatten plane",()=>{
 const w=new TerrainWorld();w.begin("flatten",2);assert.throws(()=>w.dab([0,0,100]),/brush center/);
 assert.equal(w.diagnostics.preview,0);w.dab([0,0,2]);assert.equal(w.sample([0,0,2]),0);w.finish(false);
});

test("cached extraction reduces field reads; planar field normals are physical and outward",()=>{
 let reads=0;const field={spacing:1,domain:DEFAULT_DOMAIN,sample(p){reads++;return p[2]-.37;}};
 const m=meshChunk(field,[0,0,0]);assert.ok(m.positions.length>0);
 // Prior extraction read eight corners per cube: 8*8^3=4096.
 // The halo cache has at most (8+3)^3 slots, even with gradients.
 assert.ok(reads<=11**3,reads);
 for(let i=0;i<m.positions.length;i+=3){assert.ok(Math.abs(m.positions[i+2]-.37)<1e-6);assert.deepEqual([...m.normals.slice(i,i+3)],[0,0,1]);}
});
function boundaryNormals(m,axis,value){
 const entries=new Map();
 for(let i=0;i<m.positions.length;i+=3){
  const p=[...m.positions.slice(i,i+3)];if(p[axis]!==value)continue;
  const n=[...m.normals.slice(i,i+3)],k=p.join(",");
  assert.ok(n.every(Number.isFinite)&&Math.abs(Math.hypot(...n)-1)<1e-6);
  if(entries.has(k))assert.deepEqual(entries.get(k),n);
  entries.set(k,n);
 }
 return [...entries].sort((a,b)=>a[0].localeCompare(b[0]));
}
test("normal halo changes propagate across chunk seams even without geometry changes",()=>{
 const f=new ScalarField(),left=[-8,0,0],right=[0,0,0],point=[1,3,1];
 const before=meshChunk(f,left),other=meshChunk(f,right),a=boundaryNormals(before,0,0),b=boundaryNormals(other,0,0);
 assert.ok(a.length>0);assert.deepEqual(a,b);
 const patch=new Map([[point.join(","),{point,before:f.sample(point),after:f.sample(point)+.75}]]);
 f.apply(patch);
 const changed=affectedChunks([point]);assert.ok(changed.some(o=>o.join(",")===left.join(",")));assert.ok(changed.some(o=>o.join(",")===right.join(",")));
 const next=meshChunk(f,left),nextOther=meshChunk(f,right);assert.deepEqual(next.positions,before.positions);
 assert.notDeepEqual(next.normals,before.normals);
 assert.deepEqual(boundaryNormals(next,0,0),boundaryNormals(nextOther,0,0));
 f.apply(patch,true);assert.deepEqual(meshChunk(f,left).normals,before.normals);
});
