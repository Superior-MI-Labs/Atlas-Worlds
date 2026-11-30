import {assert} from "../terrain/field.ts";
import {collections,type Collection,type EditCommand} from "./scene-edits.ts";
import type {ScenePlan} from "./scene-plan.ts";
export type SceneRecord=Record<string,unknown>;
export type SceneRecordRef={collection:Collection;index:number};
export const groupNames:Record<Collection,string>={hills:"Terrain hills",paths:"Paths",regions:"Regions",populations:"Populations",props:"Placed props",structures:"Structures",room_templates:"Room templates",rooms:"Rooms",room_connections:"Room connections",links:"Surface links"};
const order:Collection[]=["regions","hills","paths","populations","props","structures","room_templates","rooms","room_connections","links"];
// The tree is a projection of manifest records, never another world model.
export function recordAt(p:ScenePlan,ref:SceneRecordRef):SceneRecord{
 assert(collections.includes(ref.collection)&&Number.isSafeInteger(ref.index)&&ref.index>=0,"Invalid scene record reference");
 const item=p[ref.collection]?.[ref.index];assert(item,"Scene record no longer exists");return structuredClone(item) as SceneRecord;
}
export function hierarchy(p:ScenePlan,query=""){
 const q=query.trim().toLowerCase();
 return order.map(collection=>({collection,label:groupNames[collection],count:p[collection]?.length??0,items:(p[collection]??[]).map((_,index)=>{
  const ref={collection,index},item=recordAt(p,ref),name=typeof item.name==="string"?item.name:typeof item.id==="string"?item.id:groupNames[collection]+" "+(index+1);
  return {ref,name,detail:typeof item.id==="string"&&item.id!==name?item.id:undefined};
 }).filter(x=>!q||[x.name,x.detail,groupNames[collection]].join(" ").toLowerCase().includes(q))}));
}
export function replaceRecord(ref:SceneRecordRef,value:SceneRecord):EditCommand{return {op:"replace",collection:ref.collection,index:ref.index,value};}
export function removeRecord(ref:SceneRecordRef):EditCommand{return {op:"remove",collection:ref.collection,index:ref.index};}
