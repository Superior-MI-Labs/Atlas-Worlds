import {assert,key,type WorldDomain,brushInfluence,type Vec3,type BrushSettings,type Sampler} from "../terrain/field.ts";
import {MAX_MATERIALS,bindingKey,validateMaterial,type MaterialBinding} from "./content-binding.ts";
import {samplePattern,transitionWeight} from "./spatial-pattern.ts";
// Normalized sparse weights in immutable palette-slot order. Remaining weight is substrate.
export const TOTAL=10000;
export type Weights=readonly number[];
export const EMPTY:Weights=Object.freeze([0,0]);
export type Paint=Readonly<{mode:"mix"|"pattern"|"erase";balance:number;transition:number;selection?:readonly MaterialBinding[];proportions?:readonly number[]}>;
type Edit={point:Vec3;before:Weights;after:Weights};
export type MaterialPatch=Map<string,Edit>;
export type MaterialRow=[number,number,number,...number[]];
export const equalWeights=(a:Weights,b:Weights)=>Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]??0)===(b[i]??0)).every(Boolean);
const equal=equalWeights;
function compact(w:number[]){while(w.length>2&&w.at(-1)===0)w.pop();return w;}
const valid=(w:Weights)=>Array.isArray(w)&&w.length>=2&&w.length<=MAX_MATERIALS&&w.every(v=>Number.isSafeInteger(v)&&v>=0)&&w.reduce((a,b)=>a+b,0)<=TOTAL;
export function validatePaint(p:Paint,s:BrushSettings){
 assert(p&&["mix","pattern","erase"].includes(p.mode)&&Number.isFinite(p.balance)&&p.balance>=0&&p.balance<=1&&Number.isFinite(p.transition)&&p.transition>=0&&p.transition<=1,"Invalid paint settings");
 assert(p.mode!=="pattern"||s.pattern,"Pattern paint requires spatial pattern");
 if(p.selection!==undefined){assert(Array.isArray(p.selection)&&p.selection.length>=1&&p.selection.length<=MAX_MATERIALS&&p.mode!=="erase","Invalid paint material selection");p.selection.forEach(validateMaterial);}
 if(p.proportions!==undefined){
  assert(p.selection&&Array.isArray(p.proportions)&&p.proportions.length===p.selection.length&&p.proportions.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.abs(p.proportions.reduce((a,b)=>a+b,0)-1)<1e-8,"Invalid material proportions");
  assert(new Set(p.selection.map(bindingKey)).size===p.selection.length,"Duplicate material contributor");
 }else assert(!p.selection||p.selection.length===2,"Material mix requires explicit proportions");
}
// Explicit palettes use a cumulative partition of a shared scalar pattern.
 // Adjacent transitions are differences of monotone thresholds, so the weights
 // cannot become negative even when transition bands overlap.
