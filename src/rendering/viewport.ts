import * as THREE from "three";
import {viewIndex} from "./directional.ts";
import {key,DEFAULT_DOMAIN,type WorldDomain,type Vec3,type BrushMode} from "../terrain/field.ts";
import {MAX_PLACEMENTS,type Placement} from "../composition/placements.ts";
import {bindingKey,type MaterialBinding,type PlacementBinding} from "../composition/content-binding.ts";
import type {ResolvedImage} from "../atlas/provider.ts";
import {AtlasSurfaceMaterial,makeTexture} from "./atlas-surface.ts";
import type {MeshData} from "../terrain/mesh.ts";
import {smoothstep} from "../composition/spatial-pattern.ts";
export type ViewMode="shaded"|"flat"|"wireframe"|"solid"|"overlay"|"mask"|"weights"|"textured";
import {ISO,projectionPitch,snapGameYaw,type CameraProjection} from "./projection.ts";
import type {SurfaceField} from "../composition/surface-field.ts";
const DEG=Math.PI/180;
export class Viewport{
 readonly renderer:THREE.WebGLRenderer;
 readonly canvas:HTMLCanvasElement;
 #scene=new THREE.Scene();
 #guideLines:THREE.LineSegments[]=[];
 #camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,300);
 #target=new THREE.Vector3(0,0,0);
 #yaw=-Math.PI/4;
 #pitch=ISO;
 #targetYaw=this.#yaw;
 #targetPitch=this.#pitch;
 #animation:number|null=null;
  #domain=DEFAULT_DOMAIN;
 #height=44;
 #bounds=new THREE.Box3Helper(new THREE.Box3(),0x81d0c0);
 #showBounds=false;
 #regionBox=new THREE.Box3Helper(new THREE.Box3(),0xf3b65b);
 #viewMode:ViewMode="shaded";
 #meshes=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.Material>>();
 #materials={shaded:new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}),flat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}),solid:new THREE.MeshBasicMaterial({vertexColors:true}),wireframe:new THREE.MeshBasicMaterial({color:0x9fe5d6,wireframe:true})};
 #atlasMaterial=new AtlasSurfaceMaterial();
 #detailMaterial=new AtlasSurfaceMaterial();#hasDetail=false;#hasContact=false;
 #projection:CameraProjection="editor";#editorAngles:readonly [number,number]|null=null;
 #atlasTextures=new Map<HTMLCanvasElement,THREE.Texture>();
 #markerIds:string[]=[];
 #sprites=new Map<string,{key:string;sprite:THREE.Sprite;image:ResolvedImage;height:number;yaw:number}>();
 #selection=new THREE.Mesh(new THREE.RingGeometry(.85,1,48),new THREE.MeshBasicMaterial({color:0x96f0d0,side:THREE.DoubleSide,depthTest:false,transparent:true,opacity:.85}));
 #wireOverlay=new THREE.MeshBasicMaterial({color:0x1c3837,wireframe:true,transparent:true,opacity:.65,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 #ray=new THREE.Raycaster();
 #brush:THREE.Mesh;
 #brushInner:THREE.Mesh;
 #markers=new THREE.InstancedMesh(new THREE.ConeGeometry(.20,.65,6),new THREE.MeshStandardMaterial({color:0xe9a64a,roughness:1}),MAX_PLACEMENTS);
 constructor(canvas:HTMLCanvasElement){
  this.canvas=canvas;
  this.renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  this.renderer.setClearColor(0x1c2c38);
  this.#camera.up.set(0,0,1);
  this.renderer.outputColorSpace=THREE.SRGBColorSpace;
  this.#scene.add(new THREE.HemisphereLight(0xf2f8ff,0x7e7463,2.0));
  const sun=new THREE.DirectionalLight(0xfff0d5,2.5);sun.position.set(-30,-20,50);this.#scene.add(sun);
  this.#brush=new THREE.Mesh(new THREE.RingGeometry(.96,1,64),new THREE.MeshBasicMaterial({color:0x9af6d9,side:THREE.DoubleSide,depthTest:false,transparent:true,opacity:.95}));
  this.#brush.visible=false;this.#brush.renderOrder=100;this.#scene.add(this.#brush);
  this.#brushInner=new THREE.Mesh(this.#brush.geometry,new THREE.MeshBasicMaterial({color:0x9af6d9,side:THREE.DoubleSide,depthTest:false,depthWrite:false,transparent:true,opacity:.65}));
  this.#brushInner.visible=false;this.#brushInner.renderOrder=101;this.#scene.add(this.#brushInner);this.#selection.visible=false;this.#selection.renderOrder=101;this.#scene.add(this.#selection);
  this.#markers.count=0;this.#markers.frustumCulled=false;this.#scene.add(this.#markers);
  this.#bounds.visible=false;this.#scene.add(this.#bounds);this.#regionBox.visible=false;this.#scene.add(this.#regionBox);this.setDomain(DEFAULT_DOMAIN);
 }
 get triangles(){let n=0;for(const m of this.#meshes.values())n+=m.geometry.getAttribute("position").count/3;return n;}
 get meshCount(){return this.#meshes.size;}
 updateCamera(){
  const elevation=this.#pitch,distance=Math.max(90,Math.max(...this.#domain.dimensions_m)*3),h=Math.cos(elevation)*distance;
  this.#camera.far=distance*4;
  this.#camera.position.copy(this.#target).add(new THREE.Vector3(Math.cos(this.#yaw)*h,Math.sin(this.#yaw)*h,Math.sin(elevation)*distance));
  this.#camera.up.set(-Math.cos(this.#yaw)*Math.sin(elevation),-Math.sin(this.#yaw)*Math.sin(elevation),Math.cos(elevation));
  this.canvas.dataset.yaw=String(this.#yaw/DEG);this.canvas.dataset.pitch=String(this.#pitch/DEG);this.canvas.dataset.target=JSON.stringify(this.#target.toArray());this.canvas.dataset.height=String(this.#height);
  this.#camera.lookAt(this.#target);
  const aspect=Math.max(1,this.canvas.clientWidth)/Math.max(1,this.canvas.clientHeight);
  Object.assign(this.#camera,{left:-this.#height*aspect/2,right:this.#height*aspect/2,top:this.#height/2,bottom:-this.#height/2});
  this.#camera.updateProjectionMatrix();this.#camera.updateMatrixWorld(true);this.#updateViews();
 }
 resize(){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;
  this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5,Math.sqrt(1800000/(w*h))));
  this.renderer.setSize(w,h,false);this.updateCamera();this.draw();
 }
 replace(origin:Vec3,data:MeshData,surfaceDetail=false){
  const k=key(origin),old=this.#meshes.get(k);
  if(old){this.#scene.remove(old);old.geometry.dispose();this.#meshes.delete(k);}
  if(!data.positions.length)return;
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.BufferAttribute(data.positions,3));g.setAttribute("surfaceColor",new THREE.BufferAttribute(data.colors,3));g.setAttribute("maskColor",new THREE.BufferAttribute(data.maskColors,3));g.setAttribute("weightColor",new THREE.BufferAttribute(data.weightColors,3));g.setAttribute("color",g.getAttribute("surfaceColor"));
  g.setAttribute("atlasBaseColor",new THREE.BufferAttribute(data.atlasBaseColors,3));g.setAttribute("atlasWeights0",new THREE.BufferAttribute(data.atlasWeights0,4));g.setAttribute("atlasWeights1",new THREE.BufferAttribute(data.atlasWeights1,4));
  g.setAttribute("normal",new THREE.BufferAttribute(data.normals,3));g.computeBoundingSphere();
  const mesh=new THREE.Mesh(g,this.#materials.shaded);mesh.userData.surfaceDetail=surfaceDetail;mesh.userData.origin=[...origin];const wire=new THREE.Mesh(g,this.#wireOverlay);wire.renderOrder=1;mesh.add(wire);this.#meshes.set(k,mesh);this.#scene.add(mesh);this.#applyView(mesh);
 }
 #texture(image:ResolvedImage){let t=this.#atlasTextures.get(image.canvas);if(!t){t=makeTexture(image);this.#atlasTextures.set(image.canvas,t);}return t;}
 atlasMaterials(bindings:readonly MaterialBinding[],lookup:(b:MaterialBinding)=>ResolvedImage|undefined){for(const material of [this.#atlasMaterial,this.#detailMaterial])material.update(bindings,b=>{const image=lookup(b);return image?this.#texture(image):undefined;});}
 surfaceDetail(field:SurfaceField|null,real:boolean){this.#hasDetail=!!field;this.#detailMaterial.detail(field,real);for(const mesh of this.#meshes.values())this.#applyView(mesh);this.canvas.dataset.surfaceDetail=field?String(field.width)+"x"+field.height:"vertex";this.draw();}
 contactShadows(field:SurfaceField|null){this.#hasContact=!!field;this.#detailMaterial.contact(field);for(const mesh of this.#meshes.values())this.#applyView(mesh);this.canvas.dataset.contactShadows=field?"on":"off";this.draw();}
 placements(items:readonly Placement[],lookup:(b:PlacementBinding)=>ResolvedImage|undefined=()=>undefined){
  const matrix=new THREE.Matrix4(),keep=new Set<string>();let count=0;this.#markerIds=[];
  for(const item of items){const [x,y,z]=item.position,b=item.definition;
   if(typeof b==="string"){this.#markerIds.push(item.id);matrix.makeRotationX(Math.PI/2);matrix.scale(new THREE.Vector3().setScalar(item.scale??1));matrix.setPosition(x,y,z+.325*(item.scale??1));this.#markers.setMatrixAt(count++,matrix);continue;}
   const image=lookup(b);if(!image)continue;
   keep.add(item.id);const k=bindingKey(b),old=this.#sprites.get(item.id);let sprite=old?.sprite;
   if(!old||old.key!==k){if(old){this.#scene.remove(old.sprite);old.sprite.material.dispose();}sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:this.#texture(image),transparent:true,alphaTest:.02,depthWrite:false}));this.#scene.add(sprite);this.#sprites.set(item.id,{key:k,sprite,image,height:b.height_m,yaw:0});}
   sprite!.position.set(x,y,z);const entry=this.#sprites.get(item.id)!;entry.image=image;entry.height=b.height_m*(item.scale??1);entry.yaw=item.yaw_deg??0;
  }
  for(const [id,p] of this.#sprites)if(!keep.has(id)){this.#scene.remove(p.sprite);p.sprite.material.dispose();this.#sprites.delete(id);}
  this.#markers.count=count;this.#markers.instanceMatrix.needsUpdate=true;if(count)this.#markers.computeBoundingSphere();this.canvas.dataset.sprites=String(this.#sprites.size);this.#updateViews();
 }
 #updateViews(){
  const indices:number[]=[];
  for(const {sprite,image,height,yaw} of this.#sprites.values()){
   const index=image.views?viewIndex(this.#yaw/DEG,yaw,image.views.length):0,frame=image.views?.[index]??image,map=this.#texture(frame);
   if(sprite.material.map!==map){sprite.material.map=map;sprite.material.needsUpdate=true;}
   sprite.center.set(...frame.pivot);sprite.scale.set(height*frame.canvas.width/frame.canvas.height,height,1);indices.push(index);
  }
  this.canvas.dataset.spriteViews=indices.join(",");
 }
 selectInstance(p:Placement|undefined){this.#selection.visible=!!p;if(p){this.#selection.position.set(...p.position);this.#selection.scale.setScalar(Math.max(.4,(p.scale??1)*.6));}}
 pickInstance(clientX:number,clientY:number):string|null{
  const rect=this.canvas.getBoundingClientRect();if(this.rotating||!rect.width||!rect.height)return null;
  this.#ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),this.#camera);
  const hit=this.#ray.intersectObjects([this.#markers,...Array.from(this.#sprites.values(),p=>p.sprite)],false)[0];if(!hit)return null;
  const terrain=this.#ray.intersectObjects([...this.#meshes.values()],false)[0];if(terrain&&terrain.distance<hit.distance-.05)return null;
  if(hit.object===this.#markers)return this.#markerIds[hit.instanceId??-1]??null;
  return [...this.#sprites].find(([,p])=>p.sprite===hit.object)?.[0]??null;
 }
 pickSurface(clientX:number,clientY:number,terrainOnly=false):{point:Vec3;origin:Vec3;terrain:boolean}|null{
  const rect=this.canvas.getBoundingClientRect();if(this.rotating||!rect.width||!rect.height)return null;
  if(clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return null;
  this.#ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),this.#camera);
  const hit=this.#ray.intersectObjects([...this.#meshes.values()].filter(m=>!terrainOnly||m.userData.surfaceDetail),false)[0];
  return hit?{point:[hit.point.x,hit.point.y,hit.point.z],origin:hit.object.userData.origin as Vec3,terrain:!!hit.object.userData.surfaceDetail}:null;
 }
 pick(clientX:number,clientY:number,terrainOnly=false):Vec3|null{return this.pickSurface(clientX,clientY,terrainOnly)?.point??null;}
 brush(point:Vec3|null,radius:number,mode:BrushMode,falloff=0){
  this.#brush.visible=point!==null;this.#brushInner.visible=false;this.canvas.dataset.brushMode=mode;
  if(!point)return;
  this.#brush.position.set(...point);this.#brush.quaternion.identity();this.#brush.scale.setScalar(radius);
  const color={raise:0x9af6d9,lower:0xffa58f,add:0x9af6d9,carve:0xffa58f,smooth:0xb3c9ff,flatten:0xf1d19c,paint:0xc2a4ff,scatter:0xe9a64a,grab:0xffe6a3,mask:0xe898dd,unmask:0xbad7df,inflate:0x9af6d9,deflate:0xffa58f,trim:0xf1d19c,pinch:0xc2a4ff,roughen:0xf0b77e}[mode];
  (this.#brush.material as THREE.MeshBasicMaterial).color.set(color);
  // Existing falloff is a gradual strength taper, not a hard inner plateau.
  // The inner ring marks 90% nominal radial strength before other influences.
  let lo=0,hi=1;
  if(falloff>.1){for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(falloff*smoothstep(mid)<.1)lo=mid;else hi=mid;}}
  else lo=hi=1;
  const inner=radius*(lo+hi)/2;this.canvas.dataset.brushInnerRadius=String(inner);
  if(inner<radius*.98){this.#brushInner.visible=true;this.#brushInner.position.copy(this.#brush.position);this.#brushInner.quaternion.copy(this.#brush.quaternion);this.#brushInner.scale.setScalar(inner);(this.#brushInner.material as THREE.MeshBasicMaterial).color.set(color);}
 }
  #applyView(mesh:THREE.Mesh<THREE.BufferGeometry,THREE.Material>){const detailed=(this.#hasDetail||this.#hasContact)&&mesh.userData.surfaceDetail&&(this.#viewMode==="textured"||this.#viewMode==="shaded");mesh.material=detailed?this.#detailMaterial.material:this.#viewMode==="textured"?this.#atlasMaterial.material:this.#materials[this.#viewMode==="overlay"?"shaded":this.#viewMode==="mask"||this.#viewMode==="weights"?"solid":this.#viewMode];mesh.geometry.setAttribute("color",mesh.geometry.getAttribute(this.#viewMode==="mask"?"maskColor":this.#viewMode==="weights"?"weightColor":this.#viewMode==="textured"?"atlasBaseColor":"surfaceColor"));mesh.children[0].visible=this.#viewMode==="overlay";}
 setMode(mode:ViewMode){this.#viewMode=mode;for(const m of this.#meshes.values())this.#applyView(m);this.canvas.dataset.viewMode=mode;this.draw();}
 region(lo:Vec3|null,hi?:Vec3){this.#regionBox.visible=!!lo;if(lo&&hi)this.#regionBox.box.set(new THREE.Vector3(...lo),new THREE.Vector3(...hi));}
 showBounds(show:boolean){this.#showBounds=show;this.#bounds.visible=show;this.draw();}
 guideLines(groups:readonly {segments:readonly (readonly [Vec3,Vec3])[];color:number;opacity:number}[]){
  for(const line of this.#guideLines){this.#scene.remove(line);line.geometry.dispose();(line.material as THREE.Material).dispose();}this.#guideLines=[];
  for(const g of groups){if(!g.segments.length)continue;const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.Float32BufferAttribute(g.segments.flatMap(s=>s.flatMap(p=>[p[0],p[1],p[2]+.035])),3));const line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:g.color,transparent:true,opacity:g.opacity,depthWrite:false}));this.#guideLines.push(line);this.#scene.add(line);}
 }
 setDomain(domain:WorldDomain,resetCamera=true){
  this.guideLines([]);
  this.#domain=domain;for(const m of this.#meshes.values()){this.#scene.remove(m);m.geometry.dispose();}this.#meshes.clear();
  this.#bounds.box.set(new THREE.Vector3().fromArray(domain.min.map(v=>v*domain.spacing)),new THREE.Vector3().fromArray(domain.max.map(v=>v*domain.spacing)));this.#bounds.visible=this.#showBounds;
  if(resetCamera)this.reset();else this.updateCamera();
 }
 get rotating(){return this.#animation!==null;}
 #stopAnimation(){if(this.#animation!==null)cancelAnimationFrame(this.#animation);this.#animation=null;this.#targetYaw=this.#yaw;this.#targetPitch=this.#pitch;this.canvas.dataset.rotating="false";}
 stopMotion(){this.#stopAnimation();}
 #animate(yaw:number,pitch:number){
  if(this.#animation!==null)cancelAnimationFrame(this.#animation);
  const a=this.#yaw,b=this.#pitch,start=performance.now();this.#targetYaw=yaw;this.#targetPitch=pitch;this.#brush.visible=false;this.#brushInner.visible=false;this.canvas.dataset.rotating="true";
  const tick=(now:number)=>{const t=Math.min(1,(now-start)/220),ease=t*t*(3-2*t);this.#yaw=a+(yaw-a)*ease;this.#pitch=b+(pitch-b)*ease;this.updateCamera();this.draw();if(t<1)this.#animation=requestAnimationFrame(tick);else this.#stopAnimation();};
  this.#animation=requestAnimationFrame(tick);
 }
 setProjection(mode:CameraProjection){
  this.#stopAnimation();if(this.#projection==="editor"&&mode!=="editor")this.#editorAngles=[this.#yaw,this.#pitch];
  if(mode==="editor"){if(this.#editorAngles){[this.#yaw,this.#pitch]=this.#editorAngles;this.#editorAngles=null;}}else{this.#yaw=snapGameYaw(this.#yaw);this.#pitch=projectionPitch(mode);}
  this.#projection=mode;this.#targetYaw=this.#yaw;this.#targetPitch=this.#pitch;this.canvas.dataset.projection=mode;this.updateCamera();this.draw();
 }
 moveGround(forward:number,strafe:number,turn:number,dt:number,boost:boolean){
  this.#yaw+=(this.#projection==="editor"?turn:0)*Math.PI/2*dt;this.#targetYaw=this.#yaw;
  const length=Math.hypot(forward,strafe);
  if(length){const distance=this.#height*.6*(boost?3:1)*dt/length,c=Math.cos(this.#yaw),s=Math.sin(this.#yaw);
   this.#target.x+=(-c*forward-s*strafe)*distance;this.#target.y+=(-s*forward+c*strafe)*distance;
  }
  this.updateCamera();this.draw();
 }
 rotate(delta:number){if(this.#projection!=="editor"){this.#stopAnimation();this.#yaw=snapGameYaw(this.#yaw)+Math.sign(delta)*Math.PI/2;this.#targetYaw=this.#yaw;this.updateCamera();this.draw();}else this.#animate(this.#targetYaw+delta,this.#targetPitch);}
 tilt(delta:number){if(this.#projection!=="editor")return;this.#animate(this.#targetYaw,Math.max(5*DEG,Math.min(Math.PI/2,this.#targetPitch+delta)));}
 top(){if(this.#projection!=="editor")return;const yaw=-Math.PI/2+Math.round((this.#targetYaw+Math.PI/2)/(2*Math.PI))*2*Math.PI;this.#animate(yaw,Math.PI/2);}
 orbit(dx:number,dy:number){if(this.#projection!=="editor"){this.pan(dx,dy);return;}this.#stopAnimation();this.#yaw-=dx*.012;this.#pitch=Math.max(5*DEG,Math.min(Math.PI/2,this.#pitch+dy*.009));this.#targetYaw=this.#yaw;this.#targetPitch=this.#pitch;this.updateCamera();}
 dragPoint(start:Vec3,dx:number,dy:number):Vec3{
  const factor=this.#height/Math.max(1,this.canvas.clientHeight),p=new THREE.Vector3(...start);
  p.addScaledVector(new THREE.Vector3(1,0,0).applyQuaternion(this.#camera.quaternion),dx*factor);
  p.addScaledVector(new THREE.Vector3(0,1,0).applyQuaternion(this.#camera.quaternion),-dy*factor);
  return this.#domain.clamp([p.x,p.y,p.z]);
 }
 zoom(delta:number){this.#stopAnimation();this.#height=Math.max(4*this.#domain.spacing,Math.min(Math.max(...this.#domain.dimensions_m)*3,this.#height*Math.exp(delta*.001)));this.updateCamera();}
 pan(dx:number,dy:number){
  this.#stopAnimation();
  const factor=this.#height/Math.max(1,this.canvas.clientHeight);
  const right=new THREE.Vector3(1,0,0).applyQuaternion(this.#camera.quaternion);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(this.#camera.quaternion);
  this.#target.addScaledVector(right,-dx*factor).addScaledVector(up,dy*factor);this.updateCamera();
 }
 reset(){this.#stopAnimation();this.#yaw=this.#targetYaw=-Math.PI/4;this.#pitch=this.#targetPitch=this.#projection==="editor"?ISO:projectionPitch(this.#projection);const [x,y,z]=this.#domain.dimensions_m;this.#height=Math.max(12,Math.max(x,y)*.92,z*.75);this.#target.set(0,0,0);this.updateCamera();}
 draw(){this.renderer.render(this.#scene,this.#camera);}
}
