import type {Vec3} from "../terrain/field.ts";
// Versioned world-space value noise; no mutable RNG or chunk-local state.
export type SpatialPattern = Readonly<{kind:"value-noise/1";seed:number;scale_m:number;amount:number}>;
export const smoothstep=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
export function validatePattern(p:SpatialPattern){
 if(!p||p.kind!=="value-noise/1"||!Number.isSafeInteger(p.seed)||p.seed<0||p.seed>0xffffffff||
    !Number.isFinite(p.scale_m)||p.scale_m<.125||p.scale_m>1024||
    !Number.isFinite(p.amount)||p.amount<0||p.amount>1)throw new Error("Invalid spatial pattern");
}
export function latticeHash(x:number,y:number,z:number,seed:number){
 let h=(Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca77)^Math.imul(z,0xc2b2ae3d)^seed)>>>0;
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
 return (h^(h>>>16))>>>0;
}
function lattice(x:number,y:number,z:number,seed:number){return latticeHash(x,y,z,seed)/0xffffffff;
}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export function samplePattern(p:SpatialPattern,point:Vec3){
 // v1 retains its original Y-up hash basis after the world-axis migration.
 const [x,y,z]=[point[0],point[2],-point[1]].map(v=>v/p.scale_m);
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
 const u=smoothstep(x-i),v=smoothstep(y-j),w=smoothstep(z-k);
 const row=(dy:number,dz:number)=>mix(lattice(i,j+dy,k+dz,p.seed),lattice(i+1,j+dy,k+dz,p.seed),u);
 return mix(mix(row(0,0),row(1,0),v),mix(row(0,1),row(1,1),v),w);
}
export function patternInfluence(p:SpatialPattern|undefined,point:Vec3){
 if(!p||p.amount===0)return 1;
 const value=samplePattern(p,point);return p.amount===1?value:mix(1,value,p.amount);
}
// Full transition width in normalized field units; zero is a hard patch.
export function transitionWeight(value:number,threshold:number,width:number){
 if(![value,threshold,width].every(Number.isFinite)||value<0||value>1||threshold<0||threshold>1||width<0||width>1)throw new Error("Invalid transition");
 return width===0?Number(value>=threshold):smoothstep((value-threshold)/width+.5);
}
