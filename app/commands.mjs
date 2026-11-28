import {World} from "../engine/src/core.mjs";
import {uniformShape,hasVolume} from "../engine/src/geometry.mjs";
import {validatePrefab,capturePrefab,planPrefab} from "../engine/src/prefabs.mjs";
import {makeEditPlan,applyEditPlan,cellShape,CellEditHistory} from "../engine/src/editor.mjs";
import {validAddress,validateEntity,anchorHeight} from "../engine/src/entities.mjs";
const check=(v,m)=>{if(!v)throw Error(m);};
const key=a=>a.join(",");
export const GRID=Object.freeze({horizontal_ft:5,vertical_ft:5,geometry_subdivisions:2,chunk_size:Object.freeze([16,16,16])});
export const DOMAIN=Object.freeze(Array.from({length:9},(_,i)=>i-4).flatMap(q=>Array.from({length:7},(_,j)=>j-3).flatMap(r=>[-1,0,1,2].map(z=>Object.freeze([q,r,z])))));
const known=new Set(DOMAIN.map(key));
const within=a=>validAddress(a)&&known.has(key(a));
export function createScene(){
 const world=new World({schema:"smi-hex-world/1",id:"atlas-worlds-workbench",grid:GRID,simulation:{mode:"frozen",rate:1}});
 for(const q of [-1,0])for(const r of [-1,0])for(const z of [-1,0])world.defineChunk(q,r,z);
 for(const a of [[-3,0,0],[-2,0,0],[-3,1,0],[-2,1,0],[-3,0,1]])world.set(...a,{material:"stone",shape:uniformShape(2)});
 return world;
}
const occupied=(world,a)=>world.entities().some(e=>key(e.address)===key(a))||world.effects().some(e=>key(e.address)===key(a));
const components=c=>Object.keys(c.components??{}).length>0;
function protect(world,a){const c=world.get(...a);check(within(a)&&c,"Outside active known region");check(!occupied(world,a)&&!components(c),"Occupied or component-bearing cell; use advanced editor");return c;}
export function checkBinding(b){
 const u=new URL(b.manifest);
 check(u.origin==="https://superior-mi-labs.github.io"&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/Superior-MI-Icon-Atlas\/(demo\/[a-zA-Z0-9_-]+\.zip|archives\/sha256\/[a-f0-9]{64}\.zip)$/.test(u.pathname),"Only published Atlas archive bindings are accepted");
 check(/^[a-f0-9]{64}$/.test(b.archive_sha256??""),"Asset dependency must be digest pinned");
 if(u.pathname.includes("/archives/sha256/"))check(u.pathname.endsWith("/"+b.archive_sha256+".zip"),"Immutable locator digest mismatch");
 check(!b.views&&!b.walk_state&&!b.wind&&!b.emissive_mask&&b.state==null&&!b.preset&&!b.inputs&&!b.slots,"This prototype supports static region bindings only");
 return b;
}
export function validateAssembly(raw){
 check(raw&&Object.keys(raw).every(k=>["schema","id","name","grid","cells","objects"].includes(k)),"Unsupported assembly fields");
 const p=validatePrefab(raw);
 for(const c of raw.cells)check(Object.keys(c).every(k=>["offset","material","shape"].includes(k)),"Unsupported cell payload");
 const objectCells=new Set();for(const o of p.objects??[]){checkBinding(o.visual);check(!objectCells.has(key(o.address)),"Multiple objects per captured cell require advanced placement");objectCells.add(key(o.address));}
 return p;
}
export function captureAssembly(world,addresses,anchor,{id,name}){
 for(const a of addresses){const c=world.get(...a);check(within(a)&&c&&hasVolume(c.shape),"Select known solid cells");check(!components(c)&&!world.effects().some(e=>key(e.address)===key(a)),"Capture cannot preserve components or effects yet");}
 return validateAssembly(capturePrefab(world,addresses,anchor,{id,name,includeObjects:true}));
}
export function proposeTerrain(world,address,height,material){
 check([0,1,2].includes(height)&&["soil","stone","sand"].includes(material),"Invalid terrain request");
 const c=protect(world,address),value=cellShape(c,uniformShape(height),material);if(height)value.material=material;return makeEditPlan(world,[{address,value}],"Terrain edit");
}
export function proposeObject(world,address,binding,id){
 const c=world.get(...address);check(within(address)&&c&&!occupied(world,address)&&!components(c),"Object target unavailable");
 const value=validateEntity({id,address,anchor:"surface",visual:checkBinding(binding)});
 check(anchorHeight(value,c,world.config.grid)!==undefined,"Object needs solid support");
 return makeEditPlan(world,[{address,value:c}],"Place Atlas object",[{id,value}]);
}
export function proposeAssembly(world,raw,anchor,turns){
 const p=validateAssembly(raw),proposal=planPrefab(world,p,anchor,turns);
 check(!proposal.conflicts.length,"Assembly blocked: "+proposal.conflicts[0]?.reason);
 for(const e of proposal.edits)protect(world,e.address);
 return makeEditPlan(world,proposal.edits,"Place "+p.name,proposal.entities??[]);
}
export function applyProposal(world,history,plan){
 // Existing expected-value validation is necessary but does not check new
 // occupancy of terrain targets; repeat the explicit protection at commit.
 for(const e of plan.edits)protect(world,e.address);
 for(const e of plan.entities??[]){check(!world.getEntity(e.id)&&!occupied(world,e.value.address),"Object target changed");checkBinding(e.value.visual);}
 return applyEditPlan(world,history,plan);
}
export const newHistory=world=>new CellEditHistory(world);
