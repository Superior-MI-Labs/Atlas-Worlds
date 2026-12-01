import {assert} from "../terrain/field.ts";
import {roomSurfaceRoles,type Door,type RoomSurfaces} from "./room-assembly.ts";
import {bindingKey} from "./content-binding.ts";
import type {QualifiedAsset} from "./ai-handoff.ts";
import type {ScenePlan,XY} from "./scene-plan.ts";
import type {SceneRecord,SceneRecordRef} from "./scene-hierarchy.ts";
type Reader=()=>[string,unknown];
function label(root:HTMLElement,title:string,control:HTMLElement){const l=document.createElement("label");l.textContent=title;l.append(control);root.append(l);}
function group(root:HTMLElement,title:string){const field=document.createElement("fieldset"),legend=document.createElement("legend");field.className="structured-record";legend.textContent=title;field.append(legend);root.append(field);return field;}
function number(root:HTMLElement,title:string,key:string,value:number|undefined,min:number,max:number,step="any"){const input=document.createElement("input");input.type="number";input.min=String(min);input.max=String(max);input.step=step;input.value=value===undefined?"":String(value);input.dataset.field=key;input.setAttribute("aria-label",title);label(root,title,input);return input;}
function readNumber(input:HTMLInputElement,optional=false){if(optional&&input.value==="")return undefined;assert(input.value!==""&&Number.isFinite(input.valueAsNumber)&&input.valueAsNumber>=Number(input.min)&&input.valueAsNumber<=Number(input.max),"Enter valid "+input.getAttribute("aria-label"));return input.valueAsNumber;}
function select(root:HTMLElement,title:string,key:string,options:[string,string][],value:string){const control=document.createElement("select");control.dataset.field=key;control.setAttribute("aria-label",title);control.replaceChildren(...options.map(([v,t])=>new Option(t,v)));control.value=value;label(root,title,control);return control;}
function check(root:HTMLElement,title:string,key:string,value:boolean){const control=document.createElement("input");control.type="checkbox";control.checked=value;control.dataset.field=key;control.setAttribute("aria-label",title);label(root,title,control);return control;}
export function structuredFields(root:HTMLElement,p:ScenePlan,ref:SceneRecordRef,value:SceneRecord,artwork:readonly QualifiedAsset[]=[]):{skip:Set<string>;reads:Reader[]}{
 const skip=new Set<string>(),reads:Reader[]=[];
 const add=(key:string,read:()=>unknown)=>{skip.add(key);reads.push(()=>[key,read()]);};
 if(ref.collection==="populations"){
  const pop=p.populations[ref.index],panel=group(root,"Environmental rules");
  const region=select(panel,"Include region","region",[["","Unrestricted"],...(p.regions??[]).map(r=>[r.id,r.name] as [string,string])],pop.region??"");add("region",()=>region.value||undefined);
  const excluded=group(panel,"Exclude regions"),checks=(p.regions??[]).map(r=>[r.id,check(excluded,r.name,"exclude_regions",pop.exclude_regions?.includes(r.id)??false)] as const);add("exclude_regions",()=>{const ids=checks.filter(([,c])=>c.checked).map(([id])=>id);return ids.length||pop.exclude_regions!==undefined?ids:undefined;});
  const slope=number(panel,"Maximum slope (degrees; blank = unrestricted)","max_slope_deg",pop.max_slope_deg,0,90);add("max_slope_deg",()=>readNumber(slope,true));
  const earlier=p.populations.slice(0,ref.index).flatMap(a=>a.id?[[a.id,a.id] as [string,string]]:[]);
  const near=select(panel,"Near earlier population","near_population",[["","None"],...earlier],pop.near?.population??""),distance=number(panel,"Proximity (m)","near_distance",pop.near?.distance_m??2.5,.25,12);
  add("near",()=>near.value?{population:near.value,distance_m:readNumber(distance)}:undefined);
  const blocking=check(panel,"Blocks gameplay","blocking",pop.blocking??true);add("blocking",()=>pop.blocking===undefined&&blocking.checked?undefined:blocking.checked);
  const scale=pop.scale_range??[2,2],min=number(panel,"Minimum scale","scale_min",scale[0],.25,4),max=number(panel,"Maximum scale","scale_max",scale[1],.25,4);
  add("scale_range",()=>{const a=readNumber(min)!,b=readNumber(max)!;assert(a<=b,"Minimum scale cannot exceed maximum");return pop.scale_range===undefined&&a===2&&b===2?undefined:[a,b];});
  // An anonymous legacy population can be named to become an earlier dependency.
  const id=document.createElement("input");id.value=pop.id??"";id.placeholder="Optional stable ID";id.dataset.field="id";id.setAttribute("aria-label","Population ID");label(panel,"Population ID",id);add("id",()=>id.value.trim()||undefined);
 }
 if(ref.collection==="paths"){
  const panel=group(root,"Path waypoints"),rows=document.createElement("div");rows.className="waypoint-list";panel.append(rows);
  const points=(value.points as XY[]).map(p=>[...p] as XY);let inputs:{x:HTMLInputElement;y:HTMLInputElement}[]=[];
  const collect=()=>inputs.map(({x,y})=>[readNumber(x)!,readNumber(y)!] as XY);
  const addButton=document.createElement("button");addButton.type="button";addButton.textContent="Add waypoint";addButton.dataset.action="add-waypoint";
  const draw=()=>{rows.replaceChildren();inputs=[];for(const [i,p] of points.entries()){const row=document.createElement("div");row.className="waypoint";const title=document.createElement("span");title.textContent="Point "+(i+1);row.append(title);const x=number(row,"X","waypoint_x",p[0],-23,23),y=number(row,"Y","waypoint_y",p[1],-15,15);inputs.push({x,y});const remove=document.createElement("button");remove.type="button";remove.textContent="Remove";remove.dataset.action="remove-waypoint";remove.disabled=points.length<=2;remove.onclick=()=>{try{const current=collect();points.splice(0,points.length,...current);if(points.length>2){points.splice(i,1);draw();}}catch(e){panel.setAttribute("data-error",String(e));}};row.append(remove);rows.append(row);}addButton.disabled=points.length>=32;};
  addButton.onclick=()=>{try{const current=collect();points.splice(0,points.length,...current);if(points.length<32){const [x,y]=points.at(-1)!;points.push([x<=22?x+1:x-1,y]);draw();}}catch(e){panel.setAttribute("data-error",String(e));}};
  panel.append(addButton);draw();add("points",()=>{const p=collect();assert(p.every((a,i)=>!i||Math.hypot(a[0]-p[i-1][0],a[1]-p[i-1][1])>=.5),"Adjacent waypoints must be at least 0.5 m apart");return p;});
 }
 if(ref.collection==="surface_layers"){const layer=p.surface_layers![ref.index],panel=group(root,"Material layer");const region=select(panel,"Region","region",[["","Whole terrain"],...(p.regions??[]).map(r=>[r.id,r.name] as [string,string])],layer.region??"");add("region",()=>region.value||undefined);const slope=number(panel,"Minimum slope (blank = unrestricted)","min_slope_deg",layer.min_slope_deg,0,90);add("min_slope_deg",()=>readNumber(slope,true));const info=document.createElement("p");info.textContent="Exact material: "+layer.material.ref.id+" @ "+layer.material.ref.archive_sha256.slice(0,12);panel.append(info);add("material",()=>layer.material);}
 if(ref.collection==="room_templates"){
  const template=p.room_templates![ref.index],materials=group(root,"Architectural materials");
  const qualified=artwork.flatMap(a=>a.binding.kind==="atlas-surface"?[{name:a.name,binding:a.binding}]:[]);const candidates=new Map(qualified.map(a=>[bindingKey(a.binding),a]));for(const b of Object.values(template.surfaces??{})){if(!candidates.has(bindingKey(b)))candidates.set(bindingKey(b),{name:b.ref.id,binding:b});}
  const selectors=roomSurfaceRoles.map(role=>({role,control:select(materials,role+" material","room_"+role+"_material",[["","Diagnostic"],...Array.from(candidates,([key,item])=>[key,item.name] as [string,string])],template.surfaces?.[role]?bindingKey(template.surfaces[role]!):"")}));
  add("surfaces",()=>{const result:RoomSurfaces={};for(const {role,control} of selectors){if(!control.value)continue;const chosen=candidates.get(control.value);assert(chosen,"Choose verified artwork");result[role]=chosen.binding;}return Object.keys(result).length?result:undefined;});
  const panel=group(root,"Door openings");
  const info=document.createElement("p");info.textContent=(p.rooms??[]).filter(r=>r.template===template.id).length+" room instances use this template. All affected geometry and connections must remain valid.";panel.append(info);
  const sides=["north","south","east","west"] as const,used=new Set(template.doors.map(d=>d.id));
  const controls=sides.map(side=>{
   const existing=template.doors.find(d=>d.side===side),field=group(panel,side);
   let id=existing?.id??side;if(!existing){let i=1;while(used.has(id))id=side+"-"+i++;used.add(id);}
   const enabled=check(field,"Opening enabled","door_"+side,!!existing),offset=number(field,"Offset (m)","door_"+side+"_offset",existing?.offset_m??0,-6,6),width=number(field,"Width (m)","door_"+side+"_width",existing?.width_m??3,1.5,6),height=number(field,"Height (m)","door_"+side+"_height",existing?.height_m??2.4,2.2,4.75);
   return {side,id,enabled,offset,width,height};
  });
  // Preserve existing door order and identity; append newly enabled walls.
  add("doors",()=>{const result:Door[]=controls.filter(c=>c.enabled.checked).map(c=>({id:c.id,side:c.side,offset_m:readNumber(c.offset)!,width_m:readNumber(c.width)!,height_m:readNumber(c.height)!}));return [...template.doors.flatMap(d=>result.filter(r=>r.id===d.id)),...result.filter(r=>!template.doors.some(d=>d.id===r.id))];});
 }
 if(ref.collection==="rooms"){
  const room=p.rooms![ref.index],panel=group(root,"Room instance");
  const template=select(panel,"Template","template",(p.room_templates??[]).map(t=>[t.id,t.id]),room.template);add("template",()=>template.value);
  const rotation=select(panel,"Orientation","turns",["0","1","2","3"].map(t=>[t,Number(t)*90+"°"]),String(room.turns));add("turns",()=>Number(rotation.value));
  const entrances=group(panel,"Ground entrances");let checks:{id:string;control:HTMLInputElement}[]=[];
  const draw=()=>{const chosen=(p.room_templates??[]).find(t=>t.id===template.value),previous=checks.length?checks.filter(c=>c.control.checked).map(c=>c.id):room.ground_entrances;entrances.querySelectorAll("label").forEach(l=>l.remove());checks=(chosen?.doors??[]).map(d=>({id:d.id,control:check(entrances,d.id+" · "+d.side,"ground_entrance",previous.includes(d.id))}));};
  template.onchange=draw;draw();add("ground_entrances",()=>checks.filter(c=>c.control.checked).map(c=>c.id));
 }
 return {skip,reads};
}
