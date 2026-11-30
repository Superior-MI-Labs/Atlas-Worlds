import {assert} from "../terrain/field.ts";
import {bindingKey,validateSurface,validateSprite,type SurfaceBinding,type SpriteBinding} from "./content-binding.ts";
import {sceneBindings,type ScenePlan} from "./scene-plan.ts";
import type {SceneSession} from "./scene-edits.ts";
export type QualifiedAsset={name:string;binding:SurfaceBinding|SpriteBinding};
export function qualifiedShortlist(items:readonly QualifiedAsset[],item:QualifiedAsset):QualifiedAsset[]{
 assert(typeof item.name==="string"&&item.name.length>0,"Invalid asset name");if(item.binding.kind==="atlas-surface")validateSurface(item.binding);else validateSprite(item.binding);
 const next=items.filter(x=>bindingKey(x.binding)!==bindingKey(item.binding));assert(next.length<12,"Shortlist is full (12 exact assets)");return [...next,structuredClone(item)];
}
export function aiHandoff(session:SceneSession,instruction:string,assets:readonly QualifiedAsset[]){
 assert(instruction.trim().length>0&&instruction.length<=4000,"Enter a world instruction (1–4000 characters)");
 assert(!session.pending,"Commit or cancel the preview before exporting");
 return {schema:"atlas-worlds-study-ai-request/1",instruction:instruction.trim(),context:session.context(),qualified_assets:structuredClone(assets),planner_instructions:[
 "Return only a JSON edit batch, never executable code or URLs. The user will preview and approve it.",
 "Use schema atlas-worlds-study-edits/1, base_revision equal to context.revision and session_id equal to context.session_id. Up to 32 commands.",
 "Allowed commands: {op:'set',field,value}, {op:'append',collection,value}, {op:'replace',collection,index,value}, {op:'remove',collection,index}. Use the allowlists in context.capabilities. Indexes are zero-based after preceding commands. All changes validate together.",
 "World coordinates are meters, XY horizontal, Z up; study extent is 48 by 32 meters. Feature coordinates must lie in x [-23,23], y [-15,15]. Terrain spacing is 0.5, 1 or 2 m.",
 "Preserve unrelated scene data. Use existing scene records as examples. Hills require center, radius_m, height_m; paths points and width_m; populations center, radius_m, spacing_m, density (0..1), optionally asset, blocking, scale_range, id, region, exclude_regions, max_slope_deg and near:{population,distance_m}.",
 "Regions require {id,name,min:[x,y],max:[x,y],tags:[string]}; population region intersects its circle, exclusion wins, slope is analytic, near references an earlier named population. No arbitrary rule code.",
 "Use only exact bindings already in the scene or qualified_assets; never invent archive hashes. Material palette is ['diagnostic:a','diagnostic:b',groundSurface,pathSurface], distinct exact surfaces, or null to reset. Props require id, point, asset, scale, yaw_deg and blocking.",
 "Room template: {id,size_m:[w,h],wall_height_m,wall_thickness_m,doors:[{id,side:north|east|south|west,offset_m,width_m,height_m}],roof:boolean}; room instance: {id,template,center,turns:0|1|2|3,ground_entrances:[doorId]}; room connection: {from:{room,door},to:{room,door}}. Connected doorways require adjacent opposing equal-width doors with coincident thresholds and floor elevations. Rooms need level sites. Do not invent automatic snapping, stairs, water, lighting, or unsupported systems.",
 "Explicit structures: {center,size_m:[w,h,t],elevation_offset_m,id?,walkable?}; walkable requires id. Explicit surface links: {from:{surface,point:[x,y]},to:{surface,point:[x,y]}}. Only connect actual authorized traversals.",
 "Bounds: at most 12 hills, 8 paths, 8 populations, 24 regions, 32 explicit structures, 64 props, 8 room templates and 8 rooms, 16 room connections, 1024 generated instances. Preserve exact asset identities. Diagnostic markers are permitted without assets."
 ],example_response:{schema:"atlas-worlds-study-edits/1",base_revision:session.revision,session_id:session.id,commands:[{op:"set",field:"name",value:"Revised world"}]}};
}

// Model proposals may use only the exact existing or explicitly qualified bindings.
// Manual manifest import continues to support other verified archive references.
export function validatePlannerAssets(current:ScenePlan,candidate:ScenePlan,assets:readonly QualifiedAsset[]){
 const allowed=new Set([...sceneBindings(current),...assets.map(a=>a.binding)].map(bindingKey));
 for(const b of sceneBindings(candidate))assert(typeof b==="string"||allowed.has(bindingKey(b)),"AI proposed an asset outside the qualified context");
}
