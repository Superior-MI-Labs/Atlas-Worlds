import {assert} from "../terrain/field.ts";
import {roadWeight,surfaceWeights,type ScenePlan} from "./scene-plan.ts";
export type SurfaceField={width:number;height:number;origin:readonly [number,number];extent:readonly [number,number];data:Uint8Array;layers?:Uint8Array};
export function buildSurfaceField(plan:ScenePlan,spacing_m=.125):SurfaceField{
 assert([.125,.25,.5,1].includes(spacing_m),"Unsupported surface detail spacing");
 const width=48/spacing_m,height=32/spacing_m,data=new Uint8Array(width*height),layers=plan.surface_layers?.length?new Uint8Array(width*height*4):undefined;
 // Sample texel centers in physical XY. No geometry dependency.
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*width+x,px=-24+(x+.5)*spacing_m,py=-16+(y+.5)*spacing_m;data[i]=Math.round(255*roadWeight(plan,px,py));if(layers){const weights=surfaceWeights(plan,px,py);for(let k=0;k<4;k++)layers[i*4+k]=Math.floor(255*(weights[k+4]??0)/10000);}}
 return {width,height,origin:[-24,-16],extent:[48,32],data,...(layers?{layers}:{})};
}
