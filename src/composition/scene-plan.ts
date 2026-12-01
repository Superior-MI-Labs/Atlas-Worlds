import {assert,WorldDomain,type Vec3} from "../terrain/field.ts";
import {latticeHash} from "./spatial-pattern.ts";
import {meshBuffer,meshChunk,type MeshData,type Vertex} from "../terrain/mesh.ts";
import {TOTAL,blendWeights,type Weights} from "./material-weights.ts";
import {validatePalette,validateSprite,validateSurface,bindingKey,extendPalette,type SurfaceBinding,type SpriteBinding,type MaterialBinding} from "./content-binding.ts";
import type {Placement} from "./placements.ts";
import {compileRooms,roomSurfaceRoles,type RoomTemplate,type RoomInstance,type RoomPart,type RoomConnection} from "./room-assembly.ts";
export type XY=readonly [number,number];
type Hill={center:XY;radius_m:number;height_m:number};
type Path={points:XY[];width_m:number};
export type SemanticRegion={id:string;name:string;min:XY;max:XY;tags:string[]};
type Population={center:XY;radius_m:number;spacing_m:number;density:number;asset?:SpriteBinding;blocking?:boolean;scale_range?:readonly [number,number];id?:string;region?:string;exclude_regions?:string[];max_slope_deg?:number;near?:{population:string;distance_m:number}};
export type SceneProp={id:string;point:XY;asset:SpriteBinding;scale:number;yaw_deg:number;blocking:boolean};
export type StudyPlacement=Placement&{blocking:boolean};
export type Structure={center:XY;size_m:Vec3;elevation_offset_m:number;id?:string;walkable?:boolean};
export type SurfaceEndpoint={surface:string;point:XY};
export type SurfaceLink={from:SurfaceEndpoint;to:SurfaceEndpoint};
export type SurfaceLayer={id:string;material:SurfaceBinding;opacity:number;feather_m:number;region?:string;min_slope_deg?:number};
export type ScenePlan={schema:"atlas-worlds-study/1";name:string;seed:number;spacing_m:.5|1|2;hills:Hill[];paths:Path[];populations:Population[];structures:Structure[];materials?:MaterialBinding[];surface_layers?:SurfaceLayer[];links?:SurfaceLink[];props?:SceneProp[];room_templates?:RoomTemplate[];rooms?:RoomInstance[];room_connections?:RoomConnection[];regions?:SemanticRegion[]};
const shape=(o:unknown,keys:string[],optional:string[]=[])=>!!o&&typeof o==="object"&&!Array.isArray(o)&&keys.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>keys.includes(k)||optional.includes(k));
const bounded=(n:unknown,min:number,max:number)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
const xy=(p:unknown):p is XY=>Array.isArray(p)&&p.length===2&&bounded(p[0],-23,23)&&bounded(p[1],-15,15);
const list=(v:unknown,n:number)=>Array.isArray(v)&&v.length<=n;
export function parseScenePlan(raw:unknown):ScenePlan{
 const p=raw as ScenePlan;
 assert(shape(p,["schema","name","seed","spacing_m","hills","paths","populations","structures"],["materials","surface_layers","links","props","room_templates","rooms","room_connections","regions"])&&p.schema==="atlas-worlds-study/1"&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=80&&Number.isSafeInteger(p.seed)&&bounded(p.seed,0,2147483647)&&[.5,1,2].includes(p.spacing_m),"Invalid study manifest");
 assert(list(p.hills,12)&&list(p.paths,8)&&list(p.populations,8)&&list(p.structures,32),"Study feature budget exceeded");
 for(const h of p.hills)assert(shape(h,["center","radius_m","height_m"])&&xy(h.center)&&bounded(h.radius_m,1,32)&&bounded(h.height_m,-2,6),"Invalid hill");
 for(const path of p.paths)assert(shape(path,["points","width_m"])&&list(path.points,32)&&path.points.length>=2&&path.points.every(xy)&&bounded(path.width_m,.5,8),"Invalid path");
 const regionIds=new Set<string>(),populationIds=new Set<string>();
 const identifier=(v:unknown)=>typeof v==="string"&&/^[a-z][a-z0-9-]{0,47}$/.test(v);
 if(p.regions!==undefined){assert(list(p.regions,24),"Region budget exceeded");for(const r of p.regions){assert(shape(r,["id","name","min","max","tags"])&&identifier(r.id)&&!regionIds.has(r.id)&&typeof r.name==="string"&&r.name.length>0&&r.name.length<=80&&xy(r.min)&&xy(r.max)&&r.max[0]-r.min[0]>=.5&&r.max[1]-r.min[1]>=.5&&list(r.tags,12)&&r.tags.every(t=>typeof t==="string"&&t.length>0&&t.length<=48),"Invalid or duplicate region");regionIds.add(r.id);}}
 for(const pop of p.populations){assert(shape(pop,["center","radius_m","spacing_m","density"],["asset","blocking","scale_range","id","region","exclude_regions","max_slope_deg","near"])&&xy(pop.center)&&bounded(pop.radius_m,1,32)&&bounded(pop.spacing_m,.5,8)&&bounded(pop.density,0,1),"Invalid population");if(pop.asset)validateSprite(pop.asset);assert(pop.blocking===undefined||typeof pop.blocking==="boolean","Invalid population blocking policy");if(pop.scale_range!==undefined)assert(Array.isArray(pop.scale_range)&&pop.scale_range.length===2&&pop.scale_range.every(n=>bounded(n,.25,4))&&pop.scale_range[0]<=pop.scale_range[1],"Invalid population scale range");
  assert(pop.region===undefined||regionIds.has(pop.region),"Unknown population region");assert(pop.exclude_regions===undefined||list(pop.exclude_regions,24)&&pop.exclude_regions.every(r=>regionIds.has(r))&&new Set(pop.exclude_regions).size===pop.exclude_regions.length,"Invalid excluded regions");
  assert(pop.max_slope_deg===undefined||bounded(pop.max_slope_deg,0,90),"Invalid population slope limit");
  if(pop.near!==undefined)assert(shape(pop.near,["population","distance_m"])&&populationIds.has(pop.near.population)&&bounded(pop.near.distance_m,.25,12),"Population dependency must reference an earlier named population");
  if(pop.id!==undefined){assert(identifier(pop.id)&&!populationIds.has(pop.id),"Invalid or duplicate population ID");populationIds.add(pop.id);}
 }
 if(p.props!==undefined){assert(list(p.props,64),"Invalid explicit props");const ids=new Set<string>();for(const prop of p.props){assert(shape(prop,["id","point","asset","scale","yaw_deg","blocking"])&&typeof prop.id==="string"&&/^[a-z][a-z0-9-]{0,47}$/.test(prop.id)&&!ids.has(prop.id)&&xy(prop.point)&&bounded(prop.scale,.25,4)&&bounded(prop.yaw_deg,0,360)&&prop.yaw_deg<360&&typeof prop.blocking==="boolean","Invalid explicit prop");validateSprite(prop.asset);ids.add(prop.id);}}
 const ids=new Set<string>(["ground"]);for(const b of p.structures){assert(shape(b,["center","size_m","elevation_offset_m"],["id","walkable"])&&xy(b.center)&&Array.isArray(b.size_m)&&b.size_m.length===3&&b.size_m.every(n=>bounded(n,.25,12))&&bounded(b.elevation_offset_m,-3,8)&&Math.abs(b.center[0])+b.size_m[0]/2<=24&&Math.abs(b.center[1])+b.size_m[1]/2<=16,"Invalid structure");
  assert(b.walkable===undefined||typeof b.walkable==="boolean","Invalid walkable flag");assert(!b.walkable||b.id!==undefined,"Walkable structure requires stable ID");if(b.id!==undefined){assert(typeof b.id==="string"&&/^[a-z][a-z0-9-]{0,47}$/.test(b.id)&&!ids.has(b.id),"Invalid or duplicate structure ID");ids.add(b.id);}}
 const layout=roomLayout(p);for(const b of layout.parts){assert(!ids.has(b.id),"Assembly part conflicts with an existing structure ID");ids.add(b.id);}
 // Do not allow legacy solids to intrude into room footprints; room geometry and gameplay share the same parts.
 for(const a of layout.parts.filter(b=>b.role==="floor"))for(const b of p.structures)assert(Math.abs(a.center[0]-b.center[0])>=(a.size_m[0]+b.size_m[0])/2||Math.abs(a.center[1]-b.center[1])>=(a.size_m[1]+b.size_m[1])/2,"Room overlaps existing structure");
 if(p.links!==undefined){assert(list(p.links,64),"Invalid surface links");const validEndpoint=(e:SurfaceEndpoint)=>{if(!shape(e,["surface","point"])||!xy(e.point))return false;if(e.surface==="ground")return true;const b=[...p.structures,...layout.parts].find(b=>b.walkable&&b.id===e.surface);return !!b&&Math.abs(e.point[0]-b.center[0])<=b.size_m[0]/2&&Math.abs(e.point[1]-b.center[1])<=b.size_m[1]/2;};for(const l of p.links)assert(shape(l,["from","to"])&&validEndpoint(l.from)&&validEndpoint(l.to)&&l.from.surface!==l.to.surface,"Invalid explicit surface link");}
 if(p.materials!==undefined){const m=validatePalette(p.materials);assert(m.length===4,"Study requires two exact Atlas surface bindings");}
 if(p.surface_layers!==undefined){assert(list(p.surface_layers,4)&&(!p.surface_layers.length||p.materials),"Surface layers require a ground/path palette (maximum four layers)");const layerIds=new Set<string>();for(const l of p.surface_layers){assert(shape(l,["id","material","opacity","feather_m"],["region","min_slope_deg"])&&identifier(l.id)&&!layerIds.has(l.id)&&bounded(l.opacity,0,1)&&bounded(l.feather_m,0,8)&&(l.region===undefined||regionIds.has(l.region))&&(l.min_slope_deg===undefined||bounded(l.min_slope_deg,0,90)),"Invalid surface layer");validateSurface(l.material);layerIds.add(l.id);}validatePalette(terrainPalette(p));}
 validatePalette(scenePalette(p));
 return structuredClone(p);
}
const distance=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function segmentDistance(x:XY,a:XY,b:XY){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x[0]-a[0])*dx+(x[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return distance(x,[a[0]+t*dx,a[1]+t*dy]);}
export function elevation(p:ScenePlan,x:number,y:number){return Math.max(-3,Math.min(6,p.hills.reduce((z,h)=>{const t=Math.max(0,1-distance([x,y],h.center)/h.radius_m);return z+h.height_m*t*t*(3-2*t);},.35)));}
export function roadWeight(p:ScenePlan,x:number,y:number){let w=0;for(const road of p.paths)for(let i=1;i<road.points.length;i++){const d=segmentDistance([x,y],road.points[i-1],road.points[i]);w=Math.max(w,Math.max(0,Math.min(1,(road.width_m/2+.5-d))));}return w;}
// The authored base pair remains backward compatible. Extra palette slots derive
// from exact layer bindings, never from mutable indexes stored in a manifest.
function terrainPalette(p:ScenePlan):MaterialBinding[]{return [...(p.materials??["diagnostic:a","diagnostic:b"]),...(p.surface_layers??[]).map(l=>l.material)];}
export function architecturalBindings(p:ScenePlan):SurfaceBinding[]{return (p.room_templates??[]).flatMap(t=>roomSurfaceRoles.flatMap(role=>t.surfaces?.[role]?[t.surfaces[role]!]:[]));}
export function scenePalette(p:ScenePlan):MaterialBinding[]{return [...extendPalette(terrainPalette(p),architecturalBindings(p)).palette];}
export function surfaceWeights(p:ScenePlan,x:number,y:number):Weights{
 const w=Math.round(roadWeight(p,x,y)*TOTAL);if(!p.materials)return [w,0];
 if(!p.surface_layers?.length)return [0,0,TOTAL-w,w];
 let result:Weights=[0,0,TOTAL,0];
 const smooth=(t:number)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 for(const [i,l] of p.surface_layers.entries()){
  let strength=l.opacity;
  if(l.region){const r=p.regions!.find(r=>r.id===l.region)!;if(!regionContains(r,x,y))continue;const edge=Math.min(x-r.min[0],r.max[0]-x,y-r.min[1],r.max[1]-y);if(l.feather_m>0)strength*=smooth(edge/l.feather_m);}
  if(l.min_slope_deg!==undefined){const slope=slopeDegrees(p,x,y);strength*=smooth((slope-l.min_slope_deg)/5);}
  if(strength<=0)continue;const target=Array(5+i).fill(0) as number[];target[4+i]=TOTAL;result=blendWeights(result,target,strength);
 }
 return blendWeights(result,[0,0,0,TOTAL],w/TOTAL);
}
const weights=surfaceWeights;
export function roomLayout(p:ScenePlan){return compileRooms(p.room_templates,p.rooms,(x,y)=>elevation(p,x,y),p.room_connections);}
export function sceneStructures(p:ScenePlan):(Structure|RoomPart)[]{return [...p.structures,...roomLayout(p).parts];}
export function regionContains(r:SemanticRegion,x:number,y:number){return x>=r.min[0]&&x<=r.max[0]&&y>=r.min[1]&&y<=r.max[1];}
export function slopeDegrees(p:ScenePlan,x:number,y:number){const s=.125,dx=(elevation(p,x+s,y)-elevation(p,x-s,y))/(2*s),dy=(elevation(p,x,y+s)-elevation(p,x,y-s))/(2*s);return Math.atan(Math.hypot(dx,dy))*180/Math.PI;}
export function planPlacements(p:ScenePlan):StudyPlacement[]{
 const structures=sceneStructures(p),regions=new Map((p.regions??[]).map(r=>[r.id,r])),populations=new Map<string,StudyPlacement[]>();
 const out:StudyPlacement[]=(p.props??[]).map(prop=>({id:"prop:"+prop.id,definition:prop.asset,position:[...prop.point,elevation(p,...prop.point)],scale:prop.scale,yaw_deg:prop.yaw_deg,blocking:prop.blocking}));
 for(const [i,pop] of p.populations.entries()){
  const blocking=pop.blocking??true,layerStart=out.length,region=pop.region?regions.get(pop.region):undefined,excluded=(pop.exclude_regions??[]).map(id=>regions.get(id)!),near=pop.near?populations.get(pop.near.population):undefined;
  // A decorative layer may coexist with a canopy layer. Blocking populations
  // retain shared spacing; decorative populations enforce their own spacing.
  for(let ix=0;ix<=Math.floor(46/pop.spacing_m);ix++)for(let iy=0;iy<=Math.floor(30/pop.spacing_m);iy++){
   const x=-23+ix*pop.spacing_m,y=-15+iy*pop.spacing_m;
   if(region&&!regionContains(region,x,y)||excluded.some(r=>regionContains(r,x,y))||pop.max_slope_deg!==undefined&&slopeDegrees(p,x,y)>pop.max_slope_deg||pop.near&&(!near||!near.some(a=>Math.hypot(x-a.position[0],y-a.position[1])<=pop.near!.distance_m))||distance([x,y],pop.center)>pop.radius_m||roadWeight(p,x,y)>.1||latticeHash(Math.round(x*100),Math.round(y*100),i,p.seed)/4294967296>=pop.density||structures.some(b=>Math.abs(x-b.center[0])<b.size_m[0]/2+.5&&Math.abs(y-b.center[1])<b.size_m[1]/2+.5)||out.some((a,j)=>(blocking?a.blocking:j>=layerStart)&&Math.hypot(x-a.position[0],y-a.position[1])<pop.spacing_m-1e-8))continue;
   assert(out.length<1024,"Study population exceeds instance budget");const range=pop.scale_range??[2,2],u=latticeHash(Math.round(x*100),Math.round(y*100),i,p.seed^0x53a9b271)/4294967296;
   out.push({id:"study:"+(pop.id??i)+":"+ix+","+iy,definition:pop.asset??"diagnostic-marker/1",position:[x,y,elevation(p,x,y)],scale:range[0]+(range[1]-range[0])*u,blocking});
  }
  if(pop.id)populations.set(pop.id,out.slice(layerStart));
 }
 return out;
}
export function sceneBindings(p:ScenePlan){return [...(p.materials??[]),...(p.surface_layers??[]).map(l=>l.material),...architecturalBindings(p),...p.populations.flatMap(p=>p.asset?[p.asset]:[]),...(p.props??[]).map(p=>p.asset)];}
export function studyDomain(p:ScenePlan){return new WorldDomain(p.spacing_m,[48,32,16]);}
export type StudyMesh={origin:Vec3;data:MeshData};
export function buildTerrain(p:ScenePlan,backend:"heightfield"|"volume"): {meshes:StudyMesh[];triangles:number;bytes:number;elapsed_ms:number;reads:number}{
 const d=studyDomain(p),s=d.spacing,start=performance.now();let reads=0;
 const height=(x:number,y:number)=>{reads++;return elevation(p,x*s,y*s);};
 const meshes:StudyMesh[]=[];
 if(backend==="volume"){
  // An open top surface, not a closed solid: compare the same elevation
  // function and XY extent, without charging the volume for artificial sides.
  const field={domain:d,spacing:s,sample:([x,y,z]:Vec3)=>z*s-height(x,y),materialSample:([x,y]:Vec3)=>weights(p,x*s,y*s)};
  for(const origin of d.chunks){const data=meshChunk(field,origin);if(data.positions.length)meshes.push({origin,data});}
 }else{
  const cache=new Map<string,Vertex>();
  const vertex=(x:number,y:number):Vertex=>{const key=x+","+y,old=cache.get(key);if(old)return old;
   const a=Math.max(d.min[0],x-1),b=Math.min(d.max[0],x+1),c=Math.max(d.min[1],y-1),e=Math.min(d.max[1],y+1),gx=-(height(b,y)-height(a,y))/((b-a)*s),gy=-(height(x,e)-height(x,c))/((e-c)*s),n=Math.hypot(gx,gy,1);
   const v:Vertex={p:[x*s,y*s,height(x,y)],n:[gx/n,gy/n,1/n],w:weights(p,x*s,y*s),mask:0};cache.set(key,v);return v;};
  for(let x=d.min[0];x<d.max[0];x+=8)for(let y=d.min[1];y<d.max[1];y+=8){
   const buffer=meshBuffer();for(let i=x;i<x+8;i++)for(let j=y;j<y+8;j++){const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i+1,j+1),e=vertex(i,j+1);for(const v of [a,b,c,a,c,e])buffer.append(v);}
   meshes.push({origin:[x,y,0],data:buffer.finish()});
  }
 }
 return {meshes,triangles:meshes.reduce((n,m)=>n+m.data.positions.length/9,0),bytes:meshes.reduce((n,m)=>n+Object.values(m.data).reduce((a,b)=>a+b.byteLength,0),0),elapsed_ms:performance.now()-start,reads};
}
export function structureBase(p:ScenePlan,b:Structure){return elevation(p,...b.center)+b.elevation_offset_m;}
export function buildStructures(p:ScenePlan,showRoofs=true):StudyMesh[]{
 const palette=scenePalette(p);return sceneStructures(p).flatMap((b,i)=>{
  if(!showRoofs&&"role" in b&&b.role==="roof")return [];
  const [x,y]=b.center,[w,h,t]=b.size_m,z=structureBase(p,b),points:Vec3[]=Array.from({length:8},(_,j)=>[x+(j&1?w/2:-w/2),y+(j&2?h/2:-h/2),z+(j&4?t:0)]);
  const faces:{ids:number[];n:Vec3}[]=[{ids:[0,2,3,1],n:[0,0,-1]},{ids:[4,5,7,6],n:[0,0,1]},{ids:[0,1,5,4],n:[0,-1,0]},{ids:[2,6,7,3],n:[0,1,0]},{ids:[0,4,6,2],n:[-1,0,0]},{ids:[1,3,7,5],n:[1,0,0]}];
  const material="material" in b?b.material:undefined,slot=material?palette.findIndex(v=>bindingKey(v)===bindingKey(material)):-1;const partWeights:Weights=slot>=2?Array.from({length:slot+1},(_,i)=>i===slot?TOTAL:0):"role" in b&&b.role==="roof"?[0,TOTAL]:[TOTAL,0];
  const buffer=meshBuffer();for(const {ids,n} of faces)for(const j of [0,1,2,0,2,3])buffer.append({p:points[ids[j]],n,w:partWeights,mask:0});
  return [{origin:[1000+i,0,0],data:buffer.finish()}];
 });
}
const defaults={schema:"atlas-worlds-study/1" as const,seed:18472,spacing_m:1 as const};
export const examples:Record<string,ScenePlan>={
 regional:{...defaults,name:"Regional woodland composition",hills:[{center:[-13,5],radius_m:13,height_m:3}],paths:[{points:[[-23,-1],[23,-1]],width_m:3}],regions:[{id:"woods",name:"Woodland",min:[-21,2],max:[6,14],tags:["forest"]},{id:"clearing",name:"Clearing",min:[-9,6],max:[-3,11],tags:["clearing"]}],populations:[{id:"canopy",region:"woods",exclude_regions:["clearing"],center:[-8,8],radius_m:25,spacing_m:3,density:.9,max_slope_deg:24},{id:"understory",region:"woods",exclude_regions:["clearing"],center:[-8,8],radius_m:25,spacing_m:1.5,density:.8,near:{population:"canopy",distance_m:2.5},blocking:false,scale_range:[.3,.65]}],structures:[]},
 connected:{...defaults,name:"Connected roadside inn",hills:[],paths:[{points:[[-23,-6],[23,-6]],width_m:3}],populations:[],structures:[],room_templates:[{id:"inn-room",size_m:[9,7],wall_height_m:3,wall_thickness_m:.5,doors:[{id:"passage",side:"east",offset_m:0,width_m:3,height_m:2.4},{id:"entry",side:"south",offset_m:0,width_m:3,height_m:2.4}],roof:true}],rooms:[{id:"common",template:"inn-room",center:[-4.5,0],turns:0,ground_entrances:["entry"]},{id:"guest",template:"inn-room",center:[4.5,0],turns:2,ground_entrances:[]}],room_connections:[{from:{room:"common",door:"passage"},to:{room:"guest",door:"passage"}}]},
 rooms:{...defaults,name:"Modular roadside rooms",hills:[],paths:[{points:[[-23,0],[23,0]],width_m:3}],populations:[],structures:[],room_templates:[{id:"hall",size_m:[9,7],wall_height_m:3,wall_thickness_m:.5,doors:[{id:"entry",side:"south",offset_m:0,width_m:3,height_m:2.4}],roof:true}],rooms:[{id:"west",template:"hall",center:[-9,6],turns:0,ground_entrances:["entry"]},{id:"east",template:"hall",center:[9,-6],turns:2,ground_entrances:["entry"]}]},
 forest:{...defaults,name:"Woodland trail",hills:[{center:[-12,7],radius_m:18,height_m:3},{center:[14,-6],radius_m:15,height_m:2}],paths:[{points:[[-23,-8],[-9,-3],[3,4],[22,9]],width_m:2.5}],populations:[{center:[0,0],radius_m:26,spacing_m:3,density:.7}],structures:[]},
 village:{...defaults,name:"Roadside village",hills:[{center:[-18,12],radius_m:12,height_m:2}],paths:[{points:[[-23,0],[23,0]],width_m:4}],populations:[{center:[-16,9],radius_m:9,spacing_m:3,density:.8},{center:[16,-9],radius_m:9,spacing_m:3,density:.6}],structures:[-12,-4,4,12].flatMap(x=>[-6,6].map(y=>({center:[x,y] as XY,size_m:[5,4,3] as Vec3,elevation_offset_m:0})))},
 dungeon:{...defaults,name:"Raised halls and bridge",hills:[],paths:[{points:[[-23,0],[23,0]],width_m:3}],populations:[],structures:[{id:"lower-hall",walkable:true,center:[-8,0],size_m:[9,10,1],elevation_offset_m:0},{id:"upper-hall",walkable:true,center:[8,0],size_m:[9,10,1],elevation_offset_m:3},{id:"bridge",walkable:true,center:[0,0],size_m:[7,3,.5],elevation_offset_m:3},{center:[8,-5],size_m:[9,.5,4],elevation_offset_m:3},{center:[8,5],size_m:[9,.5,4],elevation_offset_m:3},{id:"lower-floor",walkable:true,center:[0,-8],size_m:[4,4,1],elevation_offset_m:0},{id:"upper-floor",walkable:true,center:[0,-8],size_m:[4,4,1],elevation_offset_m:4}],links:[{from:{surface:"ground",point:[-15,0]},to:{surface:"lower-hall",point:[-8,0]}},{from:{surface:"lower-hall",point:[-5,0]},to:{surface:"bridge",point:[-2,0]}},{from:{surface:"bridge",point:[2,0]},to:{surface:"upper-hall",point:[6,0]}},{from:{surface:"ground",point:[0,-11]},to:{surface:"lower-floor",point:[0,-8]}},{from:{surface:"lower-floor",point:[0,-8]},to:{surface:"upper-floor",point:[0,-8]}}]}
};
