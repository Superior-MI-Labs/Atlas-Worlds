import test from "node:test";import assert from "node:assert/strict";
import {TerrainWorld} from "../src/composition/world.ts";
import {parseDynamicRecipe} from "../src/composition/dynamic-brush.ts";
import {Inventory} from "../src/composition/inventory.ts";
const settings={strength:1,falloff:0,pattern:{kind:"value-noise/1",seed:17,scale_m:4,amount:0}};
const preset=(mode,extra={})=>({schema:"atlas-worlds-brush/3",tool:"builder",name:mode,mode,radius_m:3,settings,...extra});
const layer=(preset,enabled=true)=>({enabled,preset});
const recipe={schema:"atlas-worlds-dynamic-brush/1",name:"Meadow",layers:[layer(preset("raise")),layer(preset("paint",{paint:{mode:"mix",balance:.25,transition:0},palette:"diagnostic/1"})),layer(preset("scatter",{scatter:{operation:"place",density:1,spacing_m:1}}))]};
test("layered geometry paint and scatter preview, cancel, commit and undo as one transaction",()=>{
 const w=new TerrainWorld(),initial=w.snapshot();w.beginLayers(recipe);w.dab([0,0,0]);assert.ok(w.sample([0,0,0])<w.sample([0,0,0],false));assert.ok(w.materialSample([0,0,0])[0]>0);assert.ok(w.placements().length>0);assert.equal(w.placements(false).length,0);
 w.finish(false);assert.deepEqual(w.snapshot(),initial);w.beginLayers(recipe);w.dab([0,0,0]);w.dab([1.5,0,0]);w.finish(true);const saved=w.snapshot();assert.equal(w.diagnostics.undo,1);assert.ok(saved.samples.length&&saved.materials.length&&saved.placements.length);
 for(const p of w.placements()){const [x,y,z]=p.position,k=Math.floor(z),a=w.sample([x,y,k]),b=w.sample([x,y,k+1]);assert.ok(Math.abs(a+(b-a)*(z-k))<1e-6);}
 assert.deepEqual(TerrainWorld.restore(saved).snapshot(),saved);w.replay(true);assert.deepEqual(w.snapshot(),initial);w.replay(false);assert.deepEqual(w.snapshot(),saved);
});
test("disabled layers, order validation, recipe isolation and inventory roundtrip",()=>{
 const w=new TerrainWorld(),r=structuredClone(recipe);r.layers[0].enabled=false;r.layers[2].enabled=false;
 w.beginLayers(r);r.layers[1].preset.paint.balance=1;w.dab([0,0,0]);w.finish(true);assert.equal(w.diagnostics.edited,0);assert.equal(w.diagnostics.placed,0);assert.deepEqual(w.materialSample([0,0,0]),[7500,2500]);
 const i=new Inventory(),id=i.add(recipe.name,{kind:"brush",preset:recipe,spacing:1});i.assign(0,id);assert.deepEqual(Inventory.restore(i.snapshot()).snapshot(),i.snapshot());
 assert.throws(()=>parseDynamicRecipe({...recipe,layers:[...recipe.layers].reverse()},1),/ordered/);assert.throws(()=>parseDynamicRecipe({...recipe,layers:recipe.layers.map(l=>({...l,enabled:false}))},1),/Enable/);
});
