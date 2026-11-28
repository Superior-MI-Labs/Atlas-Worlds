import {patternInfluence,smoothstep,validatePattern,type SpatialPattern} from "../composition/spatial-pattern.ts";
import {contextInfluence,inclination,validateContext,type ContextMask} from "../composition/spatial-context.ts";
export type Vec3 = readonly [number,number,number];
export type Sample = {point:Vec3; before:number; after:number};
export type Patch = Map<string,Sample>;
export const BLOCK=8;
export const MIN:Vec3=Object.freeze([-24,-8,-16]);
export const MAX:Vec3=Object.freeze([24,24,16]);
export const key=(p:Vec3)=>p.join(",");
const inside=(p:Vec3)=>p.every((v,i)=>Number.isInteger(v)&&v>=MIN[i]&&v<=MAX[i]);
const interior=(p:Vec3)=>p.every((v,i)=>v>MIN[i]&&v<MAX[i]);
export function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
export const chunkOrigins:Vec3[]=[];
for(let x=MIN[0];x<MAX[0];x+=BLOCK)
 for(let y=MIN[1];y<MAX[1];y+=BLOCK)
  for(let z=MIN[2];z<MAX[2];z+=BLOCK)chunkOrigins.push(Object.freeze([x,y,z] as const));
Object.freeze(chunkOrigins);
const blockKey=(p:Vec3)=>key([Math.floor(p[0]/BLOCK),Math.floor(p[1]/BLOCK),Math.floor(p[2]/BLOCK)]);
// Shared bounded central/one-sided gradient stencil; callers can cache samples.
export function sampleGradient(sample:(p:Vec3)=>number,p:Vec3,spacing:number):Vec3{
 const axis=(i:number)=>{const a=[...p] as [number,number,number],b=[...p] as [number,number,number];a[i]=Math.max(MIN[i],p[i]-1);b[i]=Math.min(MAX[i],p[i]+1);return (sample(b)-sample(a))/((b[i]-a[i])*spacing);};
 return [axis(0),axis(1),axis(2)];
}
export interface Sampler {readonly spacing:number; sample(p:Vec3):number;}
export type SculptMode="add"|"carve"|"smooth"|"flatten";
export type BrushMode=SculptMode|"paint"|"scatter";
export type BrushSettings=Readonly<{strength:number;falloff:number;pattern?:SpatialPattern;context?:ContextMask}>;
export const DEFAULT_BRUSH:BrushSettings=Object.freeze({strength:1,falloff:0});
export function validateBrush(spacing:number,radius:number,mode:BrushMode,settings:BrushSettings){
 assert(Number.isFinite(radius)&&radius>=spacing&&radius<=8*spacing&&["add","carve","smooth","flatten","paint","scatter"].includes(mode),"Invalid brush");
 assert(Number.isFinite(settings.strength)&&settings.strength>0&&settings.strength<=1&&Number.isFinite(settings.falloff)&&settings.falloff>=0&&settings.falloff<=1,"Invalid brush settings");
 if(settings.context!==undefined)validateContext(settings.context);
 if(settings.pattern!==undefined){validatePattern(settings.pattern);assert(settings.pattern.scale_m>=2*spacing,"Spatial pattern scale below sample resolution");}
}
export function brushInfluence(field:Sampler,p:Vec3,distance:number,radius:number,settings:BrushSettings){
 const s=field.spacing,context=settings.context;
 const mask=context?contextInfluence(context,{elevation_m:p[1]*s,inclination_deg:context.inclination_deg?inclination(sampleGradient(q=>field.sample(q),p,s)):undefined}):1;
 return settings.strength*(1-settings.falloff*smoothstep(distance/radius))*(mask??0)*patternInfluence(settings.pattern,[p[0]*s,p[1]*s,p[2]*s]);
}
export function validateCenter(center:Vec3,spacing:number){
 assert(Array.isArray(center)&&center.length===3&&center.every((v,i)=>Number.isFinite(v)&&v>=MIN[i]*spacing&&v<=MAX[i]*spacing),"Invalid brush center");
}
const NEIGHBORS:Vec3[]=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
type SavedSample=[number,number,number,number];
export type FieldSave={schema:"atlas-worlds-terrain/1";base:"starter-island/1";spacing:number;samples:SavedSample[]};
const MAX_SAMPLES=(MAX[0]-MIN[0]-1)*(MAX[1]-MIN[1]-1)*(MAX[2]-MIN[2]-1);
export class ScalarField {
 readonly spacing:number;
 #blocks=new Map<string,Map<string,number>>();
 #count=0;
 constructor(spacing=1){assert(Number.isFinite(spacing)&&spacing>=.5&&spacing<=2,"Invalid sample spacing");this.spacing=spacing;}
 get count(){return this.#count;}
 get blocks(){return this.#blocks.size;}
 #base(p:Vec3){
  const [x,y,z]=p;
  const top=.35+.45*Math.sin(x*.23)*Math.cos(z*.29);
  return this.spacing*Math.max(y-top,Math.abs(x)-22.5,Math.abs(z)-14.5,-5.5-y);
 }
 sample(p:Vec3,patch?:Patch){
  assert(inside(p),"Unknown sample");
  return patch?.get(key(p))?.after??this.#blocks.get(blockKey(p))?.get(key(p))??this.#base(p);
 }
 dab(patch:Patch,center:Vec3,radius:number,mode:SculptMode,settings=DEFAULT_BRUSH,planeY=center[1]):Vec3[]{
  assert(["add","carve","smooth","flatten"].includes(mode),"Invalid sculpt mode");
  validateBrush(this.spacing,radius,mode,settings);
  validateCenter(center,this.spacing);
  assert(Number.isFinite(planeY)&&planeY>=MIN[1]*this.spacing&&planeY<=MAX[1]*this.spacing,"Invalid flatten plane");
  const csg=mode==="add"||mode==="carve",band=csg?2*this.spacing:0;
  const margin=(radius+band)/this.spacing;
  const lo=center.map((v,i)=>Math.max(MIN[i]+1,Math.floor(v/this.spacing-margin)));
  const hi=center.map((v,i)=>Math.min(MAX[i]-1,Math.ceil(v/this.spacing+margin)));
  // Compute against the same pre-dab field; smoothing must not depend on
  // lattice traversal order. Apply only after all targets are calculated.
  const changes:Sample[]=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],distance=Math.hypot(x*this.spacing-center[0],y*this.spacing-center[1],z*this.spacing-center[2]),d=distance-radius;
   if(d>band)continue;
   const weight=brushInfluence(this,p,distance,radius,settings);
   if(weight===0)continue;
   const old=this.sample(p,patch);
   let target:number;
   if(mode==="add")target=Math.min(old,d);
   else if(mode==="carve")target=Math.max(old,-d);
   else if(mode==="flatten")target=y*this.spacing-planeY;
   else target=NEIGHBORS.reduce((sum,n)=>sum+this.sample([x+n[0],y+n[1],z+n[2]],patch),0)/NEIGHBORS.length;
   const after=weight===1?target:old+(target-old)*weight;
   if(after!==old)changes.push({point:p,before:patch.get(key(p))?.before??this.sample(p),after});
  }
  for(const e of changes){const k=key(e.point);if(e.after===e.before)patch.delete(k);else patch.set(k,e);}
  return changes.map(e=>e.point);
 }
 snapshot():FieldSave{
  const samples:SavedSample[]=[];
  for(const block of this.#blocks.values())for(const [k,v] of block){const p=k.split(",").map(Number);samples.push([p[0],p[1],p[2],v]);}
  samples.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
  return {schema:"atlas-worlds-terrain/1",base:"starter-island/1",spacing:this.spacing,samples};
 }
 static restore(raw:unknown):ScalarField{
  const s=raw as FieldSave;
  assert(s&&typeof s==="object"&&!Array.isArray(s)&&Object.keys(s).length===4&&s.schema==="atlas-worlds-terrain/1"&&s.base==="starter-island/1"&&Array.isArray(s.samples)&&s.samples.length<=MAX_SAMPLES,"Invalid terrain save");
  const field=new ScalarField(s.spacing),patch:Patch=new Map();
  for(const row of s.samples){
   assert(Array.isArray(row)&&row.length===4,"Invalid saved sample");
   const p:Vec3=[row[0],row[1],row[2]],k=key(p),after=row[3];
   assert(interior(p)&&Number.isFinite(after)&&Math.abs(after)<=64*field.spacing&&!patch.has(k),"Invalid or duplicate saved sample");
   const before=field.sample(p);
   assert(after!==before,"Redundant saved sample");
   patch.set(k,{point:p,before,after});
  }
  field.apply(patch);return field;
 }
 validate(patch:Patch,reverse=false){
  for(const [k,e] of patch)assert(interior(e.point)&&k===key(e.point)&&Number.isFinite(e.before)&&Number.isFinite(e.after)&&this.sample(e.point)===(reverse?e.after:e.before),"Stale or invalid field patch");
 }
 apply(patch:Patch,reverse=false){
  this.validate(patch,reverse);
  for(const [k,e] of patch){
   const value=reverse?e.before:e.after,b=blockKey(e.point);
   let block=this.#blocks.get(b);
   if(value===this.#base(e.point)){
    if(block?.delete(k))this.#count--;
    if(block?.size===0)this.#blocks.delete(b);
   }else{
    if(!block){block=new Map();this.#blocks.set(b,block);}
    if(!block.has(k))this.#count++;
    block.set(k,value);
   }
  }
 }
}
export function affectedChunks(points:Iterable<Vec3>):Vec3[]{
 const result=new Map<string,Vec3>();
 // Surface geometry depends on incident cubes, while interpolated normals
 // also depend on a one-sample axial halo. Conservatively cover the halo's
 // cube ownership range, at most two chunk origins per dimension.
 for(const p of points){
  const lo=p.map((v,i)=>Math.max(MIN[i],Math.floor((v-2)/BLOCK)*BLOCK));
  const hi=p.map((v,i)=>Math.min(MAX[i]-BLOCK,Math.floor((v+1)/BLOCK)*BLOCK));
  for(let x=lo[0];x<=hi[0];x+=BLOCK)for(let y=lo[1];y<=hi[1];y+=BLOCK)for(let z=lo[2];z<=hi[2];z+=BLOCK){
   const o:Vec3=[x,y,z];result.set(key(o),o);
  }
 }
 return [...result.values()];
}
