import {Field,CHUNKS,affectedChunks,meshChunk} from "./field.mjs";
import {createRenderer} from "../engine/src/gpu.mjs";
import {project,pickFace,viewportSize,wrapYaw} from "../engine/src/camera.mjs";
const $=id=>document.getElementById(id),key=a=>a.join(",");
const canvas=$("terrain"),overlay=$("overlay"),ctx=overlay.getContext("2d"),gpu=createRenderer(canvas);
let field=new Field(),meshes=new Map(),faces=[],stroke=null,hover=null,pan=null,mode="add",undo=[],redo=[];
const camera={yaw:0,alignment_deg:45,scale:12,width:900,height:650,panX:0,panY:45};
const view=p=>project(p,camera);
function rebuild(origins,patch){for(const o of origins)meshes.set(key(o),meshChunk(field,o,patch));faces=[...meshes.values()].flat();}
function stats(){
 $("undo").disabled=!!stroke||!undo.length;$("redo").disabled=!!stroke||!redo.length;$("width").disabled=!!stroke;$("reset").disabled=!!stroke;
 $("stats").textContent=CHUNKS.length+" mesh chunks · "+faces.length.toLocaleString()+" triangles · "+field.count.toLocaleString()+" edited samples";
}
function draw(){
 gpu.render(faces,view,{projectionKey:JSON.stringify(camera),pattern:false,lighting:{direction:[-.4,-.6,1],ambient:.58}});
 ctx.clearRect(0,0,overlay.width,overlay.height);
 if(hover){const p=view(hover),radius=Number($("radius").value)*camera.scale;ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.fillStyle=mode==="add"?"#6ee6c41c":"#ff9a7f1c";ctx.fill();ctx.strokeStyle=mode==="add"?"#8de7c8":"#ffad96";ctx.lineWidth=2;ctx.stroke();}
}
function resize(){const s=viewportSize($("viewport").clientWidth,$("viewport").clientHeight);if(!s)return;camera.width=canvas.width=overlay.width=s.width;camera.height=canvas.height=overlay.height=s.height;draw();}
function coords(e){const b=overlay.getBoundingClientRect();return [(e.clientX-b.left)*overlay.width/b.width,(e.clientY-b.top)*overlay.height/b.height];}
function hit(x,y){
 const f=pickFace(faces,x,y,view);if(!f)return null;
 // Recover the physical position from the already selected front triangle.
 const [a,b,c]=f.points.map(view),u=[b.x-a.x,b.y-a.y],v=[c.x-a.x,c.y-a.y],d=[x-a.x,y-a.y],det=u[0]*v[1]-u[1]*v[0];
 if(Math.abs(det)<1e-10)return null;
 const s=(d[0]*v[1]-d[1]*v[0])/det,t=(u[0]*d[1]-u[1]*d[0])/det;
 return f.points[0].map((p,i)=>p+s*(f.points[1][i]-p)+t*(f.points[2][i]-p));
}
function dab(p){
 if(!p||!stroke)return;
 const last=stroke.last,dist=last?Math.hypot(...p.map((v,i)=>v-last[i])):0;
 if(last&&dist<stroke.radius*.35)return;
 // Break over empty space, rather than connecting distant surfaces.
 const steps=last&&dist<=stroke.radius*4?Math.max(1,Math.ceil(dist/(stroke.radius*.5))):1;
 const touched=[];
 for(let i=1;i<=steps;i++){const center=steps>1?last.map((v,k)=>v+(p[k]-v)*i/steps):p;touched.push(...field.brush(stroke.patch,center,stroke.radius,stroke.mode));}
 stroke.last=p;
 if(touched.length){rebuild(affectedChunks(touched),stroke.patch);$("status").textContent="Preview · "+stroke.patch.size+" samples · release to apply";draw();}
}
function finish(commit){
 if(!stroke)return;const s=stroke;stroke=null;
 if(commit&&s.patch.size){field.apply(s.patch);undo.push(s.patch);if(undo.length>40)undo.shift();redo=[];}
 rebuild(affectedChunks([...s.patch.values()].map(e=>e.p)));hover=null;stats();draw();$("status").textContent=commit?"Stroke applied":"Stroke canceled";
}
function replay(back){if(stroke)return;const from=back?undo:redo,to=back?redo:undo,p=from.at(-1);if(!p)return;field.apply(p,back);from.pop();to.push(p);rebuild(affectedChunks([...p.values()].map(e=>e.p)));hover=null;stats();draw();$("status").textContent=back?"Undid stroke":"Redid stroke";}
function reset(width){field=new Field(width);undo=[];redo=[];hover=null;meshes.clear();rebuild(CHUNKS);$("widthText").textContent=width+" units";stats();draw();$("status").textContent="Ready · paint the terrain or adjust the overlap";}
$("undo").onclick=()=>replay(true);$("redo").onclick=()=>replay(false);
$("reset").onclick=()=>{if(stroke)return;if(field.count&&!confirm("Discard the current sculpted edits?"))return;reset(field.width);};
$("width").onchange=()=>{const width=Number($("width").value);if(stroke||field.count&&!confirm("Changing the overlap resets sculpted edits. Continue?")){$("width").value=field.width;return;}reset(width);};
$("radius").oninput=()=>{$("radiusText").textContent=$("radius").value+" units";draw();};
for(const b of document.querySelectorAll("[data-mode]"))b.onclick=()=>{if(stroke)return;mode=b.dataset.mode;for(const t of document.querySelectorAll("[data-mode]"))t.setAttribute("aria-pressed",String(t===b));draw();};
overlay.oncontextmenu=e=>e.preventDefault();
overlay.onpointerdown=e=>{
 if(stroke||pan)return;const [x,y]=coords(e);overlay.focus({preventScroll:true});
 if(e.button===1||e.button===2){pan={id:e.pointerId,x,y,px:camera.panX,py:camera.panY};overlay.setPointerCapture(e.pointerId);return;}
 if(e.button!==0)return;hover=hit(x,y);if(!hover)return;
 stroke={id:e.pointerId,patch:new Map(),radius:Number($("radius").value),mode,last:null};overlay.setPointerCapture(e.pointerId);stats();dab(hover);draw();
};
overlay.onpointermove=e=>{
 const [x,y]=coords(e);if(pan?.id===e.pointerId){camera.panX=pan.px+x-pan.x;camera.panY=pan.py+y-pan.y;hover=null;draw();return;}
 if(pan||stroke&&stroke.id!==e.pointerId)return;hover=hit(x,y);if(stroke){if(hover)dab(hover);else stroke.last=null;}draw();
};
overlay.onpointerup=e=>{if(stroke?.id===e.pointerId)finish(true);if(pan?.id===e.pointerId)pan=null;};
overlay.onpointercancel=overlay.onlostpointercapture=e=>{if(stroke?.id===e.pointerId)finish(false);if(pan?.id===e.pointerId)pan=null;};
overlay.onpointerleave=()=>{if(!stroke){hover=null;draw();}};
overlay.addEventListener("wheel",e=>{e.preventDefault();if(stroke||pan)return;camera.scale=Math.max(4,Math.min(32,camera.scale*Math.exp(-e.deltaY*.001)));hover=null;draw();},{passive:false});
function rotate(d){if(stroke||pan)return;camera.yaw=wrapYaw(camera.yaw+d);hover=null;draw();}
$("left").onclick=()=>rotate(-1);$("right").onclick=()=>rotate(1);$("home").onclick=()=>{if(stroke||pan)return;Object.assign(camera,{yaw:0,scale:12,panX:0,panY:45});hover=null;draw();};
window.addEventListener("keydown",e=>{if(e.key==="Escape"&&stroke){finish(false);return;}if(e.target!==overlay||stroke)return;if(e.key==="q")rotate(-1);if(e.key==="e")rotate(1);if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();replay(!e.shiftKey);}});
reset(12);new ResizeObserver(resize).observe($("viewport"));resize();
