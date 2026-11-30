import {assert,type Vec3} from "../terrain/field.ts";
import {elevation,structureBase,planPlacements,roomLayout,type ScenePlan,type XY,type SurfaceEndpoint} from "./scene-plan.ts";
export type GridKind="square"|"hex";
export type Cell={id:string;surface:string;position:Vec3;corners:Vec3[];neighbors:string[]};
export type GameplayProjection={schema:"atlas-worlds-study-grid/1";grid:GridKind;cell_m:number;cells:Cell[];links:{from:string;to:string}[];unresolved_links:number};
const inside=(p:XY,b:readonly number[])=>p[0]>=b[0]-1e-8&&p[0]<=b[1]+1e-8&&p[1]>=b[2]-1e-8&&p[1]<=b[3]+1e-8;
const dist=(a:Vec3,b:Vec3)=>Math.hypot(...a.map((v,i)=>v-b[i]));
export function projectGameplay(p:ScenePlan,grid:GridKind,cell_m:number):GameplayProjection{
 assert(["square","hex"].includes(grid)&&[1,1.5,2,3].includes(cell_m),"Unsupported gameplay projection");
 const surfaces=[{id:"ground",bounds:[-24,24,-16,16],height:(x:number,y:number)=>elevation(p,x,y)}];
 const layout=roomLayout(p),solids=[...p.structures,...layout.parts].map(b=>{const [x,y]=b.center,[w,h,t]=b.size_m,z=structureBase(p,b);return {id:b.id,walkable:b.walkable,bounds:[x-w/2,x+w/2,y-h/2,y+h/2],bottom:z,top:z+t};});
 for(const b of solids)if(b.walkable)surfaces.push({id:b.id!,bounds:b.bounds,height:()=>b.top});
 const objects=planPlacements(p).filter(o=>o.blocking),cells:Cell[]=[],byKey=new Map<string,Cell>(),offsets=grid==="square"?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]];
 const radius=cell_m/Math.sqrt(3),center=(q:number,r:number):XY=>grid==="square"?[q*cell_m,r*cell_m]:[cell_m*(q+r/2),r*radius*1.5];
 const footprint=(x:number,y:number):XY[]=>grid==="square"?[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([a,b])=>[x+a*cell_m,y+b*cell_m]):Array.from({length:6},(_,i)=>[x+radius*Math.cos((i*60+30)*Math.PI/180),y+radius*Math.sin((i*60+30)*Math.PI/180)]);
 // Conservative rectangular footprint/clearance test; no collision inferred from sprite appearance.
 const blocked=(surface:string,b:readonly number[],lo:number,hi:number)=>solids.some(s=>s.id!==surface&&s.bounds[0]<b[1]-1e-8&&s.bounds[1]>b[0]+1e-8&&s.bounds[2]<b[3]-1e-8&&s.bounds[3]>b[2]+1e-8&&s.top>lo+1e-8&&s.bottom<hi+1.8);
 const bounds=(ps:XY[])=>[Math.min(...ps.map(a=>a[0])),Math.max(...ps.map(a=>a[0])),Math.min(...ps.map(a=>a[1])),Math.max(...ps.map(a=>a[1]))];
 for(const s of surfaces){
  const n=Math.ceil(48/cell_m)+2;
  for(let q=-n;q<=n;q++)for(let r=-n;r<=n;r++){
   const [x,y]=center(q,r),poly=footprint(x,y);if(!poly.every(a=>inside(a,s.bounds)))continue;
   const z=s.height(x,y),corners:Vec3[]=poly.map(([a,b])=>[a,b,s.height(a,b)]),heights=[z,...corners.map(a=>a[2])];
   if(Math.max(...heights)-Math.min(...heights)>cell_m*.6||blocked(s.id,bounds(poly),Math.min(...heights),Math.max(...heights)))continue;
   // Study population has no authored collision volumes. Treat only its centers as occupied on ground.
   if(s.id==="ground"&&objects.some(o=>Math.hypot(x-o.position[0],y-o.position[1])<cell_m*.45))continue;
   const id=s.id+":"+q+","+r,cell:Cell={id,surface:s.id,position:[x,y,z],corners,neighbors:[]};cells.push(cell);byKey.set(id,cell);
  }
 }
 for(const a of cells){
  const [q,r]=a.id.slice(a.id.lastIndexOf(":")+1).split(",").map(Number);
  for(const [dq,dr] of offsets){const b=byKey.get(a.surface+":"+(q+dq)+","+(r+dr));if(!b)continue;
   if(Math.abs(a.position[2]-b.position[2])>cell_m*.6)continue;
   const lo=Math.min(a.position[2],b.position[2]),hi=Math.max(a.position[2],b.position[2]),bb=bounds([[a.position[0]-.1,a.position[1]-.1],[a.position[0]+.1,a.position[1]+.1],[b.position[0]-.1,b.position[1]-.1],[b.position[0]+.1,b.position[1]+.1]]);
   if(!blocked(a.surface,bb,lo,hi))a.neighbors.push(b.id);
  }
 }
 const nearest=(e:SurfaceEndpoint)=>cells.filter(c=>c.surface===e.surface).map(c=>({c,d:Math.hypot(c.position[0]-e.point[0],c.position[1]-e.point[1])})).sort((a,b)=>a.d-b.d||a.c.id.localeCompare(b.c.id)).find(v=>v.d<=cell_m)?.c;
 const links:GameplayProjection["links"]=[];let unresolved_links=0;
 for(const l of [...(p.links??[]),...layout.links]){const a=nearest(l.from),b=nearest(l.to);if(!a||!b){unresolved_links++;continue;}
  const join=layout.joins.find(j=>j.link===l);if(join){const anchor=join.from,axis=anchor.normal[0]!==0?1:0,limit=anchor.width_m/2+1e-8;
   if(![a,b].every(c=>c.corners.every(v=>Math.abs(v[axis]-anchor.threshold[axis])<=limit))){unresolved_links++;continue;}
  }if(!a.neighbors.includes(b.id)){a.neighbors.push(b.id);b.neighbors.push(a.id);links.push({from:a.id,to:b.id});}}
 return {schema:"atlas-worlds-study-grid/1",grid,cell_m,cells,links,unresolved_links};
}
export function findRoute(g:GameplayProjection,from:string,to:string):Cell[]{
 const byId=new Map(g.cells.map(c=>[c.id,c]));if(!byId.has(from)||!byId.has(to))return [];
 const prev=new Map<string,string>(),seen=new Set([from]),queue=[from];
 for(let i=0;i<queue.length;i++){const id=queue[i];if(id===to){const path=[byId.get(id)!];let n=id;while(prev.has(n)){n=prev.get(n)!;path.push(byId.get(n)!);}return path.reverse();}for(const next of byId.get(id)!.neighbors)if(!seen.has(next)){seen.add(next);prev.set(next,id);queue.push(next);}}
 return [];
}
export function nearestCell(g:GameplayProjection,p:Vec3):Cell|undefined{return g.cells.map(c=>({c,d:dist(c.position,p)})).sort((a,b)=>a.d-b.d||a.c.id.localeCompare(b.c.id)).find(x=>x.d<=g.cell_m*.8&&Math.abs(x.c.position[2]-p[2])<=.5)?.c;}
