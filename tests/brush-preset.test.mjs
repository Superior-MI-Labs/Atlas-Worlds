import test from "node:test";import assert from "node:assert/strict";
import {parseBrushPreset} from "../src/composition/brush-preset.ts";
import {TerrainWorld} from "../src/composition/world.ts";
const recipe={schema:"atlas-worlds-brush/1",name:"Patterned rise",mode:"add",radius_m:3,settings:{strength:.5,falloff:.6,pattern:{kind:"value-noise/1",seed:29,scale_m:4,amount:.35},context:{elevation_m:{min:-2,feather:1},inclination_deg:{max:90,feather:0}}},paint:{mode:"pattern",balance:.65,transition:.3},palette:"diagnostic/1"};
test("local recipe roundtrips and runs the same existing composite commands",()=>{
 const a=new TerrainWorld(),b=new TerrainWorld(),before=a.snapshot();
 const p=parseBrushPreset(recipe,1),q=parseBrushPreset(JSON.parse(JSON.stringify(p)),1);
 assert.deepEqual(p,q);assert.deepEqual(a.snapshot(),before);assert.equal(a.diagnostics.undo,0);
 for(const [w,r] of [[a,p],[b,q]]){w.begin(r.mode,r.radius_m,r.settings,r.paint);w.dab([0,0,2]);w.dab([1,0,2]);w.finish(true);}
 assert.deepEqual(a.snapshot(),b.snapshot());assert.ok(a.diagnostics.edited>0&&a.diagnostics.painted>0);assert.equal(a.diagnostics.undo,1);
 a.replay(true);assert.deepEqual(a.snapshot(),before);
});
test("unsupported versions, content, settings and target resolution reject",()=>{
 const bad=[null,{...recipe,schema:"other"},{...recipe,name:""},{...recipe,script:"alert(1)"},{...recipe,palette:"atlas"},{...recipe,mode:"paint",paint:undefined,palette:undefined},{...recipe,settings:{...recipe.settings,strength:0}},{...recipe,settings:{...recipe.settings,pattern:{...recipe.settings.pattern,seed:-1}}},{...recipe,paint:{...recipe.paint,balance:2}},{...recipe,radius_m:99}];
 for(const p of bad)assert.throws(()=>parseBrushPreset(p,1));
 assert.throws(()=>parseBrushPreset({...recipe,radius_m:.5},2));
 const source=structuredClone(recipe),copy=parseBrushPreset(source,1);source.settings.pattern.seed=3;assert.equal(copy.settings.pattern.seed,29);
});
