import {physicalPosition} from "../engine/src/core.mjs";
import {vertices,hasVolume,uniformShape} from "../engine/src/geometry.mjs";
import {project,pickFace,billboard,viewportSize,unprojectPlane,wrapYaw} from "../engine/src/camera.mjs";
import {createRenderer} from "../engine/src/gpu.mjs";
import {validateMaterials} from "../engine/src/materials.mjs";
import {decorateTerrain} from "../engine/src/surface-render.mjs";
import {TerrainFaceCache} from "../engine/src/terrain.mjs";
import {fetchCatalog,searchCatalog} from "../engine/src/catalog.mjs";
import {createAtlasSprite,resolveAtlasBinding} from "../engine/src/assets.mjs";
import {anchorHeight,visualKey} from "../engine/src/entities.mjs";
import {GRID,DOMAIN,createScene,checkBinding,validateAssembly,captureAssembly,proposeTerrainSelection,restoreScene,proposeObject,proposeAssembly,applyProposal,newHistory} from "./commands.mjs";

const $=id=>document.getElementById(id),key=a=>a.join(","),known=new Set(DOMAIN.map(key));
let world=createScene(),history=newHistory(world),meshCache=new TerrainFaceCache(world);
const canvas=$("terrain"),overlay=$("overlay"),ctx=overlay.getContext("2d"),gpu=createRenderer(canvas);
const materialResponse=await fetch(new URL("../engine/examples/materials.json",import.meta.url));if(!materialResponse.ok)throw Error("Engine materials unavailable");const materials=validateMaterials(await materialResponse.json());
let selected=[[-3,0,0]],active=selected[0],proposal=null,faces=[],dirty=true,busy=false,loaded=null,catalog=[],pan=null;
const assemblies=new Map(),rasters=new Map();
const camera={yaw:0,alignment_deg:30,scale:20,width:900,height:600,panX:0,panY:40};
const view=p=>project(p,camera);
const error=e=>$("status").textContent=e.message??String(e);
function tab(id){for(const b of document.querySelectorAll("[data-tab]")){const on=b.dataset.tab===id;b.setAttribute("aria-pressed",String(on));$(b.dataset.tab).hidden=!on;}}
for(const b of document.querySelectorAll("[data-tab]"))b.onclick=()=>tab(b.dataset.tab);
function sync(){
 $("selectionInfo").textContent=selected.length+" selected · active "+active.join(", ")+" · "+(world.get(...active)?.material??"unknown");
 for(const [i,k] of ["q","r","z"].entries())$(k).value=active[i];
 $("undo").disabled=busy||!history.canUndo;$("redo").disabled=busy||!history.canRedo;
 $("apply").disabled=busy||!proposal;$("discard").disabled=busy||!proposal;
 $("capture").disabled=busy||!selected.length;$("placeAsset").disabled=busy||!loaded;
 $("previewAssembly").disabled=busy||!assemblies.has($("assembly").value);
 $("exportAssembly").disabled=!assemblies.has($("assembly").value);
 for(const b of document.querySelectorAll("[data-height]"))b.disabled=busy;
 $("browse").disabled=busy;$("importAssembly").disabled=busy;$("importWorld").disabled=busy;$("newWorld").disabled=busy;
 const a=assemblies.get($("assembly").value);$("assemblyInfo").textContent=a?a.cells.length+" solid cells · "+(a.objects?.length??0)+" pinned objects · "+a.id:"No assembly selected";
 $("footer").textContent="Atlas Worlds · "+world.entityCount+" objects · "+history.counts.undo+" undo";
}
function select(a,extend=false){
 if(!known.has(key(a)))throw Error("Outside active region");
 active=[...a];if(!extend)selected=[active];else if(!selected.some(v=>key(v)===key(a)))selected.push(active);sync();draw();
}
function inputAddress(){const a=["q","r","z"].map(k=>Number($(k).value));if(!a.every(Number.isSafeInteger)||!known.has(key(a)))throw Error("Invalid active address");return a;}
function act(fn){try{fn();}catch(e){error(e);}finally{sync();draw();}}
function propose(fn){proposal=null;review(fn());}
function review(plan){proposal=plan;$("status").textContent=plan.label+" · "+plan.edits.length+" cell records · "+(plan.entities?.length??0)+" objects · review before applying";sync();draw();}
function invalidate(){proposal=null;dirty=true;}
function addAssembly(a){if(assemblies.size>=64)throw Error("Session assembly limit reached");if(assemblies.has(a.id))throw Error("Assembly ID already in session");assemblies.set(a.id,a);$("assembly").add(new Option(a.name,a.id));$("assembly").value=a.id;sync();}
function download(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$("selectAddress").onclick=()=>act(()=>select(inputAddress()));
$("addAddress").onclick=()=>act(()=>select(inputAddress(),true));
$("clearSelection").onclick=()=>act(()=>{selected=[];});
for(const b of document.querySelectorAll("[data-height]"))b.onclick=()=>act(()=>propose(()=>proposeTerrainSelection(world,selected.length?selected:[active],Number(b.dataset.height),$("material").value)));
$("discard").onclick=()=>act(()=>{proposal=null;$("status").textContent="Proposal discarded";});
$("apply").onclick=()=>act(()=>{if(!proposal||busy)return;applyProposal(world,history,proposal);invalidate();$("status").textContent="Applied one reviewed command";});
for(const [id,undo] of [["undo",true],["redo",false]])$(id).onclick=()=>act(()=>{if(busy)return;const label=undo?history.undo():history.redo();invalidate();$("status").textContent=label?(undo?"Undid ":"Redid ")+label:"Nothing to replay";});
$("capture").onclick=()=>act(()=>{const a=captureAssembly(world,selected,selected[0],{id:crypto.randomUUID(),name:$("name").value.trim()||"Spatial assembly"});addAssembly(a);$("status").textContent="Captured "+a.name+" as native prefab";});
$("assembly").onchange=sync;
$("exportAssembly").onclick=()=>act(()=>{const a=assemblies.get($("assembly").value);if(a)download(a,"atlas-assembly.json");});
$("saveWorld").onclick=()=>download(world.snapshot(),"atlas-world.json");
function replaceWorld(next){
 world=next;history=newHistory(world);meshCache=new TerrainFaceCache(world);
 selected=[[-3,0,0]];active=selected[0];invalidate();pan=null;
}
$("newWorld").onclick=()=>act(()=>{if(busy)return;if(!confirm("Replace the current world? Export it first to keep your changes."))return;replaceWorld(createScene());$("status").textContent="New workbench scene · local assemblies retained";});
$("previewAssembly").onclick=()=>act(()=>propose(()=>proposeAssembly(world,assemblies.get($("assembly").value),active,Number($("rotation").value))));
async function qualify(binding){
 checkBinding(binding);const k=visualKey(binding);if(rasters.has(k))return rasters.get(k);
 if(rasters.size>=64)throw Error("Session visual binding limit reached");
 const raster=await createAtlasSprite(binding);
 if(raster.contract.kind!=="region")throw Error("Only static Atlas regions are supported in this workbench");
 await raster.update(0);rasters.set(k,raster);return raster;
}
async function runAsync(fn){
 if(busy)return;busy=true;sync();
 try{await fn();}catch(e){error(e);}finally{busy=false;sync();draw();}
}
$("importWorld").onchange=()=>runAsync(async()=>{
 try{
  const file=$("importWorld").files[0];if(!file)return;if(file.size>2e6)throw Error("World exceeds 2 MB");
  const next=restoreScene(JSON.parse(await file.text()));
  for(const e of next.entities())await qualify(e.visual);
  if(!confirm("Replace the current world with this verified save? Export the current world first if needed."))return;
  replaceWorld(next);$("status").textContent="World restored · "+world.entityCount+" verified objects";
 }finally{$("importWorld").value="";}
});
$("importAssembly").onchange=()=>runAsync(async()=>{
 try{const file=$("importAssembly").files[0];if(!file)return;if(file.size>2e6)throw Error("Assembly exceeds 2 MB");
  const a=validateAssembly(JSON.parse(await file.text()));if(assemblies.has(a.id))throw Error("Assembly ID already in session");
  for(const o of a.objects??[])await qualify(o.visual);
  addAssembly(a);$("status").textContent="Imported and qualified "+a.name;
 }finally{$("importAssembly").value="";}
});
function catalogCards(){
 const host=$("cards");host.replaceChildren();const matches=searchCatalog(catalog.filter(a=>a.kind==="region"),$("search").value).slice(0,24);
 $("catalogStatus").textContent=catalog.length?matches.length+" static region results shown (max 24)":"Catalog not loaded";
 for(const a of matches){
  const b=document.createElement("button");b.type="button";b.dataset.asset=a.id;b.setAttribute("aria-pressed",String(loaded?.asset===a.id));
  const name=document.createElement("span");name.textContent=a.name;
  const thumb=document.createElement("span");thumb.className="thumb";thumb.textContent="No preview";
  if(a.thumbnail){const img=document.createElement("img");img.src=a.thumbnail;img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.onerror=()=>img.replaceWith(thumb);b.append(img);}else b.append(thumb);
  b.append(name);b.onclick=()=>runAsync(async()=>{
    loaded=null;sync();$("assetInfo").textContent="Qualifying "+a.name;
    try{const {height_ft,...source}=a.binding;checkBinding(source);const {binding}=await resolveAtlasBinding(source);await qualify(binding);loaded=binding;$("assetInfo").textContent=a.name+" · "+binding.height_ft+" ft · verified archive";$("status").textContent="Atlas dependency qualified";}
    catch(e){$("assetInfo").textContent="Asset unavailable: "+e.message;throw e;}
    finally{catalogCards();}
  });host.append(b);
 }
}
$("browse").onclick=()=>runAsync(async()=>{catalog=await fetchCatalog();catalogCards();$("status").textContent="Atlas discovery catalog connected";});
$("search").oninput=catalogCards;
$("placeAsset").onclick=()=>act(()=>{if(!loaded||busy)return;propose(()=>proposeObject(world,active,loaded,crypto.randomUUID()));});
function resize(){const size=viewportSize($("viewport").clientWidth,$("viewport").clientHeight);if(!size)return;camera.width=canvas.width=overlay.width=size.width;camera.height=canvas.height=overlay.height=size.height;draw();}
function path(points,color,fill=null){if(!points.length)return;ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.stroke();}
function projectCell(a,points){const o=physicalPosition(...a,GRID);return points.map(p=>view([o.x+p[0],o.y+p[1],o.z+p[2]]));}
function outline(a,c,color,fill){const v=vertices(c?.shape??uniformShape(0),GRID);path(projectCell(a,v.upper.slice(0,6)),color,fill);}
function draw(){
 if(!canvas.width||!canvas.height)return;
 if(dirty){faces=decorateTerrain(world,DOMAIN,materials,{cache:meshCache});dirty=false;}
 const sprites=[],previews=[];
 const proposed=new Map((proposal?.edits??[]).map(e=>[key(e.address),e.value]));
 function sprite(e,target,preview=false){
   const c=preview?(proposed.get(key(e.address))??world.get(...e.address)):world.get(...e.address),s=rasters.get(visualKey(e.visual));if(!s)return;
   const h=anchorHeight(e,c,GRID);if(h===undefined)return;
   const o=physicalPosition(...e.address,GRID),p=[o.x+e.offset_ft[0],o.y+e.offset_ft[1],o.z+h];
   target.push({image:s.image,revision:s.revision,points:billboard(p,camera.yaw,s.width,s.height,s.pivot,camera.alignment_deg),...(preview?{previewOpacity:.48,previewColor:[.3,.9,.95]}:{})});
 }
 for(const e of world.entities())sprite(e,sprites);
 for(const e of proposal?.entities??[])if(e.value)sprite(e.value,previews,true);
 gpu.render(faces,view,{projectionKey:JSON.stringify(camera),sprites,previews,transitions:materials.transitions,pattern:true,softSprites:true});
 ctx.clearRect(0,0,overlay.width,overlay.height);
 for(const a of selected)outline(a,world.get(...a),"#f4cb80","rgba(244,203,128,.13)");
 if(!selected.length)outline(active,world.get(...active),"#f4cb80");
 for(const e of proposal?.edits??[])outline(e.address,e.value,"#6ce3d4","rgba(108,227,212,.18)");
}
function pos(e){const b=overlay.getBoundingClientRect();return [(e.clientX-b.left)*overlay.width/b.width,(e.clientY-b.top)*overlay.height/b.height];}
overlay.oncontextmenu=e=>e.preventDefault();
overlay.onpointerdown=e=>{const [x,y]=pos(e);if(e.button===1||e.button===2){e.preventDefault();pan={id:e.pointerId,x,y,px:camera.panX,py:camera.panY};overlay.setPointerCapture(e.pointerId);return;}if(e.button!==0)return;overlay.focus({preventScroll:true});act(()=>{
 const hit=pickFace(faces,x,y,view);if(hit){select(hit.address,e.shiftKey||e.ctrlKey);return;}
 // Empty plane pick at the explicitly selected level, not unknown space.
 const p=unprojectPlane(x,y,active[2]*GRID.vertical_ft,camera);let nearest=null,d=Infinity;for(const a of DOMAIN){if(a[2]!==active[2])continue;const o=physicalPosition(...a,GRID),dist=Math.hypot(o.x-p[0],o.y-p[1]);if(dist<d){nearest=a;d=dist;}}
 if(nearest&&d<=GRID.horizontal_ft/Math.sqrt(3))select(nearest,e.shiftKey||e.ctrlKey);
});};
overlay.onpointermove=e=>{if(pan?.id!==e.pointerId)return;const [x,y]=pos(e);camera.panX=pan.px+x-pan.x;camera.panY=pan.py+y-pan.y;draw();};
overlay.onpointerup=overlay.onpointercancel=overlay.onlostpointercapture=()=>{pan=null;};
overlay.addEventListener("wheel",e=>{e.preventDefault();camera.scale=Math.max(8,Math.min(40,camera.scale*Math.exp(-e.deltaY*.001)));draw();},{passive:false});
$("rotateLeft").onclick=()=>{camera.yaw=wrapYaw(camera.yaw-1);draw();};$("rotateRight").onclick=()=>{camera.yaw=wrapYaw(camera.yaw+1);draw();};
$("resetCamera").onclick=()=>{Object.assign(camera,{yaw:0,scale:20,panX:0,panY:40});draw();};
$("focus").onclick=()=>{const on=document.body.classList.toggle("focus");$("focus").textContent=on?"Exit focus":"Focus";};
overlay.onkeydown=e=>{if(e.key==="Escape")$("discard").click();if(e.key==="q"||e.key==="Q")$("rotateLeft").click();if(e.key==="e"||e.key==="E")$("rotateRight").click();};
new ResizeObserver(resize).observe($("viewport"));sync();resize();$("status").textContent="Ready · select a source cell or browse Atlas";
