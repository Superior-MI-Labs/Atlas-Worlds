import {assert,key,brushInfluence,type Vec3,type WorldDomain,type Sampler,type BrushSettings,type Patch} from "../terrain/field.ts";
const TOTAL=10000;
export type ProtectionRow=[number,number,number,number];
// Sparse authored protection weights; the renderer never owns mask state.
export class Protection{
 readonly domain:WorldDomain;
 #samples=new Map<string,number>();
 constructor(domain:WorldDomain){this.domain=domain;}
 get count(){return this.#samples.size;}
 raw(p:Vec3,patch?:Patch){return patch?.get(key(p))?.after??this.#samples.get(key(p))??0;}
 sample(p:Vec3,patch?:Patch){return this.raw(p,patch)/TOTAL;}
 dab(patch:Patch,field:Sampler,center:Vec3,radius:number,settings:BrushSettings,protect:boolean){
  const s=field.spacing,lo=center.map((v,i)=>Math.max(this.domain.min[i]+1,Math.floor((v-radius)/s))),hi=center.map((v,i)=>Math.min(this.domain.max[i]-1,Math.ceil((v+radius)/s))),touched:Vec3[]=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],d=Math.hypot(x*s-center[0],y*s-center[1],z*s-center[2]);if(d>radius)continue;
   const w=brushInfluence(field,p,d,radius,settings),k=key(p),old=this.raw(p,patch),before=patch.get(k)?.before??this.raw(p),after=Math.round(old+((protect?TOTAL:0)-old)*w);
   if(after===old)continue;if(after===before)patch.delete(k);else patch.set(k,{point:p,before,after});touched.push(p);
  }return touched;
 }
 validate(patch:Patch,reverse=false){
  for(const [k,e] of patch)assert(this.domain.inside(e.point,true)&&k===key(e.point)&&[e.before,e.after].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=TOTAL)&&this.raw(e.point)===(reverse?e.after:e.before),"Stale or invalid protection patch");
 }
 apply(patch:Patch,reverse=false){this.validate(patch,reverse);for(const [k,e] of patch){const v=reverse?e.before:e.after;if(v===0)this.#samples.delete(k);else this.#samples.set(k,v);}}
 clearPatch():Patch{return new Map<string,{point:Vec3;before:number;after:number}>(this.snapshot().map(([x,y,z,v])=>[key([x,y,z]),{point:[x,y,z],before:v,after:0}]));}
 snapshot():ProtectionRow[]{const rows:ProtectionRow[]=[];for(const [k,v] of this.#samples){const [x,y,z]=k.split(",").map(Number);rows.push([x,y,z,v]);}return rows.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);}
 static restore(raw:unknown,domain:WorldDomain){
  assert(Array.isArray(raw)&&raw.length<=domain.maxSamples,"Invalid protection samples");
  const field=new Protection(domain),patch:Patch=new Map();
  for(const row of raw){assert(Array.isArray(row)&&row.length===4,"Invalid protection sample");const p:Vec3=[row[0],row[1],row[2]],k=key(p),after=row[3];assert(domain.inside(p,true)&&Number.isSafeInteger(after)&&after>0&&after<=TOTAL&&!patch.has(k),"Invalid or duplicate protection sample");patch.set(k,{point:p,before:0,after});}
  field.apply(patch);return field;
 }
}
