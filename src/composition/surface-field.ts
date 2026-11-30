import {assert} from "../terrain/field.ts";
import {roadWeight,type ScenePlan} from "./scene-plan.ts";
export type SurfaceField={width:number;height:number;origin:readonly [number,number];extent:readonly [number,number];data:Uint8Array};
export function buildSurfaceField(plan:ScenePlan,spacing_m=.125):SurfaceField{
 assert([.125,.25,.5,1].includes(spacing_m),"Unsupported surface detail spacing");
 const width=48/spacing_m,height=32/spacing_m,data=new Uint8Array(width*height);
 // Sample texel centers in physical XY. No geometry dependency.
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)data[y*width+x]=Math.round(255*roadWeight(plan,-24+(x+.5)*spacing_m,-16+(y+.5)*spacing_m));
 return {width,height,origin:[-24,-16],extent:[48,32],data};
}
