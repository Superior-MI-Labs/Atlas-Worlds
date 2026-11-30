import {ScalarField,affectedChunks,assert,validateBrush,validateCenter,DEFAULT_BRUSH,key,interpolateSample,type Vec3,type Sampler,type BrushMode,type BrushSettings,type Patch} from "../terrain/field.ts";
import {MaterialWeights,equalWeights,blendWeights,validatePaint,type Paint,type MaterialPatch,type MaterialRow} from "./material-weights.ts";
import {DIAGNOSTIC_PALETTE,extendPalette,validatePalette,bindingKey,type MaterialBinding} from "./content-binding.ts";
import {parseDynamicRecipe,recipeRadius,type DynamicRecipe} from "./dynamic-brush.ts";
import type {BrushPreset} from "./brush-preset.ts";
import {Protection,type ProtectionRow} from "./protection.ts";
import {parseRegion,latticePoint,regionCount,localPoints,placementAnchor,rotatePoint,rotatedCounts,within,featherCells,regionInfluence,regionCorePlacement,type Region,type RegionSample} from "./region.ts";
import {legacyToZUp} from "../terrain/domain.ts";
import type {FieldSave} from "../terrain/field.ts";
import {Placements,validateScatter,nearestSurface,legacyAnchorMatches,normalizeYaw,validTransform,type Scatter,type Placement,type PlacementPatch} from "./placements.ts";
type Change={geometry:Patch;materials:MaterialPatch;placements:PlacementPatch;protection:Patch;palette?:{before:readonly MaterialBinding[];after:readonly MaterialBinding[]}};
type WorldSave=Omit<FieldSave,"schema">&{schema:"atlas-worlds-scene/2"|"atlas-worlds-scene/3"|"atlas-worlds-scene/4";axes:"xyz-z-up";palette:"diagnostic/1"|"atlas/1";bindings?:readonly MaterialBinding[];materials:MaterialRow[];placements:Placement[];masks:ProtectionRow[]};
type LegacyTerrain={schema:"atlas-worlds-terrain/1"|"atlas-worlds-terrain/2";base:string;spacing:number;samples:unknown[];palette?:string;materials?:unknown[]};
function migrateRow(row:unknown,length:number){assert(Array.isArray(row)&&row.length===length&&row.slice(0,3).every(Number.isInteger),"Invalid legacy sample");return [...legacyToZUp([row[0],row[1],row[2]]),...row.slice(3)];}
function migrateLegacy(raw:unknown):WorldSave{
 const scene=raw as {schema?:string;terrain?:LegacyTerrain;placements?:unknown[]};
 const wrapped=scene?.schema==="atlas-worlds-scene/1",s=(wrapped?scene.terrain:raw) as LegacyTerrain;
 assert(s&&["atlas-worlds-terrain/1","atlas-worlds-terrain/2"].includes(s.schema)&&s.base==="starter-island/1"&&Array.isArray(s.samples),"Invalid terrain save");
 const painted=s.schema==="atlas-worlds-terrain/2";
 assert(Number.isFinite(s.spacing)&&s.spacing>=.5&&s.spacing<=2&&s.samples.length<=47*31*31&&s.samples.every(row=>Array.isArray(row)&&row.length===4&&Number.isFinite(row[3])&&Math.abs(row[3])<=64*s.spacing),"Invalid legacy terrain samples");
 assert(Object.keys(s).length===(painted?6:4)&&(!painted||s.palette==="diagnostic/1"&&Array.isArray(s.materials)&&s.materials.length>0&&s.materials.length<=47*31*31),"Invalid legacy material save");
 assert(!wrapped||Object.keys(scene).length===3&&Array.isArray(scene.placements)&&scene.placements.length>0&&scene.placements.length<=1024,"Invalid legacy scene save");
 const placements=(wrapped?scene.placements!:[]).map(raw=>{
  const p=raw as Placement,m=typeof p?.id==="string"?/^marker:(-?\d+),(-?\d+),(-?\d+)$/.exec(p.id):null;
  assert(m&&p.definition==="diagnostic-marker/1"&&Object.keys(p).length===3&&Array.isArray(p.position)&&p.position.length===3&&p.position.every(Number.isFinite),"Invalid legacy placement");
  return {id:"marker:"+legacyToZUp([Number(m[1]),Number(m[2]),Number(m[3])]).join(","),definition:p.definition,position:legacyToZUp(p.position)};
 });
 return {schema:"atlas-worlds-scene/2",axes:"xyz-z-up",base:"starter-island/1",spacing:s.spacing,dimensions_m:[48*s.spacing,32*s.spacing,32*s.spacing],samples:s.samples.map(row=>migrateRow(row,4)) as FieldSave["samples"],palette:"diagnostic/1",materials:(painted?s.materials!:[]).map(row=>migrateRow(row,5)) as MaterialRow[],placements,masks:[]};
}
type PlannedLayer={preset:BrushPreset;slots:readonly number[]};
type Stroke={layers?:readonly PlannedLayer[];mode:BrushMode;radius:number;settings:BrushSettings;planeZ:number|null;last:Vec3|null;patch:Patch;paint?:Paint;materials:MaterialPatch;scatter?:Scatter;placements:PlacementPatch;protection:Patch;anchor:Vec3|null;palette:readonly MaterialBinding[];slots:readonly number[]};
// Authoritative composition boundary. Consumers never receive mutable field
// patches. The same physical command sequence works without a UI or renderer.
export class TerrainWorld{
 #field:ScalarField;
 #stroke:Stroke|null=null;
 #materials:MaterialWeights;
 #placements=new Placements();
 #protection:Protection;
 #palette=DIAGNOSTIC_PALETTE;
 #undo:Change[]=[];
 #redo:Change[]=[];
 constructor(spacing=1,dimensions?:Vec3){this.#field=new ScalarField(spacing,dimensions);this.#materials=new MaterialWeights(this.domain);this.#protection=new Protection(this.domain);}
 get domain(){return this.#field.domain;}
 get spacing(){return this.#field.spacing;}
 get active(){return this.#stroke!==null;}
 get diagnostics(){return {edited:this.#field.count,blocks:this.#field.blocks,preview:this.#stroke?.patch.size??0,painted:this.#materials.count,paintPreview:this.#stroke?.materials.size??0,placed:this.#placements.count,placementPreview:this.#stroke?.placements.size??0,masked:this.#protection.count,maskPreview:this.#stroke?.protection.size??0,undo:this.#undo.length,redo:this.#redo.length};}
 sample(p:Vec3,preview=true){return this.#field.sample(p,preview?this.#stroke?.patch:undefined);}
 materialSample(p:Vec3,preview=true){return this.#materials.sample(p,preview?this.#stroke?.materials:undefined);}
 placements(preview=true){return this.#placements.list(preview?this.#stroke?.placements:undefined);}
 protectionSample(p:Vec3,preview=true){return this.#protection.sample(p,preview?this.#stroke?.protection:undefined);}
 #committedSampler():Sampler{return {spacing:this.spacing,domain:this.domain,sample:p=>this.#field.sample(p),protectionSample:p=>this.#protection.sample(p)};}
 materialBindings(preview=true){return preview?this.#stroke?.palette??this.#palette:this.#palette;}
 begin(mode:BrushMode,radius:number,settings=DEFAULT_BRUSH,paint?:Paint,scatter?:Scatter){
  assert(!this.#stroke,"Stroke already active");
  validateBrush(this.spacing,radius,mode,settings);
  assert(!["mask","unmask","grab"].includes(mode)||!paint&&!scatter,"Protection and grab are standalone terrain tools");
  assert(mode!=="paint"||paint,"Paint settings required");if(paint)validatePaint(paint,settings);
  assert((mode==="scatter")===!!scatter,"Scatter settings required only for scatter mode");if(scatter)validateScatter(scatter);
  const plan=paint?.selection?extendPalette(this.#palette,paint.selection):{palette:this.#palette,slots:[0,1] as const};
  this.#stroke={mode,radius,settings:{...settings,pattern:settings.pattern?{...settings.pattern}:undefined,context:settings.context?structuredClone(settings.context):undefined},planeZ:null,last:null,patch:new Map(),paint:paint?structuredClone(paint):undefined,materials:new Map(),scatter:scatter?structuredClone(scatter):undefined,placements:new Map(),protection:new Map(),anchor:null,palette:plan.palette,slots:plan.slots};
 }
 beginLayers(recipe:DynamicRecipe){
  assert(!this.active,"Stroke already active");const r=parseDynamicRecipe(recipe,this.spacing),active=r.layers.filter(l=>l.enabled);
  let palette=this.#palette;const layers:PlannedLayer[]=active.map(({preset})=>{
   const plan=preset.paint?.selection?extendPalette(palette,preset.paint.selection):{palette,slots:[0,1] as const};palette=plan.palette;return {preset,slots:plan.slots};
  });
  const first=layers[0].preset;
  this.begin(first.mode,first.radius_m,first.settings,first.paint,first.scatter);
  const stroke=this.#stroke!;stroke.layers=layers;stroke.radius=recipeRadius(r);stroke.palette=palette;
 }
 snapshot():WorldSave{
  assert(!this.#stroke,"Finish the active stroke before saving");
  const placements=this.#placements.list(),real=this.#palette.length>2||placements.some(p=>typeof p.definition!=="string");
  return {...this.#field.snapshot(),schema:placements.some(p=>{if(p.yaw_deg!==undefined||p.scale!==undefined)return true;const z=Number(p.id.split(",").at(-1)),h=p.position[2]/this.spacing;return !Number.isFinite(z)||h<z-1e-10||h>z+1+1e-10;})?"atlas-worlds-scene/4":real?"atlas-worlds-scene/3":"atlas-worlds-scene/2",axes:"xyz-z-up",palette:real?"atlas/1":"diagnostic/1",...(real?{bindings:this.#palette}:{}),materials:this.#materials.snapshot(),placements,masks:this.#protection.snapshot()};
 }
 static restore(raw:unknown):TerrainWorld{
  const s=["atlas-worlds-scene/2","atlas-worlds-scene/3","atlas-worlds-scene/4"].includes((raw as WorldSave)?.schema)?raw as WorldSave:migrateLegacy(raw);
  const real=s.schema==="atlas-worlds-scene/3"||s.schema==="atlas-worlds-scene/4"&&s.palette==="atlas/1";
  assert(s&&Object.keys(s).length===(real?11:10)&&s.axes==="xyz-z-up"&&s.palette===(real?"atlas/1":"diagnostic/1"),"Invalid scene save");
  const field=ScalarField.restore({schema:"atlas-worlds-terrain/3",base:s.base,spacing:s.spacing,dimensions_m:s.dimensions_m,samples:s.samples});
  const world=new TerrainWorld(field.spacing,field.domain.dimensions_m);world.#field=field;
  world.#palette=real?validatePalette(s.bindings):DIAGNOSTIC_PALETTE;
  assert(real||Array.isArray(s.placements)&&s.placements.every(p=>p.definition==="diagnostic-marker/1"),"Invalid diagnostic scene binding");
  world.#materials=MaterialWeights.restore(s.materials,field.domain,world.#palette.length);world.#placements=Placements.restore(s.placements,field.domain);assert(s.schema==="atlas-worlds-scene/4"||world.placements(false).every(p=>legacyAnchorMatches(p,field.domain)&&p.yaw_deg===undefined&&p.scale===undefined),"Invalid legacy placement anchor");world.#protection=Protection.restore(s.masks,field.domain);return world;
 }
 breakStroke(){if(this.#stroke)this.#stroke.last=null;}
 dab(center:Vec3):Vec3[]{
  const s=this.#stroke;assert(s,"No active stroke");
  validateCenter(center,this.domain);
  if(s.layers)return this.#dabLayers(s,center);
  if(s.mode==="grab"){s.anchor??=[...center];const touched=this.#field.grab(s.patch,s.anchor,center,s.radius,s.settings,p=>this.#protection.sample(p));this.#follow(s);return affectedChunks(touched,this.domain);}
  s.planeZ??=center[2];
  const last=s.last,d=last?Math.hypot(center[0]-last[0],center[1]-last[1],center[2]-last[2]):0;
  if(last&&d<s.radius*.25)return [];
  const steps=last&&d<=s.radius*4?Math.max(1,Math.ceil(d/(s.radius*.4))):1;
  const touched:Vec3[]=[],committed=this.#committedSampler();
  for(let i=1;i<=steps;i++){
   const p:Vec3=last&&steps>1?[last[0]+(center[0]-last[0])*i/steps,last[1]+(center[1]-last[1])*i/steps,last[2]+(center[2]-last[2])*i/steps]:center;
   if(s.mode==="mask"||s.mode==="unmask")touched.push(...this.#protection.dab(s.protection,this.#field,p,s.radius,s.settings,s.mode==="mask"));
   else if(s.mode!=="paint"&&s.mode!=="scatter")touched.push(...this.#field.dab(s.patch,p,s.radius,s.mode,s.settings,s.planeZ,q=>this.#protection.sample(q)));
   if(s.paint)touched.push(...this.#materials.dab(s.materials,committed,p,s.radius,s.settings,s.paint,s.slots));
   if(s.scatter)this.#placements.dab(s.placements,committed,p,s.radius,s.settings,s.scatter);
  }
  if(!["scatter","paint","mask","unmask"].includes(s.mode))this.#follow(s);
  s.last=[...center];return affectedChunks(touched,this.domain);
 }
 #dabLayers(s:Stroke,center:Vec3):Vec3[]{
  const layers=s.layers!,last=s.last,step=Math.min(...layers.map(l=>l.preset.radius_m)),d=last?Math.hypot(...center.map((v,i)=>v-last[i])):0;
  if(last&&d<step*.25)return [];
  const count=last&&d<=s.radius*4?Math.max(1,Math.ceil(d/(step*.4))):1,touched:Vec3[]=[];
  s.planeZ??=center[2];
  const sampler=(patch:Patch):Sampler=>({spacing:this.spacing,domain:this.domain,sample:p=>this.#field.sample(p,patch),protectionSample:p=>this.#protection.sample(p)});
  for(let i=1;i<=count;i++){
   const point:Vec3=last&&count>1?last.map((v,j)=>v+(center[j]-v)*i/count) as unknown as Vec3:center;
   const before=new Map(s.patch),geometry:Vec3[]=[];
   for(const {preset:p} of layers)if(p.mode!=="paint"&&p.mode!=="scatter"&&p.mode!=="grab"&&p.mode!=="mask"&&p.mode!=="unmask")geometry.push(...this.#field.dab(s.patch,point,p.radius_m,p.mode,p.settings,s.planeZ,q=>this.#protection.sample(q)));
   touched.push(...geometry);
   const preview=sampler(s.patch);if(geometry.length)this.#placements.follow(s.placements,sampler(before),preview,geometry,true);
   for(const {preset:p,slots} of layers){
    if(p.paint)touched.push(...this.#materials.dab(s.materials,preview,point,p.radius_m,p.settings,p.paint,slots));
    if(p.scatter)this.#placements.dab(s.placements,preview,point,p.radius_m,p.settings,p.scatter);
   }
  }
  s.last=[...center];return affectedChunks(touched,this.domain);
 }
 #follow(s:Stroke){this.#placements.follow(s.placements,this.#committedSampler(),{domain:this.domain,spacing:this.spacing,sample:p=>this.#field.sample(p,s.patch)},Array.from(s.patch.values(),e=>e.point));}
 placeAt(point:Vec3,definition:Placement["definition"],id?:string){
  assert(!this.active,"Finish the active stroke first");const field=this.#committedSampler(),position=nearestSurface(field,point);assert(position,"No nearby terrain surface");
  assert(interpolateSample(field,position,q=>this.#protection.sample(q))===0,"Destination is protected");
  const items=this.placements(false),before=id?items.find(p=>p.id===id):null;assert(!id||before,"Unknown placement");
  assert(!before||interpolateSample(field,before.position,q=>this.#protection.sample(q))===0,"Placement is protected");
  assert(!items.some(p=>p.id!==id&&Math.hypot(...p.position.map((v,i)=>v-position[i]))<.01),"Destination occupied");
  const ident=id??this.#placements.nextId(),after={...before,id:ident,definition:before?.definition??definition,position};
  if(before&&before.position.every((v,i)=>v===position[i]))return;
  // Old marker identities encode XY; once manually moved, migrate to an opaque instance identity.
  const next=before&&before.id.startsWith("marker:")?this.#placements.nextId():ident,patch:PlacementPatch=new Map();
  if(next!==ident){patch.set(ident,{before:before??null,after:null});patch.set(next,{before:null,after:{...after,id:next}});}
  else patch.set(ident,{before:before??null,after});
  this.#record({geometry:new Map(),materials:new Map(),protection:new Map(),placements:patch});return next;
 }
 editInstance(id:string,operation:"transform"|"duplicate"|"delete",values:{yaw_deg?:number;scale?:number}={}){
  assert(!this.active,"Finish the active stroke first");const before=this.placements(false).find(p=>p.id===id);assert(before,"Unknown placement");
  const field=this.#committedSampler(),protectedAt=(p:Vec3)=>interpolateSample(field,p,q=>this.#protection.sample(q))>0;
  assert(!protectedAt(before.position),"Placement is protected");
  const patch:PlacementPatch=new Map();let result=id;
  if(operation==="delete")patch.set(id,{before,after:null});
  else if(operation==="transform"){
   const yaw=values.yaw_deg??before.yaw_deg??0,scale=values.scale??before.scale??1;assert(Number.isFinite(yaw)&&validTransform({yaw_deg:normalizeYaw(yaw),scale}),"Invalid instance transform");
   const after={...before,yaw_deg:normalizeYaw(yaw),scale};if((before.yaw_deg??0)===after.yaw_deg&&(before.scale??1)===scale)return id;patch.set(id,{before,after});
  }else if(operation==="duplicate"){
   const s=this.spacing,items=this.placements(false);let position:Vec3|null=null;
   for(const [x,y] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]]){
    const p=nearestSurface(field,[before.position[0]+x*s,before.position[1]+y*s,before.position[2]]);
    if(p&&!protectedAt(p)&&!items.some(i=>Math.hypot(...i.position.map((v,j)=>v-p[j]))<.01)){position=p;break;}
   }
   assert(position,"No adjacent free terrain surface");result=this.#placements.nextId();patch.set(result,{before:null,after:{...before,id:result,position}});
  }else throw Error("Unknown instance operation");
  this.#record({geometry:new Map(),materials:new Map(),placements:patch,protection:new Map()});return result;
 }
 finish(commit:boolean):Vec3[]{
  const s=this.#stroke;if(!s)return [];
  if(commit&&(s.patch.size||s.materials.size||s.placements.size||s.protection.size)){this.#record({geometry:s.patch,materials:s.materials,placements:s.placements,protection:s.protection,...(s.materials.size&&s.palette.length!==this.#palette.length?{palette:{before:this.#palette,after:s.palette}}:{})});}
  this.#stroke=null;
  return affectedChunks([...s.patch.values(),...s.materials.values(),...s.protection.values()].map(e=>e.point),this.domain);
 }
 captureRegion(min_m:Vec3,max_m:Vec3):Region{
  assert(!this.active,"Finish the active stroke first");
  const lo=latticePoint(min_m,this.domain),hi=latticePoint(max_m,this.domain),counts=hi.map((v,i)=>v-lo[i]+1) as unknown as Vec3;regionCount(counts);
  const samples:RegionSample[]=[];
  for(const p of localPoints(counts)){const q=p.map((v,i)=>v+lo[i]) as unknown as Vec3;samples.push([this.sample(q,false),this.#protection.raw(q),this.materialSample(q,false)]);}
  const anchor=(p:Placement):Vec3=>[Math.round(p.position[0]/this.spacing),Math.round(p.position[1]/this.spacing),Math.floor(p.position[2]/this.spacing+1e-10)];
  const placements=this.placements(false).filter(p=>within(anchor(p),lo,hi)&&within(p.position.map(v=>v/this.spacing) as unknown as Vec3,lo,hi)).map(p=>({id:"marker:"+key(anchor(p).map((v,i)=>v-lo[i]) as unknown as Vec3),...(p.yaw_deg!==undefined?{yaw_deg:p.yaw_deg}:{}),...(p.scale!==undefined?{scale:p.scale}:{}),definition:p.definition,position:p.position.map((v,i)=>v-lo[i]*this.spacing) as unknown as Vec3}));
  return parseRegion({schema:"atlas-worlds-region/1",axes:"xyz-z-up",spacing:this.spacing,counts,bindings:this.#palette,samples,placements});
 }
 insertRegion(raw:unknown,origin_m:Vec3,turns=0,feather_m=0):Vec3[]{
  assert(!this.active,"Finish the active stroke first");
  const r=parseRegion(raw);assert(r.spacing===this.spacing,"Region spacing must match workspace; resampling is not supported");
  assert(Number.isInteger(turns)&&turns>=0&&turns<=3,"Invalid quarter turn");
  const origin=latticePoint(origin_m,this.domain),counts=rotatedCounts(r.counts,turns),hi=counts.map((v,i)=>v-1+origin[i]) as unknown as Vec3;
  assert(this.domain.inside(hi,true),"Region exceeds locked workspace bounds");
  const feather=featherCells(feather_m,this.spacing,r.counts);
  const change:Change={geometry:new Map(),materials:new Map(),placements:new Map(),protection:new Map()};
  let palette=this.#palette;const slots:number[]=[];
  // Exact insertion retains legacy palette behavior. Feathered insertion only
  // resolves contributors that actually affect a destination sample.
  const used=new Set<number>([0,1]);if(feather){let i=0;for(const p of localPoints(r.counts)){const weights=r.samples[i++][2];if(regionInfluence(p,r.counts,feather)>0)weights.forEach((v,j)=>{if(v)used.add(j);});}}
  r.bindings.forEach((b,j)=>{if(feather&&!used.has(j)){slots.push(-1);return;}const result=extendPalette(palette,[b,b]);palette=result.palette;slots.push(result.slots[0]);});
  const dest=(p:Vec3)=>rotatePoint(p,r.counts,turns).map((v,i)=>v+origin[i]) as unknown as Vec3;
  let index=0;
  for(const p of localPoints(r.counts)){
   const q=dest(p),k=key(q),[source,sourceMask,weights]=r.samples[index++],before=this.sample(q,false),oldMask=this.#protection.raw(q),oldWeights=this.materialSample(q,false),influence=regionInfluence(p,r.counts,feather);
   if(influence===0)continue;
   assert(oldMask===0,"Destination contains protected samples");
   const after=influence===1?source:before+(source-before)*influence,mask=Math.round(sourceMask*influence);
   if(before!==after)change.geometry.set(k,{point:q,before,after});
   if(mask!==oldMask)change.protection.set(k,{point:q,before:oldMask,after:mask});
   const mapped=Array<number>(palette.length).fill(0);weights.forEach((v,i)=>{if(slots[i]>=0)mapped[slots[i]]=v;});
   const next=influence===1?mapped:blendWeights(oldWeights,mapped,influence);
   if(!equalWeights(oldWeights,next))change.materials.set(k,{point:q,before:oldWeights,after:next});
  }
  const current=new Map(this.placements(false).map(p=>[p.id,p]));
  const core=(p:Vec3)=>regionCorePlacement(p,origin,hi,this.spacing,feather);
  const committed=this.#committedSampler(),preview:Sampler={domain:this.domain,spacing:this.spacing,sample:q=>this.#field.sample(q,change.geometry),protectionSample:q=>this.#protection.sample(q)};
  if(feather){
   // Keep boundary instances, but move attached ones with the blended ground.
   this.#placements.follow(change.placements,committed,preview,Array.from(change.geometry.values(),e=>e.point));
   const changedColumns=new Set(Array.from(change.geometry.values(),e=>e.point[0]+","+e.point[1]));
   for(const p of current.values()){
    if(core(p.position)||!changedColumns.has(Math.round(p.position[0]/this.spacing)+","+Math.round(p.position[1]/this.spacing)))continue;
    const was=nearestSurface(committed,p.position),next=change.placements.get(p.id)?.after??p,now=nearestSurface(preview,next.position);
    if(was&&Math.abs(was[2]-p.position[2])<1e-7)assert(now&&Math.abs(now[2]-next.position[2])<1e-7,"Feather would detach a retained instance; adjust the region or transition width");
   }
  }
  for(const p of current.values())if(core(p.position))change.placements.set(p.id,{before:p,after:null});
  const retained=new Map(current);for(const [id,e] of change.placements)e.after?retained.set(id,e.after):retained.delete(id);
  for(const p of r.placements){const anchor=dest(placementAnchor(p)),id="marker:"+key(anchor),position=dest(p.position.map(v=>v/this.spacing) as unknown as Vec3).map(v=>v*this.spacing) as unknown as Vec3,before=current.get(id)??null;
   if(!core(position))continue;
   assert(!retained.has(id)&&(!feather||![...retained.values()].some(p=>Math.hypot(...p.position.map((v,i)=>v-position[i]))<.01)),"Region placement overlaps a retained instance");
   const after={...p,id,position,...(p.yaw_deg!==undefined||turns?{yaw_deg:normalizeYaw((p.yaw_deg??0)+turns*90)}:{})};change.placements.set(id,{before,after});retained.set(id,after);}
  if(palette.length!==this.#palette.length)change.palette={before:this.#palette,after:palette};
  if(change.geometry.size||change.materials.size||change.placements.size||change.protection.size){this.#record(change);return affectedChunks([...change.geometry.values(),...change.materials.values(),...change.protection.values()].map(e=>e.point),this.domain);}
  return [];
 }
 clearProtection(){assert(!this.#stroke,"Finish the active stroke first");const protection=this.#protection.clearPatch();if(!protection.size)return [];this.#record({geometry:new Map(),materials:new Map(),placements:new Map(),protection});return affectedChunks([...protection.values()].map(e=>e.point),this.domain);}
 #record(change:Change){this.#apply(change);this.#undo.push(change);if(this.#undo.length>40)this.#undo.shift();this.#redo=[];}
 #apply(change:Change,reverse=false){if(change.palette)assert(this.#palette===(reverse?change.palette.after:change.palette.before),"Stale palette transaction");this.#protection.validate(change.protection,reverse);this.#field.validate(change.geometry,reverse);this.#materials.validate(change.materials,reverse);this.#placements.validate(change.placements,this.domain,reverse);this.#field.apply(change.geometry,reverse);this.#materials.apply(change.materials,reverse);this.#placements.apply(change.placements,this.domain,reverse);this.#protection.apply(change.protection,reverse);if(change.palette)this.#palette=reverse?change.palette.before:change.palette.after;}
 replay(back:boolean):Vec3[]{
  assert(!this.#stroke,"Finish the active stroke first");
  const from=back?this.#undo:this.#redo,to=back?this.#redo:this.#undo,p=from.at(-1);
  if(!p)return [];
  this.#apply(p,back);from.pop();to.push(p);
  return affectedChunks([...p.geometry.values(),...p.materials.values(),...p.protection.values()].map(e=>e.point),this.domain);
 }
}
