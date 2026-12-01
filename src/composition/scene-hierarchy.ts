import {assert} from "../terrain/field.ts";
import {collections,type Collection,type EditCommand} from "./scene-edits.ts";
import {sceneStructures,regionContains,type ScenePlan,type XY} from "./scene-plan.ts";
export type SceneRecord=Record<string,unknown>;
export type SceneRecordRef={collection:Collection;index:number};
export const groupNames:Record<Collection,string>={hills:"Terrain hills",paths:"Paths",regions:"Regions",populations:"Populations",props:"Placed props",structures:"Structures",room_templates:"Room templates",rooms:"Rooms",room_connections:"Room connections",links:"Surface links",surface_layers:"Material layers"};
const order:Collection[]=["regions","hills","paths","surface_layers","populations","props","structures","room_templates","rooms","room_connections","links"];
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

export function placementRecord(p:ScenePlan,id:string):SceneRecordRef|undefined{
 if(id.startsWith("prop:")){const index=(p.props??[]).findIndex(prop=>prop.id===id.slice(5));return index<0?undefined:{collection:"props",index};}
 if(id.startsWith("study:")){const token=id.split(":")[1],index=p.populations.findIndex((pop,i)=>String(pop.id??i)===token);return index<0?undefined:{collection:"populations",index};}
 return undefined;
}
export function structureRecord(p:ScenePlan,index:number):SceneRecordRef|undefined{
 if(!Number.isSafeInteger(index)||index<0)return undefined;
 const part=sceneStructures(p)[index];if(!part)return undefined;
 if(index<p.structures.length)return {collection:"structures",index};
 if("room" in part){const room=(p.rooms??[]).findIndex(r=>r.id===part.room);if(room>=0)return {collection:"rooms",index:room};}
 return undefined;
}
export function regionRecord(p:ScenePlan,point:XY):SceneRecordRef|undefined{
 const match=(p.regions??[]).map((region,index)=>({region,index,area:(region.max[0]-region.min[0])*(region.max[1]-region.min[1])})).filter(x=>regionContains(x.region,...point)).sort((a,b)=>a.area-b.area||a.index-b.index)[0];
 return match?{collection:"regions",index:match.index}:undefined;
}
export function placePropCommand(p:ScenePlan,ref:SceneRecordRef,point:XY,duplicate:boolean):EditCommand{
 assert(ref.collection==="props","Select an explicitly placed prop");const source=p.props?.[ref.index];assert(source,"Prop no longer exists");
 if(!duplicate)return replaceRecord(ref,{...source,point:[...point]});
 assert(Math.hypot(source.point[0]-point[0],source.point[1]-point[1])>=.5,"Choose a different destination");
 let n=1;while(p.props!.some(prop=>prop.id==="prop-copy-"+n))n++;
 return {op:"append",collection:"props",value:{...source,id:"prop-copy-"+n,point:[...point]}};
}

export type ReviewChange={label:string;detail:string};
// A record multiset avoids treating a shifted array index as an independent edit.
// Identity changes/order changes still show as changed groups; no new history store.
export function sceneReview(before:ScenePlan,after:ScenePlan):ReviewChange[]{
 const changes:ReviewChange[]=[];
 for(const field of ["name","seed","spacing_m"] as const)if(before[field]!==after[field])changes.push({label:field.replaceAll("_"," "),detail:String(before[field])+" → "+String(after[field])});
 if(JSON.stringify(before.materials)!==JSON.stringify(after.materials))changes.push({label:"Materials",detail:(before.materials?.length??2)+" → "+(after.materials?.length??2)+" palette entries; bindings changed"});
 for(const collection of collections){
  const a=before[collection]??[],b=after[collection]??[],aa=a.map(x=>JSON.stringify(x)),bb=b.map(x=>JSON.stringify(x));
  if(JSON.stringify(aa)===JSON.stringify(bb)&&Object.hasOwn(before,collection)===Object.hasOwn(after,collection))continue;
  const remaining=[...bb];let unmatched=0;for(const key of aa){const i=remaining.indexOf(key);if(i<0)unmatched++;else remaining.splice(i,1);}
  const label=groupNames[collection],detail=a.length+" → "+b.length+" records"+(unmatched||remaining.length?" · "+unmatched+" previous / "+remaining.length+" proposed entries differ":" · order or optional collection presence changed");
  changes.push({label,detail});
 }
 return changes;
}