export function paintTarget(p:Paint,s:BrushSettings,point:Vec3,slots:readonly number[]=[0,1]):Weights{
 if(p.mode==="erase")return EMPTY;
 if(p.proportions){
  const mix=p.proportions,active=mix.map((v,i)=>({v,i})).filter(x=>x.v>0);
  const fractions=Array(mix.length).fill(0) as number[];
  if(p.mode==="mix")mix.forEach((v,i)=>fractions[i]=v);
  else {
   let cumulative=0,previous=1;const noise=samplePattern(s.pattern!,point);
   active.forEach(({v,i},j)=>{cumulative+=v;const next=j===active.length-1?0:transitionWeight(noise,Math.min(1,cumulative),p.transition);fractions[i]=Math.max(0,previous-next);previous=next;});
  }
  const weights=Array(Math.max(2,...slots.map(i=>i+1))).fill(0) as number[];
  fractions.forEach((v,i)=>weights[slots[i]]+=v*TOTAL);
  const rounded=weights.map(Math.floor),order=weights.map((v,i)=>({i,f:v-rounded[i]})).sort((a,b)=>b.f-a.f||a.i-b.i);
  let remainder=TOTAL-rounded.reduce((a,b)=>a+b,0);for(const e of order)if(remainder>0){rounded[e.i]++;remainder--;}
  return compact(rounded);
 }
 let b=p.balance;
 if(p.mode==="pattern"&&b>0&&b<1)b=transitionWeight(samplePattern(s.pattern!,point),1-b,p.transition);
 const second=Math.round(b*TOTAL),w=Array(Math.max(2,slots[0]+1,slots[1]+1)).fill(0) as number[];w[slots[0]]+=TOTAL-second;w[slots[1]]+=second;return compact(w);
}
export function blendWeights(a:Weights,b:Weights,t:number):Weights{
 const exact=Array.from({length:Math.max(2,a.length,b.length)},(_,i)=>(a[i]??0)+((b[i]??0)-(a[i]??0))*t);
 const rounded=exact.map(Math.floor),desired=Math.min(TOTAL,Math.round(exact.reduce((sum,v)=>sum+v,0)));
 const order=exact.map((v,i)=>({i,f:v-rounded[i]})).sort((a,b)=>b.f-a.f||a.i-b.i);let remainder=desired-rounded.reduce((sum,v)=>sum+v,0);
 for(const e of order)if(remainder>0){rounded[e.i]++;remainder--;}
 return compact(rounded);
}
export class MaterialWeights{
 #samples=new Map<string,Weights>();
 readonly domain:WorldDomain;
 constructor(domain:WorldDomain){this.domain=domain;}
 get count(){return this.#samples.size;}
 sample(p:Vec3,patch?:MaterialPatch):Weights{return patch?.get(key(p))?.after??this.#samples.get(key(p))??EMPTY;}
 dab(patch:MaterialPatch,field:Sampler,center:Vec3,radius:number,settings:BrushSettings,paint:Paint,slots:readonly number[]=[0,1]):Vec3[]{
  const s=field.spacing,lo=center.map((v,i)=>Math.max(this.domain.min[i]+1,Math.floor((v-radius)/s))),hi=center.map((v,i)=>Math.min(this.domain.max[i]-1,Math.ceil((v+radius)/s)));
  const touched:Vec3[]=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],world:Vec3=[x*s,y*s,z*s],distance=Math.hypot(world[0]-center[0],world[1]-center[1],world[2]-center[2]);
   if(distance>radius)continue;
   const weight=brushInfluence(field,p,distance,radius,settings);
   if(weight===0)continue;
   const k=key(p),old=this.sample(p,patch),before=patch.get(k)?.before??this.sample(p),after=blendWeights(old,paintTarget(paint,settings,world,slots),weight);
   if(equal(old,after))continue;
   if(equal(before,after))patch.delete(k);else patch.set(k,{point:p,before,after:Object.freeze(after)});
   touched.push(p);
  }
  return touched;
 }
 validate(patch:MaterialPatch,reverse=false){
  for(const [k,e] of patch)assert(this.domain.inside(e.point,true)&&k===key(e.point)&&valid(e.before)&&valid(e.after)&&equal(this.sample(e.point),reverse?e.after:e.before),"Stale or invalid material patch");
 }
 apply(patch:MaterialPatch,reverse=false){
  this.validate(patch,reverse);
  for(const [k,e] of patch){const v=reverse?e.before:e.after;if(equal(v,EMPTY))this.#samples.delete(k);else this.#samples.set(k,Object.freeze(compact([...v])));}
 }
 snapshot():MaterialRow[]{
  const rows:MaterialRow[]=[];
  for(const [k,w] of this.#samples){const [x,y,z]=k.split(",").map(Number);rows.push([x,y,z,...w]);}
  return rows.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
 }
 static restore(raw:unknown,domain:WorldDomain,paletteSize=2){
  const max=domain.maxSamples;
  assert(Array.isArray(raw)&&raw.length<=max,"Invalid material samples");
  const field=new MaterialWeights(domain),patch:MaterialPatch=new Map();
  for(const row of raw){
   assert(Array.isArray(row)&&row.length>=5&&row.length<=3+paletteSize,"Invalid material sample or palette binding");
   const p:Vec3=[row[0],row[1],row[2]],w:Weights=row.slice(3),k=key(p);
   assert(domain.inside(p,true)&&valid(w)&&!equal(w,EMPTY)&&!patch.has(k),"Invalid or duplicate material sample");
   patch.set(k,{point:p,before:EMPTY,after:w});
  }
  field.apply(patch);return field;
 }
}
