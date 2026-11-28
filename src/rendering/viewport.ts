import * as THREE from "three";
import {key,type Vec3,type BrushMode} from "../terrain/field.ts";
import {MAX_PLACEMENTS,type Placement} from "../composition/placements.ts";
import type {MeshData} from "../terrain/mesh.ts";
export class Viewport{
 readonly renderer:THREE.WebGLRenderer;
 readonly canvas:HTMLCanvasElement;
 #scene=new THREE.Scene();
 #camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,300);
 #target=new THREE.Vector3(0,0,0);
 #yaw=Math.PI/4;
 #height=44;
 #meshes=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
 #material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
 #ray=new THREE.Raycaster();
 #brush:THREE.Mesh;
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
  this.#markers.count=0;this.#markers.frustumCulled=false;this.#scene.add(this.#markers);
  this.updateCamera();
 }
 get triangles(){let n=0;for(const m of this.#meshes.values())n+=m.geometry.getAttribute("position").count/3;return n;}
 get meshCount(){return this.#meshes.size;}
 updateCamera(){
  const elevation=Math.atan(1/Math.sqrt(2)),distance=90,h=Math.cos(elevation)*distance;
  this.#camera.position.copy(this.#target).add(new THREE.Vector3(Math.cos(this.#yaw)*h,Math.sin(this.#yaw)*h,Math.sin(elevation)*distance));
  this.#camera.lookAt(this.#target);
  const aspect=Math.max(1,this.canvas.clientWidth)/Math.max(1,this.canvas.clientHeight);
  Object.assign(this.#camera,{left:-this.#height*aspect/2,right:this.#height*aspect/2,top:this.#height/2,bottom:-this.#height/2});
  this.#camera.updateProjectionMatrix();this.#camera.updateMatrixWorld(true);
 }
 resize(){
  const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;
  this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5,Math.sqrt(1800000/(w*h))));
  this.renderer.setSize(w,h,false);this.updateCamera();this.draw();
 }
 replace(origin:Vec3,data:MeshData){
  const k=key(origin),old=this.#meshes.get(k);
  if(old){this.#scene.remove(old);old.geometry.dispose();this.#meshes.delete(k);}
  if(!data.positions.length)return;
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.BufferAttribute(data.positions,3));g.setAttribute("color",new THREE.BufferAttribute(data.colors,3));
  g.setAttribute("normal",new THREE.BufferAttribute(data.normals,3));g.computeBoundingSphere();
  const mesh=new THREE.Mesh(g,this.#material);this.#meshes.set(k,mesh);this.#scene.add(mesh);
 }
 placements(items:readonly Placement[]){const matrix=new THREE.Matrix4();this.#markers.count=items.length;for(let i=0;i<items.length;i++){const [x,y,z]=items[i].position;matrix.makeRotationX(Math.PI/2);matrix.setPosition(x,y,z+.325);this.#markers.setMatrixAt(i,matrix);}this.#markers.instanceMatrix.needsUpdate=true;}
 pick(clientX:number,clientY:number):Vec3|null{
  const rect=this.canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
  if(clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return null;
  this.#ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),this.#camera);
  const hit=this.#ray.intersectObjects([...this.#meshes.values()],false)[0];
  return hit?[hit.point.x,hit.point.y,hit.point.z]:null;
 }
 brush(point:Vec3|null,radius:number,mode:BrushMode){
  this.#brush.visible=point!==null;if(!point)return;
  this.#brush.position.set(...point);this.#brush.quaternion.copy(this.#camera.quaternion);this.#brush.scale.setScalar(radius);
  (this.#brush.material as THREE.MeshBasicMaterial).color.set({add:0x9af6d9,carve:0xffa58f,smooth:0xb3c9ff,flatten:0xf1d19c,paint:0xc2a4ff,scatter:0xe9a64a}[mode]);
 }
 rotate(delta:number){this.#yaw+=delta;this.updateCamera();}
 zoom(delta:number){this.#height=Math.max(12,Math.min(90,this.#height*Math.exp(delta*.001)));this.updateCamera();}
 pan(dx:number,dy:number){
  const factor=this.#height/Math.max(1,this.canvas.clientHeight);
  const right=new THREE.Vector3(1,0,0).applyQuaternion(this.#camera.quaternion);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(this.#camera.quaternion);
  this.#target.addScaledVector(right,-dx*factor).addScaledVector(up,dy*factor);this.updateCamera();
 }
 reset(){this.#yaw=Math.PI/4;this.#height=44;this.#target.set(0,0,0);this.updateCamera();}
 draw(){this.renderer.render(this.#scene,this.#camera);}
}
