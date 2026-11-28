import {smoothstep} from "./spatial-pattern.ts";
import type {Vec3} from "../terrain/field.ts";
// Physical units are fixed by the signal. Missing facts do not satisfy a mask.
export type RangeMask=Readonly<{min?:number;max?:number;feather:number}>;
export type ContextMask=Readonly<{elevation_m?:RangeMask;inclination_deg?:RangeMask}>;
export type TerrainFacts=Readonly<{elevation_m:number;inclination_deg?:number}>;
function validateRange(r:RangeMask,lo:number,hi:number){
 if(!r||typeof r!=="object"||Object.keys(r).some(k=>!["min","max","feather"].includes(k))||
    (r.min===undefined&&r.max===undefined)||
    (r.min!==undefined&&(!Number.isFinite(r.min)||r.min<lo||r.min>hi))||
    (r.max!==undefined&&(!Number.isFinite(r.max)||r.max<lo||r.max>hi))||
    (r.min!==undefined&&r.max!==undefined&&r.min>r.max)||
    !Number.isFinite(r.feather)||r.feather<0||r.feather>hi-lo)throw Error("Invalid context range");
}
export function validateContext(mask:ContextMask){
 if(!mask||typeof mask!=="object"||Array.isArray(mask)||Object.keys(mask).some(k=>!["elevation_m","inclination_deg"].includes(k)))throw Error("Invalid context mask");
 if(mask.elevation_m!==undefined)validateRange(mask.elevation_m,-1e6,1e6);
 if(mask.inclination_deg!==undefined)validateRange(mask.inclination_deg,0,180);
}
// Angle of the outward implicit-field gradient from world up. Zero gradient
// is unknown, not flat ground. Interior values are field inclination, not
// a projected surface measurement.
export function inclination(gradient:Vec3):number|undefined{
 const length=Math.hypot(...gradient);
 if(!Number.isFinite(length)||length<=1e-10)return undefined;
 return Math.acos(Math.max(-1,Math.min(1,gradient[1]/length)))*180/Math.PI;
}
export function rangeInfluence(r:RangeMask,value:number|undefined):number|undefined{
 if(value===undefined||!Number.isFinite(value))return undefined;
 const distance=Math.max(0,r.min===undefined?0:r.min-value,r.max===undefined?0:value-r.max);
 return distance===0?1:r.feather===0?0:1-smoothstep(distance/r.feather);
}
// Explicit conjunction via multiplication; unknown stays unknown even if
// another criterion is zero. Callers decide whether to skip or diagnose.
export function contextInfluence(mask:ContextMask|undefined,facts:TerrainFacts):number|undefined{
 if(!mask)return 1;
 let result=1;
 for(const signal of ["elevation_m","inclination_deg"] as const){
  const r=mask[signal];if(!r)continue;
  const weight=rangeInfluence(r,facts[signal]);if(weight===undefined)return undefined;
  result*=weight;
 }
 return result;
}
