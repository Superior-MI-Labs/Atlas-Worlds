import {Inventory,type Item,type Entry} from "./composition/inventory.ts";
import {AtlasProvider,type CatalogCandidate} from "./atlas/provider.ts";
import {bindingKey,MAX_MATERIALS,type MaterialBinding,type SpriteBinding} from "./composition/content-binding.ts";
import {parseBrushPreset,type BrushPreset} from "./composition/brush-preset.ts";
import {parseDynamicRecipe,parseSavedBrush,recipeBindings,recipeRadius,phase,MAX_LAYERS,type DynamicLayer,type SavedBrush} from "./composition/dynamic-brush.ts";
import {scatterBindings,scatterChoice,type Scatter} from "./composition/placements.ts";
import {paintTarget,TOTAL,type Paint} from "./composition/material-weights.ts";
import {parseRegion,latticePoint,regionCount,rotatedCounts,featherCells,type Region} from "./composition/region.ts";
import {TerrainWorld} from "./composition/world.ts";
import {type Vec3,type BrushMode} from "./terrain/field.ts";
import {meshChunk} from "./terrain/mesh.ts";
import {Viewport,type ViewMode} from "./rendering/viewport.ts";
import "./style.css";
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>byId<HTMLButtonElement>(id);
const radiusInput=byId<HTMLInputElement>("radius"),canvas=byId<HTMLCanvasElement>("view");
const status=byId("status"),stats=byId("stats"),strength=byId<HTMLInputElement>("strength"),falloff=byId<HTMLInputElement>("falloff"),fileInput=byId<HTMLInputElement>("openFile");
const patternAmount=byId<HTMLInputElement>("patternAmount"),patternScale=byId<HTMLInputElement>("patternScale"),patternSeed=byId<HTMLInputElement>("patternSeed");
const elevationMode=byId<HTMLSelectElement>("elevationMode"),elevation=byId<HTMLInputElement>("elevation"),elevationFeather=byId<HTMLInputElement>("elevationFeather"),maxInclination=byId<HTMLInputElement>("maxInclination");
const paintMode=byId<HTMLSelectElement>("paintMode"),balance=byId<HTMLInputElement>("paintBalance"),transition=byId<HTMLInputElement>("paintTransition"),couple=byId<HTMLInputElement>("paintAlong");
const provider=new AtlasProvider();
let materialSelection:MaterialBinding[]=["diagnostic:a","diagnostic:b"],mixProportions:number[]|undefined,spriteSelection:SpriteBinding|undefined,scatterCollection:{asset:SpriteBinding;weight:number}[]=[];
const paintConfig=():Paint=>({mode:paintMode.value as Paint["mode"],balance:Number(balance.value)/100,transition:Number(transition.value)/100,...(paintMode.value!=="erase"&&(mixProportions||materialSelection.some(b=>typeof b!=="string"))?{selection:[...materialSelection],...(mixProportions?{proportions:[...mixProportions]}:{})}:{})});
const paintSettings=():Paint|undefined=>mode==="paint"||dynamic&&couple.checked&&!["grab","mask","unmask"].includes(mode)?paintConfig():undefined;
const brushName=byId<HTMLInputElement>("brushName"),brushFile=byId<HTMLInputElement>("brushFile");
const scatterOp=byId<HTMLSelectElement>("scatterOp"),density=byId<HTMLInputElement>("scatterDensity"),spacing=byId<HTMLInputElement>("scatterSpacing");
const scatterSettings=():Scatter|undefined=>mode==="scatter"?{operation:scatterOp.value as Scatter["operation"],density:Number(density.value)/100,spacing_m:Number(spacing.value),...(scatterOp.value==="place"?{...(scatterCollection.length?{assets:scatterCollection.map(e=>({...e}))}:spriteSelection?{asset:spriteSelection}:{}),...(byId<HTMLInputElement>("varyScale").checked?{scale_range:[Number(byId<HTMLInputElement>("minScale").value),Number(byId<HTMLInputElement>("maxScale").value)] as const}:{}),...(byId<HTMLInputElement>("varyYaw").checked?{random_yaw:true}:{})}:{})}:undefined;
let loading=false,region:Region|null=null;
const regionFile=byId<HTMLInputElement>("regionFile"),regionTurn=byId<HTMLSelectElement>("regionTurn"),regionPreview=byId<HTMLInputElement>("regionPreview"),regionStatus=byId("regionStatus"),regionFeather=byId<HTMLInputElement>("regionFeather");
const coords=(prefix:string):Vec3=>["X","Y","Z"].map(a=>{const e=byId<HTMLInputElement>(prefix+a);return e.value.trim()===""?NaN:Number(e.value);}) as unknown as Vec3;
function setCoords(prefix:string,p:Vec3){["X","Y","Z"].forEach((a,i)=>byId<HTMLInputElement>(prefix+a).value=String(p[i]));}
function regionBox(){
 try{
  let lo=coords("regionMin"),hi=coords("regionMax");
  if(region){lo=coords("regionOrigin");hi=rotatedCounts(region.counts,Number(regionTurn.value)).map((v,i)=>lo[i]+(v-1)*region!.spacing) as unknown as Vec3; if(region.spacing!==world.spacing)throw Error("Region spacing mismatch");featherCells(Number(regionFeather.value),world.spacing,region.counts);}
  const a=latticePoint(lo,world.domain),b=latticePoint(hi,world.domain);regionCount(b.map((v,i)=>v-a[i]+1) as unknown as Vec3);
  view.region(regionPreview.checked?lo:null,hi);regionStatus.textContent=region?Number(regionFeather.value)>0?"Destination fits · "+regionFeather.value+" m inward transition":"Loaded region · destination fits":"Capture bounds valid";
 }catch(e){view.region(null);regionStatus.textContent=e instanceof Error?e.message:String(e);}
}
function resetRegionControls(){
 const s=world.spacing;const lo=world.domain.min.map(v=>Math.max(v+1,-4)*s) as unknown as Vec3,hi=world.domain.max.map(v=>Math.min(v-1,4)*s) as unknown as Vec3;
 setCoords("regionMin",lo);setCoords("regionMax",hi);setCoords("regionOrigin",lo);regionFeather.step=String(s);regionFeather.value="0";regionBox();
}
let world=new TerrainWorld(),view:Viewport;
let singlePlacement=false;
let dynamic=false,selecting=false,selectedInstance:string|null=null,movePointer:number|null=null,moveStart:readonly [number,number]|null=null;
const dynamicMode=byId<HTMLSelectElement>("dynamicMode");
let layerStack:DynamicLayer[]|null=null,selectedLayer=-1;
const layerName=byId<HTMLInputElement>("layerName");
let grabStart:{point:Vec3;x:number;y:number}|null=null;
let mode:BrushMode="raise",pointer:number|null=null,pan:{id:number;x:number;y:number;orbit:boolean}|null=null,hover:Vec3|null=null;
type Modifiers=Pick<MouseEvent,"ctrlKey"|"altKey"|"shiftKey"|"metaKey">;
const noModifiers:Modifiers={ctrlKey:false,altKey:false,shiftKey:false,metaKey:false};
let hoverMods:Modifiers=noModifiers,strokeMode:BrushMode|null=null;
function effectiveBrush(m:Modifiers):BrushMode{
 if(selecting||singlePlacement||dynamic||mode==="paint"||mode==="scatter"||m.metaKey)return mode;
 if(m.ctrlKey&&m.altKey)return "unmask";
 if(m.altKey)return "mask";
 if(m.ctrlKey)return "lower";
 if(m.shiftKey)return "smooth";
 return mode;
}
const movementKeys=new Set(["KeyW","KeyA","KeyS","KeyD","KeyQ","KeyE"]);
const held=new Set<string>();
let navFrame:number|null=null,navShift=false,navLast=0;
function clearNavigation(){held.clear();navShift=false;if(navFrame!==null)cancelAnimationFrame(navFrame);navFrame=null;}
function navigationBlocked(){return world.active||pan!==null||movePointer!==null||loading;}
function startNavigation(){
 if(navFrame!==null||navigationBlocked())return;
 view.stopMotion();hover=null;render();navLast=performance.now();
 const tick=(now:number)=>{
  if(!held.size||navigationBlocked()||document.activeElement!==canvas){clearNavigation();return;}
  const dt=Math.min(.05,Math.max(0,(now-navLast)/1000));navLast=now;
  const axis=(a:string,b:string)=>Number(held.has(a))-Number(held.has(b));
  view.moveGround(axis("KeyW","KeyS"),axis("KeyD","KeyA"),axis("KeyE","KeyQ"),dt,navShift);
  navFrame=requestAnimationFrame(tick);
 };
 navFrame=requestAnimationFrame(tick);
}
let wheelInput:HTMLInputElement|null=null,wheelCarry=0;
function brushWheel(input:HTMLInputElement,delta:number){
 if(input!==wheelInput||Math.sign(delta)!==Math.sign(wheelCarry)){wheelInput=input;wheelCarry=0;}
 wheelCarry+=delta;
 if(Math.abs(wheelCarry)<40)return;
 if(wheelCarry<0)input.stepUp();else input.stepDown();
 wheelCarry=0;brushLabels();render();
}
const worldX=byId<HTMLInputElement>("worldX"),worldY=byId<HTMLInputElement>("worldY"),worldZ=byId<HTMLInputElement>("worldZ"),worldSpacing=byId<HTMLInputElement>("worldSpacing"),viewMode=byId<HTMLSelectElement>("viewMode"),boundsToggle=byId<HTMLInputElement>("showBounds");
const dirty=()=>!!(world.diagnostics.edited||world.diagnostics.painted||world.diagnostics.placed||world.diagnostics.masked);
const radius=()=>Number(radiusInput.value);
const settings=()=>({strength:Number(strength.value)/100,falloff:Number(falloff.value)/100,pattern:{kind:"value-noise/1" as const,seed:Number(patternSeed.value),scale_m:Number(patternScale.value),amount:Number(patternAmount.value)/100},context:{elevation_m:elevationMode.value==="all"?undefined:{...(elevationMode.value==="above"?{min:Number(elevation.value)}:{max:Number(elevation.value)}),feather:Number(elevationFeather.value)},inclination_deg:Number(maxInclination.value)===180?undefined:{max:Number(maxInclination.value),feather:0}}});
function draftPreset(name:string,tool:"builder"|"dynamic"){
 const paint=tool==="builder"&&mode!=="paint"?undefined:paintSettings(),scatter=scatterSettings();return parseBrushPreset({schema:scatter&&(scatter.assets||scatter.scale_range||scatter.random_yaw)?"atlas-worlds-brush/6":paint?.proportions?"atlas-worlds-brush/5":paint?.selection||scatter?.asset?"atlas-worlds-brush/4":"atlas-worlds-brush/3",tool,name,mode,radius_m:radius(),settings:settings(),...(paint?{paint,palette:paint.selection?"atlas/1":"diagnostic/1"}:{}),...(scatter?{scatter}:{})},world.spacing);
}
function currentPreset():SavedBrush{
 if(dynamic&&layerStack!==null)return parseDynamicRecipe({schema:"atlas-worlds-dynamic-brush/1",name:brushName.value.trim(),layers:layerStack},world.spacing);
 return draftPreset(brushName.value.trim(),dynamic?"dynamic":"builder");
}
function applySavedBrush(p:SavedBrush){
 if(p.schema==="atlas-worlds-dynamic-brush/1"){
  // Resolve and validate the first draft before replacing the current stack.
  applyPreset(p.layers[0].preset);layerStack=structuredClone([...p.layers]);selectedLayer=0;dynamic=true;couple.checked=false;brushName.value=p.name;layerName.value=p.layers[0].preset.name;drawLayers();render();
 }else{applyPreset(p);layerStack=null;selectedLayer=-1;drawLayers();render();}
 if(recipeBindings(p).some(b=>typeof b!=="string"&&b.kind==="atlas-surface")){viewMode.value="textured";view.setMode("textured");}
}
function selectLayer(index:number){
 if(!layerStack||!layerStack[index])return;
 const name=brushName.value;
 applyPreset(layerStack[index].preset);dynamic=true;couple.checked=false;selectedLayer=index;brushName.value=name;layerName.value=layerStack[index].preset.name;drawLayers();render();
}
function drawLayers(){
 const list=byId("layerList");list.replaceChildren();
 byId("layerSummary").textContent=layerStack===null?"Legacy quick composition · add a layer to start a stack":layerStack.filter(l=>l.enabled).length+" active / "+layerStack.length+" layers · terrain → paint → placement";
 for(const [index,l] of (layerStack??[]).entries()){
  const row=document.createElement("div");row.className="layer-row";row.classList.toggle("selected",selectedLayer===index);
  const enabled=document.createElement("input");enabled.type="checkbox";enabled.checked=l.enabled;enabled.setAttribute("aria-label","Enable "+l.preset.name);enabled.onchange=()=>{if(world.active||loading)return;layerStack![index]={...l,enabled:enabled.checked};drawLayers();render();};
  const edit=document.createElement("button");edit.className="layer-name";edit.textContent=l.preset.name;edit.title=l.preset.mode+" · "+l.preset.radius_m+" m";edit.onclick=()=>{if(world.active||loading)return;try{selectLayer(index);}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
  row.append(enabled,edit);
  for(const [label,offset] of [["↑",-1],["↓",1]] as const){const b=document.createElement("button");b.textContent=label;b.title="Reorder within operation phase";const other=layerStack?.[index+offset];b.disabled=!other||phase(other.preset)!==phase(l.preset);b.dataset.unavailable=String(b.disabled);b.onclick=()=>{if(world.active||loading||!layerStack)return;const j=index+offset;if(!layerStack[j]||phase(layerStack[j].preset)!==phase(l.preset))return;[layerStack[index],layerStack[j]]=[layerStack[j],layerStack[index]];if(selectedLayer===index)selectedLayer=j;else if(selectedLayer===j)selectedLayer=index;drawLayers();render();};row.append(b);}
  const remove=document.createElement("button");remove.textContent="×";remove.title="Remove layer";remove.onclick=()=>{if(world.active||loading||!layerStack)return;layerStack.splice(index,1);if(selectedLayer===index)selectedLayer=-1;else if(selectedLayer>index)selectedLayer--;drawLayers();render();};row.append(remove);list.append(row);
 }
}
function storeLayer(replace:boolean){
 if(!dynamic||world.active||loading)return;
 try{
  const preset=draftPreset(layerName.value.trim()||mode,"builder"),stack=layerStack??[];
  if(!replace&&stack.length>=MAX_LAYERS)throw Error("Dynamic Brush supports up to eight layers");
  if(replace&&(selectedLayer<0||!stack[selectedLayer]))throw Error("Select an operation layer");
  const layer:DynamicLayer={enabled:replace?stack[selectedLayer].enabled:true,preset};
  if(replace)stack[selectedLayer]=layer;else stack.push(layer);
  stack.sort((a,b)=>phase(a.preset)-phase(b.preset));layerStack=stack;selectedLayer=stack.indexOf(layer);couple.checked=false;layerName.value=preset.name;drawLayers();status.textContent=replace?"Layer settings updated":"Layer added · paint to apply the stack";render();
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}
}
function applyPreset(p:BrushPreset){
 const c=p.settings.context,e=c?.elevation_m,i=c?.inclination_deg;
 if(e?.min!==undefined&&e.max!==undefined||i&&(i.min!==undefined||i.max===undefined||i.feather!==0))throw Error("Context is not representable by this editor");
 if(i?.max===180)throw Error("Explicit 180 degree filter is not representable");
 const rows:Array<[HTMLInputElement|HTMLSelectElement,string|number]>=[
  [radiusInput,p.radius_m],[strength,p.settings.strength*100],[falloff,p.settings.falloff*100],
  [patternAmount,p.settings.pattern.amount*100],[patternScale,p.settings.pattern.scale_m],[patternSeed,p.settings.pattern.seed],
  [elevationMode,e?.min!==undefined?"above":e?.max!==undefined?"below":"all"],[elevation,e?.min??e?.max??0],[elevationFeather,e?.feather??0],[maxInclination,i?.max??180],
  [paintMode,p.paint?.mode??"mix"],[balance,(p.paint?.balance??.5)*100],[transition,(p.paint?.transition??.3)*100],[scatterOp,p.scatter?.operation??"place"],[density,(p.scatter?.density??.65)*100],[spacing,p.scatter?.spacing_m??2]];
 for(const [el,v] of rows){const probe=el.cloneNode(true) as HTMLInputElement|HTMLSelectElement;probe.value=String(v);if(typeof v==="number"?Math.abs(Number(probe.value)-v)>1e-8:probe.value!==v)throw Error("Unsupported editor value: "+el.id);}
 for(const [el,v] of rows)el.value=String(v);
 materialSelection=p.paint?.selection?[...p.paint.selection]:["diagnostic:a","diagnostic:b"];mixProportions=p.paint?.proportions?[...p.paint.proportions]:undefined;spriteSelection=p.scatter?.asset;scatterCollection=p.scatter?.assets?.map(e=>({...e}))??[];byId<HTMLInputElement>("varyScale").checked=!!p.scatter?.scale_range;byId<HTMLInputElement>("minScale").value=String(p.scatter?.scale_range?.[0]??.8);byId<HTMLInputElement>("maxScale").value=String(p.scatter?.scale_range?.[1]??1.2);byId<HTMLInputElement>("varyYaw").checked=!!p.scatter?.random_yaw;assetLabels();
 selecting=false;singlePlacement=false;mode=p.mode;dynamic=p.tool==="dynamic"||p.tool===undefined&&!!p.paint&&mode!=="paint";dynamicMode.value=[...dynamicMode.options].some(o=>o.value===mode)?mode:"add";couple.checked=!!p.paint&&mode!=="paint";brushName.value=p.name;brushLabels();render();
}
function downloadJson(value:unknown,filename:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function previewSwatch(binding:MaterialBinding){
 const node=document.createElement("canvas");node.width=48;node.height=48;const ctx=node.getContext("2d")!,img=provider.lookup(binding);
 if(img)ctx.drawImage(img.canvas,0,0,48,48);else{ctx.fillStyle=binding==="diagnostic:b"?"#607da9":"#b08a52";ctx.fillRect(0,0,48,48);}node.className="material-swatch";return node;
}
const normalize=(values:number[])=>{const sum=values.reduce((a,b)=>a+b,0);return sum>0?values.map(v=>v/sum):values.map(()=>1/values.length);};
function addContributor(binding:MaterialBinding){
 if(materialSelection.some(b=>bindingKey(b)===bindingKey(binding))&&mixProportions)return;
 if(!mixProportions&&materialSelection.every(b=>typeof b==="string")){materialSelection=[binding];mixProportions=[1];}
 else{
  const previous=mixProportions??[1-Number(balance.value)/100,Number(balance.value)/100];
  const existing=materialSelection.findIndex(b=>bindingKey(b)===bindingKey(binding));
  if(existing>=0){mixProportions=previous;return;}
  if(materialSelection.length>=MAX_MATERIALS)throw Error("Brush contributor limit reached");
  materialSelection.push(binding);mixProportions=[...previous.map(v=>v*.75),.25];
 }
}
function assetLabels(){
 byId("materialAName").textContent=provider.name(materialSelection[0]??"diagnostic:a");byId("materialBName").textContent=provider.name(materialSelection[1]??"diagnostic:b");byId("spriteName").textContent=provider.name(spriteSelection??"diagnostic-marker/1");
 byId("pairControls").hidden=!!mixProportions;byId("mixRows").hidden=!mixProportions;
 const rows=byId("mixRows");rows.replaceChildren();
 if(mixProportions)materialSelection.forEach((binding,i)=>{
  const row=document.createElement("div");row.className="mix-row";const name=document.createElement("span");name.textContent=provider.name(binding);const value=document.createElement("output");value.textContent=(mixProportions![i]*100).toFixed(1)+"%";
  const range=document.createElement("input");range.type="range";range.min="0";range.max="100";range.step=".1";range.value=String(mixProportions![i]*100);range.setAttribute("aria-label","Proportion "+name.textContent);
  range.oninput=()=>{if(loading||world.active||!mixProportions)return;const next=Number(range.value)/100;if(mixProportions.length===1){range.value="100";return;}const rest=mixProportions.map((v,j)=>j===i?0:v),sum=rest.reduce((a,b)=>a+b,0);mixProportions=rest.map((v,j)=>j===i?next:(1-next)*(sum?v/sum:1/(rest.length-1)));for(const [j,r] of Array.from(rows.querySelectorAll<HTMLInputElement>("input")).entries())if(j!==i)r.value=String(mixProportions[j]*100);for(const [j,o] of Array.from(rows.querySelectorAll("output")).entries())o.textContent=(mixProportions[j]*100).toFixed(1)+"%";render();};
  const remove=document.createElement("button");remove.textContent="×";remove.title="Remove contributor";remove.disabled=materialSelection.length===1;remove.onclick=()=>{if(loading||world.active||!mixProportions||materialSelection.length===1)return;materialSelection.splice(i,1);mixProportions.splice(i,1);mixProportions=normalize(mixProportions);assetLabels();render();};
  row.append(previewSwatch(binding),name,value,remove,range);rows.append(row);
 });
 drawScatterCollection();previewKey="";
}
let previewKey="";
function drawScatterCollection(){
 const rows=byId("scatterCollection");rows.replaceChildren();
 for(const [i,e] of scatterCollection.entries()){
  const row=document.createElement("div");row.className="scatter-row";const label=document.createElement("span");label.textContent=provider.name(e.asset);const weight=document.createElement("input");weight.type="number";weight.min="1";weight.max="100";weight.value=String(e.weight);weight.setAttribute("aria-label","Relative weight "+label.textContent);
  weight.onchange=()=>{if(!loading&&!world.active&&Number(weight.value)>0&&Number(weight.value)<=100){e.weight=Number(weight.value);render();}else weight.value=String(e.weight);};
  const remove=document.createElement("button");remove.textContent="×";remove.title="Remove asset";remove.onclick=()=>{if(!loading&&!world.active){scatterCollection.splice(i,1);assetLabels();render();}};row.append(label,weight,remove);rows.append(row);
 }
}
function scatterPreview(){
 const el=byId<HTMLCanvasElement>("scatterPreview"),ctx=el.getContext("2d")!,p=scatterSettings();ctx.fillStyle="#20342f";ctx.fillRect(0,0,180,100);if(!p||p.operation!=="place")return;
 const r=radius(),step=Math.max(world.spacing,p.spacing_m),scale=45/r,seed=Number(patternSeed.value);
 ctx.strokeStyle="#9ccebb";ctx.beginPath();ctx.arc(90,50,45,0,2*Math.PI);ctx.stroke();
 for(let x=-Math.floor(r/step);x<=Math.floor(r/step);x++)for(let y=-Math.floor(r/step);y<=Math.floor(r/step);y++){
  const d=Math.hypot(x*step,y*step);if(d>r)continue;const hash=(k:number)=>{const n=Math.sin(x*127.1+y*311.7+seed*19.3+k)*43758.5453;return n-Math.floor(n);};if(hash(0)>p.density*Number(strength.value)/100)continue;
  const b=scatterChoice(p,hash(1)),img=provider.lookup(b),px=90+x*step*scale,py=50+y*step*scale;
  if(img){const size=12;ctx.drawImage(img.canvas,px-size/2,py-size/2,size,size);}else{ctx.fillStyle="#dec487";ctx.beginPath();ctx.arc(px,py,2.5,0,Math.PI*2);ctx.fill();}
 }
}
function paintPreview(){
 const p=paintConfig(),s=settings(),signature=JSON.stringify([p,s.pattern]);if(signature===previewKey)return;previewKey=signature;
 const el=byId<HTMLCanvasElement>("paintPreview"),ctx=el.getContext("2d")!,palette=materialSelection.map(binding=>{const sw=previewSwatch(binding),g=sw.getContext("2d")!,pixels=g.getImageData(0,0,48,48).data;let rgb=[0,0,0];for(let i=0;i<pixels.length;i+=4)for(let c=0;c<3;c++)rgb[c]+=pixels[i+c];return rgb.map(v=>v/(48*48));});
 const slots=materialSelection.map((_,i)=>i),size=2;for(let y=0;y<el.height;y+=size)for(let x=0;x<el.width;x+=size){const w=paintTarget(p,s,[x/el.width*12,y/el.height*6,0],slots),rgb=[0,1,2].map(c=>Math.round(w.reduce((sum,v,i)=>sum+v*(palette[i]?.[c]??0)/TOTAL,0)));ctx.fillStyle=p.mode==="erase"?"#374a43":"rgb("+rgb.join(",")+")";ctx.fillRect(x,y,size,size);}
}

function updateInspector(){
 const kind=selecting?"Select & Move":singlePlacement?"Single Placement":dynamic?"Dynamic Brush":mode==="paint"?"Paint Brush":mode==="scatter"?"Placement Brush":"Terrain Brush";byId("toolHeading").textContent=kind;
 const terrain=kind==="Terrain Brush",painting=kind==="Paint Brush"||dynamic&&(mode==="paint"||layerStack===null&&couple.checked),placing=mode==="scatter"&&!selecting;
 byId("terrainTools").hidden=!terrain;byId("sharedSettings").hidden=selecting||singlePlacement;byId("dynamicPanel").hidden=!dynamic;byId("paintPanel").hidden=!painting;byId("placementPanel").hidden=!placing;byId("selectionPanel").hidden=!selecting;byId("brushLibrary").hidden=selecting||singlePlacement;byId("coupleRow").hidden=!dynamic||mode==="paint"||layerStack!==null;byId("layerSummary").title="Saved layers apply; the inspector is a draft until added or updated.";
 byId("terrainTool").setAttribute("aria-pressed",String(terrain));byId("toolRail").dataset.active=kind;
 if(painting){byId<HTMLDetailsElement>("paintPanel").open=true;paintPreview();}
 if(placing){byId<HTMLDetailsElement>("placementPanel").open=true;scatterPreview();}
 byId("terrainProfile").hidden=!terrain;const r=radius(),power=Number(strength.value)/100,soft=Number(falloff.value)/100,sign=["lower","carve","deflate","trim"].includes(mode)?1:-1;
 const width=100*r/(Number(radiusInput.max)||8);let d="M0 55";for(let x=0;x<=240;x+=2){const n=Math.abs(x-120)/width,y=55+(n<1?sign*32*power*(1-n*n)*(1-soft*n):0);d+=" L"+x+" "+y.toFixed(2);}d+=" L240 100 L0 100 Z";byId("profilePath").setAttribute("d",d);byId("profileSize").textContent=(r*2).toFixed(1)+" m diameter";
}
function brushLabels(){byId("radiusValue").textContent=radius()+" m";byId("strengthValue").textContent=strength.value+"%";byId("falloffValue").textContent=falloff.value+"%";byId("patternAmountValue").textContent=patternAmount.value+"%";byId("patternScaleValue").textContent=patternScale.value+" m";byId("patternSeedValue").textContent=patternSeed.value;byId("elevationValue").textContent=elevation.value+" m";byId("elevationFeatherValue").textContent=elevationFeather.value+" m";byId("maxInclinationValue").textContent=maxInclination.value==="180"?"Any":maxInclination.value+"°";byId("paintBalanceValue").textContent=balance.value+"%";byId("paintTransitionValue").textContent=transition.value+"%";byId("scatterDensityValue").textContent=density.value+"%";byId("scatterSpacingValue").textContent=spacing.value+" m";}
const meshDetail=byId<HTMLSelectElement>("meshDetail");
function remesh(origins:Iterable<Vec3>){const stride=Number(meshDetail.value) as 1|2|4;for(const o of origins)view.replace(o,meshChunk(world,o,stride));view.atlasMaterials(world.materialBindings(),b=>provider.lookup(b));view.placements(world.placements(),b=>provider.lookup(b));}
function sync(){
 const d=world.diagnostics;
 stats.dataset.triangles=String(view.triangles);stats.dataset.axes="xyz-z-up";
 stats.textContent=`${view.triangles.toLocaleString()} triangles · ${view.meshCount} active mesh blocks · ${d.edited.toLocaleString()} edited samples · ${d.painted.toLocaleString()} painted samples · ${d.placed} placements · ${d.masked} masked samples`;
 for(const [k,v] of Object.entries(d))stats.dataset[k]=String(v);
 const locked=world.active||loading||movePointer!==null;
 for(const el of byId("layerList").querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button"))el.disabled=locked||el.dataset.unavailable==="true";button("addLayer").disabled=locked||(layerStack?.length??0)>=MAX_LAYERS;button("updateLayer").disabled=locked||selectedLayer<0||!layerStack?.[selectedLayer];layerName.disabled=locked;
 for(const el of byId("scatterCollection").querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button"))el.disabled=locked;for(const id of ["varyScale","minScale","maxScale","varyYaw"])byId<HTMLInputElement>(id).disabled=locked;button("clearRelated").disabled=locked;button("terrainTool").disabled=locked;button("chooseMaterials").disabled=locked;button("chooseSprites").disabled=locked;button("resetMix").disabled=locked;for(const el of byId("mixRows").querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button"))el.disabled=locked||(el.tagName==="BUTTON"&&materialSelection.length===1);
 for(const el of [worldX,worldY,worldZ,worldSpacing,button("newWorld"),viewMode,meshDetail,boundsToggle,button("left"),button("right"),button("tiltUp"),button("tiltDown"),button("topView"),button("home")])el.disabled=locked;
 button("undo").disabled=locked||!d.undo;button("redo").disabled=locked||!d.redo;
 button("selectTool").disabled=locked;button("selectTool").setAttribute("aria-pressed",String(selecting));button("reset").disabled=locked;button("save").disabled=locked;button("open").disabled=locked;radiusInput.disabled=locked;strength.disabled=locked;falloff.disabled=locked;patternAmount.disabled=locked;patternScale.disabled=locked;patternSeed.disabled=locked;elevationMode.disabled=locked;elevation.disabled=locked||elevationMode.value==="all";elevationFeather.disabled=elevation.disabled;maxInclination.disabled=locked;paintMode.disabled=locked;balance.disabled=locked;transition.disabled=locked;couple.disabled=locked||!dynamic||["grab","mask","unmask","paint"].includes(mode);dynamicMode.disabled=locked||!dynamic;button("dynamicBrush").disabled=locked;button("dynamicBrush").setAttribute("aria-pressed",String(dynamic));button("clearMask").disabled=locked||!d.masked;for(const el of [button("catalogToggle"),button("clearMaterialA"),button("clearMaterialB"),button("clearSprite")])el.disabled=locked;for(const el of byId("catalogResults").querySelectorAll<HTMLButtonElement>("button"))el.disabled=locked;scatterOp.disabled=locked;density.disabled=locked;spacing.disabled=locked;brushName.disabled=locked;button("saveBrush").disabled=locked;button("openBrush").disabled=locked;
 for(const e of byId("regionTools").querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>("input,button,select"))e.disabled=locked;
 button("insertRegion").disabled=locked||!region;button("clearRegion").disabled=locked||!region;
 for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]")){b.disabled=locked;b.setAttribute("aria-pressed",String(!selecting&&!dynamic&&b.dataset.mode===mode));}
}
function render(){const selected=selecting?world.placements(false).find(p=>p.id===selectedInstance):undefined;view.selectInstance(selected);byId("selectedObject").textContent=selected?provider.name(selected.definition):"No object selected";for(const id of ["objectYaw","objectScale","applyObjectTransform","duplicateObject","deleteObject"])byId<HTMLInputElement>(id).disabled=!selected||loading||world.active||movePointer!==null;if(selected&&byId("objectYaw")!==document.activeElement&&byId("objectScale")!==document.activeElement){byId<HTMLInputElement>("objectYaw").value=String(selected.yaw_deg??0);byId<HTMLInputElement>("objectScale").value=String(selected.scale??1);}updateInspector();view.brush(hover,selecting?world.spacing*.5:dynamic&&layerStack?.some(l=>l.enabled)?Math.max(...layerStack.filter(l=>l.enabled).map(l=>l.preset.radius_m)):radius(),strokeMode??effectiveBrush(hoverMods),selecting||singlePlacement||dynamic&&layerStack!==null?0:settings().falloff);view.draw();sync();}
function dab(p:Vec3|null){if(!p){world.breakStroke();return;}remesh(world.dab(p));status.textContent="Preview · release to keep your stroke";}
function finish(commit:boolean){
 if(!world.active)return;
 remesh(world.finish(commit));pointer=null;strokeMode=null;grabStart=null;hover=null;
 status.textContent=commit?"Stroke applied":"Stroke canceled";render();
}
function replay(back:boolean){if(world.active||loading)return;remesh(world.replay(back));hover=null;status.textContent=back?"Undid stroke":"Redid stroke";render();}
function navigate(fn:()=>void){if(navigationBlocked())return;clearNavigation();fn();hover=null;render();}
function replaceWorld(next:TerrainWorld){
 clearNavigation();world=next;selectedInstance=null;movePointer=null;hover=null;pan=null;pointer=null;strokeMode=null;grabStart=null;view.setDomain(world.domain);resetRegionControls();
 [worldX.value,worldY.value,worldZ.value]=world.domain.dimensions_m.map(String);worldSpacing.value=String(world.spacing);
 byId("dimensions").textContent=world.domain.dimensions_m.map(v=>v.toFixed(2).replace(/\.?0+$/,"")).join(" × ")+" m (X/Y/Z)";
 elevation.min=String(Math.min(-16,world.domain.min[2]*world.spacing));elevation.max=String(Math.max(48,world.domain.max[2]*world.spacing));
 radiusInput.min=String(world.spacing);radiusInput.max=String(world.spacing*8);radiusInput.step=String(world.spacing);radiusInput.value=String(world.spacing*3);
 patternScale.min=String(2*world.spacing);patternScale.value=String(Math.max(Number(patternScale.value),2*world.spacing));
 byId("spacing").textContent=world.spacing+" m";brushLabels();remesh(world.domain.chunks);view.reset();render();
}
const INVENTORY_KEY="atlas-worlds.creator-inventory/1";
let inventory=new Inventory(),inventoryWarning="";
try{const raw=localStorage.getItem(INVENTORY_KEY);if(raw)inventory=Inventory.restore(JSON.parse(raw));}catch(e){inventoryWarning="Saved inventory could not be opened; export a new copy before replacing it.";}
let drag:{kind:"catalog";candidate:CatalogCandidate}|{kind:"entry";id:string}|{kind:"slot";slot:number}|null=null;
function persistInventory(){try{localStorage.setItem(INVENTORY_KEY,JSON.stringify(inventory.snapshot()));inventoryWarning="";}catch{inventoryWarning="Inventory is in memory only (browser storage unavailable).";}drawInventory();}
function startDrag(e:DragEvent,value:NonNullable<typeof drag>){if(world.active||loading){e.preventDefault();return;}drag=value;e.dataTransfer?.setData("text/plain","Atlas Worlds content");if(e.dataTransfer)e.dataTransfer.effectAllowed="copyMove";}
function dropTarget(el:HTMLElement,fn:(value:NonNullable<typeof drag>,e:DragEvent)=>void){el.ondragover=e=>{if(drag&&!loading&&!world.active){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect="copy";}};el.ondrop=e=>{e.preventDefault();e.stopPropagation();const value=drag;drag=null;if(value&&!loading&&!world.active)fn(value,e);};}
function drawInventory(){
 const list=byId("inventoryList"),bar=byId("hotbarSlots");list.replaceChildren();bar.replaceChildren();
 byId("inventoryNotice").textContent=inventoryWarning||inventory.entries().length+" saved entries";
 byId("bankLabel").textContent="Hotbar "+(inventory.bank+1)+" / 10";
 for(const entry of inventory.entries()){
  const row=document.createElement("div");row.className="inventory-entry";row.draggable=true;row.ondragstart=e=>startDrag(e,{kind:"entry",id:entry.id});row.ondragend=()=>drag=null;
  const b=document.createElement("button");b.textContent=entry.name;b.title=entry.item.kind;b.onclick=()=>void activateEntry(entry);row.append(b);
  const pin=document.createElement("button");pin.textContent="Pin";pin.title="Assign to first free slot";pin.onclick=()=>{if(world.active||loading)return;const slot=inventory.slots().indexOf(null);if(slot<0){status.textContent="Hotbar full · drag onto a slot to replace";return;}inventory.assign(slot,entry.id);persistInventory();};row.append(pin);
  const del=document.createElement("button");del.textContent="×";del.title="Remove inventory entry and its shortcuts";del.onclick=()=>{if(world.active||loading)return;if(confirm("Remove this saved item and its hotbar shortcuts?")){inventory.remove(entry.id);persistInventory();}};row.append(del);list.append(row);
 }
 inventory.slots().forEach((id,slot)=>{
  const e=id?inventory.get(id):undefined,b=document.createElement("button");b.className="hotbar-slot";b.title=e?.name??"Drop a catalog asset or saved brush";b.draggable=!!id;
  const key=document.createElement("small");key.textContent=String((slot+1)%10);const name=document.createElement("span");name.textContent=e?.name??"—";b.append(key,name);
  b.onclick=()=>{if(e)void activateEntry(e);};b.oncontextmenu=ev=>{ev.preventDefault();if(!world.active&&!loading){inventory.assign(slot,null);persistInventory();}};
  b.ondragstart=ev=>startDrag(ev,{kind:"slot",slot});b.ondragend=()=>drag=null;
  dropTarget(b,(value)=>{if(value.kind==="slot"){inventory.swap(value.slot,slot);persistInventory();}else void saveDragged(value,slot);});bar.append(b);
 });
}
async function resolveCandidate(item:CatalogCandidate):Promise<Item>{return item.role==="material"?{kind:"surface",binding:await provider.material(item.id)}:{kind:"sprite",binding:await provider.sprite(item.id)};}
async function saveDragged(value:NonNullable<typeof drag>,slot?:number){
 if(loading||world.active)return;loading=true;sync();try{let id:string|null=null;
 if(value.kind==="catalog")id=inventory.add(value.candidate.name,await resolveCandidate(value.candidate));else if(value.kind==="entry")id=value.id;else id=inventory.slots()[value.slot];
 if(id&&slot!==undefined)inventory.assign(slot,id);persistInventory();status.textContent="Saved to creator inventory";
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}finally{loading=false;render();}
}
async function activateEntry(entry:Entry){
 if(loading||world.active)return;loading=true;sync();try{const item=entry.item;
 if(item.kind==="brush"){const p=parseSavedBrush(item.preset,world.spacing);await provider.ensure(recipeBindings(p));applySavedBrush(p);}
 else{await provider.ensure([item.binding]);selecting=false;dynamic=false;singlePlacement=item.kind==="sprite";if(item.kind==="surface"){mode="paint";materialSelection=[item.binding,"diagnostic:b"];mixProportions=undefined;balance.value="0";paintMode.value="mix";byId<HTMLDetailsElement>("paintPanel").open=true;viewMode.value="textured";view.setMode("textured");}else{mode="scatter";spriteSelection=item.binding;scatterCollection=[];byId<HTMLDetailsElement>("placementPanel").open=true;}assetLabels();brushLabels();}
 status.textContent="Activated · "+entry.name;
 }catch(e){status.textContent="Could not activate: "+(e instanceof Error?e.message:String(e));}finally{loading=false;render();}
}
async function dropWorld(value:NonNullable<typeof drag>,point:Vec3){
 if(loading||world.active)return;loading=true;sync();try{
 let item:Item|undefined;if(value.kind==="catalog")item=await resolveCandidate(value.candidate);else{const id=value.kind==="slot"?inventory.slots()[value.slot]:value.id;item=id?inventory.get(id)?.item:undefined;}
 if(!item||item.kind!=="sprite")throw Error("Only spatial sprites can be placed directly; activate materials and brushes from inventory.");
 await provider.ensure([item.binding]);world.placeAt(point,item.binding);remesh([]);status.textContent="Asset placed";
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}finally{loading=false;render();}
}
let catalogGeneration=0,relatedSource:CatalogCandidate|null=null;
async function updateCatalog(){
 const generation=++catalogGeneration,box=byId("catalogResults"),message=byId("catalogStatus");
 message.textContent="Loading Atlas catalog…";
 try{const source=relatedSource,query=byId<HTMLInputElement>("catalogSearch").value,filter=byId<HTMLSelectElement>("catalogFilter").value as "all"|"material"|"sprite";const items=source?await provider.related(source.id,query,filter):await provider.candidates(query,filter);if(generation!==catalogGeneration)return;
  byId("relatedPanel").hidden=!source;byId("relatedSource").textContent=source?.name??"";
  box.replaceChildren();message.textContent=source?items.length+" related suggestions · metadata matches, not compatibility":items.length+" candidate assets · showing "+Math.min(60,items.length);
  for(const item of items.slice(0,60)){const row=document.createElement("div");row.className="catalog-item";row.draggable=true;row.ondragstart=e=>startDrag(e,{kind:"catalog",candidate:item});row.ondragend=()=>drag=null;const name=document.createElement("strong");name.textContent=item.name;const meta=document.createElement("small");meta.textContent=item.role==="material"?"Surface material candidate":"Static sprite candidate";const thumb=item.source.thumbnail;if(typeof thumb==="string"){try{const url=new URL(thumb,"https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/");if(url.origin==="https://superior-mi-labs.github.io"&&url.pathname.startsWith("/Superior-MI-Icon-Atlas/")){const image=document.createElement("img");image.src=url.href;image.alt="";image.loading="lazy";row.append(image);}}catch{/* unsupported preview */}}row.append(name,meta);if(item.related){const evidence=document.createElement("small");evidence.className="related-evidence";evidence.textContent="Shared: "+item.related.shared.slice(0,8).join(", ");row.append(evidence);}
   for(const [label,slot] of item.role==="material"?[["Use as A",0],["Use as B",1],["Add to mix",3]] as const:[["Use for scatter",2],["Add to collection",4]] as const){const b=document.createElement("button");b.textContent=label;b.onclick=()=>void selectCatalog(item,slot);row.append(b);}const save=document.createElement("button");save.textContent="Add to inventory";save.onclick=()=>void saveDragged({kind:"catalog",candidate:item});row.append(save);const related=document.createElement("button");related.textContent="Find related";related.onclick=()=>{if(world.active||loading)return;relatedSource=item;byId<HTMLInputElement>("catalogSearch").value="";byId<HTMLSelectElement>("catalogFilter").value="all";void updateCatalog();};row.append(related);box.append(row);
  }sync();
 }catch(e){if(generation===catalogGeneration){box.replaceChildren();message.textContent="Atlas unavailable: "+(e instanceof Error?e.message:String(e));}}
}
async function selectCatalog(item:CatalogCandidate,slot:number){
 if(world.active||loading)return;loading=true;sync();const message=byId("catalogStatus");
 try{if(slot===2||slot===4){const binding=await provider.sprite(item.id);if(slot===2){spriteSelection=binding;scatterCollection=[];}else if(!scatterCollection.some(e=>bindingKey(e.asset)===bindingKey(binding))){if(!scatterCollection.length&&spriteSelection&&bindingKey(spriteSelection)!==bindingKey(binding))scatterCollection.push({asset:spriteSelection,weight:1});if(scatterCollection.length>=16)throw Error("Scatter collection limit reached");scatterCollection.push({asset:binding,weight:1});}if(!dynamic){selecting=false;singlePlacement=false;mode="scatter";}}else{const b=await provider.material(item.id);if(slot===3)addContributor(b);else{if(mixProportions){materialSelection=[materialSelection[0]??"diagnostic:a",materialSelection[1]??"diagnostic:b"];mixProportions=undefined;}materialSelection[slot]=b;}if(!dynamic){selecting=false;singlePlacement=false;mode="paint";}}
  assetLabels();message.textContent="Verified exact Atlas archive · "+item.name;
  if(slot!==2&&slot!==4){viewMode.value="textured";view.setMode("textured");}
  status.textContent="Atlas asset selected · configure and paint";
 }catch(e){message.textContent="Asset rejected: "+(e instanceof Error?e.message:String(e));}
 finally{loading=false;render();}
}
function bind(){
 drawInventory();drawLayers();
 button("inventoryToggle").onclick=()=>{const panel=byId("inventoryPanel");panel.hidden=!panel.hidden;};
 button("closeInventory").onclick=()=>byId("inventoryPanel").hidden=true;
 button("saveInventoryBrush").onclick=()=>{if(world.active||loading)return;try{const p=currentPreset();inventory.add(p.name,{kind:"brush",preset:p,spacing:world.spacing});persistInventory();status.textContent="Brush saved to inventory";}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 button("bankPrev").onclick=()=>{if(!loading&&!world.active){inventory.setBank((inventory.bank+9)%10);persistInventory();}};
 button("bankNext").onclick=()=>{if(!loading&&!world.active){inventory.setBank((inventory.bank+1)%10);persistInventory();}};
 button("exportInventory").onclick=()=>downloadJson(inventory.snapshot(),"atlas-worlds-inventory.json");
 dropTarget(byId("inventoryPanel"),value=>void saveDragged(value));
 dropTarget(canvas,(value,e)=>{const point=view.pick(e.clientX,e.clientY);if(point)void dropWorld(value,point);else status.textContent="Drop on a terrain surface";});

 for(const e of byId("regionTools").querySelectorAll<HTMLInputElement|HTMLSelectElement>("input[type=number],input[type=checkbox],select"))e.oninput=()=>{regionBox();render();};
 button("saveRegion").onclick=()=>{if(world.active||loading)return;try{const r=world.captureRegion(coords("regionMin"),coords("regionMax"));downloadJson(r,"atlas-worlds-region.json");status.textContent="Region saved";}catch(e){regionStatus.textContent=e instanceof Error?e.message:String(e);}};
 button("openRegion").onclick=()=>{if(!world.active&&!loading)regionFile.click();};
 regionFile.onchange=async()=>{const file=regionFile.files?.[0];regionFile.value="";if(!file||world.active||loading)return;loading=true;sync();try{if(file.size>32_000_000)throw Error("Region file exceeds 32 MB");const next=parseRegion(JSON.parse(await file.text()));await provider.ensure([...next.bindings,...next.placements.map(p=>p.definition)]);region=next;regionBox();status.textContent="Region opened · set destination and insert";}catch(e){regionStatus.textContent="Could not open region: "+(e instanceof Error?e.message:String(e));}finally{loading=false;render();}};
 button("clearRegion").onclick=()=>{if(world.active||loading)return;region=null;regionBox();render();};
 button("insertRegion").onclick=()=>{if(world.active||loading||!region)return;try{const feather=Number(regionFeather.value);if(!confirm(feather>0?"Blend terrain and paint inward from the destination boundary? Only core instances are replaced.":"Replace terrain, paint and instances inside the destination region?"))return;remesh(world.insertRegion(region,coords("regionOrigin"),Number(regionTurn.value),feather));if(world.materialBindings(false).length>2){viewMode.value="textured";view.setMode("textured");}status.textContent="Region inserted · undo to restore";render();}catch(e){regionStatus.textContent="Could not insert: "+(e instanceof Error?e.message:String(e));}};

 button("catalogToggle").onclick=()=>{if(world.active||loading)return;const panel=byId("catalog");panel.hidden=!panel.hidden;document.querySelector("main")!.classList.toggle("catalog-open",!panel.hidden);if(!panel.hidden)void updateCatalog();};
 byId<HTMLInputElement>("catalogSearch").oninput=()=>void updateCatalog();
 byId<HTMLSelectElement>("catalogFilter").onchange=()=>void updateCatalog();
 button("clearRelated").onclick=()=>{if(world.active||loading)return;relatedSource=null;void updateCatalog();};
 button("clearMaterialA").onclick=()=>{materialSelection[0]="diagnostic:a";assetLabels();render();};
 button("clearMaterialB").onclick=()=>{materialSelection[1]="diagnostic:b";assetLabels();render();};
 button("clearSprite").onclick=()=>{spriteSelection=undefined;scatterCollection=[];assetLabels();render();};
 button("resetMix").onclick=()=>{if(world.active||loading)return;materialSelection=["diagnostic:a","diagnostic:b"];mixProportions=undefined;assetLabels();render();};
 const openCatalog=(kind:string)=>{byId<HTMLSelectElement>("catalogFilter").value=kind;const panel=byId("catalog");if(panel.hidden)button("catalogToggle").click();else void updateCatalog();};
 button("chooseMaterials").onclick=()=>openCatalog("material");button("chooseSprites").onclick=()=>openCatalog("sprite");
 for(const id of ["varyScale","minScale","maxScale","varyYaw"])byId<HTMLInputElement>(id).oninput=()=>render();
 button("terrainTool").onclick=()=>{if(world.active||loading)return;document.querySelector<HTMLButtonElement>('[data-mode="raise"]')!.click();};
 button("saveBrush").onclick=()=>{if(world.active||loading)return;try{downloadJson(currentPreset(),"atlas-worlds-brush.json");status.textContent="Brush saved";}catch(e){status.textContent="Could not save brush: "+(e instanceof Error?e.message:String(e));}};
 button("openBrush").onclick=()=>{if(!world.active&&!loading)brushFile.click();};
 brushFile.onchange=async()=>{
  const file=brushFile.files?.[0];brushFile.value="";if(!file||world.active||loading)return;
  loading=true;sync();try{if(file.size>262144)throw Error("Brush file exceeds 256 KiB");const preset=parseSavedBrush(JSON.parse(await file.text()),world.spacing);await provider.ensure(recipeBindings(preset));applySavedBrush(preset);status.textContent="Brush opened · paint to apply";}
  catch(e){status.textContent="Could not open brush: "+(e instanceof Error?e.message:String(e));}finally{loading=false;render();}
 };
 button("save").onclick=()=>{
  if(world.active||loading)return;
  downloadJson(world.snapshot(),"atlas-worlds-terrain.json");status.textContent="Terrain saved";
 };
 button("open").onclick=()=>{if(!world.active&&!loading)fileInput.click();};
 fileInput.onchange=async()=>{
  const file=fileInput.files?.[0];fileInput.value="";if(!file||world.active||loading)return;
  loading=true;sync();
  try{
   if(file.size>32_000_000)throw Error("Terrain file exceeds 32 MB");
   const next=TerrainWorld.restore(JSON.parse(await file.text()));
   await provider.ensure([...next.materialBindings(false),...next.placements(false).map(p=>p.definition)]);
   if(dirty()&&!confirm("Replace this landscape? Save your current work first if needed.")){status.textContent="Open canceled";return;}
   replaceWorld(next);if(next.materialBindings(false).length>2){viewMode.value="textured";view.setMode("textured");}status.textContent="Terrain opened";
  }catch(e){status.textContent="Could not open terrain: "+(e instanceof Error?e.message:String(e));}
  finally{loading=false;render();}
 };
 button("undo").onclick=()=>replay(true);button("redo").onclick=()=>replay(false);
 button("reset").onclick=()=>{
  if(world.active||loading)return;if(dirty()&&!confirm("Reset the landscape and discard your current sculpting?"))return;
  replaceWorld(new TerrainWorld(world.spacing,world.domain.dimensions_m));status.textContent="Fresh landscape";
 };
 button("newWorld").onclick=()=>{if(world.active||loading)return;try{
  const next=new TerrainWorld(Number(worldSpacing.value),[Number(worldX.value),Number(worldY.value),Number(worldZ.value)]);
  if(dirty()&&!confirm("Create a new workspace? Save your current world first."))return;
  replaceWorld(next);status.textContent="New locked workspace";
 }catch(e){status.textContent="Could not create workspace: "+(e instanceof Error?e.message:String(e));}};
 button("left").onclick=()=>navigate(()=>view.rotate(-Math.PI/12));button("right").onclick=()=>navigate(()=>view.rotate(Math.PI/12));button("home").onclick=()=>navigate(()=>view.reset());
 button("tiltUp").onclick=()=>navigate(()=>view.tilt(Math.PI/12));button("tiltDown").onclick=()=>navigate(()=>view.tilt(-Math.PI/12));button("topView").onclick=()=>navigate(()=>view.top());
 meshDetail.onchange=()=>{if(world.active||loading)return;remesh(world.domain.chunks);status.textContent="Render detail changed · editing resolution preserved";render();};
 viewMode.onchange=()=>navigate(()=>view.setMode(viewMode.value as ViewMode));boundsToggle.onchange=()=>navigate(()=>view.showBounds(boundsToggle.checked));
 button("clearMask").onclick=()=>{if(world.active||loading)return;remesh(world.clearProtection());status.textContent="Protection cleared";render();};
 const editSelected=(operation:"transform"|"duplicate"|"delete")=>{if(!selectedInstance||loading||world.active||movePointer!==null)return;try{const id=world.editInstance(selectedInstance,operation,{yaw_deg:Number(byId<HTMLInputElement>("objectYaw").value),scale:Number(byId<HTMLInputElement>("objectScale").value)});selectedInstance=operation==="delete"?null:id;remesh([]);status.textContent=operation==="transform"?"Object transformed":operation==="duplicate"?"Object duplicated":"Object removed";}catch(e){status.textContent=e instanceof Error?e.message:String(e);}render();};
 button("applyObjectTransform").onclick=()=>editSelected("transform");button("duplicateObject").onclick=()=>editSelected("duplicate");button("deleteObject").onclick=()=>editSelected("delete");
 button("selectTool").onclick=()=>{if(world.active||loading)return;selecting=true;singlePlacement=false;selectedInstance=null;dynamic=false;status.textContent="Select an object, then drag to move";render();};
 button("dynamicBrush").onclick=()=>{if(world.active||loading)return;selecting=false;singlePlacement=false;dynamic=true;if(layerStack===null){layerStack=[];selectedLayer=-1;mode="paint";dynamicMode.value="paint";couple.checked=false;layerName.value="Ground cover";storeLayer(false);}else if(layerStack.length&&selectedLayer>=0){try{selectLayer(selectedLayer);}catch(e){status.textContent=e instanceof Error?e.message:String(e);}}else{mode=dynamicMode.value as BrushMode;drawLayers();render();}status.textContent="Dynamic Brush · configure draft, add or update layers, then paint";render();};
 button("addLayer").onclick=()=>storeLayer(false);button("updateLayer").onclick=()=>storeLayer(true);
 dynamicMode.onchange=()=>{if(!dynamic||world.active||loading)return;mode=dynamicMode.value as BrushMode;layerName.value=mode==="paint"?"Surface paint":mode==="scatter"?"Asset placement":mode;render();};
 for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]"))b.onclick=()=>{if(world.active||loading)return;selecting=false;singlePlacement=false;dynamic=false;mode=b.dataset.mode as BrushMode;if(mode==="paint")byId<HTMLDetailsElement>("paintPanel").open=true;if(mode==="scatter")byId<HTMLDetailsElement>("placementPanel").open=true;status.textContent={raise:"Gently raise terrain",lower:"Gently lower terrain",add:"Build up terrain",carve:"Carve away terrain",smooth:"Smooth bumps and sharp edges",flatten:"Flatten to the height where the stroke starts",paint:"Paint and blend materials",scatter:"Place or remove assets",grab:"Drag terrain from a fixed anchor",mask:"Paint protected terrain",unmask:"Remove protection",inflate:"Expand local terrain surfaces",deflate:"Contract local terrain surfaces",trim:"Trim above the starting height",pinch:"Narrow terrain features",roughen:"Add terrain variation"}[mode]+" · paint directly on the landscape";render();};
 for(const input of [radiusInput,strength,falloff,patternAmount,patternScale,patternSeed,elevationMode,elevation,elevationFeather,maxInclination,paintMode,balance,transition,couple,scatterOp,density,spacing])input.oninput=()=>{brushLabels();render();};
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(pointer!==null||pan||movePointer!==null||loading)return;
  if(e.button!==0&&e.button!==1&&e.button!==2)return;
  canvas.focus({preventScroll:true});clearNavigation();view.stopMotion();hoverMods=e;
  if(e.button===1||e.button===2){e.preventDefault();hover=null;pan={id:e.pointerId,x:e.clientX,y:e.clientY,orbit:e.button===2&&!e.shiftKey};canvas.setPointerCapture(e.pointerId);render();return;}
  if(e.altKey||e.ctrlKey||e.shiftKey)e.preventDefault();
  if(selecting){selectedInstance=view.pickInstance(e.clientX,e.clientY);if(selectedInstance){movePointer=e.pointerId;moveStart=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);status.textContent="Selected · drag to a nearby terrain surface";}else status.textContent="Select a placed object";render();return;}
  hover=view.pick(e.clientX,e.clientY);if(!hover)return;
  if(singlePlacement&&spriteSelection){try{world.placeAt(hover,spriteSelection);remesh([]);status.textContent="Asset placed";}catch(e){status.textContent=e instanceof Error?e.message:String(e);}render();return;}
  const operation=effectiveBrush(e);
  try{if(dynamic&&layerStack!==null)world.beginLayers(parseDynamicRecipe({schema:"atlas-worlds-dynamic-brush/1",name:brushName.value.trim(),layers:layerStack},world.spacing));else world.begin(operation,radius(),settings(),paintSettings(),scatterSettings());}catch(e){status.textContent="Brush rejected: "+(e instanceof Error?e.message:String(e));render();return;}
  strokeMode=operation;pointer=e.pointerId;canvas.setPointerCapture(e.pointerId);if(operation==="grab")grabStart={point:hover,x:e.clientX,y:e.clientY};dab(hover);render();
 };
 canvas.onpointermove=e=>{
  if(loading||navFrame!==null)return;hoverMods=e;
  if(pan){if(pan.id===e.pointerId){if(pan.orbit)view.orbit(e.clientX-pan.x,e.clientY-pan.y);else view.pan(e.clientX-pan.x,e.clientY-pan.y);pan.x=e.clientX;pan.y=e.clientY;view.draw();}return;}
  if(pointer!==null&&pointer!==e.pointerId)return;
  hover=grabStart?view.dragPoint(grabStart.point,e.clientX-grabStart.x,e.clientY-grabStart.y):view.pick(e.clientX,e.clientY);if(world.active)dab(hover);render();
 };
 canvas.onpointerup=e=>{if(movePointer===e.pointerId){movePointer=null;const moved=!!moveStart&&Math.hypot(e.clientX-moveStart[0],e.clientY-moveStart[1])>=4;moveStart=null;if(!moved){render();return;}const p=view.pick(e.clientX,e.clientY),item=world.placements(false).find(p=>p.id===selectedInstance);if(p&&item){try{selectedInstance=world.placeAt(p,item.definition,item.id)??item.id;remesh([]);status.textContent="Object moved";}catch(e){status.textContent=e instanceof Error?e.message:String(e);}}render();return;}if(pointer===e.pointerId)finish(true);if(pan?.id===e.pointerId)pan=null;};
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(movePointer===e.pointerId){movePointer=null;moveStart=null;}if(pointer===e.pointerId)finish(false);if(pan?.id===e.pointerId)pan=null;};
 canvas.onpointerleave=()=>{if(!world.active&&!pan){hover=null;render();}};
 canvas.addEventListener("wheel",e=>{
  e.preventDefault();
  if(navigationBlocked())return;
  const raw=e.deltaY||e.deltaX,delta=raw*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
  if(!delta)return;
  const count=Number(e.ctrlKey)+Number(e.shiftKey)+Number(e.altKey)+Number(e.metaKey);
  if(count){
   if(count!==1||e.metaKey||selecting||singlePlacement||navFrame!==null)return;
   hoverMods=e;hover=view.pick(e.clientX,e.clientY);
   brushWheel(e.ctrlKey?radiusInput:e.shiftKey?falloff:strength,delta);
   return;
  }
  wheelCarry=0;wheelInput=null;navigate(()=>view.zoom(delta));
 },{passive:false});
 window.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&world.active){e.preventDefault();finish(false);return;}
  const target=e.target as HTMLElement|null;if(target?.closest?.("input,textarea,select,[contenteditable=true]"))return;
  if(!world.active&&!loading&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&/^Digit[0-9]$/.test(e.code)){e.preventDefault();if(e.repeat)return;const slot=(Number(e.code.at(-1))+9)%10;if(e.shiftKey){inventory.setBank(slot);persistInventory();}else{const id=inventory.slots()[slot],entry=id?inventory.get(id):undefined;if(entry)void activateEntry(entry);}return;}
  if(!world.active&&!loading&&e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&["ArrowUp","ArrowDown"].includes(e.code)){e.preventDefault();inventory.setBank((inventory.bank+(e.code==="ArrowUp"?9:1))%10);persistInventory();return;}
  if(e.code==="KeyB"&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();button("catalogToggle").click();return;}
  if(e.target!==canvas)return;
  const oldMode=effectiveBrush(hoverMods);hoverMods=e;
  if(!world.active&&hover&&oldMode!==effectiveBrush(hoverMods))render();
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="z"){e.preventDefault();clearNavigation();replay(!e.shiftKey);return;}
  if(e.ctrlKey||e.altKey||e.metaKey){clearNavigation();return;}
  navShift=e.shiftKey;
  if(movementKeys.has(e.code)){
   e.preventDefault();if(navigationBlocked()||e.repeat)return;held.add(e.code);startNavigation();return;
  }
  if(e.code==="KeyR"&&!e.repeat){e.preventDefault();navigate(()=>view.tilt(Math.PI/12));}
  else if(e.code==="KeyF"&&!e.repeat){e.preventDefault();navigate(()=>view.tilt(-Math.PI/12));}
 });
 window.addEventListener("keyup",e=>{
  held.delete(e.code);navShift=e.shiftKey;if(!held.size&&navFrame!==null)clearNavigation();
  if(document.activeElement===canvas){
   const oldMode=effectiveBrush(hoverMods);hoverMods=e;
   if(!world.active&&hover&&oldMode!==effectiveBrush(hoverMods))render();
  }
  if(["Control","Shift","Alt","Meta"].includes(e.key)){wheelCarry=0;wheelInput=null;}
 });
 canvas.addEventListener("blur",()=>{clearNavigation();hoverMods=noModifiers;wheelCarry=0;wheelInput=null;if(hover&&!world.active){hover=null;render();}});
 window.addEventListener("blur",()=>{clearNavigation();hoverMods=noModifiers;wheelCarry=0;wheelInput=null;if(world.active)finish(false);});
 new ResizeObserver(()=>view.resize()).observe(canvas);
}
try{
 view=new Viewport(canvas);resetRegionControls();assetLabels();view.setMode("shaded");remesh(world.domain.chunks);bind();view.resize();render();status.textContent="Ready · choose a brush and paint the landscape";
}catch(e){status.textContent="Unable to start terrain renderer: "+(e instanceof Error?e.message:String(e));throw e;}
