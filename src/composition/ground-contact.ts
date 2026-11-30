import {BLOCK,type Vec3} from "../terrain/field.ts";
import type {StudyMesh,StudyPlacement} from "./scene-plan.ts";
import type {SurfaceField} from "./surface-field.ts";
// The study terrain is an open top surface. Find its actual rendered height
// rather than requiring the analytic source and the sampled mesh to agree.
export function renderedHeight(meshes:readonly StudyMesh[],spacing:number,x:number,y:number):number|undefined{
 let top:number|undefined;const epsilon=1e-6;
 for(const {origin,data} of meshes){
  const loX=origin[0]*spacing,loY=origin[1]*spacing,span=BLOCK*spacing;
  if(x<loX-epsilon||y<loY-epsilon||x>loX+span+epsilon||y>loY+span+epsilon)continue;
  const p=data.positions;
  for(let i=0;i<p.length;i+=9){
   const ax=p[i],ay=p[i+1],bx=p[i+3],by=p[i+4],cx=p[i+6],cy=p[i+7];
   const u=bx-ax,v=by-ay,w=cx-ax,q=cy-ay,det=u*q-v*w;
   if(Math.abs(det)<1e-12)continue;
   const a=((x-ax)*q-(y-ay)*w)/det,b=(u*(y-ay)-v*(x-ax))/det;
   if(a < -epsilon||b < -epsilon||a+b > 1+epsilon)continue;
   const z=p[i+2]+a*(p[i+5]-p[i+2])+b*(p[i+8]-p[i+2]);
   if(top===undefined||z>top)top=z;
  }
 }
 return top;
}
export function groundInstances(items:readonly StudyPlacement[],meshes:readonly StudyMesh[],spacing:number){
 let missing=0,maxCorrection=0;
 const instances=items.map(p=>{
  const [x,y,z]=p.position,height=renderedHeight(meshes,spacing,x,y);
  if(height===undefined){missing++;return p;}
  maxCorrection=Math.max(maxCorrection,Math.abs(height-z));
  return {...p,position:[x,y,height] as Vec3};
 });
 return {instances,missing,maxCorrection};
}
// A bounded, derived contact-occlusion mask; not physical cast shadows or
// collision metadata. Maximum compositing avoids darkening overlapping tufts.
export function buildContactField(items:readonly StudyPlacement[]):SurfaceField{
 const step=.125,width=384,height=256,data=new Uint8Array(width*height);
 for(const p of items){
  const [x,y]=p.position,height_m=(typeof p.definition==="string"?.65:p.definition.height_m)*(p.scale??1);
  const radius=Math.min(1.8,Math.max(.18,height_m*.24)),strength=p.blocking?.40:.22;
  const minX=Math.max(0,Math.floor((x-radius+24)/step)),maxX=Math.min(width-1,Math.floor((x+radius+24)/step));
  const minY=Math.max(0,Math.floor((y-radius+16)/step)),maxY=Math.min(height-1,Math.floor((y+radius+16)/step));
  for(let iy=minY;iy<=maxY;iy++)for(let ix=minX;ix<=maxX;ix++){
   const d=Math.hypot(-24+(ix+.5)*step-x,-16+(iy+.5)*step-y)/radius;
   if(d>=1)continue;
   const t=1-d*d,opacity=Math.round(255*strength*t*t),i=iy*width+ix;
   data[i]=Math.max(data[i],opacity);
  }
 }
 return {width,height,origin:[-24,-16],extent:[48,32],data};
}
