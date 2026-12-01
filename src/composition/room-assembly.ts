import {assert,type Vec3} from "../terrain/field.ts";
import {validateSurface,type SurfaceBinding} from "./content-binding.ts";
import type {XY,Structure,SurfaceLink} from "./scene-plan.ts";
export type Door={id:string;side:"north"|"south"|"east"|"west";offset_m:number;width_m:number;height_m:number};
export const roomSurfaceRoles=["floor","wall","roof"] as const;
export type RoomSurfaceRole=typeof roomSurfaceRoles[number];
export type RoomSurfaces=Partial<Record<RoomSurfaceRole,SurfaceBinding>>;
export type RoomTemplate={id:string;size_m:XY;wall_height_m:number;wall_thickness_m:number;doors:Door[];roof:boolean;surfaces?:RoomSurfaces};
export type RoomInstance={id:string;template:string;center:XY;turns:0|1|2|3;ground_entrances:string[]};
export type DoorRef={room:string;door:string};
export type RoomConnection={from:DoorRef;to:DoorRef};
export type DoorAnchor={id:string;room:string;door:string;surface:string;inside:XY;outside:XY;threshold:XY;normal:XY;floor_z:number;width_m:number;ground:boolean};
export type RoomPart=Structure&{id:string;role:"floor"|"wall"|"lintel"|"roof";room:string;material?:SurfaceBinding};
export type RoomLayout={parts:RoomPart[];links:SurfaceLink[];anchors:DoorAnchor[];joins:{from:DoorAnchor;to:DoorAnchor;link:SurfaceLink}[]};
const record=(o:unknown,keys:string[])=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const number=(n:unknown,a:number,b:number)=>typeof n==="number"&&Number.isFinite(n)&&n>=a&&n<=b;
const id=(s:unknown)=>typeof s==="string"&&/^[a-z][a-z0-9-]{0,23}$/.test(s);
const vec=(v:unknown,a:number,b:number)=>Array.isArray(v)&&v.length===2&&v.every(n=>number(n,a,b));
const sides=["north","east","south","west"] as const;
const rotate=(p:XY,t:number):XY=>t===0?p:t===1?[-p[1],p[0]]:t===2?[-p[0],-p[1]]:[p[1],-p[0]];
// Shared local doorway frame: the placement tool and compiler use the same
// authored threshold and facing, so a snapped proposal cannot drift from geometry.
export function doorwayFrame(template:RoomTemplate,door:Door,turns:number):{threshold:XY;normal:XY;inside:XY;outside:XY}{
 const horizontal=door.side==="north"||door.side==="south",sign=door.side==="north"||door.side==="east"?1:-1,outer=template.size_m[horizontal?1:0]/2;
 const point=(v:number):XY=>rotate(horizontal?[door.offset_m,v]:[v,door.offset_m],turns);
 return {threshold:point(sign*outer),normal:rotate(horizontal?[0,sign]:[sign,0],turns),inside:point(sign*(outer-template.wall_thickness_m-1)),outside:point(sign*(outer+1))};
}
export function compileRooms(templates:readonly RoomTemplate[]=[],instances:readonly RoomInstance[]=[],height:(x:number,y:number)=>number,connections:readonly RoomConnection[]=[]):RoomLayout{
 assert(Array.isArray(connections)&&connections.length<=16,"Room connection budget exceeded");
 assert(Array.isArray(templates)&&templates.length<=8&&Array.isArray(instances)&&instances.length<=8,"Room assembly budget exceeded");
 const defs=new Map<string,RoomTemplate>();
 for(const t of templates){
  assert((record(t,["id","size_m","wall_height_m","wall_thickness_m","doors","roof"])||record(t,["id","size_m","wall_height_m","wall_thickness_m","doors","roof","surfaces"]))&&id(t.id)&&!defs.has(t.id)&&vec(t.size_m,5,12)&&number(t.wall_height_m,2.5,5)&&number(t.wall_thickness_m,.25,.75)&&typeof t.roof==="boolean"&&Array.isArray(t.doors)&&t.doors.length<=4,"Invalid room template");
  if(t.surfaces!==undefined){assert(t.surfaces&&typeof t.surfaces==="object"&&!Array.isArray(t.surfaces)&&Object.keys(t.surfaces).every(k=>roomSurfaceRoles.includes(k as RoomSurfaceRole)),"Invalid room surface roles");for(const binding of Object.values(t.surfaces))validateSurface(binding);}
  const doorIds=new Set<string>(),usedSides=new Set<string>();
  for(const d of t.doors){
   assert(record(d,["id","side","offset_m","width_m","height_m"])&&id(d.id)&&!doorIds.has(d.id)&&sides.includes(d.side)&&!usedSides.has(d.side)&&number(d.offset_m,-6,6)&&number(d.width_m,1.5,6)&&number(d.height_m,2.2,t.wall_height_m-.25),"Invalid room doorway");
   const span=d.side==="north"||d.side==="south"?t.size_m[0]:t.size_m[1];
   assert(Math.abs(d.offset_m)+d.width_m/2<=span/2-t.wall_thickness_m-.25,"Door opening exceeds usable wall");doorIds.add(d.id);usedSides.add(d.side);
  }
  defs.set(t.id,t);
 }
 const parts:RoomPart[]=[],links:SurfaceLink[]=[],anchors:RoomLayout["anchors"]=[],used=new Set<string>(),footprints:{room:string;bounds:number[]}[]=[];
 for(const a of instances){
  assert(record(a,["id","template","center","turns","ground_entrances"])&&id(a.id)&&!used.has(a.id)&&typeof a.template==="string"&&defs.has(a.template)&&vec(a.center,-23,23)&&[0,1,2,3].includes(a.turns)&&Array.isArray(a.ground_entrances),"Invalid room instance");used.add(a.id);
  const t=defs.get(a.template)!,[w,h]=t.size_m,wall=t.wall_thickness_m,H=t.wall_height_m,floor=.25;
  assert(new Set(a.ground_entrances).size===a.ground_entrances.length&&a.ground_entrances.every((e:unknown)=>t.doors.some(d=>d.id===e)),"Unknown or repeated ground entrance");
  const [ww,hh]=a.turns%2?[h,w]:[w,h],bounds=[a.center[0]-ww/2,a.center[0]+ww/2,a.center[1]-hh/2,a.center[1]+hh/2];
  assert(bounds[0]>=-23&&bounds[1]<=23&&bounds[2]>=-15&&bounds[3]<=15,"Room outside study bounds");
  assert(!footprints.some(({bounds:b})=>bounds[0]<b[1]&&bounds[1]>b[0]&&bounds[2]<b[3]&&bounds[3]>b[2]),"Room footprints overlap");footprints.push({room:a.id,bounds});
  const world=(p:XY):XY=>{const [x,y]=rotate(p,a.turns);return [a.center[0]+x,a.center[1]+y];};
  const base=height(a.center[0],a.center[1]);
  // This prototype is a level-floor kit, not a retaining-wall or foundation solver.
  for(let ix=0;ix<=8;ix++)for(let iy=0;iy<=8;iy++)assert(Math.abs(height(...world([-w/2+w*ix/8,-h/2+h*iy/8]))-base)<=.2,"Room requires a level site");
  const prefix="room-"+a.id+"-",floorId=prefix+"floor";
  function part(suffix:string,role:RoomPart["role"],local:XY,size:Vec3,z:number,walkable=false){
   const center=world(local),size_m:Vec3=a.turns%2?[size[1],size[0],size[2]]:size;
   const material=t.surfaces?.[role==="lintel"?"wall":role];parts.push({id:prefix+suffix,room:a.id,role,center,size_m,elevation_offset_m:base+z-height(...center),walkable,...(material?{material}:{})});
  }
  part("floor","floor",[0,0],[w,h,floor],0,true);
  for(const side of sides){
   const horizontal=side==="north"||side==="south",sign=side==="north"||side==="east"?1:-1;
   const span=horizontal?w:h-2*wall,edge=sign*(horizontal?h/2-wall/2:w/2-wall/2),door=t.doors.find(d=>d.side===side);
   const point=(u:number,v=edge):XY=>horizontal?[u,v]:[v,u];
   const block=(suffix:string,role:RoomPart["role"],lo:number,hi:number,z:number,height_m:number)=>{const len=hi-lo;if(len>1e-8)part(side+"-"+suffix,role,point((lo+hi)/2),horizontal?[len,wall,height_m]:[wall,len,height_m],z);};
   if(!door){block("wall","wall",-span/2,span/2,floor,H);continue;}
   const lo=door.offset_m-door.width_m/2,hi=door.offset_m+door.width_m/2;
   block("left","wall",-span/2,lo,floor,H);block("right","wall",hi,span/2,floor,H);block("lintel","lintel",lo,hi,floor+door.height_m,H-door.height_m);
   const frame=doorwayFrame(t,door,a.turns),translate=(p:XY):XY=>[a.center[0]+p[0],a.center[1]+p[1]],inside=translate(frame.inside),outside=translate(frame.outside);
   anchors.push({id:prefix+door.id,room:a.id,door:door.id,surface:floorId,inside,outside,threshold:translate(frame.threshold),normal:frame.normal,floor_z:base+floor,width_m:door.width_m,ground:a.ground_entrances.includes(door.id)});
   if(a.ground_entrances.includes(door.id)){
    assert(Math.abs(outside[0])<=23&&Math.abs(outside[1])<=15&&Math.abs(height(...outside)-base)<=.4,"Ground entrance requires an accessible level approach");
    links.push({from:{surface:"ground",point:outside},to:{surface:floorId,point:inside}});
   }
  }
  if(t.roof)part("roof","roof",[0,0],[w,h,.25],floor+H);
 }
 // Connections refer to room and door IDs, not generated geometry or array indices.
 const joins:RoomLayout["joins"]=[],usedDoors=new Set<DoorAnchor>(),epsilon=1e-6;
 const anchor=(ref:DoorRef)=>{assert(record(ref,["room","door"])&&id(ref.room)&&id(ref.door),"Invalid doorway reference");const a=anchors.find(a=>a.room===ref.room&&a.door===ref.door);assert(a,"Unknown doorway");return a;};
 for(const c of connections as readonly RoomConnection[]){
  assert(record(c,["from","to"]),"Invalid room connection");const a=anchor(c.from),b=anchor(c.to);
  assert(a.room!==b.room&&!usedDoors.has(a)&&!usedDoors.has(b)&&!a.ground&&!b.ground,"Doorway already assigned or connects to its own room");
  assert(a.normal[0]===-b.normal[0]&&a.normal[1]===-b.normal[1],"Doorways must face opposite directions");
  assert(Math.hypot(a.threshold[0]-b.threshold[0],a.threshold[1]-b.threshold[1])<=epsilon,"Doorway thresholds must coincide");
  assert(Math.abs(a.width_m-b.width_m)<=epsilon,"Doorway widths must match");
  assert(Math.abs(a.floor_z-b.floor_z)<=epsilon,"Connected rooms require matching floor elevations");
  const link={from:{surface:a.surface,point:a.inside},to:{surface:b.surface,point:b.inside}};
  joins.push({from:a,to:b,link});links.push(link);usedDoors.add(a);usedDoors.add(b);
 }
 // Ground entrances cannot terminate in another room or cross its footprint.
 for(const a of anchors.filter(a=>a.ground)){
  const lo=a.threshold.map((v,i)=>Math.min(v,a.outside[i])),hi=a.threshold.map((v,i)=>Math.max(v,a.outside[i]));
  assert(!footprints.some(({room,bounds:b})=>room!==a.room&&lo[0]<=b[1]&&hi[0]>=b[0]&&lo[1]<=b[3]&&hi[1]>=b[2]),"Ground entrance intersects another room");
 }
 return {parts,links,anchors,joins};
}
