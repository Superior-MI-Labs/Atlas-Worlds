import {TerrainWorld} from "./composition/world.ts";
import {chunkOrigins,type Vec3,type BrushMode} from "./terrain/field.ts";
import {meshChunk} from "./terrain/mesh.ts";
import {Viewport} from "./rendering/viewport.ts";
import "./style.css";
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>byId<HTMLButtonElement>(id);
const radiusInput=byId<HTMLInputElement>("radius"),canvas=byId<HTMLCanvasElement>("view");
const status=byId("status"),stats=byId("stats");
let world=new TerrainWorld(),view:Viewport;
let mode:BrushMode="add",pointer:number|null=null,pan:{id:number;x:number;y:number}|null=null,hover:Vec3|null=null;
const radius=()=>Number(radiusInput.value);
function remesh(origins:Iterable<Vec3>){for(const o of origins)view.replace(o,meshChunk(world,o));}
function sync(){
 const d=world.diagnostics;
 stats.textContent=`${view.triangles.toLocaleString()} triangles · ${view.meshCount} active mesh blocks · ${d.edited.toLocaleString()} edited samples`;
 for(const [k,v] of Object.entries(d))stats.dataset[k]=String(v);
 button("undo").disabled=world.active||!d.undo;button("redo").disabled=world.active||!d.redo;
 button("reset").disabled=world.active;radiusInput.disabled=world.active;
 for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]")){b.disabled=world.active;b.setAttribute("aria-pressed",String(b.dataset.mode===mode));}
}
function render(){view.brush(hover,radius(),mode==="carve");view.draw();sync();}
function dab(p:Vec3|null){if(!p){world.breakStroke();return;}remesh(world.dab(p));status.textContent="Preview · release to keep your stroke";}
function finish(commit:boolean){
 if(!world.active)return;
 remesh(world.finish(commit));pointer=null;hover=null;
 status.textContent=commit?"Stroke applied":"Stroke canceled";render();
}
function replay(back:boolean){if(world.active)return;remesh(world.replay(back));hover=null;status.textContent=back?"Undid stroke":"Redid stroke";render();}
function navigate(fn:()=>void){if(world.active||pan)return;fn();hover=null;render();}
function bind(){
 button("undo").onclick=()=>replay(true);button("redo").onclick=()=>replay(false);
 button("reset").onclick=()=>{
  if(world.active)return;if(world.diagnostics.edited&&!confirm("Reset the landscape and discard your current sculpting?"))return;
  world=new TerrainWorld();remesh(chunkOrigins);hover=null;status.textContent="Fresh landscape";render();
 };
 button("left").onclick=()=>navigate(()=>view.rotate(-Math.PI/4));button("right").onclick=()=>navigate(()=>view.rotate(Math.PI/4));button("home").onclick=()=>navigate(()=>view.reset());
 for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]"))b.onclick=()=>{if(world.active)return;mode=b.dataset.mode as BrushMode;status.textContent=mode==="add"?"Build up terrain · paint directly on the landscape":"Carve terrain · paint directly on the landscape";render();};
 radiusInput.oninput=()=>{byId("radiusValue").textContent=radius()+" m";render();};
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(pointer!==null||pan)return;canvas.focus({preventScroll:true});
  if(e.button===1||e.button===2){e.preventDefault();pan={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;}
  if(e.button!==0)return;hover=view.pick(e.clientX,e.clientY);if(!hover)return;
  pointer=e.pointerId;canvas.setPointerCapture(e.pointerId);world.begin(mode,radius());dab(hover);render();
 };
 canvas.onpointermove=e=>{
  if(pan){if(pan.id===e.pointerId){view.pan(e.clientX-pan.x,e.clientY-pan.y);pan.x=e.clientX;pan.y=e.clientY;hover=null;render();}return;}
  if(pointer!==null&&pointer!==e.pointerId)return;
  hover=view.pick(e.clientX,e.clientY);if(world.active)dab(hover);render();
 };
 canvas.onpointerup=e=>{if(pointer===e.pointerId)finish(true);if(pan?.id===e.pointerId)pan=null;};
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(pointer===e.pointerId)finish(false);if(pan?.id===e.pointerId)pan=null;};
 canvas.onpointerleave=()=>{if(!world.active&&!pan){hover=null;render();}};
 canvas.addEventListener("wheel",e=>{e.preventDefault();navigate(()=>view.zoom(e.deltaY));},{passive:false});
 window.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&world.active){e.preventDefault();finish(false);return;}
  if(e.target!==canvas)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();replay(!e.shiftKey);}
  else if(e.key.toLowerCase()==="q")navigate(()=>view.rotate(-Math.PI/4));
  else if(e.key.toLowerCase()==="e")navigate(()=>view.rotate(Math.PI/4));
 });
 new ResizeObserver(()=>view.resize()).observe(canvas);
}
try{
 view=new Viewport(canvas);remesh(chunkOrigins);bind();view.resize();render();status.textContent="Ready · choose a brush and paint the landscape";
}catch(e){status.textContent="Unable to start terrain renderer: "+(e instanceof Error?e.message:String(e));throw e;}
