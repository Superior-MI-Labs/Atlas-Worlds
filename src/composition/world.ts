import {ScalarField,affectedChunks,assert,validateBrush,validateCenter,DEFAULT_BRUSH,type Vec3,type BrushMode,type BrushSettings,type Patch} from "../terrain/field.ts";
type Stroke={mode:BrushMode;radius:number;settings:BrushSettings;planeY:number|null;last:Vec3|null;patch:Patch};
// Authoritative composition boundary. Consumers never receive mutable field
// patches. The same physical command sequence works without a UI or renderer.
export class TerrainWorld{
 #field:ScalarField;
 #stroke:Stroke|null=null;
 #undo:Patch[]=[];
 #redo:Patch[]=[];
 constructor(spacing=1){this.#field=new ScalarField(spacing);}
 get spacing(){return this.#field.spacing;}
 get active(){return this.#stroke!==null;}
 get diagnostics(){return {edited:this.#field.count,blocks:this.#field.blocks,preview:this.#stroke?.patch.size??0,undo:this.#undo.length,redo:this.#redo.length};}
 sample(p:Vec3,preview=true){return this.#field.sample(p,preview?this.#stroke?.patch:undefined);}
 begin(mode:BrushMode,radius:number,settings=DEFAULT_BRUSH){
  assert(!this.#stroke,"Stroke already active");
  validateBrush(this.spacing,radius,mode,settings);
  this.#stroke={mode,radius,settings:{...settings,pattern:settings.pattern?{...settings.pattern}:undefined,context:settings.context?structuredClone(settings.context):undefined},planeY:null,last:null,patch:new Map()};
 }
 snapshot(){assert(!this.#stroke,"Finish the active stroke before saving");return this.#field.snapshot();}
 static restore(raw:unknown){const field=ScalarField.restore(raw),world=new TerrainWorld(field.spacing);world.#field=field;return world;}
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
   touched.push(...this.#field.dab(s.patch,p,s.radius,s.mode,s.settings,s.planeY));
  }
  s.last=[...center];return affectedChunks(touched);
 }
 finish(commit:boolean):Vec3[]{
  const s=this.#stroke;if(!s)return [];
  if(commit&&s.patch.size){this.#field.apply(s.patch);this.#undo.push(s.patch);if(this.#undo.length>40)this.#undo.shift();this.#redo=[];}
  this.#stroke=null;
  return affectedChunks([...s.patch.values()].map(e=>e.point));
 }
 replay(back:boolean):Vec3[]{
  assert(!this.#stroke,"Finish the active stroke first");
  const from=back?this.#undo:this.#redo,to=back?this.#redo:this.#undo,p=from.at(-1);
  if(!p)return [];
  this.#field.apply(p,back);from.pop();to.push(p);
  return affectedChunks([...p.values()].map(e=>e.point));
 }
}
