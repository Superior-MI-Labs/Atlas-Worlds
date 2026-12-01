import * as THREE from "three";
import {MAX_MATERIALS,type MaterialBinding} from "../composition/content-binding.ts";
import type {ResolvedImage} from "../atlas/provider.ts";
import type {SurfaceField} from "../composition/surface-field.ts";
// Shared exact Atlas images are projected in physical world coordinates;
// this is base-color only, not a PBR channel synthesis.
export function makeTexture(image:ResolvedImage){
 const t=new THREE.CanvasTexture(image.canvas),wrap=(v:string)=>v==="repeat"?THREE.RepeatWrapping:v==="mirror"?THREE.MirroredRepeatWrapping:THREE.ClampToEdgeWrapping;
 t.colorSpace=THREE.SRGBColorSpace;t.wrapS=wrap(image.repeat[0]);t.wrapT=wrap(image.repeat[1]);t.anisotropy=2;return t;
}
export class AtlasSurfaceMaterial{
 readonly material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
 #blank=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
 #uniforms:Record<string,{value:THREE.Texture|THREE.Vector2|number}>={};
 #detail:THREE.DataTexture|null=null;
 #layers:THREE.DataTexture|null=null;
 #contact:THREE.DataTexture|null=null;
 constructor(){
  this.#blank.needsUpdate=true;
  this.#uniforms.atlasDetailMap={value:this.#blank};this.#uniforms.atlasDetailOrigin={value:new THREE.Vector2()};this.#uniforms.atlasDetailExtent={value:new THREE.Vector2(1,1)};this.#uniforms.atlasDetailMode={value:0};
  this.#uniforms.atlasLayerMap={value:this.#blank};this.#uniforms.atlasLayersEnabled={value:0};
  this.#uniforms.atlasContactMap={value:this.#blank};this.#uniforms.atlasContactOrigin={value:new THREE.Vector2()};this.#uniforms.atlasContactExtent={value:new THREE.Vector2(1,1)};this.#uniforms.atlasContactEnabled={value:0};
  const slots=Array.from({length:MAX_MATERIALS-2},(_,i)=>i+2);
  for(const i of slots){this.#uniforms["atlasTexture"+i]={value:this.#blank};this.#uniforms["atlasCoverage"+i]={value:new THREE.Vector2(2,2)};}
  this.material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,this.#uniforms);
   shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nattribute vec4 atlasWeights0; attribute vec4 atlasWeights1; varying vec4 vAtlasWeights0; varying vec4 vAtlasWeights1; varying vec3 vAtlasPosition; varying vec3 vAtlasNormal;").replace("#include <begin_vertex>","#include <begin_vertex>\nvAtlasWeights0=atlasWeights0; vAtlasWeights1=atlasWeights1; vAtlasPosition=position; vAtlasNormal=normal;");
   const decl=slots.map(i=>"uniform sampler2D atlasTexture"+i+"; uniform vec2 atlasCoverage"+i+";").join("\n");
   const sample=slots.map(i=>{const weight="atlasW"+Math.floor(i/4)+"."+"xyzw"[i%4],t="atlasTexture"+i,c="atlasCoverage"+i;return "if ("+weight+" > 0.00001) { diffuseColor.rgb += "+weight+" * (texture2D("+t+", vAtlasPosition.yz/"+c+").rgb*atlasN.x + texture2D("+t+", vAtlasPosition.xz/"+c+").rgb*atlasN.y + texture2D("+t+", vAtlasPosition.xy/"+c+").rgb*atlasN.z); }";}).join("\n");
   shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec4 vAtlasWeights0; varying vec4 vAtlasWeights1; varying vec3 vAtlasPosition; varying vec3 vAtlasNormal;\nuniform sampler2D atlasDetailMap; uniform vec2 atlasDetailOrigin; uniform vec2 atlasDetailExtent; uniform float atlasDetailMode; uniform sampler2D atlasLayerMap; uniform float atlasLayersEnabled; uniform sampler2D atlasContactMap; uniform vec2 atlasContactOrigin; uniform vec2 atlasContactExtent; uniform float atlasContactEnabled;\n"+decl).replace("#include <color_fragment>","#include <color_fragment>\nvec3 atlasN=pow(abs(vAtlasNormal),vec3(4.0)); atlasN /= max(0.00001,atlasN.x+atlasN.y+atlasN.z);\nvec4 atlasW0=vAtlasWeights0; vec4 atlasW1=vAtlasWeights1;\nif(atlasDetailMode>0.5){float w=texture2D(atlasDetailMap,(vAtlasPosition.xy-atlasDetailOrigin)/atlasDetailExtent).r; atlasW0=vec4(0.0); atlasW1=vec4(0.0); if(atlasDetailMode>1.5){diffuseColor.rgb=vec3(0.0); atlasW0.z=1.0-w;atlasW0.w=w; if(atlasLayersEnabled>0.5){atlasW1=texture2D(atlasLayerMap,(vAtlasPosition.xy-atlasDetailOrigin)/atlasDetailExtent); float total=dot(atlasW1,vec4(1.0)); if(total>1.0-w){atlasW1*=max(0.0,1.0-w)/max(total,0.00001);total=dot(atlasW1,vec4(1.0));} atlasW0.z=max(0.0,1.0-w-total);}}else{float t=clamp((normalize(vAtlasNormal).z-0.05)/0.75,0.0,1.0);diffuseColor.rgb=mix(mix(vec3(0.27,0.16,0.09),vec3(0.22,0.44,0.16),t),vec3(0.43,0.30,0.12),w);}}\n"+sample+"\nif(atlasContactEnabled>0.5){float contact=texture2D(atlasContactMap,(vAtlasPosition.xy-atlasContactOrigin)/atlasContactExtent).r; diffuseColor.rgb*=1.0-contact;}");
  };
  this.material.customProgramCacheKey=()=>"atlas-worlds-triplanar/4";
 }
 detail(field:SurfaceField|null,real:boolean){
  this.#detail?.dispose();this.#detail=null;this.#layers?.dispose();this.#layers=null;this.#uniforms.atlasLayerMap.value=this.#blank;this.#uniforms.atlasLayersEnabled.value=0;this.#uniforms.atlasDetailMap.value=this.#blank;this.#uniforms.atlasDetailMode.value=0;
  if(!field)return;
  const t=new THREE.DataTexture(field.data,field.width,field.height,THREE.RedFormat);t.minFilter=t.magFilter=THREE.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;this.#detail=t;this.#uniforms.atlasDetailMap.value=t;
  if(field.layers){const layers=new THREE.DataTexture(field.layers,field.width,field.height,THREE.RGBAFormat);layers.minFilter=layers.magFilter=THREE.LinearFilter;layers.unpackAlignment=1;layers.needsUpdate=true;this.#layers=layers;this.#uniforms.atlasLayerMap.value=layers;this.#uniforms.atlasLayersEnabled.value=1;}
  (this.#uniforms.atlasDetailOrigin.value as THREE.Vector2).set(...field.origin);(this.#uniforms.atlasDetailExtent.value as THREE.Vector2).set(...field.extent);this.#uniforms.atlasDetailMode.value=real?2:1;
 }
 contact(field:SurfaceField|null){
  this.#contact?.dispose();this.#contact=null;this.#uniforms.atlasContactMap.value=this.#blank;this.#uniforms.atlasContactEnabled.value=0;
  if(!field)return;
  const t=new THREE.DataTexture(field.data,field.width,field.height,THREE.RedFormat);t.minFilter=t.magFilter=THREE.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;this.#contact=t;this.#uniforms.atlasContactMap.value=t;
  (this.#uniforms.atlasContactOrigin.value as THREE.Vector2).set(...field.origin);(this.#uniforms.atlasContactExtent.value as THREE.Vector2).set(...field.extent);this.#uniforms.atlasContactEnabled.value=1;
 }
 update(bindings:readonly MaterialBinding[],texture:(b:MaterialBinding)=>THREE.Texture|undefined){
  for(let i=2;i<MAX_MATERIALS;i++){const b=bindings[i];this.#uniforms["atlasTexture"+i].value=b?texture(b)??this.#blank:this.#blank;const size=typeof b==="object"?b.coverage_m:[2,2];(this.#uniforms["atlasCoverage"+i].value as THREE.Vector2).set(size[0],size[1]);}
 }
}
