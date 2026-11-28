// Canonical right-handed world: X/Y horizontal, Z elevation, meters.
// A domain owns the fixed sample lattice, not renderer state.
export type Vec3=readonly [number,number,number];
export const BLOCK=8;
export function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
export const MAX_CELLS=262144;
export const key=(p:Vec3)=>p.join(",");
export const legacyToZUp=(p:Vec3):Vec3=>[p[0],-p[2]||0,p[1]];
const frozen=(p:Vec3):Vec3=>Object.freeze([...p] as [number,number,number]);
export class WorldDomain{
 readonly spacing:number;
 readonly dimensions_m:Vec3;
 readonly min:Vec3;
 readonly max:Vec3;
 readonly chunks:readonly Vec3[];
 readonly maxSamples:number;
 constructor(spacing=1,dimensions?:Vec3){
  assert(Number.isFinite(spacing)&&spacing>=.5&&spacing<=2,"Invalid sample spacing");
  const dims=dimensions??[48*spacing,32*spacing,32*spacing];
  assert(Array.isArray(dims)&&dims.length===3&&dims.every(v=>Number.isFinite(v)&&v>0),"Invalid world dimensions");
  const cells=dims.map(v=>Math.round(v/spacing));
  assert(cells.every((n,i)=>n>=BLOCK&&n%BLOCK===0&&n<=128&&Math.abs(n*spacing-dims[i])<1e-8)&&cells[0]*cells[1]*cells[2]<=MAX_CELLS,"Dimensions must align with 8-cell chunks and the world cell budget");
  this.spacing=spacing;this.dimensions_m=frozen([cells[0]*spacing,cells[1]*spacing,cells[2]*spacing]);
  this.min=frozen([-cells[0]/2,-cells[1]/2,-cells[2]/4]);
  this.max=frozen([this.min[0]+cells[0],this.min[1]+cells[1],this.min[2]+cells[2]]);
  this.maxSamples=(cells[0]-1)*(cells[1]-1)*(cells[2]-1);
  const chunks:Vec3[]=[];
  for(let x=this.min[0];x<this.max[0];x+=BLOCK)for(let y=this.min[1];y<this.max[1];y+=BLOCK)for(let z=this.min[2];z<this.max[2];z+=BLOCK)chunks.push(frozen([x,y,z]));
  this.chunks=Object.freeze(chunks);Object.freeze(this);
 }
 inside(p:Vec3,interior=false){return Array.isArray(p)&&p.length===3&&p.every((v,i)=>Number.isInteger(v)&&(interior?v>this.min[i]&&v<this.max[i]:v>=this.min[i]&&v<=this.max[i]));}
 contains(p:Vec3,interior=false){return Array.isArray(p)&&p.length===3&&p.every((v,i)=>Number.isFinite(v)&&(interior?v>this.min[i]*this.spacing&&v<this.max[i]*this.spacing:v>=this.min[i]*this.spacing&&v<=this.max[i]*this.spacing));}
 clamp(p:Vec3):Vec3{return p.map((v,i)=>Math.max(this.min[i]*this.spacing,Math.min(this.max[i]*this.spacing,v))) as [number,number,number];}
}
export const DEFAULT_DOMAIN=new WorldDomain();
