import {samplePattern,patternInfluence,smoothstep,validatePattern,type SpatialPattern} from "../composition/spatial-pattern.ts";
import {contextInfluence,inclination,validateContext,type ContextMask} from "../composition/spatial-context.ts";
import {WorldDomain,DEFAULT_DOMAIN,BLOCK,key,assert,type Vec3} from "./domain.ts";
export {WorldDomain,DEFAULT_DOMAIN,BLOCK,key,assert,type Vec3} from "./domain.ts";
export type Sample = {point:Vec3; before:number; after:number};
export type Patch = Map<string,Sample>;
const blockKey=(p:Vec3)=>key([Math.floor(p[0]/BLOCK),Math.floor(p[1]/BLOCK),Math.floor(p[2]/BLOCK)]);
// Shared bounded central/one-sided gradient stencil; callers can cache samples.
export function sampleGradient(sample:(p:Vec3)=>number,p:Vec3,spacing:number,domain=DEFAULT_DOMAIN):Vec3{
 const axis=(i:number)=>{const a=[...p] as [number,number,number],b=[...p] as [number,number,number];a[i]=Math.max(domain.min[i],p[i]-1);b[i]=Math.min(domain.max[i],p[i]+1);return (sample(b)-sample(a))/((b[i]-a[i])*spacing);};
 return [axis(0),axis(1),axis(2)];
}
export interface Sampler {readonly spacing:number; readonly domain:WorldDomain; sample(p:Vec3):number; protectionSample?(p:Vec3):number;}
export const SCULPT_MODES=["raise","lower","add","carve","smooth","flatten","inflate","deflate","trim","pinch","roughen"] as const;
export type SculptMode=typeof SCULPT_MODES[number];
export const BRUSH_MODES=[...SCULPT_MODES,"grab","mask","unmask","paint","scatter"] as const;
export type BrushMode=typeof BRUSH_MODES[number];
export type BrushSettings=Readonly<{strength:number;falloff:number;pattern?:SpatialPattern;context?:ContextMask}>;
export const DEFAULT_BRUSH:BrushSettings=Object.freeze({strength:1,falloff:0});
export function validateBrush(spacing:number,radius:number,mode:BrushMode,settings:BrushSettings){
 assert(Number.isFinite(radius)&&radius>=spacing&&radius<=8*spacing&&BRUSH_MODES.includes(mode),"Invalid brush");
 assert(Number.isFinite(settings.strength)&&settings.strength>0&&settings.strength<=1&&Number.isFinite(settings.falloff)&&settings.falloff>=0&&settings.falloff<=1,"Invalid brush settings");
 if(settings.context!==undefined)validateContext(settings.context);
 if(settings.pattern!==undefined){validatePattern(settings.pattern);assert(settings.pattern.scale_m>=2*spacing,"Spatial pattern scale below sample resolution");}
}
export function brushInfluence(field:Sampler,p:Vec3,distance:number,radius:number,settings:BrushSettings,protection=field.protectionSample?.bind(field)){
 const s=field.spacing,context=settings.context;
 const mask=context?contextInfluence(context,{elevation_m:p[2]*s,inclination_deg:context.inclination_deg?inclination(sampleGradient(q=>field.sample(q),p,s,field.domain)):undefined}):1;
 return settings.strength*(1-settings.falloff*smoothstep(distance/radius))*(mask??0)*(1-(protection?.(p)??0))*patternInfluence(settings.pattern,[p[0]*s,p[1]*s,p[2]*s]);
}
export function validateCenter(center:Vec3,domain:WorldDomain){assert(domain.contains(center),"Invalid brush center");}
// Bounded trilinear sampling in physical coordinates. Used by terrain
// deformation and spatial protection queries, never by renderer caches.
export function interpolateSample(field:Sampler,point:Vec3,sample=(p:Vec3)=>field.sample(p)){
 const q=field.domain.clamp(point).map(v=>v/field.spacing);
 const lo=q.map((v,i)=>Math.min(field.domain.max[i]-1,Math.max(field.domain.min[i],Math.floor(v))));
 const t=q.map((v,i)=>Math.max(0,Math.min(1,v-lo[i])));
 let result=0;
 for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++)result+=sample([lo[0]+dx,lo[1]+dy,lo[2]+dz])*(dx?t[0]:1-t[0])*(dy?t[1]:1-t[1])*(dz?t[2]:1-t[2]);
 return result;
}
const NEIGHBORS:Vec3[]=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
type SavedSample=[number,number,number,number];
export type FieldSave={schema:"atlas-worlds-terrain/3";base:"starter-island/1";spacing:number;dimensions_m:Vec3;samples:SavedSample[]};
export class ScalarField {
 readonly domain:WorldDomain;
 get spacing(){return this.domain.spacing;}
 #blocks=new Map<string,Map<string,number>>();
 #count=0;
 constructor(spacing=1,dimensions?:Vec3){this.domain=new WorldDomain(spacing,dimensions);}
 get count(){return this.#count;}
 get blocks(){return this.#blocks.size;}
 #base(p:Vec3){
  const [x,y,z]=p;
  const top=.35+.45*Math.sin(x*.23)*Math.cos(y*.29),{min,max}=this.domain;
  const bottom=min[2]+Math.min(2.5,-min[2]*.5);
  return this.spacing*Math.max(z-top,Math.abs(x)-(max[0]-1.5),Math.abs(y)-(max[1]-1.5),bottom-z);
 }
 sample(p:Vec3,patch?:Patch){
  assert(this.domain.inside(p),"Unknown sample");
  return patch?.get(key(p))?.after??this.#blocks.get(blockKey(p))?.get(key(p))??this.#base(p);
 }
 dab(patch:Patch,center:Vec3,radius:number,mode:SculptMode,settings=DEFAULT_BRUSH,planeZ=center[2],protection?: (p:Vec3)=>number):Vec3[]{
  assert(SCULPT_MODES.includes(mode),"Invalid sculpt mode");
  validateBrush(this.spacing,radius,mode,settings);
  validateCenter(center,this.domain);
  assert(Number.isFinite(planeZ)&&planeZ>=this.domain.min[2]*this.spacing&&planeZ<=this.domain.max[2]*this.spacing,"Invalid flatten plane");
  const csg=mode==="add"||mode==="carve",band=csg?2*this.spacing:0;
  const margin=(radius+band)/this.spacing;
  const lo=center.map((v,i)=>Math.max(this.domain.min[i]+1,Math.floor(v/this.spacing-margin)));
  const hi=center.map((v,i)=>Math.min(this.domain.max[i]-1,Math.ceil(v/this.spacing+margin)));
  // Compute against the same pre-dab field; smoothing must not depend on
  // lattice traversal order. Apply only after all targets are calculated.
  const changes:Sample[]=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],distance=Math.hypot(x*this.spacing-center[0],y*this.spacing-center[1],z*this.spacing-center[2]),d=distance-radius;
   if(d>band)continue;
   const weight=brushInfluence(this,p,distance,radius,settings,protection);
   if(weight===0)continue;
   const old=this.sample(p,patch);
   let target:number;
   if(mode==="raise"||mode==="lower"){const horizontal=Math.hypot(x*this.spacing-center[0],y*this.spacing-center[1]);if(horizontal>=radius)continue;const edge=1-smoothstep(horizontal/radius);target=interpolateSample(this,[x*this.spacing,y*this.spacing,z*this.spacing+(mode==="raise"?-1:1)*.25*edge],q=>this.sample(q,patch));}
   else if(mode==="add")target=Math.min(old,d);
   else if(mode==="carve")target=Math.max(old,-d);
   else if(mode==="flatten")target=z*this.spacing-planeZ;
   else if(mode==="trim")target=Math.max(old,z*this.spacing-planeZ);
   else if(mode==="inflate"||mode==="deflate")target=old+(mode==="inflate"?-.35:.35)*this.spacing;
   else if(mode==="roughen")target=old+(2*samplePattern(settings.pattern??{kind:"value-noise/1",seed:17,scale_m:2*this.spacing,amount:1},[x*this.spacing,y*this.spacing,z*this.spacing])-1)*this.spacing*.4;
   else if(mode==="pinch"){const a=.5*(1-smoothstep(distance/radius));target=interpolateSample(this,[x*this.spacing+(x*this.spacing-center[0])*a,y*this.spacing+(y*this.spacing-center[1])*a,z*this.spacing],q=>this.sample(q,patch));}
   else target=NEIGHBORS.reduce((sum,n)=>sum+this.sample([x+n[0],y+n[1],z+n[2]],patch),0)/NEIGHBORS.length;
   const after=weight===1?target:old+(target-old)*weight;
   if(after!==old)changes.push({point:p,before:patch.get(key(p))?.before??this.sample(p),after});
  }
  for(const e of changes){const k=key(e.point);if(e.after===e.before)patch.delete(k);else patch.set(k,e);}
  return changes.map(e=>e.point);
 }
 grab(patch:Patch,anchor:Vec3,end:Vec3,radius:number,settings:BrushSettings,protection?: (p:Vec3)=>number):Vec3[]{
  const touched:Vec3[]=[...patch.values()].map(e=>e.point);patch.clear();
  const raw=end.map((v,i)=>v-anchor[i]),length=Math.hypot(...raw);if(length===0)return touched;
  const cap=Math.min(1,radius*.7/length),delta=raw.map(v=>v*cap),s=this.spacing,reach=radius*1.7;
  const lo=anchor.map((v,i)=>Math.max(this.domain.min[i]+1,Math.floor((v-reach)/s))),hi=anchor.map((v,i)=>Math.min(this.domain.max[i]-1,Math.ceil((v+reach)/s)));
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],pos:Vec3=[x*s,y*s,z*s],d=Math.hypot(pos[0]-anchor[0],pos[1]-anchor[1],pos[2]-anchor[2]);if(d>=reach)continue;
   const influence=brushInfluence(this,p,d,reach,settings,protection)*(1-smoothstep(d/reach));if(influence===0)continue;
   const source:Vec3=[pos[0]-delta[0]*influence,pos[1]-delta[1]*influence,pos[2]-delta[2]*influence],before=this.sample(p),after=interpolateSample(this,source);
   if(Math.abs(after-before)>1e-10){patch.set(key(p),{point:p,before,after});touched.push(p);}
  }return touched;
 }
 snapshot():FieldSave{
  const samples:SavedSample[]=[];
  for(const block of this.#blocks.values())for(const [k,v] of block){const p=k.split(",").map(Number);samples.push([p[0],p[1],p[2],v]);}
  samples.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
  return {schema:"atlas-worlds-terrain/3",base:"starter-island/1",spacing:this.spacing,dimensions_m:this.domain.dimensions_m,samples};
 }
 static restore(raw:unknown):ScalarField{
  const s=raw as FieldSave;
  assert(s&&typeof s==="object"&&!Array.isArray(s)&&Object.keys(s).length===5&&s.schema==="atlas-worlds-terrain/3"&&s.base==="starter-island/1"&&Array.isArray(s.samples),"Invalid terrain save");
  const field=new ScalarField(s.spacing,s.dimensions_m),patch:Patch=new Map();
  assert(s.dimensions_m!==undefined&&s.samples.length<=field.domain.maxSamples,"Invalid terrain save");
  for(const row of s.samples){
   assert(Array.isArray(row)&&row.length===4,"Invalid saved sample");
   const p:Vec3=[row[0],row[1],row[2]],k=key(p),after=row[3];
   assert(field.domain.inside(p,true)&&Number.isFinite(after)&&Math.abs(after)<=256*field.spacing&&!patch.has(k),"Invalid or duplicate saved sample");
   const before=field.sample(p);
   assert(after!==before,"Redundant saved sample");
   patch.set(k,{point:p,before,after});
  }
  field.apply(patch);return field;
 }
 validate(patch:Patch,reverse=false){
  for(const [k,e] of patch)assert(this.domain.inside(e.point,true)&&k===key(e.point)&&Number.isFinite(e.before)&&Number.isFinite(e.after)&&this.sample(e.point)===(reverse?e.after:e.before),"Stale or invalid field patch");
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
export function affectedChunks(points:Iterable<Vec3>,domain=DEFAULT_DOMAIN):Vec3[]{
 const result=new Map<string,Vec3>();
 // Surface geometry depends on incident cubes, while interpolated normals
 // also depend on a one-sample axial halo. Conservatively cover the halo's
 // cube ownership range, at most two chunk origins per dimension.
 for(const p of points){
  const lo=p.map((v,i)=>Math.max(domain.min[i],domain.min[i]+Math.floor((v-2-domain.min[i])/BLOCK)*BLOCK));
  const hi=p.map((v,i)=>Math.min(domain.max[i]-BLOCK,domain.min[i]+Math.floor((v+1-domain.min[i])/BLOCK)*BLOCK));
  for(let x=lo[0];x<=hi[0];x+=BLOCK)for(let y=lo[1];y<=hi[1];y+=BLOCK)for(let z=lo[2];z<=hi[2];z+=BLOCK){
   const o:Vec3=[x,y,z];result.set(key(o),o);
  }
 }
 return [...result.values()];
}
