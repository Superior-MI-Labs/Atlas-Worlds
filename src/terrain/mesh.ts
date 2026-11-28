import {BLOCK,MIN,MAX,assert,type Vec3,type Sampler} from "./field.ts";
const CORNERS:Vec3[]=Array.from({length:8},(_,i)=>[i&1,(i>>1)&1,(i>>2)&1]);
const TETS=[[0,1,3,7],[0,1,5,7],[0,2,3,7],[0,2,6,7],[0,4,5,7],[0,4,6,7]];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export type MeshData={positions:Float32Array;colors:Float32Array};
export function meshChunk(field:Sampler,o:Vec3):MeshData{
 assert(o.every((v,i)=>Number.isInteger(v)&&v%BLOCK===0&&v>=MIN[i]&&v<MAX[i]),"Invalid mesh chunk");
 const positions:number[]=[],colors:number[]=[];
 const points:Vec3[]=[],values:number[]=[];
 const emit=(a:Vec3,b:Vec3,c:Vec3,direction:Vec3)=>{
  let n=cross(sub(b,a),sub(c,a)),len=Math.hypot(...n);
  if(len<1e-10)return;
  if(dot(n,direction)<0){[b,c]=[c,b];n=[-n[0],-n[1],-n[2]];}
  // Diagnostic colors only; no material state in the mesh.
  const t=Math.max(0,Math.min(1,(n[1]/len-.05)/.75));
  const color=[.27*(1-t)+.22*t,.16*(1-t)+.44*t,.09*(1-t)+.16*t];
  for(const p of [a,b,c]){positions.push(...p);colors.push(...color);}
 };
 const s=field.spacing;
 for(let x=o[0];x<o[0]+BLOCK;x++)for(let y=o[1];y<o[1]+BLOCK;y++)for(let z=o[2];z<o[2]+BLOCK;z++){
  for(let i=0;i<8;i++){
   const c=CORNERS[i],p:Vec3=[x+c[0],y+c[1],z+c[2]];
   points[i]=[p[0]*s,p[1]*s,p[2]*s];values[i]=field.sample(p);
  }
  if(values.every(v=>v>=0)||values.every(v=>v<0))continue;
  // Always interpolate from solid to empty, so shared edges produce the
  // same coordinates even if adjacent tetrahedra list vertices differently.
  const cut=(i:number,j:number):Vec3=>{
   const t=values[i]/(values[i]-values[j]),a=points[i],b=points[j];
   return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  };
  for(const tet of TETS){
   const a=tet.filter(i=>values[i]<0),b=tet.filter(i=>values[i]>=0);
   if(!a.length||!b.length)continue;
   const d=sub(points[b[0]],points[a[0]]);
   if(a.length===1)emit(cut(a[0],b[0]),cut(a[0],b[1]),cut(a[0],b[2]),d);
   else if(b.length===1)emit(cut(a[0],b[0]),cut(a[1],b[0]),cut(a[2],b[0]),d);
   else{
    const p=cut(a[0],b[0]),q=cut(a[0],b[1]),r=cut(a[1],b[0]),s=cut(a[1],b[1]);
    emit(p,q,s,d);emit(p,s,r,d);
   }
  }
 }
 return {positions:new Float32Array(positions),colors:new Float32Array(colors)};
}
