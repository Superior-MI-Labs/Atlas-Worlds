import {ScalarField,affectedChunks,assert,validateBrush,validateCenter,DEFAULT_BRUSH,type Vec3,type BrushMode,type BrushSettings,type Patch} from "../terrain/field.ts";
import {MaterialWeights,validatePaint,type Paint,type MaterialPatch,type MaterialRow} from "./material-weights.ts";
import type {FieldSave} from "../terrain/field.ts";
type Change={geometry:Patch;materials:MaterialPatch};
type WorldSave=FieldSave| (Omit<FieldSave,"schema">&{schema:"atlas-worlds-terrain/2";palette:"diagnostic/1";materials:MaterialRow[]});
type Stroke={mode:BrushMode;radius:number;settings:BrushSettings;planeY:number|null;last:Vec3|null;patch:Patch;paint?:Paint;materials:MaterialPatch};
// Authoritative composition boundary. Consumers never receive mutable field
// patches. The same physical command sequence works without a UI or renderer.
export class TerrainWorld{
 #field:ScalarField;
 #stroke:Stroke|null=null;
 #materials=new MaterialWeights();
 #undo:Change[]=[];
 #redo:Change[]=[];
 constructor(spacing=1){this.#field=new ScalarField(spacing);}
 get spacing(){return this.#field.spacing;}
 get active(){return this.#stroke!==null;}
 get diagnostics(){return {edited:this.#field.count,blocks:this.#field.blocks,preview:this.#stroke?.patch.size??0,painted:this.#materials.count,paintPreview:this.#stroke?.materials.size??0,undo:this.#undo.length,redo:this.#redo.length};}
 sample(p:Vec3,preview=true){return this.#field.sample(p,preview?this.#stroke?.patch:undefined);}
 materialSample(p:Vec3,preview=true){return this.#materials.sample(p,preview?this.#stroke?.materials:undefined);}
 begin(mode:BrushMode,radius:number,settings=DEFAULT_BRUSH,paint?:Paint){
  assert(!this.#stroke,"Stroke already active");
  validateBrush(this.spacing,radius,mode,settings);
  assert(mode!=="paint"||paint,"Paint settings required");if(paint)validatePaint(paint,settings);
  this.#stroke={mode,radius,settings:{...settings,pattern:settings.pattern?{...settings.pattern}:undefined,context:settings.context?structuredClone(settings.context):undefined},planeY:null,last:null,patch:new Map(),paint:paint?{...paint}:undefined,materials:new Map()};
 }
 snapshot():WorldSave{assert(!this.#stroke,"Finish the active stroke before saving");const base=this.#field.snapshot();return this.#materials.count?{...base,schema:"atlas-worlds-terrain/2",palette:"diagnostic/1",materials:this.#materials.snapshot()}:base;}
 static restore(raw:unknown){
  const s=raw as WorldSave;let geometry:unknown=raw,materials=new MaterialWeights();
  if(s&&s.schema==="atlas-worlds-terrain/2"){
   assert(Object.keys(s).length===6&&s.palette==="diagnostic/1","Invalid material palette");
   geometry={schema:"atlas-worlds-terrain/1",base:s.base,spacing:s.spacing,samples:s.samples};materials=MaterialWeights.restore(s.materials);assert(materials.count>0,"Empty material save");
  }
  const field=ScalarField.restore(geometry),world=new TerrainWorld(field.spacing);world.#field=field;world.#materials=materials;return world;
 }
 breakStroke(){if(this.#stroke)this.#stroke.last=null;}
 dab(center:Vec3):Vec3[]{
  const s=this.#stroke;assert(s,"No active stroke");
  validateCenter(center,this.spacing);
  s.planeY??=center[1];
  const last=s.last,d=last?Math.hypot(center[0]-last[0],center[1]-last[1],center[2]-last[2]):0;
  if(last&&d<s.radius*.25)return [];
  const steps=last&&d<=s.radius*4?Math.max(1,Math.ceil(d/(s.radius*.4))):1;
  const touched:Vec3[]=[];
  for(let i=1;i<=steps;i++){
   const p:Vec3=last&&steps>1?[last[0]+(center[0]-last[0])*i/steps,last[1]+(center[1]-last[1])*i/steps,last[2]+(center[2]-last[2])*i/steps]:center;
   if(s.mode!=="paint")touched.push(...this.#field.dab(s.patch,p,s.radius,s.mode,s.settings,s.planeY));
   if(s.paint)touched.push(...this.#materials.dab(s.materials,this.#field,p,s.radius,s.settings,s.paint));
  }
  s.last=[...center];return affectedChunks(touched);
 }
 finish(commit:boolean):Vec3[]{
  const s=this.#stroke;if(!s)return [];
  if(commit&&(s.patch.size||s.materials.size)){const change={geometry:s.patch,materials:s.materials};this.#apply(change);this.#undo.push(change);if(this.#undo.length>40)this.#undo.shift();this.#redo=[];}
  this.#stroke=null;
  return affectedChunks([...s.patch.values(),...s.materials.values()].map(e=>e.point));
 }
 #apply(change:Change,reverse=false){this.#field.validate(change.geometry,reverse);this.#materials.validate(change.materials,reverse);this.#field.apply(change.geometry,reverse);this.#materials.apply(change.materials,reverse);}
 replay(back:boolean):Vec3[]{
  assert(!this.#stroke,"Finish the active stroke first");
  const from=back?this.#undo:this.#redo,to=back?this.#redo:this.#undo,p=from.at(-1);
  if(!p)return [];
  this.#apply(p,back);from.pop();to.push(p);
  return affectedChunks([...p.geometry.values(),...p.materials.values()].map(e=>e.point));
 }
}
