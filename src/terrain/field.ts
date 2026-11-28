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
export interface Sampler {readonly spacing:number; sample(p:Vec3):number;}
export type BrushMode="add"|"carve";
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
 dab(patch:Patch,center:Vec3,radius:number,mode:BrushMode):Vec3[]{
  assert(center.length===3&&center.every(Number.isFinite)&&Number.isFinite(radius)&&radius>=this.spacing&&radius<=8*this.spacing&&(mode==="add"||mode==="carve"),"Invalid brush");
  const margin=radius/this.spacing+2;
  const lo=center.map((v,i)=>Math.max(MIN[i]+1,Math.floor(v/this.spacing-margin)));
  const hi=center.map((v,i)=>Math.min(MAX[i]-1,Math.ceil(v/this.spacing+margin)));
  const touched:Vec3[]=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p:Vec3=[x,y,z],k=key(p),d=Math.hypot(x*this.spacing-center[0],y*this.spacing-center[1],z*this.spacing-center[2])-radius;
   if(d>2*this.spacing)continue;
   const old=this.sample(p,patch),after=mode==="add"?Math.min(old,d):Math.max(old,-d);
   if(after===old)continue;
   const before=patch.get(k)?.before??this.sample(p);
   if(after===before)patch.delete(k);else patch.set(k,{point:p,before,after});
   touched.push(p);
  }
  return touched;
 }
 apply(patch:Patch,reverse=false){
  // Validate every entry before mutating any sample.
  for(const [k,e] of patch)assert(interior(e.point)&&k===key(e.point)&&Number.isFinite(e.before)&&Number.isFinite(e.after)&&this.sample(e.point)===(reverse?e.after:e.before),"Stale or invalid field patch");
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
 for(const p of points)for(let x=-1;x<=0;x++)for(let y=-1;y<=0;y++)for(let z=-1;z<=0;z++){
  const c:Vec3=[p[0]+x,p[1]+y,p[2]+z];
  if(c.some((v,i)=>v<MIN[i]||v>=MAX[i]))continue;
  const o:Vec3=[Math.floor(c[0]/BLOCK)*BLOCK,Math.floor(c[1]/BLOCK)*BLOCK,Math.floor(c[2]/BLOCK)*BLOCK];
  result.set(key(o),o);
 }
 return [...result.values()];
}
