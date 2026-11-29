import {assert} from "../terrain/field.ts";
import {parseBrushPreset,type BrushPreset} from "./brush-preset.ts";
import {scatterBindings} from "./placements.ts";
export const MAX_LAYERS=8;
export type DynamicLayer=Readonly<{enabled:boolean;preset:BrushPreset}>;
export type DynamicRecipe=Readonly<{schema:"atlas-worlds-dynamic-brush/1";name:string;layers:readonly DynamicLayer[]}>;
export type SavedBrush=BrushPreset|DynamicRecipe;
export const phase=(p:BrushPreset)=>p.mode==="scatter"?2:p.mode==="paint"?1:0;
export function parseDynamicRecipe(raw:unknown,spacing:number):DynamicRecipe{
 const r=raw as DynamicRecipe;
 assert(r&&r.schema==="atlas-worlds-dynamic-brush/1"&&Object.keys(r).length===3&&typeof r.name==="string"&&r.name.trim()===r.name&&r.name.length>0&&r.name.length<=80&&!/[\x00-\x1f\x7f]/.test(r.name)&&Array.isArray(r.layers)&&r.layers.length>=1&&r.layers.length<=MAX_LAYERS,"Invalid Dynamic Brush recipe");
 const layers=r.layers.map(l=>{
  assert(l&&typeof l.enabled==="boolean"&&Object.keys(l).length===2,"Invalid operation layer");
  const preset=parseBrushPreset(l.preset,spacing);
  assert(preset.tool==="builder"&&!["grab","mask","unmask"].includes(preset.mode)&&(preset.mode==="paint"||!preset.paint),"Dynamic layers require standalone terrain, paint or placement operations");
  return {enabled:l.enabled,preset};
 });
 assert(layers.some(l=>l.enabled),"Enable at least one operation layer");
 assert(layers.every((l,i)=>i===0||phase(layers[i-1].preset)<=phase(l.preset)),"Layers must be ordered terrain, paint, placement");
 return {schema:r.schema,name:r.name,layers};
}
export function parseSavedBrush(raw:unknown,spacing:number):SavedBrush{return (raw as DynamicRecipe)?.schema==="atlas-worlds-dynamic-brush/1"?parseDynamicRecipe(raw,spacing):parseBrushPreset(raw,spacing);}
export function recipeBindings(r:SavedBrush){const layers=r.schema==="atlas-worlds-dynamic-brush/1"?r.layers.map(l=>l.preset):[r];return layers.flatMap(p=>[...(p.paint?.selection??[]),...scatterBindings(p.scatter)]);}
export function recipeRadius(r:DynamicRecipe){return Math.max(...r.layers.filter(l=>l.enabled).map(l=>l.preset.radius_m));}
