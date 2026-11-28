import {assert,validateBrush,type BrushMode,type BrushSettings} from "../terrain/field.ts";
import {validatePaint,type Paint} from "./material-weights.ts";
import {validateScatter,type Scatter} from "./placements.ts";
import type {SpatialPattern} from "./spatial-pattern.ts";
// Local recipe, not an Atlas payload, world snapshot or executable program.
export type BrushPreset=Readonly<{
 schema:"atlas-worlds-brush/1"|"atlas-worlds-brush/2";name:string;mode:BrushMode;radius_m:number;
 settings:BrushSettings&{pattern:SpatialPattern};paint?:Paint;palette?:"diagnostic/1";scatter?:Scatter;
}>;
function shape(value:unknown,keys:readonly string[]){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
}
export function parseBrushPreset(raw:unknown,spacing:number):BrushPreset{
 const p=raw as BrushPreset;
 assert(shape(p,["schema","name","mode","radius_m","settings","paint","palette","scatter"])&&["atlas-worlds-brush/1","atlas-worlds-brush/2"].includes(p.schema),"Invalid brush preset schema");
 assert(typeof p.name==="string"&&p.name.trim()===p.name&&p.name.length>0&&p.name.length<=80&&!/[\x00-\x1f\x7f]/.test(p.name),"Invalid brush name");
 assert(shape(p.settings,["strength","falloff","pattern","context"])&&shape(p.settings.pattern,["kind","seed","scale_m","amount"]),"Invalid preset settings");
 validateBrush(spacing,p.radius_m,p.mode,p.settings);
 assert(p.schema==="atlas-worlds-brush/2"?p.mode==="scatter"&&!!p.scatter:p.mode!=="scatter"&&p.scatter===undefined,"Invalid scatter recipe version");if(p.scatter)validateScatter(p.scatter);
 assert(p.mode!=="paint"||p.paint!==undefined,"Paint settings required");
 if(p.paint!==undefined){
  assert(p.palette==="diagnostic/1"&&shape(p.paint,["mode","balance","transition"]),"Unsupported brush palette or paint settings");
  validatePaint(p.paint,p.settings);
 }else assert(p.palette===undefined,"Unexpected brush palette");
 return JSON.parse(JSON.stringify(p)) as BrushPreset;
}
