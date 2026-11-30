import {BLOCK,assert,sampleGradient,type Vec3,type Sampler} from "./field.ts";
const CORNERS:Vec3[]=Array.from({length:8},(_,i)=>[i&1,(i>>1)&1,(i>>2)&1]);
const TETS=[[0,1,3,7],[0,1,5,7],[0,2,3,7],[0,2,6,7],[0,4,5,7],[0,4,6,7]];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
import {MAX_MATERIALS} from "../composition/content-binding.ts";
import {EMPTY,TOTAL,type Weights} from "../composition/material-weights.ts";
type MaterialSampler=Sampler&{materialSample?:(p:Vec3)=>Weights};
export type Vertex={p:Vec3;n:Vec3;w:Weights;mask:number};
export type MeshData={positions:Float32Array;normals:Float32Array;colors:Float32Array;maskColors:Float32Array;weightColors:Float32Array;atlasBaseColors:Float32Array;atlasWeights0:Float32Array;atlasWeights1:Float32Array};
const SIDE=BLOCK+3;
const slot=(x:number,y:number,z:number)=>((x+1)*SIDE+y+1)*SIDE+z+1;
// A derived, invocation-local sample cache. It is never a second field,
// and includes the one-sample halo needed by the gradient stencil.
function sampleCache(field:Sampler,o:Vec3){
 const values=new Float64Array(SIDE**3);values.fill(NaN);
 const gradients=new Array<Vec3|undefined>(SIDE**3);
 function get(x:number,y:number,z:number){
  const i=slot(x,y,z);
  if(Number.isNaN(values[i])){
   const p:Vec3=[Math.max(field.domain.min[0],Math.min(field.domain.max[0],o[0]+x)),Math.max(field.domain.min[1],Math.min(field.domain.max[1],o[1]+y)),Math.max(field.domain.min[2],Math.min(field.domain.max[2],o[2]+z))];
   values[i]=field.sample(p);
  }
  return values[i];
 }
 function gradient(x:number,y:number,z:number):Vec3{
  const i=slot(x,y,z),old=gradients[i];if(old)return old;
  const g=sampleGradient(p=>get(p[0]-o[0],p[1]-o[1],p[2]-o[2]),[o[0]+x,o[1]+y,o[2]+z],field.spacing,field.domain);
  gradients[i]=g;return g;
 }
 return {get,gradient};
}
export function meshChunk(field:MaterialSampler,o:Vec3,stride:1|2|4=1):MeshData{
 assert([1,2,4].includes(stride),"Invalid render sampling stride");
 assert(o.every((v,i)=>Number.isInteger(v)&&(v-field.domain.min[i])%BLOCK===0&&v>=field.domain.min[i]&&v<field.domain.max[i]),"Invalid mesh chunk");
 const buffer=meshBuffer();
 const points:Vec3[]=[],values:number[]=[],local:Vec3[]=[];
 const cache=sampleCache(field,o),s=field.spacing;
 const emit=(a:Vertex,b:Vertex,c:Vertex,direction:Vec3)=>{
  const n=cross(sub(b.p,a.p),sub(c.p,a.p));
  if(Math.hypot(...n)<1e-10)return;
  if(dot(n,direction)<0)[b,c]=[c,b];
  // Color is still diagnostic; slope is derived from the same continuous
  // field normal at every shared vertex, not from individual triangle faces.
  for(const v of [a,b,c])buffer.append(v);
 };
 for(let x=0;x<BLOCK;x+=stride)for(let y=0;y<BLOCK;y+=stride)for(let z=0;z<BLOCK;z+=stride){
  for(let i=0;i<8;i++){
   const c=CORNERS[i],p:Vec3=[x+c[0]*stride,y+c[1]*stride,z+c[2]*stride];
   local[i]=p;points[i]=[(o[0]+p[0])*s,(o[1]+p[1])*s,(o[2]+p[2])*s];values[i]=cache.get(...p);
  }
  if(values.every(v=>v>=0)||values.every(v=>v<0))continue;
  const cuts=new Map<number,Vertex>();
  // Always interpolate solid -> empty. Both chunks independently derive the
  // same normal from shared scalar samples, including across their boundary.
  const cut=(i:number,j:number):Vertex=>{
   const k=i*8+j,previous=cuts.get(k);if(previous)return previous;
   const t=values[i]/(values[i]-values[j]),a=points[i],b=points[j],ga=cache.gradient(...local[i]),gb=cache.gradient(...local[j]);
   const p:Vec3=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
   const g:Vec3=[ga[0]+(gb[0]-ga[0])*t,ga[1]+(gb[1]-ga[1])*t,ga[2]+(gb[2]-ga[2])*t],length=Math.hypot(...g);
   // Deterministic fallback at stationary points of the implicit field.
   const n:Vec3=length>1e-10?[g[0]/length,g[1]/length,g[2]/length]:[0,0,1];
   const wa=field.materialSample?.([o[0]+local[i][0],o[1]+local[i][1],o[2]+local[i][2]])??EMPTY,wb=field.materialSample?.([o[0]+local[j][0],o[1]+local[j][1],o[2]+local[j][2]])??EMPTY;
   const w:Weights=Array.from({length:Math.max(wa.length,wb.length)},(_,k)=>(wa[k]??0)+((wb[k]??0)-(wa[k]??0))*t);
   const ma=field.protectionSample?.([o[0]+local[i][0],o[1]+local[i][1],o[2]+local[i][2]])??0,mb=field.protectionSample?.([o[0]+local[j][0],o[1]+local[j][1],o[2]+local[j][2]])??0;
   const vertex={p,n,w,mask:ma+(mb-ma)*t};cuts.set(k,vertex);return vertex;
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
 return buffer.finish();
}

// Shared attribute packing for all terrain representations.
export function meshBuffer(){
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],maskColors:number[]=[],weightColors:number[]=[],atlasBaseColors:number[]=[],atlasWeights0:number[]=[],atlasWeights1:number[]=[];
  function append(v:Vertex){
   const t=Math.max(0,Math.min(1,(v.n[2]-.05)/.75));
   const weights=Array.from({length:MAX_MATERIALS},(_,i)=>(v.w[i]??0)/TOTAL),a=weights[0],b=weights[1],real=weights.slice(2).reduce((sum,w)=>sum+w,0),base=Math.max(0,1-a-b-real),fallback=base+real;
   atlasWeights0.push(...weights.slice(0,4));atlasWeights1.push(...weights.slice(4,8));
   const r=(.27*(1-t)+.22*t)*fallback+.43*a+.18*b,g=(.16*(1-t)+.44*t)*fallback+.30*a+.33*b,bv=(.09*(1-t)+.16*t)*fallback+.12*a+.54*b;
   positions.push(...v.p);normals.push(...v.n);colors.push(r,g,bv);
   atlasBaseColors.push((.27*(1-t)+.22*t)*base+.43*a+.18*b,(.16*(1-t)+.44*t)*base+.30*a+.33*b,(.09*(1-t)+.16*t)*base+.12*a+.54*b);
   maskColors.push(r*(1-v.mask)+.9*v.mask,g*(1-v.mask)+.12*v.mask,bv*(1-v.mask)+.65*v.mask);
   const palette=[[.7,.36,.08],[.1,.35,.8],[.9,.25,.25],[.25,.8,.25],[.8,.7,.2],[.6,.25,.8],[.2,.7,.8],[.9,.5,.5]];
   weightColors.push(...[0,1,2].map(c=>.12*base+weights.reduce((sum,w,i)=>sum+w*palette[i][c],0)));
  }
 return {append,finish:():MeshData=>{return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Float32Array(colors),maskColors:new Float32Array(maskColors),weightColors:new Float32Array(weightColors),atlasBaseColors:new Float32Array(atlasBaseColors),atlasWeights0:new Float32Array(atlasWeights0),atlasWeights1:new Float32Array(atlasWeights1)};}};
}
