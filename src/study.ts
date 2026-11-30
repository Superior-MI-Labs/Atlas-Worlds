import {Viewport} from "./rendering/viewport.ts";
import {AtlasProvider} from "./atlas/provider.ts";
import {parseScenePlan,examples,buildTerrain,buildStructures,planPlacements,sceneBindings,sceneStructures,roomLayout,studyDomain,type ScenePlan} from "./composition/scene-plan.ts";
import {projectGameplay,findRoute,nearestCell,type GridKind,type GameplayProjection,type Cell} from "./composition/gameplay-projection.ts";
import type {Vec3} from "./terrain/field.ts";
import {buildSurfaceField,type SurfaceField} from "./composition/surface-field.ts";
import type {CameraProjection} from "./rendering/projection.ts";
import {groundInstances,buildContactField} from "./composition/ground-contact.ts";
import {SceneSession,type EditBatch} from "./composition/scene-edits.ts";
import {referenceWoodland} from "./composition/reference-woodland.ts";
import "./style.css";import "./study.css";
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=el<HTMLCanvasElement>("studyView"),view=new Viewport(canvas),provider=new AtlasProvider(),plan=el<HTMLTextAreaElement>("plan"),status=el("studyStatus"),backend=el<HTMLSelectElement>("backend"),resolution=el<HTMLSelectElement>("resolution");
let active:ScenePlan,results:Record<"heightfield"|"volume",ReturnType<typeof buildTerrain>>,wire=false,busy=false;
let session:SceneSession|undefined,committed:Prepared|undefined;
type Prepared={scene:ScenePlan;results:typeof results;detail:SurfaceField;contact:SurfaceField};
const commands=el<HTMLTextAreaElement>("editCommands"),editStatus=el("editStatus");
const cameraMode=el<HTMLSelectElement>("cameraMode"),detailMode=el<HTMLSelectElement>("surfaceDetail");let detail:SurfaceField|null=null,contact:SurfaceField|null=null;
const shadows=el<HTMLInputElement>("contactShadows");
function applyContact(){view.contactShadows(shadows.checked?contact:null);}

function applyDetail(){view.surfaceDetail(detailMode.value==="raster"?detail:null,!!active.materials);el("surfaceStats").textContent=detailMode.value==="raster"&&detail?detail.width+" × "+detail.height+" material samples · "+Math.round(detail.data.byteLength/1024)+" KiB · 0.125 m spacing":"Material weights interpolated from terrain vertices";}
function artNotice(){const mode=cameraMode.value,images=sceneBindings(active).flatMap(b=>typeof b!=="string"&&b.kind==="atlas-sprite"?[provider.lookup(b)]:[]),pitch=mode==="dimetric"?30:35.264;const mismatches=images.filter(i=>i?.elevation_deg!==undefined&&Math.abs(i.elevation_deg-pitch)>2).length,unknown=images.filter(i=>i?.elevation_deg===undefined).length;el("projectionNotice").textContent=mode==="editor"?"Free orbit · right-drag to rotate":(mode==="dimetric"?"2:1 dimetric · 30°":"True isometric · 35.264°")+" · quarter-turn yaw · right-drag to pan"+(mismatches?" · "+mismatches+" sprite profiles have a different authored elevation":"")+(unknown?" · "+unknown+" sprite profiles lack authored elevation":"");}

