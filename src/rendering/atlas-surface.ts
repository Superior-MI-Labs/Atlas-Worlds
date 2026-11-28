import * as THREE from "three";
import {MAX_MATERIALS,type MaterialBinding} from "../composition/content-binding.ts";
import type {ResolvedImage} from "../atlas/provider.ts";
// Shared exact Atlas images are projected in physical world coordinates;
// this is base-color only, not a PBR channel synthesis.
export function makeTexture(image:ResolvedImage){
 const t=new THREE.CanvasTexture(image.canvas),wrap=(v:string)=>v==="repeat"?THREE.RepeatWrapping:v==="mirror"?THREE.MirroredRepeatWrapping:THREE.ClampToEdgeWrapping;
 t.colorSpace=THREE.SRGBColorSpace;t.wrapS=wrap(image.repeat[0]);t.wrapT=wrap(image.repeat[1]);t.anisotropy=2;return t;
}
export class AtlasSurfaceMaterial{
 readonly material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
 #blank=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
 #uniforms:Record<string,{value:THREE.Texture|THREE.Vector2}>={};
 constructor(){
  this.#blank.needsUpdate=true;
  const slots=Array.from({length:MAX_MATERIALS-2},(_,i)=>i+2);
  for(const i of slots){this.#uniforms["atlasTexture"+i]={value:this.#blank};this.#uniforms["atlasCoverage"+i]={value:new THREE.Vector2(2,2)};}
  this.material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,this.#uniforms);
   shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nattribute vec4 atlasWeights0; attribute vec4 atlasWeights1; varying vec4 vAtlasWeights0; varying vec4 vAtlasWeights1; varying vec3 vAtlasPosition; varying vec3 vAtlasNormal;").replace("#include <begin_vertex>","#include <begin_vertex>\nvAtlasWeights0=atlasWeights0; vAtlasWeights1=atlasWeights1; vAtlasPosition=position; vAtlasNormal=normal;");
   const decl=slots.map(i=>"uniform sampler2D atlasTexture"+i+"; uniform vec2 atlasCoverage"+i+";").join("\n");
   const sample=slots.map(i=>{const weight="vAtlasWeights"+Math.floor(i/4)+"."+"xyzw"[i%4],t="atlasTexture"+i,c="atlasCoverage"+i;return "if ("+weight+" > 0.00001) { diffuseColor.rgb += "+weight+" * (texture2D("+t+", vAtlasPosition.yz/"+c+").rgb*atlasN.x + texture2D("+t+", vAtlasPosition.xz/"+c+").rgb*atlasN.y + texture2D("+t+", vAtlasPosition.xy/"+c+").rgb*atlasN.z); }";}).join("\n");
   shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec4 vAtlasWeights0; varying vec4 vAtlasWeights1; varying vec3 vAtlasPosition; varying vec3 vAtlasNormal;\n"+decl).replace("#include <color_fragment>","#include <color_fragment>\nvec3 atlasN=pow(abs(vAtlasNormal),vec3(4.0)); atlasN /= max(0.00001,atlasN.x+atlasN.y+atlasN.z);\n"+sample);
  };
  this.material.customProgramCacheKey=()=>"atlas-worlds-triplanar/1";
 }
 update(bindings:readonly MaterialBinding[],texture:(b:MaterialBinding)=>THREE.Texture|undefined){
  for(let i=2;i<MAX_MATERIALS;i++){const b=bindings[i];this.#uniforms["atlasTexture"+i].value=b?texture(b)??this.#blank:this.#blank;const size=typeof b==="object"?b.coverage_m:[2,2];(this.#uniforms["atlasCoverage"+i].value as THREE.Vector2).set(size[0],size[1]);}
 }
}
