import type {AtlasProvider} from "../atlas/provider.ts";
import {parseScenePlan,type ScenePlan} from "./scene-plan.ts";
// Curated catalog identities verified in Atlas source manifests at
// 12f7a26c21847bf8f3c5ce008d741a757d2b1666. Resolve published archives at
// load time; the returned/exported plan retains the actual verified pins.
export const woodlandIds={
 ground:"smi.material.gflow.fc1381de",
 trail:"smi.material.gflow.ede18f97",
 broadleaf:"smi.world.fantasy.recovered.trees-20261125.painted-broadleaf-tree",
 golden:"smi.world.fantasy.recovered.trees-20261125.golden-tree",
 grass:"smi.world.fantasy.recovered.grass-20261125.green-grass-01",
 grass2:"smi.world.fantasy.recovered.grass-20261125.green-grass-02",
 chest:"smi.world.fantasy.recovered.chests-20261125.weathered-wood-chest"
} as const;
export async function referenceWoodland(provider:Pick<AtlasProvider,"material"|"sprite">):Promise<ScenePlan>{
 const ground=await provider.material(woodlandIds.ground),trail=await provider.material(woodlandIds.trail),broadleaf=await provider.sprite(woodlandIds.broadleaf),golden=await provider.sprite(woodlandIds.golden),grass=await provider.sprite(woodlandIds.grass),grass2=await provider.sprite(woodlandIds.grass2),chest=await provider.sprite(woodlandIds.chest);
 return parseScenePlan({schema:"atlas-worlds-study/1",name:"Atlas woodland trail",seed:18472,spacing_m:1,
 hills:[{center:[-13,9],radius_m:19,height_m:2.4},{center:[14,-8],radius_m:16,height_m:1.6}],
 paths:[{points:[[-23,-8],[-13,-5],[-5,1],[5,4],[13,1],[22,7]],width_m:2.5}],
 materials:["diagnostic:a","diagnostic:b",ground,trail],
 populations:[
 {center:[-12,7],radius_m:13,spacing_m:4,density:.8,asset:broadleaf,scale_range:[.8,1.15],blocking:true},
 {center:[13,-7],radius_m:12,spacing_m:4,density:.72,asset:golden,scale_range:[.75,1.1],blocking:true},
 {center:[-8,3],radius_m:16,spacing_m:1.5,density:.55,asset:grass,scale_range:[.65,1.5],blocking:false},
 {center:[10,-3],radius_m:16,spacing_m:1.5,density:.42,asset:grass2,scale_range:[.65,1.3],blocking:false}
 ],structures:[],props:[{id:"trail-cache",point:[3,7],asset:chest,scale:1,yaw_deg:0,blocking:true}]});
}