const grid=el<HTMLSelectElement>("gameGrid"),cellSize=el<HTMLSelectElement>("cellSize");let projection:GameplayProjection|null=null,start:Cell|undefined,end:Cell|undefined;
function overlay(){if(!projection){view.guideLines([]);view.draw();return;}const segments:(readonly [Vec3,Vec3])[]=projection.cells.flatMap(c=>c.corners.map((a,i)=>[a,c.corners[(i+1)%c.corners.length]] as const));const byId=new Map(projection.cells.map(c=>[c.id,c])),links=projection.links.map(l=>[byId.get(l.from)!.position,byId.get(l.to)!.position] as const),route=start&&end?findRoute(projection,start.id,end.id):[];const routeSegments=route.slice(1).map((c,i)=>[route[i].position,c.position] as const);for(const cell of [start,end])if(cell)for(let i=0;i<cell.corners.length;i++)routeSegments.push([cell.corners[i],cell.corners[(i+1)%cell.corners.length]]);view.guideLines([{segments,color:0x9de8d0,opacity:.35},{segments:links,color:0xffc37b,opacity:.85},{segments:routeSegments,color:0xffff9a,opacity:1}]);view.draw();el("routeStatus").textContent=start&&end?(route.length?"Route: "+(route.length-1)+" moves":"No connected route"):start?"Start: "+start.surface+" · select destination":"Click a valid cell to start a route";}
function refreshGrid(){start=end=undefined;projection=grid.value==="none"?null:projectGameplay(active,grid.value as GridKind,Number(cellSize.value));canvas.dataset.gameCells=String(projection?.cells.length??0);el("gridStatus").textContent=projection?projection.cells.length+" cells · "+new Set(projection.cells.map(c=>c.surface)).size+" surfaces · "+projection.links.length+" explicit links · "+projection.unresolved_links+" unresolved":"Grid hidden";el("exportGrid").toggleAttribute("disabled",!projection||!!session?.pending||busy);overlay();}

