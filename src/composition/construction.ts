import {assert} from "../terrain/field.ts";
import {bindingKey,validateSurface,validateSprite,type SurfaceBinding,type SpriteBinding} from "./content-binding.ts";
import {sceneBindings,roomLayout,type ScenePlan,type XY} from "./scene-plan.ts";
import {recordAt,replaceRecord,type SceneRecordRef} from "./scene-hierarchy.ts";
import {doorwayFrame,type RoomTemplate,type RoomInstance,type DoorRef,type Door,type DoorAnchor} from "./room-assembly.ts";
import type {EditCommand} from "./scene-edits.ts";
import type {QualifiedAsset} from "./ai-handoff.ts";
export function availableArtwork(p:ScenePlan,shortlist:readonly QualifiedAsset[],name:(b:QualifiedAsset["binding"])=>string):QualifiedAsset[]{
 const used=sceneBindings(p).flatMap(b=>typeof b==="string"?[]:[{name:name(b),binding:b}]);
 return [...new Map([...used,...shortlist].map(item=>[bindingKey(item.binding),item])).values()].map(item=>structuredClone(item));
}
export function surfaceCommand(ground:SurfaceBinding,road:SurfaceBinding):EditCommand{
 validateSurface(ground);validateSurface(road);assert(bindingKey(ground)!==bindingKey(road),"Choose two distinct surface bindings");
 return {op:"set",field:"materials",value:["diagnostic:a","diagnostic:b",ground,road]};
}
export function spriteCommand(p:ScenePlan,ref:SceneRecordRef,sprite:SpriteBinding):EditCommand{
 assert(ref.collection==="props"||ref.collection==="populations","Select a prop or population");validateSprite(sprite);
 return replaceRecord(ref,{...recordAt(p,ref),asset:sprite});
}
export function roomChoices(p:ScenePlan):{key:string;label:string;template:RoomTemplate;builtIn:boolean}[]{
 const starter:RoomTemplate={id:"starter-hall",size_m:[7,7],wall_height_m:3,wall_thickness_m:.5,doors:[{id:"entry",side:"south",offset_m:0,width_m:3,height_m:2.4}],roof:true};
 return [{key:"builtin",label:"Starter hall · 7 × 7 m",template:starter,builtIn:true},...(p.room_templates??[]).map(t=>({key:"template:"+t.id,label:t.id+" · "+t.size_m.join(" × ")+" m",template:structuredClone(t),builtIn:false}))];
}
export function roomPlacement(p:ScenePlan,key:string,point:XY,turns:number,entrance:string):EditCommand[]{
 const choice=roomChoices(p).find(c=>c.key===key);assert(choice,"Choose a room template");assert([0,1,2,3].includes(turns),"Invalid room orientation");
 const existing=p.room_templates??[],commands:EditCommand[]=[];let template=choice.template;
 if(choice.builtIn){const same=existing.find(t=>JSON.stringify({...t,id:"starter-hall"})===JSON.stringify(template));if(same)template=same;else{let id=template.id,n=1;while(existing.some(t=>t.id===id))id="starter-hall-"+n++;template={...template,id};commands.push({op:"append",collection:"room_templates",value:template});}}
 assert(entrance===""||template.doors.some(d=>d.id===entrance),"Unknown entrance");
 let n=1;while((p.rooms??[]).some(r=>r.id==="room-"+n))n++;
 const instance:RoomInstance={id:"room-"+n,template:template.id,center:point,turns:turns as RoomInstance["turns"],ground_entrances:entrance?[entrance]:[]};
 commands.push({op:"append",collection:"rooms",value:instance});return commands;
}

export function pathCommand(points:readonly XY[],width_m:number):EditCommand{
 assert(points.length>=2&&points.length<=32,"Draw 2–32 path points");assert(points.every((p,i)=>!i||Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>=.5),"Path points must be at least 0.5 m apart");
 return {op:"append",collection:"paths",value:{points:structuredClone(points),width_m}};
}
export type PopulationSettings={radius_m:number;spacing_m:number;density:number;blocking:boolean;region?:string;asset?:SpriteBinding};
export function populationCommand(p:ScenePlan,center:XY,settings:PopulationSettings):EditCommand{
 let n=1;while(p.populations.some(pop=>pop.id==="population-"+n))n++;
 if(settings.asset)validateSprite(settings.asset);
 if(settings.region)assert(p.regions?.some(r=>r.id===settings.region),"Choose an existing region");
 const value={id:"population-"+n,center,radius_m:settings.radius_m,spacing_m:settings.spacing_m,density:settings.density,blocking:settings.blocking,scale_range:[1,1],...(settings.region?{region:settings.region}:{}),...(settings.asset?{asset:settings.asset}:{})};
 return {op:"append",collection:"populations",value};
}

export function openDoorways(p:ScenePlan):DoorAnchor[]{
 const layout=roomLayout(p),occupied=new Set(layout.joins.flatMap(j=>[j.from,j.to]));
 return layout.anchors.filter(a=>!a.ground&&!occupied.has(a));
}
export function snapRoom(p:ScenePlan,key:string,sourceDoor:string,target:DoorRef,entrance:string):EditCommand[]{
 const choice=roomChoices(p).find(c=>c.key===key);assert(choice,"Choose a room template");
 const door=choice.template.doors.find(d=>d.id===sourceDoor);assert(door,"Choose a joining door on the new room");
 const anchor=openDoorways(p).find(a=>a.room===target.room&&a.door===target.door);assert(anchor,"Choose an unassigned existing doorway");
 assert(Math.abs(door.width_m-anchor.width_m)<=1e-6,"Doorway widths must match");
 assert(entrance!==sourceDoor,"Joining door cannot also be a ground entrance");
 const turns=[0,1,2,3].find(t=>{const n=doorwayFrame(choice.template,door,t).normal;return n[0]===-anchor.normal[0]&&n[1]===-anchor.normal[1];});
 assert(turns!==undefined,"No opposing doorway orientation");
 const frame=doorwayFrame(choice.template,door,turns),center:XY=[anchor.threshold[0]-frame.threshold[0],anchor.threshold[1]-frame.threshold[1]];
 const edits=roomPlacement(p,key,center,turns,entrance),created=edits.at(-1);
 assert(created?.op==="append"&&created.collection==="rooms","Missing room placement");
 const instance=created.value as RoomInstance;
 return [...edits,{op:"append",collection:"room_connections",value:{from:target,to:{room:instance.id,door:sourceDoor}}}];
}
export type RoomKitSettings={size_m:XY;wall_height_m:number;wall_thickness_m:number;roof:boolean;door_sides:Door["side"][];door_width_m:number;door_height_m:number};
export function createRoomKit(p:ScenePlan,settings:RoomKitSettings):EditCommand{
 let n=1;while((p.room_templates??[]).some(t=>t.id==="kit-"+n))n++;
 const template:RoomTemplate={id:"kit-"+n,size_m:settings.size_m,wall_height_m:settings.wall_height_m,wall_thickness_m:settings.wall_thickness_m,roof:settings.roof,doors:settings.door_sides.map(side=>({id:side,side,offset_m:0,width_m:settings.door_width_m,height_m:settings.door_height_m}))};
 return {op:"append",collection:"room_templates",value:template};
}
