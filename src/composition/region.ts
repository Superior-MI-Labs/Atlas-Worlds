import {assert,key,type Vec3,type WorldDomain} from "../terrain/field.ts";
import {validatePalette,copyPlacementBinding,type MaterialBinding} from "./content-binding.ts";
import {MAX_PLACEMENTS,validTransform,type Placement} from "./placements.ts";
import {TOTAL,type Weights} from "./material-weights.ts";
export const MAX_REGION_SAMPLES=65536;
export type RegionSample=readonly [number,number,Weights];
export type Region={schema:"atlas-worlds-region/1";axes:"xyz-z-up";spacing:number;counts:Vec3;bindings:readonly MaterialBinding[];samples:RegionSample[];placements:Placement[]};
const point=(p:unknown):p is Vec3=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const ints=(p:unknown):p is Vec3=>point(p)&&p.every(Number.isSafeInteger);
export function within(p:Vec3,lo:Vec3,hi:Vec3){return p.every((v,i)=>v>=lo[i]-1e-10&&v<=hi[i]+1e-10);}
export function latticePoint(p:Vec3,d:WorldDomain):Vec3{
 assert(point(p),"Invalid region coordinates");
 const q=p.map(v=>Math.round(v/d.spacing)) as [number,number,number];
 assert(q.every((v,i)=>Math.abs(v*d.spacing-p[i])<1e-8)&&d.inside(q,true),"Region coordinates must align to interior sample spacing");return q;
}
export function regionCount(counts:Vec3){assert(ints(counts)&&counts.every(n=>n>=2&&n<=128),"Region needs at least two samples per axis");const count=counts.reduce((a,b)=>a*b,1);assert(count<=MAX_REGION_SAMPLES,"Region sample budget exceeded (65536)");return count;}
// Feather is an inward transition on all six faces; its outer samples are unchanged.
export function featherCells(width_m:number,spacing:number,counts:Vec3){
 const n=Math.round(width_m/spacing);assert(Number.isFinite(width_m)&&width_m>=0&&Math.abs(n*spacing-width_m)<1e-8&&n<=Math.floor((Math.min(...counts)-1)/2),"Feather must align to sample spacing and fit inside the region");
 return n;
}
export function regionInfluence(p:Vec3,counts:Vec3,feather:number){
 if(!feather)return 1;
 const t=Math.max(0,Math.min(1,Math.min(...p.map((v,i)=>Math.min(v,counts[i]-1-v)))/feather));
 return t*t*(3-2*t);
}
export function regionCorePlacement(p:Vec3,lo:Vec3,hi:Vec3,spacing:number,feather:number){
 if(!feather)return within(p.map(v=>v/spacing) as unknown as Vec3,lo,hi);
 const q=p.map(v=>v/spacing),lower=Math.floor(q[2]+1e-10),upper=Math.ceil(q[2]-1e-10);
 return q[0]>=lo[0]+feather&&q[0]<=hi[0]-feather&&q[1]>=lo[1]+feather&&q[1]<=hi[1]-feather&&lower>=lo[2]+feather&&upper<=hi[2]-feather;
}
export function* localPoints(counts:Vec3):Generator<Vec3>{for(let x=0;x<counts[0];x++)for(let y=0;y<counts[1];y++)for(let z=0;z<counts[2];z++)yield [x,y,z];}
export function placementAnchor(p:Placement):Vec3{
 const m=/^marker:(-?\d+),(-?\d+),(-?\d+)$/.exec(p.id);assert(m,"Invalid placement anchor");const a=[Number(m[1]),Number(m[2]),Number(m[3])] as const;assert(ints(a)&&p.id==="marker:"+key(a),"Invalid placement anchor");return a;
}
export function rotatePoint(p:Vec3,counts:Vec3,turns:number):Vec3{
 assert(Number.isInteger(turns)&&turns>=0&&turns<=3,"Region rotation must be a quarter turn");
 const [x,y,z]=p,[w,h]=counts;return turns===0?[x,y,z]:turns===1?[h-1-y,x,z]:turns===2?[w-1-x,h-1-y,z]:[y,w-1-x,z];
}
export function rotatedCounts(counts:Vec3,turns:number):Vec3{return turns%2?[counts[1],counts[0],counts[2]]:counts;}
export function parseRegion(raw:unknown):Region{
 const r=raw as Region;
 assert(r&&typeof r==="object"&&!Array.isArray(r)&&Object.keys(r).length===7&&r.schema==="atlas-worlds-region/1"&&r.axes==="xyz-z-up"&&Number.isFinite(r.spacing)&&r.spacing>=.5&&r.spacing<=2,"Invalid region format");
 const count=regionCount(r.counts),bindings=validatePalette(r.bindings);
 assert(Array.isArray(r.samples)&&r.samples.length===count,"Invalid region sample count");
 const samples=r.samples.map(row=>{
  assert(Array.isArray(row)&&row.length===3&&Number.isFinite(row[0])&&Math.abs(row[0])<=256*r.spacing&&Number.isSafeInteger(row[1])&&row[1]>=0&&row[1]<=TOTAL&&Array.isArray(row[2])&&row[2].length>=2&&row[2].length<=bindings.length&&row[2].every(v=>Number.isSafeInteger(v)&&v>=0)&&row[2].reduce((a,b)=>a+b,0)<=TOTAL,"Invalid region sample");
  return [row[0],row[1],[...row[2]]] as RegionSample;
 });
 assert(Array.isArray(r.placements)&&r.placements.length<=MAX_PLACEMENTS,"Invalid region placements");
 const ids=new Set<string>(),hi=r.counts.map(v=>v-1) as unknown as Vec3;
 const placements=r.placements.map(p=>{
  assert(p&&typeof p==="object"&&Object.keys(p).every(k=>["id","definition","position","yaw_deg","scale"].includes(k))&&validTransform(p)&&typeof p.id==="string"&&point(p.position),"Invalid region placement");
  const a=placementAnchor(p),q=p.position.map(v=>v/r.spacing) as unknown as Vec3;
  assert(within(a,[0,0,0],hi)&&within(q,[0,0,0],hi)&&Math.abs(q[0]-a[0])<1e-8&&Math.abs(q[1]-a[1])<1e-8&&q[2]>=a[2]-1e-8&&q[2]<=a[2]+1+1e-8&&!ids.has(p.id),"Invalid or duplicate region placement");
  ids.add(p.id);return {...p,definition:copyPlacementBinding(p.definition),position:[...p.position] as Vec3};
 });
 return {schema:r.schema,axes:r.axes,spacing:r.spacing,counts:[...r.counts],bindings,samples,placements};
}