const roofs=el<HTMLInputElement>("showRoofs");
function present(resetCamera=false){const data=results[backend.value as "heightfield"|"volume"];view.setDomain(studyDomain(active),resetCamera);for(const m of data.meshes)view.replace(m.origin,m.data,true);for(const m of buildStructures(active,roofs.checked))view.replace(m.origin,m.data);const rooms=roomLayout(active);canvas.dataset.roomParts=String(rooms.parts.length);canvas.dataset.visibleRoomParts=String(rooms.parts.filter(p=>roofs.checked||p.role!=="roof").length);el("assemblyStats").textContent=(active.rooms?.length??0)+" room instances · "+(active.room_templates?.length??0)+" templates · "+rooms.anchors.length+" door anchors · "+rooms.joins.length+" connected passages";view.atlasMaterials(active.materials??["diagnostic:a","diagnostic:b"],b=>provider.lookup(b));const instances=planPlacements(active),grounded=groundInstances(instances,data.meshes,active.spacing_m);view.placements(grounded.instances,b=>provider.lookup(b));canvas.dataset.groundedCount=String(instances.length-grounded.missing);el("contactStats").textContent=grounded.missing?grounded.missing+" instances lack a rendered surface; logical elevation retained":instances.length+" grounded instances · max visual correction "+grounded.maxCorrection.toFixed(3)+" m";applyContact();canvas.dataset.decorativeCount=String(instances.filter(p=>!p.blocking).length);el("referenceStats").textContent=instances.length+" instances · "+instances.filter(p=>!p.blocking).length+" decorative · "+instances.filter(p=>p.blocking).length+" provisional obstacles";view.setMode(wire?"wireframe":active.materials?"textured":"shaded");applyDetail();artNotice();view.resize();canvas.dataset.backend=backend.value;canvas.dataset.terrainTriangles=String(data.triangles);refreshGrid();}
async function prepare(raw:unknown):Promise<Prepared>{
 const scene=parseScenePlan(raw);await provider.ensure(sceneBindings(scene));const instances=planPlacements(scene);
 return {scene,results:{heightfield:buildTerrain(scene,"heightfield"),volume:buildTerrain(scene,"volume")},detail:buildSurfaceField(scene),contact:buildContactField(instances)};
}
function display(prepared:Prepared){
 const first=!active;active=prepared.scene;results=prepared.results;detail=prepared.detail;contact=prepared.contact;plan.value=JSON.stringify(active,null,2);resolution.value=String(active.spacing_m);
 const {heightfield,volume}=results,metrics=el("metrics");metrics.replaceChildren();for(const [label,a,b] of [["Triangles",heightfield.triangles,volume.triangles],["Attribute KiB",Math.round(heightfield.bytes/1024),Math.round(volume.bytes/1024)],["Height evaluations",heightfield.reads,volume.reads],["Extract ms",heightfield.elapsed_ms.toFixed(1),volume.elapsed_ms.toFixed(1)]]){const tr=document.createElement("tr");for(const value of [label,a,b]){const td=document.createElement("td");td.textContent=String(value);tr.append(td);}metrics.append(tr);}
 present(first);
}
let preview:Prepared|undefined;
function syncEdits(){
 const pending=!!session?.pending;canvas.dataset.editPreview=String(pending);canvas.dataset.sceneRevision=String(session?.revision??0);
 el("editRevision").textContent="Committed revision "+(session?.revision??0)+(pending?" · PREVIEW (not saved)":"");
 for(const id of ["example","resolution","applyPlan","referenceWoodland","applyArt","exportPlan","previewEdits","exampleEdit","manualHill","exportContext"])el(id).toggleAttribute("disabled",busy||pending||!session);
 plan.readOnly=busy||pending;commands.readOnly=busy||pending;
 el("commitEdits").toggleAttribute("disabled",busy||!pending);el("cancelEdits").toggleAttribute("disabled",busy||!pending);
 el("undoScene").toggleAttribute("disabled",busy||pending||!session?.canUndo);el("redoScene").toggleAttribute("disabled",busy||pending||!session?.canRedo);
 el("exportGrid").toggleAttribute("disabled",busy||pending||!projection);
}
function ready(){status.textContent="Ready · "+active.name+" · "+planPlacements(active).length+" instances · "+sceneStructures(active).length+" structural blocks";}
async function locked(work:()=>Promise<void>,message="Validating scene…"){
 if(busy)return;busy=true;syncEdits();status.textContent=message;
 try{await work();}catch(e){const reason=e instanceof Error?e.message:String(e);status.textContent="Rejected: "+reason;editStatus.textContent=reason;}
 finally{busy=false;syncEdits();}
}
async function apply(raw:unknown,resolve?:()=>Promise<ScenePlan>){
 if(session?.pending)return;
 await locked(async()=>{const next=await prepare(resolve?await resolve():raw);display(next);if(session)session.replace(next.scene);else session=new SceneSession(next.scene);committed=next;ready();editStatus.textContent="";},resolve?"Resolving exact Atlas artwork…":"Validating scene…");
}
async function propose(raw:unknown){
 if(!session||session.pending)return;
 await locked(async()=>{const revision=session!.revision,candidate=session!.propose(raw),next=await prepare(candidate);display(next);session!.stage(candidate,revision);preview=next;status.textContent="Preview · "+candidate.name+" · not committed";editStatus.textContent="Review the world, then apply or cancel this batch.";});
}
function batch(commands:EditBatch["commands"]):EditBatch{return {schema:"atlas-worlds-study-edits/1",base_revision:session!.revision,commands};}
el("previewEdits").onclick=()=>{try{if(commands.value.length>262144)throw Error("Edit batch exceeds 256 KiB");void propose(JSON.parse(commands.value));}catch(e){editStatus.textContent=String(e);}};
el("exampleEdit").onclick=()=>{if(session)commands.value=JSON.stringify(batch([{op:"set",field:"name",value:"Revised "+session.current.name.slice(0,70)},{op:"set",field:"spacing_m",value:.5}]),null,2);};
el("manualHill").onclick=()=>{if(session)void propose(batch([{op:"append",collection:"hills",value:{center:[0,0],radius_m:8,height_m:1}}]));};
el("commitEdits").onclick=()=>{if(busy||!session?.pending||!preview)return;session.commit();committed=preview;preview=undefined;ready();editStatus.textContent="Batch committed.";syncEdits();};
el("cancelEdits").onclick=()=>{if(busy||!session?.pending||!committed)return;session.cancel();preview=undefined;display(committed);ready();editStatus.textContent="Preview discarded.";syncEdits();};
async function travel(redo:boolean){if(!session||session.pending)return;const target=session.historyTarget(redo);if(!target)return;await locked(async()=>{const next=await prepare(target);display(next);session!.travel(redo);committed=next;ready();editStatus.textContent=redo?"Scene redone.":"Scene undone.";});}
el("undoScene").onclick=()=>void travel(false);el("redoScene").onclick=()=>void travel(true);
el("exportContext").onclick=()=>{if(!session||session.pending||busy)return;const url=URL.createObjectURL(new Blob([JSON.stringify(session.context(),null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="atlas-worlds-edit-context.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
el("referenceWoodland").onclick=()=>void apply(null,()=>referenceWoodland(provider));
el<HTMLSelectElement>("example").onchange=e=>void apply(examples[(e.target as HTMLSelectElement).value]);backend.onchange=()=>{if(results&&!busy)present();};resolution.onchange=()=>{if(session&&!session.pending&&!busy){const next=Number(resolution.value);void apply(session.propose(batch([{op:"set",field:"spacing_m",value:next}])));}};
el("applyPlan").onclick=()=>{try{void apply(JSON.parse(plan.value));}catch{status.textContent="Invalid JSON";}};
cameraMode.onchange=()=>{view.setProjection(cameraMode.value as CameraProjection);if(active)artNotice();};
roofs.onchange=()=>{if(active&&!busy)present();};
detailMode.onchange=()=>{if(active)applyDetail();};shadows.onchange=()=>{if(active)applyContact();};
el("studyLeft").onclick=()=>view.rotate(-Math.PI/2);el("studyRight").onclick=()=>view.rotate(Math.PI/2);
el("wire").onclick=()=>{wire=!wire;if(active){view.setMode(wire?"wireframe":active.materials?"textured":"shaded");}};el("homeStudy").onclick=()=>{view.reset();view.draw();};
grid.onchange=cellSize.onchange=()=>{if(active&&!busy)refreshGrid();};
el("clearRoute").onclick=()=>{start=end=undefined;overlay();};
el("exportGrid").onclick=()=>{if(!projection||busy||session?.pending)return;const u=URL.createObjectURL(new Blob([JSON.stringify(projection,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="atlas-worlds-study-grid.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
el("exportPlan").onclick=()=>{if(!active||busy||session?.pending)return;const u=URL.createObjectURL(new Blob([JSON.stringify(active,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="atlas-worlds-study.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
el("loadAtlas").onclick=async()=>{try{const candidates=await provider.candidates();for(const [id,role] of [["ground","material"],["road","material"],["sprite","sprite"]]){const select=el<HTMLSelectElement>(id);select.replaceChildren();if(id==="sprite")select.add(new Option("Diagnostic marker",""));for(const item of candidates.filter(x=>x.role===role))select.add(new Option(item.name,item.id));}el("studyAssets").hidden=false;}catch(e){status.textContent=String(e);}};
el("applyArt").onclick=async()=>{if(!active||busy||session?.pending)return;try{const ground=await provider.material(el<HTMLSelectElement>("ground").value),road=await provider.material(el<HTMLSelectElement>("road").value),id=el<HTMLSelectElement>("sprite").value,sprite=id?await provider.sprite(id):undefined;await apply({...active,materials:["diagnostic:a","diagnostic:b",ground,road],populations:active.populations.map(p=>{const {asset,...rest}=p;return sprite?{...rest,asset:sprite}:rest;})});}catch(e){status.textContent="Artwork rejected: "+String(e);}};
let drag:{x:number;y:number}|null=null;canvas.oncontextmenu=e=>e.preventDefault();canvas.onpointerdown=e=>{if(e.button===0&&projection){const p=view.pick(e.clientX,e.clientY),c=p?nearestCell(projection,p):undefined;if(c){if(!start||end){start=c;end=undefined;}else end=c;overlay();}else el("routeStatus").textContent="No walkable cell at this location";return;}if(e.button!==2)return;drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);};canvas.onpointermove=e=>{if(!drag)return;view.orbit(e.clientX-drag.x,e.clientY-drag.y);drag={x:e.clientX,y:e.clientY};view.draw();};canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};canvas.onwheel=e=>{e.preventDefault();view.zoom(e.deltaY);view.draw();};new ResizeObserver(()=>view.resize()).observe(canvas);void apply(examples.forest);
