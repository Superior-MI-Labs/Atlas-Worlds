import {assert,key,type WorldDomain,interpolateSample,sampleGradient,type Vec3,type Sampler,type BrushSettings} from "../terrain/field.ts";
import {bindingKey,copyPlacementBinding,validatePlacementBinding,type PlacementBinding,type SpriteBinding} from "./content-binding.ts";
import {contextInfluence,inclination} from "./spatial-context.ts";
import {latticeHash,patternInfluence,smoothstep} from "./spatial-pattern.ts";
// A local qualification marker is deliberately not a published Atlas asset.
export const MAX_PLACEMENTS=1024;
export type Placement=Readonly<{id:string;definition:PlacementBinding;position:Vec3;yaw_deg?:number;scale?:number}>;
export const normalizeYaw=(v:number)=>((v%360)+360)%360;
export function validTransform(p:Pick<Placement,"yaw_deg"|"scale">){return (p.yaw_deg===undefined||Number.isFinite(p.yaw_deg)&&p.yaw_deg>=0&&p.yaw_deg<360)&&(p.scale===undefined||Number.isFinite(p.scale)&&p.scale>=.25&&p.scale<=4);}
export type Scatter=Readonly<{operation:"place"|"remove";density:number;spacing_m:number;asset?:SpriteBinding;assets?:readonly {asset:SpriteBinding;weight:number}[];scale_range?:readonly [number,number];random_yaw?:boolean}>;
type Edit={before:Placement|null;after:Placement|null};
export type PlacementPatch=Map<string,Edit>;
const distance=(a:Vec3,b:Vec3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const idFor=(x:number,y:number,z:number)=>"marker:"+key([x,y,z]);
const random=(x:number,y:number,z:number,seed:number)=>latticeHash(x,z,-y,seed)/4294967296;
export function scatterBindings(s:Scatter|undefined):SpriteBinding[]{return s?.assets?.map(e=>e.asset)??(s?.asset?[s.asset]:[]);}
export function scatterChoice(s:Scatter,u:number):PlacementBinding{if(!s.assets)return s.asset??"diagnostic-marker/1";let n=u*s.assets.reduce((a,b)=>a+b.weight,0);for(const e of s.assets){n-=e.weight;if(n<0)return e.asset;}return s.assets.at(-1)!.asset;}
export function validateScatter(p:Scatter){
 assert(p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).every(k=>["operation","density","spacing_m","asset","assets","scale_range","random_yaw"].includes(k))&&["place","remove"].includes(p.operation)&&Number.isFinite(p.density)&&p.density>=0&&p.density<=1&&Number.isFinite(p.spacing_m)&&p.spacing_m>=.5&&p.spacing_m<=8,"Invalid scatter settings");
 if(p.assets!==undefined){assert(p.operation==="place"&&!p.asset&&Array.isArray(p.assets)&&p.assets.length>=1&&p.assets.length<=16,"Invalid scatter collection");for(const e of p.assets){assert(e&&Object.keys(e).length===2&&Number.isFinite(e.weight)&&e.weight>0&&e.weight<=100,"Invalid scatter weight");validatePlacementBinding(e.asset);assert(typeof e.asset!=="string","Invalid scatter asset");}assert(new Set(p.assets.map(e=>bindingKey(e.asset))).size===p.assets.length,"Duplicate scatter asset");}
 if(p.scale_range!==undefined)assert(p.operation==="place"&&Array.isArray(p.scale_range)&&p.scale_range.length===2&&p.scale_range.every(v=>Number.isFinite(v)&&v>=.25&&v<=4)&&p.scale_range[0]<=p.scale_range[1],"Invalid scale range");
 if(p.random_yaw!==undefined)assert(p.operation==="place"&&typeof p.random_yaw==="boolean","Invalid yaw variation");
 if(p.asset!==undefined){assert(p.operation==="place","Removal does not select an asset");validatePlacementBinding(p.asset);assert(typeof p.asset!=="string","Invalid sprite selection");}
}
function copy(p:Placement):Placement{return Object.freeze({...p,definition:copyPlacementBinding(p.definition),position:Object.freeze([...p.position] as [number,number,number])});}
const same=(a:Placement|null,b:Placement|null)=>a===b||!!a&&!!b&&a.id===b.id&&bindingKey(a.definition)===bindingKey(b.definition)&&a.position.every((v,i)=>v===b.position[i])&&(a.yaw_deg??0)===(b.yaw_deg??0)&&(a.scale??1)===(b.scale??1);
export function legacyAnchorMatches(p:Placement,domain:WorldDomain){const m=/^marker:(-?\d+),(-?\d+),(-?\d+)$/.exec(p.id);if(!m)return false;const z=p.position[2]/domain.spacing;return z>=Number(m[3])-1e-10&&z<=Number(m[3])+1+1e-10;}
function valid(p:Placement,domain:WorldDomain){
 const spacing=domain.spacing;
 if(!p||typeof p!=="object"||!Object.keys(p).every(k=>["id","definition","position","yaw_deg","scale"].includes(k))||!validTransform(p)||typeof p.id!=="string"||!Array.isArray(p.position)||p.position.length!==3||!domain.contains(p.position,true))return false;
 try{validatePlacementBinding(p.definition);}catch{return false;}
 const [x,y]=p.position.map(v=>v/spacing);
 if(/^instance:[1-9]\d{0,8}$/.test(p.id))return Math.abs(x-Math.round(x))<1e-10&&Math.abs(y-Math.round(y))<1e-10;
 const match=/^marker:(-?\d+),(-?\d+),(-?\d+)$/.exec(p.id);
 return !!match&&Math.abs(Number(match[1])-x)<1e-10&&Math.abs(Number(match[2])-y)<1e-10&&p.id===idFor(Number(match[1]),Number(match[2]),Number(match[3]));
}
// Follow a local upward crossing, not the highest ground in a column.
function crossings(field:Sampler,x:number,y:number){const out:number[]=[];for(let z=field.domain.min[2];z<field.domain.max[2];z++){const a=field.sample([x,y,z]),b=field.sample([x,y,z+1]);if(a<0&&b>=0)out.push((z+a/(a-b))*field.spacing);}return out;}
export function nearestSurface(field:Sampler,point:Vec3):Vec3|null{
 const s=field.spacing,x=Math.round(point[0]/s),y=Math.round(point[1]/s);
 if(x<=field.domain.min[0]||x>=field.domain.max[0]||y<=field.domain.min[1]||y>=field.domain.max[1])return null;
 const z=crossings(field,x,y).sort((a,b)=>Math.abs(a-point[2])-Math.abs(b-point[2]))[0];
 return z!==undefined&&Math.abs(z-point[2])<=2*s&&field.domain.contains([x*s,y*s,z],true)?[x*s,y*s,z]:null;
}
export class Placements{
 #entries=new Map<string,Placement>();
 follow(patch:PlacementPatch,before:Sampler,after:Sampler,changed:Iterable<Vec3>,incremental=false){
  if(!incremental)patch.clear();const columns=new Set(Array.from(changed,p=>p[0]+","+p[1]));
  for(const p of this.list(incremental?patch:undefined)){
   const s=before.spacing,x=Math.round(p.position[0]/s),y=Math.round(p.position[1]/s);
   if(!columns.has(x+","+y))continue;
   const a=crossings(before,x,y),b=crossings(after,x,y),index=a.findIndex(z=>Math.abs(z-p.position[2])<1e-7);
   if(index<0||a.length!==b.length||Math.abs(b[index]-a[index])>4*s||Math.abs(b[index]-a[index])<1e-10)continue;
   if(before.protectionSample&&interpolateSample(before,p.position,q=>before.protectionSample!(q))>0)continue;
   const position:Vec3=[p.position[0],p.position[1],b[index]];
   if(!after.domain.contains(position,true))continue;
   const original=this.#entries.get(p.id)??null,next=copy({...p,position});if(same(original,next))patch.delete(p.id);else patch.set(p.id,{before:original,after:next});
  }
 }
 nextId(){let i=1;while(this.#entries.has("instance:"+i))i++;return "instance:"+i;}
 get count(){return this.#entries.size;}
 list(patch?:PlacementPatch){const out=new Map(this.#entries);if(patch)for(const [id,e] of patch)e.after?out.set(id,e.after):out.delete(id);return [...out.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);}
 dab(patch:PlacementPatch,field:Sampler,center:Vec3,radius:number,settings:BrushSettings,scatter:Scatter){
  const entries=new Map(this.list(patch).map(p=>[p.id,p]));
  const set=(id:string,after:Placement|null)=>{const before=this.#entries.get(id)??null;if(same(before,after))patch.delete(id);else patch.set(id,{before,after});if(after)entries.set(id,after);else entries.delete(id);};
  const s=field.spacing,seed=settings.pattern?.seed??0;
  if(scatter.operation==="remove"){
   for(const p of entries.values())if(distance(p.position,center)<=radius&&(!field.protectionSample||interpolateSample(field,p.position,q=>field.protectionSample!(q))===0))set(p.id,null);
   return;
  }
  if(scatter.density===0||entries.size>=MAX_PLACEMENTS)return;
  // Global vertical lattice edges, not render triangles. Multiple upward
  // crossings can represent cave floors and terraces. Stable IDs prevent piling.
  const lo=center.map((v,i)=>Math.max(field.domain.min[i]+1,Math.floor((v-radius)/s)));
  const hi=center.map((v,i)=>Math.min(field.domain.max[i]-1,Math.ceil((v+radius)/s)));
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const a:Vec3=[x,y,z],b:Vec3=[x,y,z+1],va=field.sample(a),vb=field.sample(b);
   if(va>=0||vb<0)continue;
   const t=va/(va-vb),position:Vec3=[x*s,y*s,(z+t)*s],d=distance(position,center),id=idFor(x,y,z);
   if(d>radius||entries.has(id)||entries.size>=MAX_PLACEMENTS)continue;
   const ga=sampleGradient(p=>field.sample(p),a,s,field.domain),gb=sampleGradient(p=>field.sample(p),b,s,field.domain);
   const angle=inclination([lerp(ga[0],gb[0],t),lerp(ga[1],gb[1],t),lerp(ga[2],gb[2],t)]);
   if(angle===undefined||angle>=90)continue;
   const mask=contextInfluence(settings.context,{elevation_m:position[2],inclination_deg:angle})??0;
   const protection=lerp(field.protectionSample?.(a)??0,field.protectionSample?.(b)??0,t);
   const chance=(1-protection)*scatter.density*settings.strength*(1-settings.falloff*smoothstep(d/radius))*mask*patternInfluence(settings.pattern,position);
   if(random(x,y,z,seed)>=chance||[...entries.values()].some(p=>distance(p.position,position)<scatter.spacing_m))continue;
   const definition=scatterChoice(scatter,random(x,y,z,seed^0x6a09e667)),scale=scatter.scale_range?lerp(scatter.scale_range[0],scatter.scale_range[1],random(x,y,z,seed^0x3c6ef372)):undefined,yaw=scatter.random_yaw?random(x,y,z,seed^0x1f83d9ab)*360:undefined;
   set(id,copy({id,definition,position,...(scale!==undefined?{scale}:{}),...(yaw!==undefined?{yaw_deg:yaw}:{})}));
  }
 }
 validate(patch:PlacementPatch,domain:WorldDomain,reverse=false){
  let count=this.count;
  for(const [id,e] of patch){const before=reverse?e.after:e.before,after=reverse?e.before:e.after;
   assert((!before||valid(before,domain)&&before.id===id)&&(!after||valid(after,domain)&&after.id===id)&&same(this.#entries.get(id)??null,before),"Stale or invalid placement");
   count+=Number(!!after)-Number(!!before);
  }assert(count>=0&&count<=MAX_PLACEMENTS,"Placement quota exceeded");
 }
 apply(patch:PlacementPatch,domain:WorldDomain,reverse=false){
  this.validate(patch,domain,reverse);
  for(const [id,e] of patch){const p=reverse?e.before:e.after;if(p)this.#entries.set(id,copy(p));else this.#entries.delete(id);}
 }
 static restore(raw:unknown,domain:WorldDomain){
  assert(Array.isArray(raw)&&raw.length<=MAX_PLACEMENTS,"Invalid placement records");
  const result=new Placements(),patch:PlacementPatch=new Map();
  for(const p of raw){assert(valid(p,domain)&&!patch.has(p.id),"Invalid or duplicate placement");patch.set(p.id,{before:null,after:p});}
  result.apply(patch,domain);return result;
 }
}
