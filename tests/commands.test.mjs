import test from "node:test";import assert from "node:assert/strict";
import {World} from "../engine/src/core.mjs";import {uniformShape} from "../engine/src/geometry.mjs";
import {createScene,checkBinding,captureAssembly,validateAssembly,proposeAssembly,proposeTerrain,proposeTerrainSelection,restoreScene,proposeObject,applyProposal,newHistory} from "../app/commands.mjs";
const pin="a".repeat(64),binding={manifest:"https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/demo/test.zip",archive_sha256:pin,asset:"test.region",height_ft:3};
const source=[[-3,0,0],[-2,0,0],[-3,0,1]],anchor=source[0],meta={id:"test",name:"Test alcove"};
test("native capture, object dependency, rotate, atomic history and exact save restore",()=>{
 const w=createScene(),h=newHistory(w);applyProposal(w,h,proposeObject(w,source[1],binding,"chest"));
 const a=captureAssembly(w,source,anchor,meta);assert.equal(a.schema,"smi-hex-prefab/1");assert.deepEqual(a.objects[0].visual.archive_sha256,pin);
 const restored=validateAssembly(JSON.parse(JSON.stringify(a))),p=proposeAssembly(w,restored,[2,0,0],1);
 assert.equal(p.edits.length,3);assert.equal(p.entities.length,1);assert.equal(w.entityCount,1);assert.equal(w.get(2,0,0).material,"air");
 applyProposal(w,h,p);assert.equal(w.entityCount,2);assert.equal(w.get(2,1,0).material,"stone");assert.equal(w.get(2,0,1).material,"stone");
 assert.deepEqual(World.restore(w.snapshot()).snapshot(),w.snapshot());h.undo();assert.equal(w.entityCount,1);assert.equal(w.get(2,0,0).material,"air");h.redo();assert.equal(w.entityCount,2);
});
test("blocked occupied, unknown, stale and component targets leave scene unchanged",()=>{
 const w=createScene(),h=newHistory(w),a=captureAssembly(w,source,anchor,meta);
 assert.throws(()=>proposeAssembly(w,a,anchor,0),/occupied/);assert.throws(()=>proposeAssembly(w,a,[99,99,0],0),/unknown/);
 const p=proposeAssembly(w,a,[2,0,0],0);w.set(2,0,0,{material:"soil",shape:uniformShape(1)});const before=w.snapshot();assert.throws(()=>applyProposal(w,h,p),/blocked|changed/i);assert.deepEqual(w.snapshot(),before);
 w.set(-3,0,0,{material:"stone",shape:uniformShape(2),components:{water:{fill:.5}}});assert.throws(()=>captureAssembly(w,source,anchor,meta),/components/);assert.throws(()=>proposeTerrain(w,source[0],0,"stone"),/component/);
});
test("only exact Atlas URLs and supported bindings; no silent component loss",()=>{
 assert.throws(()=>checkBinding({...binding,manifest:"https://example.com/test.zip"}),/published Atlas/);
 assert.throws(()=>checkBinding({...binding,archive_sha256:undefined}),/digest/);
 assert.throws(()=>checkBinding({...binding,views:Array(6).fill("x")}),/static region/);
 assert.throws(()=>checkBinding({...binding,manifest:"https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/archives/sha256/"+"b".repeat(64)+".zip"}),/digest mismatch/);
 const w=createScene(),a=captureAssembly(w,source,anchor,meta);a.cells[0].components={water:{fill:1}};assert.throws(()=>validateAssembly(a),/Unsupported cell payload/);
});
test("terrain edits use selected material and exact support guards",()=>{
 const w=createScene(),h=newHistory(w);applyProposal(w,h,proposeTerrain(w,[2,0,0],1,"sand"));assert.equal(w.get(2,0,0).material,"sand");
 const p=proposeObject(w,[2,0,0],binding,"test");w.set(2,0,0,{material:"stone",shape:uniformShape(2)});assert.throws(()=>applyProposal(w,h,p),/changed/);assert.equal(w.entityCount,0);
});

test("reject unknown assembly fields rather than silently flattening runtime state",()=>{const w=createScene(),a=captureAssembly(w,source,anchor,meta);a.runtime={health:3};assert.throws(()=>validateAssembly(a),/Unsupported assembly fields/);});

test("multi-cell terrain proposal is atomic, deduplicated and blocked on protected targets",()=>{
 const w=createScene(),h=newHistory(w),cells=[[2,0,0],[2,1,0]];
 const p=proposeTerrainSelection(w,[...cells,cells[0]],1,"sand");assert.equal(p.edits.length,2);
 applyProposal(w,h,p);assert.equal(h.counts.undo,1);for(const a of cells)assert.equal(w.get(...a).material,"sand");
 h.undo();for(const a of cells)assert.equal(w.get(...a).material,"air");
 applyProposal(w,h,proposeObject(w,source[0],binding,"prop"));
 const before=w.snapshot();assert.throws(()=>proposeTerrainSelection(w,[cells[0],source[0]],2,"soil"),/Occupied/);assert.deepEqual(w.snapshot(),before);
});
test("native workbench save reopens with pinned dependencies and rejects hidden unsupported data",()=>{
 const w=createScene(),h=newHistory(w);applyProposal(w,h,proposeObject(w,source[0],binding,"prop"));
 const raw=JSON.parse(JSON.stringify(w.snapshot()));assert.deepEqual(restoreScene(raw).snapshot(),raw);
 const duplicate=structuredClone(raw);duplicate.chunks.push(duplicate.chunks[0]);assert.throws(()=>restoreScene(duplicate),/Incomplete/);
 const invalid=structuredClone(raw);invalid.entities[0].visual.archive_sha256=undefined;assert.throws(()=>restoreScene(invalid),/digest/);
 const outside=structuredClone(raw);outside.chunks.find(c=>c.address.join(",")==="0,0,0").cells.push({local:[15,15,15],value:{material:"stone",shape:uniformShape(2)}});assert.throws(()=>restoreScene(outside),/outside/);
});
