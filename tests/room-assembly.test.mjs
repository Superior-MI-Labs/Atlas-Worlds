import test from "node:test";import assert from "node:assert/strict";
import {examples,parseScenePlan,roomLayout,buildStructures,structureBase} from "../src/composition/scene-plan.ts";
import {projectGameplay,findRoute} from "../src/composition/gameplay-projection.ts";
test("template instances compile independent rotated rooms, actual gaps and visual-only roof visibility",()=>{
 const p=parseScenePlan(examples.rooms),layout=roomLayout(p);assert.equal(p.room_templates.length,1);assert.equal(layout.anchors.length,2);assert.equal(layout.links.length,2);assert.equal(layout.parts.filter(b=>b.role==="floor").length,2);
 assert.equal(layout.parts.filter(b=>b.role==="roof").length,2);assert.equal(buildStructures(p).length-buildStructures(p,false).length,2);
 const west=layout.anchors.find(a=>a.room==="west"),east=layout.anchors.find(a=>a.room==="east");assert.ok(west.outside[1]<west.inside[1]&&east.outside[1]>east.inside[1]);
 for(const a of layout.anchors){const x=(a.inside[0]+a.outside[0])/2,y=(a.inside[1]+a.outside[1])/2;assert.ok(!layout.parts.some(b=>b.room===a.room&&b.role==="wall"&&Math.abs(x-b.center[0])<b.size_m[0]/2&&Math.abs(y-b.center[1])<b.size_m[1]/2));}
 for(const grid of ["square","hex"]){const g=projectGameplay(p,grid,1);assert.equal(g.unresolved_links,0);assert.equal(g.links.length,2);const a=g.cells.find(c=>c.surface==="room-west-floor"),b=g.cells.find(c=>c.surface==="room-east-floor");assert.ok(a&&b&&findRoute(g,a.id,b.id).length>0);}
 assert.deepEqual(roomLayout(p),roomLayout(parseScenePlan(p)));
});
test("reject malformed templates, overlapping rooms and unknown entrance IDs",()=>{const p=structuredClone(examples.rooms);assert.throws(()=>parseScenePlan({...p,rooms:[p.rooms[0],{...p.rooms[1],center:p.rooms[0].center}]}),/overlap/);assert.throws(()=>parseScenePlan({...p,rooms:[{...p.rooms[0],ground_entrances:["missing"]}]}),/entrance/);assert.throws(()=>parseScenePlan({...p,room_templates:[{...p.room_templates[0],doors:[{...p.room_templates[0].doors[0],width_m:12}]}]}),/doorway/);assert.throws(()=>parseScenePlan({...p,hills:[{center:[-9,6],radius_m:8,height_m:4}]}),/level site/);});

test("aligned named doors connect rooms without duplicating geometry or adding a ground entrance",()=>{
 const p=parseScenePlan(examples.connected),layout=roomLayout(p);assert.equal(layout.joins.length,1);assert.equal(layout.links.length,2);
 const j=layout.joins[0];assert.deepEqual(j.from.threshold,j.to.threshold);assert.equal(j.from.floor_z,j.to.floor_z);
 for(const kind of ["square","hex"]){const g=projectGameplay(p,kind,1),a=g.cells.find(c=>c.surface==="room-common-floor"),b=g.cells.find(c=>c.surface==="room-guest-floor");
 assert.equal(g.unresolved_links,0);assert.ok(a&&b&&findRoute(g,a.id,b.id).length>0);
 const isolated=projectGameplay({...p,room_connections:[]},kind,1);assert.deepEqual(findRoute(isolated,a.id,b.id),[]);
 }
 assert.deepEqual(roomLayout({...p,room_connections:[]}).parts,layout.parts);
});
test("reject noncoincident, incompatible, repeated and ground-assigned doors",()=>{
 const p=structuredClone(examples.connected),c=p.room_connections[0];
 assert.throws(()=>parseScenePlan({...p,rooms:[p.rooms[0],{...p.rooms[1],center:[5.5,0]}]}),/thresholds/);
 assert.throws(()=>parseScenePlan({...p,rooms:[p.rooms[0],{...p.rooms[1],turns:0}]}),/opposite/);
 assert.throws(()=>parseScenePlan({...p,room_connections:[c,c]}),/assigned/);
 assert.throws(()=>parseScenePlan({...p,rooms:[{...p.rooms[0],ground_entrances:["passage"]},p.rooms[1]]}),/assigned/);
 assert.throws(()=>parseScenePlan({...p,room_connections:[{...c,to:{room:"guest",door:"missing"}}]}),/Unknown doorway/);
 const coarse=projectGameplay(p,"hex",3);assert.ok(coarse.unresolved_links>0);
});
