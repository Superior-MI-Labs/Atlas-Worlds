import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {parseRegion} from "../src/composition/region.ts";
const settings={strength:1,falloff:0};
test("local region captures all fields independently of the source base and inserts transactionally",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld();a.begin("add",2,settings);a.dab([0,0,1]);a.finish(true);
 a.begin("paint",2,settings,{mode:"mix",balance:.25,transition:0});a.dab([0,0,1]);a.finish(true);
 a.begin("scatter",3,settings,undefined,{operation:"place",density:1,spacing_m:1});a.dab([0,0,1]);a.finish(true);
 a.begin("mask",1,settings);a.dab([0,0,1]);a.finish(true);
 const region=a.captureRegion([-4,-4,-3],[4,4,4]),initial=b.snapshot();
 b.insertRegion(JSON.parse(JSON.stringify(region)),[5,0,-3],1);
 const result=b.snapshot();assert.equal(b.diagnostics.undo,1);assert.equal(b.sample([9,4,1]),a.sample([0,0,1]));assert.deepEqual(b.materialSample([9,4,1]),a.materialSample([0,0,1]));assert.equal(b.protectionSample([9,4,1]),a.protectionSample([0,0,1]));assert.equal(b.placements().length,region.placements.length);
 b.replay(true);assert.deepEqual(b.snapshot(),initial);b.replay(false);assert.deepEqual(b.snapshot(),result);assert.deepEqual(TerrainWorld.restore(result).snapshot(),result);
 assert.throws(()=>b.insertRegion(region,[5,0,-3],1),/protected/);assert.deepEqual(b.snapshot(),result);
 assert.throws(()=>b.insertRegion(region,[20,0,-3]),/bounds/);assert.deepEqual(b.snapshot(),result);
 assert.throws(()=>parseRegion({...region,samples:region.samples.slice(1)}),/count/);
});
test("region rejects mismatched resolution and remaps exact material identities",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld(),ref=id=>({kind:"atlas-surface",ref:{kind:"asset",id,archive_sha256:"a".repeat(64)},coverage_m:[2,2]});
 a.begin("paint",2,settings,{mode:"mix",balance:0,transition:0,selection:[ref("grass"),"diagnostic:b"]});a.dab([0,0,0]);a.finish(true);
 b.begin("paint",2,settings,{mode:"mix",balance:0,transition:0,selection:[ref("stone"),"diagnostic:b"]});b.dab([0,0,0]);b.finish(true);
 const r=a.captureRegion([-2,-2,-2],[2,2,2]);assert.throws(()=>new TerrainWorld(2).insertRegion(r,[0,0,0]),/spacing/);
 b.insertRegion(r,[4,4,-2]);assert.deepEqual(b.materialSample([6,6,0]),[0,0,0,10000]);assert.equal(b.materialBindings()[3].ref.id,"grass");
});

test("feathered region preserves boundary, blends weights and geometry, and is atomic",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld();
 a.begin("inflate",4,settings);a.dab([0,0,0]);a.finish(true);
 a.begin("paint",4,settings,{mode:"mix",balance:.25,transition:0});a.dab([0,0,0]);a.finish(true);
 const region=a.captureRegion([-4,-4,-4],[4,4,4]),initial=b.snapshot(),origin=[5,0,-4],boundary=[5,4,0],transition=[6,4,0],core=[9,4,0];
 const oldEdge=b.sample(boundary),oldTransition=b.sample(transition);
 b.insertRegion(region,origin,1,2);
 assert.equal(b.sample(boundary),oldEdge);assert.deepEqual(b.materialSample(boundary),[0,0]);
 assert.equal(b.sample(core),a.sample([0,0,0]));assert.deepEqual(b.materialSample(core),a.materialSample([0,0,0]));
 assert.ok(Math.abs(b.sample(transition)-(oldTransition+a.sample([0,3,0]))/2)<1e-8);
 assert.deepEqual(b.materialSample(transition),[3750,1250]);
 const result=b.snapshot();assert.equal(b.diagnostics.undo,1);b.replay(true);assert.deepEqual(b.snapshot(),initial);b.replay(false);assert.deepEqual(b.snapshot(),result);
 for(const width of [-1,.5,5]){assert.throws(()=>b.insertRegion(region,origin,0,width),/Feather/);assert.deepEqual(b.snapshot(),result);}
});
test("feathered insertion does not touch protected boundary but rejects protected interior",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld(),region=a.captureRegion([-3,-3,-3],[3,3,3]);
 b.begin("mask",1,settings);b.dab([4,3,0]);b.finish(true);
 // x=4 is the boundary; the radius touches x=5 too, so use a separate boundary-only saved mask.
 const saved=b.snapshot();saved.masks=saved.masks.filter(row=>row[0]===4);
 const c=TerrainWorld.restore(saved);c.insertRegion(region,[4,0,-3],0,1);assert.equal(c.protectionSample([4,3,0]),1);
 b.begin("mask",1,settings);b.dab([7,3,0]);b.finish(true);const before=b.snapshot();
 assert.throws(()=>b.insertRegion(region,[4,0,-3],0,1),/protected/);assert.deepEqual(b.snapshot(),before);
});
test("feather imports only core instances and preserves destination boundary instances",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld();a.placeAt([0,0,0],"diagnostic-marker/1");a.placeAt([-4,0,0],"diagnostic-marker/1");
 const r=a.captureRegion([-4,-4,-4],[4,4,4]);const id=b.placeAt([5,4,0],"diagnostic-marker/1"),before=b.snapshot();
 b.insertRegion(r,[5,0,-4],0,2);
 assert.equal(b.placements().length,2);assert.ok(b.placements().some(p=>p.id===id));assert.ok(b.placements().some(p=>p.position[0]===9&&p.position[1]===4));
 b.replay(true);assert.deepEqual(b.snapshot(),before);
});
