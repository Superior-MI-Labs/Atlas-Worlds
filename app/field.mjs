// Experimental scalar volume: negative is solid, positive is empty.
// Not an exact metric SDF after blend/CSG. World-space integer lattice, sparse
// edited samples, deterministic procedural base, no hex addresses or terrain cells.
const check=(ok,m)=>{if(!ok)throw Error(m);};
const clamp=x=>Math.max(0,Math.min(1,x));
export const smoothstep=x=>{const t=clamp(x);return t*t*(3-2*t);};
export const MIN=Object.freeze([-24,-16,-8]),MAX=Object.freeze([24,16,24]),SIZE=8;
const key=p=>p.join(",");
const sampleInside=p=>p.every((v,i)=>Number.isSafeInteger(v)&&v>=MIN[i]&&v<=MAX[i]);
const interior=p=>p.every((v,i)=>v>MIN[i]&&v<MAX[i]);
export const CHUNKS=Object.freeze(Array.from({length:6},(_,x)=>Array.from({length:4},(_,y)=>Array.from({length:4},(_,z)=>Object.freeze([MIN[0]+x*SIZE,MIN[1]+y*SIZE,MIN[2]+z*SIZE])))).flat(2));
export const meadow=(x,y)=>1.1+.55*Math.sin(x*.24)*Math.cos(y*.31)+.25*Math.sin(y*.65);
export const mountains=(x,y)=>2.2+13*Math.exp(-((x-13)**2/75+(y+3)**2/48))+7*Math.exp(-((x-20)**2/48+(y-8)**2/37))+1.4*Math.sin(x*.55)*Math.cos(y*.45);
export function regionWeight(x,width){return width===0?Number(x>=0):smoothstep((x+width/2)/width);}
export function regionHeight(x,y,width){const w=regionWeight(x,width);return meadow(x,y)*(1-w)+mountains(x,y)*w;}
function base(p,width){
 const [x,y,z]=p;
 // Closed finite demonstration volume; the outermost lattice remains empty.
 return Math.max(z-regionHeight(x,y,width),Math.abs(x)-22.4,Math.abs(y)-14.4,-5.4-z);
}
export class Field{
 #overrides=new Map();
 constructor(width=12){check(Number.isFinite(width)&&width>=0&&width<=32,"Invalid overlap");this.width=width;}
 get count(){return this.#overrides.size;}
 sample(p,patch){check(sampleInside(p),"Unknown field sample");const k=key(p);return patch?.get(k)?.value??this.#overrides.get(k)??base(p,this.width);}
 // A patch retains expected values. Preview and committed field use the same
 // sample operation, not two terrain representations.
 brush(patch,center,radius,mode){
  check(patch instanceof Map&&center.length===3&&center.every(Number.isFinite)&&Number.isFinite(radius)&&radius>=1&&radius<=8&&["add","carve"].includes(mode),"Invalid brush");
  const lo=center.map((v,i)=>Math.max(MIN[i]+1,Math.floor(v-radius-1))),hi=center.map((v,i)=>Math.min(MAX[i]-1,Math.ceil(v+radius+1)));
  const touched=[];
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
   const p=[x,y,z],k=key(p),d=Math.hypot(x-center[0],y-center[1],z-center[2])-radius;
   if(d>0)continue;const old=this.sample(p,patch),value=mode==="add"?Math.min(old,d):Math.max(old,-d);
   if(value===old)continue;
   patch.set(k,{p,expected:patch.get(k)?.expected??this.sample(p),value});touched.push(p);
  }
  return touched;
 }
 apply(patch,reverse=false){
  check(patch instanceof Map,"Invalid field patch");
  for(const [k,e] of patch){check(sampleInside(e.p)&&interior(e.p)&&k===key(e.p)&&Number.isFinite(e.expected)&&Number.isFinite(e.value)&&this.sample(e.p)===(reverse?e.value:e.expected),"Stale or invalid field patch");}
  for(const [k,e] of patch){const v=reverse?e.expected:e.value;if(v===base(e.p,this.width))this.#overrides.delete(k);else this.#overrides.set(k,v);}
 }
}
// Each chunk owns cubes [origin,origin+SIZE); adjacent chunks share their
// boundary samples. A sample edit invalidates every incident cube's chunk.
export function affectedChunks(points){
 const out=new Map();
 for(const p of points)for(let x=-1;x<=0;x++)for(let y=-1;y<=0;y++)for(let z=-1;z<=0;z++){
  const c=p.map((v,i)=>v+[x,y,z][i]);if(c.some((v,i)=>v<MIN[i]||v>=MAX[i]))continue;
  const o=c.map((v,i)=>MIN[i]+Math.floor((v-MIN[i])/SIZE)*SIZE);out.set(key(o),o);
 }
 return [...out.values()];
}
const CORNERS=Array.from({length:8},(_,i)=>[i&1,(i>>1)&1,(i>>2)&1]);
// Fixed body-diagonal tetrahedralization. Shared cube faces use the same
// diagonal across all chunks, avoiding ambiguous independent face choices.
const TETS=[[0,1,3,7],[0,1,5,7],[0,2,3,7],[0,2,6,7],[0,4,5,7],[0,4,6,7]];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function color(p,width){
 const w=regionWeight(p[0],width),rock=smoothstep((p[2]-3)/9)*w,grass=[.36,.58,.25],stone=[.56,.55,.52];
 const snow=smoothstep((p[2]-12)/4)*w;
 return grass.map((v,i)=>(v*(1-rock)+stone[i]*rock)*(1-snow)+[.87,.9,.91][i]*snow);
}
export function meshChunk(field,origin,patch){
 check(CHUNKS.some(o=>key(o)===key(origin)),"Unknown mesh chunk");
 const points=[],values=[],out=[];
 const emit=(a,b,c,direction)=>{
  let n=cross(sub(b,a),sub(c,a));if(Math.hypot(...n)<1e-10)return;
  if(dot(n,direction)<0){[b,c]=[c,b];n=n.map(v=>-v);}
  const kind=n[2]>.35*Math.hypot(...n)?"top":n[2]<-.35*Math.hypot(...n)?"bottom":"side";
  const attrs=[a,b,c].map(p=>({color:kind==="top"?color(p,field.width):color(p,field.width).map((v,i)=>v*.48+[.22,.15,.10][i])}));
  out.push({kind,points:[a,b,c],attributes:attrs});
 };
 for(let x=origin[0];x<origin[0]+SIZE;x++)for(let y=origin[1];y<origin[1]+SIZE;y++)for(let z=origin[2];z<origin[2]+SIZE;z++){
  for(let i=0;i<8;i++){const c=CORNERS[i];points[i]=[x+c[0],y+c[1],z+c[2]];values[i]=field.sample(points[i],patch);}
  if(values.every(v=>v>=0)||values.every(v=>v<0))continue;
  // Always interpolate from the negative to positive endpoint, including
  // exact-zero endpoints, for consistent positions across chunk borders.
  const cut=(i,j)=>{const t=values[i]/(values[i]-values[j]);return points[i].map((v,k)=>v+(points[j][k]-v)*t);};
  for(const tet of TETS){
   const a=tet.filter(i=>values[i]<0),b=tet.filter(i=>values[i]>=0);
   if(!a.length||!b.length)continue;
   const direction=sub(points[b[0]],points[a[0]]);
   if(a.length===1)emit(...b.map(j=>cut(a[0],j)),direction);
   else if(b.length===1)emit(...a.map(i=>cut(i,b[0])),direction);
   else {const p=cut(a[0],b[0]),q=cut(a[0],b[1]),r=cut(a[1],b[0]),s=cut(a[1],b[1]);emit(p,q,s,direction);emit(p,s,r,direction);}
  }
 }
 return out;
}
