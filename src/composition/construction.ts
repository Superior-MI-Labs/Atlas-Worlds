import {assert} from "../terrain/field.ts";
import {bindingKey,validateSurface,validateSprite,type SurfaceBinding,type SpriteBinding} from "./content-binding.ts";
import {sceneBindings,type ScenePlan,type XY} from "./scene-plan.ts";
import {recordAt,replaceRecord,type SceneRecordRef} from "./scene-hierarchy.ts";
import type {RoomTemplate,RoomInstance} from "./room-assembly.ts";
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
