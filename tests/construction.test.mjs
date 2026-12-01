import test from "node:test";import assert from "node:assert/strict";
import {examples,roomLayout} from "../src/composition/scene-plan.ts";import {SceneSession} from "../src/composition/scene-edits.ts";import {roomPlacement,availableArtwork,surfaceCommand,spriteCommand,openDoorways,snapRoom,createRoomKit} from "../src/composition/construction.ts";
const ref=id=>({kind:"asset",id,archive_sha256:"a".repeat(64)}),surface=id=>({kind:"atlas-surface",ref:ref(id),coverage_m:[2,2]}),sprite=id=>({kind:"atlas-sprite",ref:ref(id),height_m:1});
const apply=(s,commands)=>s.propose({schema:"atlas-worlds-study-edits/1",base_revision:s.revision,session_id:s.id,commands});
test("room placement creates one reusable definition and validates complete batch",()=>{const s=new SceneSession({...examples.rooms,rooms:[],room_templates:[]}),first=apply(s,roomPlacement(s.current,"builtin",[-8,0],0,"entry"));assert.equal(first.room_templates.length,1);assert.equal(roomLayout(first).anchors.length,1);s.replace(first);const second=apply(s,roomPlacement(s.current,"builtin",[8,0],2,"entry"));assert.equal(second.room_templates.length,1);assert.equal(second.rooms.length,2);assert.throws(()=>apply(s,roomPlacement(s.current,"builtin",[-8,0],0,"entry")),/overlap/);assert.equal(s.current.rooms.length,1);});
test("artwork shelf deduplicates exact bindings; targeted swaps preserve unrelated records",()=>{const p={...examples.regional,materials:["diagnostic:a","diagnostic:b",surface("grass"),surface("road")],populations:examples.regional.populations.map((p,i)=>({...p,asset:sprite("tree"+i)}))},s=new SceneSession(p);const list=availableArtwork(p,[{name:"Tree",binding:sprite("tree0")}],b=>b.ref.id);assert.equal(list.length,4);const changed=apply(s,[spriteCommand(p,{collection:"populations",index:0},sprite("fern"))]);assert.equal(changed.populations[0].asset.ref.id,"fern");assert.deepEqual(changed.populations[1],p.populations[1]);const painted=apply(s,[surfaceCommand(surface("sand"),surface("stone"))]);assert.deepEqual(painted.populations,p.populations);assert.throws(()=>surfaceCommand(surface("grass"),surface("grass")),/distinct/);});

test("structured kit authoring and snapping reuse compiler, rotated dimensions and explicit connections",()=>{
 const s=new SceneSession({...examples.rooms,rooms:[],room_templates:[]});
 const kit=createRoomKit(s.current,{size_m:[8,6],wall_height_m:3,wall_thickness_m:.5,roof:true,door_sides:["south","east"],door_width_m:3,door_height_m:2.4});
 s.replace(apply(s,[kit]));s.replace(apply(s,roomPlacement(s.current,"template:kit-1",[-4,0],0,"south")));
 assert.equal(openDoorways(s.current).length,1);
 const edits=snapRoom(s.current,"template:kit-1","south",{room:"room-1",door:"east"},"");
 const joined=apply(s,edits);assert.equal(joined.room_templates.length,1);assert.equal(joined.rooms.length,2);assert.equal(joined.rooms[1].turns,3);
 assert.deepEqual(joined.rooms[1].center,[3,0]);assert.equal(roomLayout(joined).joins.length,1);
 assert.deepEqual(joined.rooms[0],s.current.rooms[0]);assert.equal(s.current.rooms.length,1);
 s.stage(joined,s.revision);s.cancel();assert.equal(s.current.rooms.length,1);s.stage(joined,s.revision);s.commit();assert.equal(s.current.rooms.length,2);s.travel(false);assert.equal(s.current.rooms.length,1);
});
test("snapping rejects occupied and ground anchors, incompatible widths and invalid sites without mutation",()=>{
 const s=new SceneSession(examples.connected);
 assert.throws(()=>snapRoom(s.current,"builtin","entry",{room:"common",door:"passage"},""),/unassigned/);
 assert.throws(()=>snapRoom(s.current,"builtin","entry",{room:"common",door:"entry"},""),/unassigned/);
 assert.throws(()=>snapRoom(s.current,"builtin","entry",{room:"guest",door:"entry"},"entry"),/ground entrance/);
 const bad=apply(s,[createRoomKit(s.current,{size_m:[7,7],wall_height_m:3,wall_thickness_m:.5,roof:true,door_sides:["east"],door_width_m:2,door_height_m:2.4})]);
 assert.throws(()=>snapRoom(bad,"template:kit-1","east",{room:"guest",door:"entry"},""),/widths/);
 assert.throws(()=>apply(s,[createRoomKit(s.current,{size_m:[5,5],wall_height_m:3,wall_thickness_m:.5,roof:true,door_sides:["east"],door_width_m:6,door_height_m:2.4})]),/opening/);
 const edge=new SceneSession({...examples.rooms,rooms:[{id:"edge",template:"hall",center:[0,-11],turns:0,ground_entrances:[]}]});
 assert.throws(()=>apply(edge,snapRoom(edge.current,"builtin","entry",{room:"edge",door:"entry"},"")),/bounds/);
 assert.equal(edge.current.rooms.length,1);
});

test("shared room template edits preserve connections or reject atomically",()=>{
 const s=new SceneSession(examples.connected),before=s.current,t=before.room_templates[0];
 const update=value=>apply(s,[{op:"replace",collection:"room_templates",index:0,value}]);
 const changed=update({...t,doors:t.doors.map(d=>({...d,height_m:2.5}))});
 assert.equal(roomLayout(changed).joins.length,1);assert.deepEqual(changed.rooms,before.rooms);
 assert.throws(()=>update({...t,doors:t.doors.filter(d=>d.id!=="passage")}),/Unknown doorway/);
 assert.deepEqual(s.current,before);
 s.stage(changed,s.revision);s.commit();s.travel(false);assert.deepEqual(s.current,before);
});
