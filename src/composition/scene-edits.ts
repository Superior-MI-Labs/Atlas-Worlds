import {assert} from "../terrain/field.ts";
import {parseScenePlan,planPlacements,type ScenePlan} from "./scene-plan.ts";
export const collections=["hills","paths","populations","structures","links","props","room_templates","rooms","room_connections","regions","surface_layers"] as const;
export type Collection=typeof collections[number];
const fields=["name","seed","spacing_m","materials"] as const;
type Field=typeof fields[number];
export type EditCommand={op:"set";field:Field;value:unknown}|{op:"append";collection:Collection;value:unknown}|{op:"replace";collection:Collection;index:number;value:unknown}|{op:"remove";collection:Collection;index:number};
export type EditBatch={schema:"atlas-worlds-study-edits/1";base_revision:number;session_id?:string;commands:EditCommand[]};
const shape=(o:unknown,keys:string[])=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function validated(raw:unknown){const p=parseScenePlan(raw);planPlacements(p);return p;}
export function evaluateEdits(plan:ScenePlan,revision:number,raw:unknown):ScenePlan{
 const b=raw as EditBatch;
 assert((shape(b,["schema","base_revision","commands"])||shape(b,["schema","base_revision","session_id","commands"])&&typeof b.session_id==="string")&&b.schema==="atlas-worlds-study-edits/1"&&Number.isSafeInteger(b.base_revision)&&Array.isArray(b.commands)&&b.commands.length>=1&&b.commands.length<=32,"Invalid edit batch");
 assert(b.base_revision===revision,"Stale edit batch: refresh the current revision");
 const draft=structuredClone(plan) as unknown as Record<string,unknown>;
 for(const command of b.commands as readonly EditCommand[]){
  assert(command&&typeof command==="object"&&!Array.isArray(command),"Invalid edit command");
  if(command.op==="set"){
   assert(shape(command,["op","field","value"])&&fields.includes(command.field),"Unsupported field");
   if(command.field==="materials"&&command.value===null)delete draft.materials;
   else draft[command.field]=structuredClone(command.value);
  }else{
   assert(["append","replace","remove"].includes(command.op)&&collections.includes(command.collection),"Unsupported collection command");
   const list=(draft[command.collection]??[]) as unknown[];
   if(command.op==="append"){assert(shape(command,["op","collection","value"]),"Invalid append command");list.push(structuredClone(command.value));}
   else{
    assert(shape(command,command.op==="replace"?["op","collection","index","value"]:["op","collection","index"])&&Number.isSafeInteger(command.index)&&command.index>=0&&command.index<list.length,"Invalid collection index");
    if(command.op==="replace")list[command.index]=structuredClone(command.value);else list.splice(command.index,1);
   }
   draft[command.collection]=list;
  }
 }
 return validated(draft);
}
const equal=(a:ScenePlan,b:ScenePlan)=>JSON.stringify(a)===JSON.stringify(b);
export const MAX_PROJECT_BYTES=2*1024*1024;
export type SceneProject={schema:"atlas-worlds-study-project/1";scene:ScenePlan;undo:ScenePlan[];redo:ScenePlan[]};
export function parseProject(text:string):SceneProject{
 assert(new TextEncoder().encode(text).byteLength<=MAX_PROJECT_BYTES,"Project exceeds 2 MiB");const raw=JSON.parse(text) as SceneProject;
 assert(shape(raw,["schema","scene","undo","redo"])&&raw.schema==="atlas-worlds-study-project/1"&&Array.isArray(raw.undo)&&Array.isArray(raw.redo)&&raw.undo.length+raw.redo.length<=20,"Invalid project or history budget");
 return {schema:raw.schema,scene:validated(raw.scene),undo:raw.undo.map(validated),redo:raw.redo.map(validated)};
}
export class SceneSession{
 #current:ScenePlan;#revision=0;#id=crypto.randomUUID();#undo:ScenePlan[]=[];#redo:ScenePlan[]=[];#pending:ScenePlan|null=null;
 constructor(initial:unknown){this.#current=validated(initial);}
 static fromProject(text:string){const project=parseProject(text),s=new SceneSession(project.scene);s.#undo=project.undo;s.#redo=project.redo;return s;}
 project():SceneProject{assert(!this.#pending,"Resolve the current preview first");return {schema:"atlas-worlds-study-project/1",scene:this.current,undo:structuredClone(this.#undo),redo:structuredClone(this.#redo)};}
 serializeProject(){const text=JSON.stringify(this.project(),null,2);assert(new TextEncoder().encode(text).byteLength<=MAX_PROJECT_BYTES,"Project exceeds 2 MiB; export scene JSON instead");return text;}
 get id(){return this.#id;}
 get revision(){return this.#revision;}
 get current(){return structuredClone(this.#current);}
 get pending(){return this.#pending?structuredClone(this.#pending):null;}
 get canUndo(){return this.#undo.length>0;}
 get canRedo(){return this.#redo.length>0;}
 propose(raw:unknown){assert(!this.#pending,"Resolve the current preview first");const b=raw as EditBatch;assert(!b||b.session_id===undefined||b.session_id===this.#id,"Edit batch belongs to another session");return evaluateEdits(this.#current,this.#revision,raw);}
 stage(candidate:ScenePlan,revision:number){assert(!this.#pending&&revision===this.#revision,"Stale preview");this.#pending=validated(candidate);}
 cancel(){this.#pending=null;}
 commit(){assert(this.#pending,"No preview to commit");const p=this.#pending;this.#pending=null;this.replace(p);}
 replace(raw:unknown){assert(!this.#pending,"Resolve the current preview first");const next=validated(raw);if(equal(next,this.#current))return false;this.#undo.push(this.#current);if(this.#undo.length>20)this.#undo.shift();this.#redo=[];this.#current=next;this.#revision++;return true;}
 historyTarget(redo:boolean){const list=redo?this.#redo:this.#undo;return list.length?structuredClone(list[list.length-1]):null;}
 travel(redo:boolean){assert(!this.#pending,"Resolve the current preview first");const from=redo?this.#redo:this.#undo,to=redo?this.#undo:this.#redo,p=from.pop();if(!p)return false;to.push(this.#current);this.#current=p;this.#revision++;return true;}
 context(){return {schema:"atlas-worlds-study-context/1",session_id:this.#id,revision:this.#revision,scene:this.current,capabilities:{edit_schema:"atlas-worlds-study-edits/1",collections:[...collections],set_fields:[...fields],max_commands:32}};}
}
