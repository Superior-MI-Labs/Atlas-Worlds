import {assert} from "../terrain/field.ts";
// Pinned Atlas identity is data, never a URL or executable definition.
export type AtlasRef=Readonly<{kind:"asset";id:string;archive_sha256:string}>;
export type SurfaceBinding=Readonly<{kind:"atlas-surface";ref:AtlasRef;coverage_m:readonly [number,number]}>;
export type SpriteBinding=Readonly<{kind:"atlas-sprite";ref:AtlasRef;height_m:number}>;
export type MaterialBinding="diagnostic:a"|"diagnostic:b"|SurfaceBinding;
export type PlacementBinding="diagnostic-marker/1"|SpriteBinding;
export const MAX_MATERIALS=8;
export const DIAGNOSTIC_PALETTE:readonly MaterialBinding[]=Object.freeze(["diagnostic:a","diagnostic:b"]);
const shape=(v:unknown,keys:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k));
export function validateRef(r:AtlasRef){
 assert(shape(r,["kind","id","archive_sha256"])&&r.kind==="asset"&&typeof r.id==="string"&&r.id.length>0&&r.id.length<=256&&/^[a-f0-9]{64}$/.test(r.archive_sha256),"Invalid Atlas asset reference");
}
export function validateSurface(b:SurfaceBinding){
 assert(shape(b,["kind","ref","coverage_m"])&&b.kind==="atlas-surface"&&Array.isArray(b.coverage_m)&&b.coverage_m.length===2&&b.coverage_m.every(v=>Number.isFinite(v)&&v>=.1&&v<=128),"Invalid surface binding");validateRef(b.ref);
}
export function validateSprite(b:SpriteBinding){
 assert(shape(b,["kind","ref","height_m"])&&b.kind==="atlas-sprite"&&Number.isFinite(b.height_m)&&b.height_m>=.1&&b.height_m<=64,"Invalid sprite binding");validateRef(b.ref);
}
export function bindingKey(b:MaterialBinding|PlacementBinding){
 if(typeof b==="string")return b;
 return b.kind+":"+JSON.stringify([b.ref.id,b.ref.archive_sha256,b.kind==="atlas-surface"?b.coverage_m:b.height_m]);
}
export function validateMaterial(b:MaterialBinding){if(b==="diagnostic:a"||b==="diagnostic:b")return;validateSurface(b as SurfaceBinding);}
export function validatePlacementBinding(b:PlacementBinding){if(b==="diagnostic-marker/1")return;validateSprite(b as SpriteBinding);}
export function copyMaterial(b:MaterialBinding):MaterialBinding{validateMaterial(b);if(typeof b==="string")return b;return Object.freeze({...b,ref:Object.freeze({...b.ref}),coverage_m:Object.freeze([...b.coverage_m] as [number,number])});}
export function copyPlacementBinding(b:PlacementBinding):PlacementBinding{validatePlacementBinding(b);return typeof b==="string"?b:Object.freeze({...b,ref:Object.freeze({...b.ref})});}
export function validatePalette(p:unknown):readonly MaterialBinding[]{
 assert(Array.isArray(p)&&p.length>=2&&p.length<=MAX_MATERIALS&&p[0]==="diagnostic:a"&&p[1]==="diagnostic:b","Invalid material palette");
 const values=p.map(copyMaterial);assert(values.slice(2).every(v=>typeof v!=="string")&&new Set(values.map(bindingKey)).size===values.length,"Duplicate or invalid palette binding");return Object.freeze(values);
}
export function extendPalette(p:readonly MaterialBinding[],selection:readonly [MaterialBinding,MaterialBinding]){
 const next=[...p],indices=selection.map(b=>{const value=copyMaterial(b);let slot=next.findIndex(v=>bindingKey(v)===bindingKey(value));if(slot<0){assert(next.length<MAX_MATERIALS,"Material palette is full (six Atlas surfaces per workspace)");slot=next.length;next.push(value);}return slot;}) as [number,number];
 return {palette:Object.freeze(next),slots:indices};
}
