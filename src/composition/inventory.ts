import {assert} from "../terrain/field.ts";
import {bindingKey,copyMaterial,copyPlacementBinding,type SurfaceBinding,type SpriteBinding} from "./content-binding.ts";
import {parseBrushPreset,type BrushPreset} from "./brush-preset.ts";
export type Item=Readonly<{kind:"surface";binding:SurfaceBinding}|{kind:"sprite";binding:SpriteBinding}|{kind:"brush";preset:BrushPreset;spacing:number}>;
export type Entry=Readonly<{id:string;name:string;item:Item}>;
export type InventorySave={schema:"atlas-worlds-inventory/1";entries:Entry[];banks:(string|null)[][];bank:number};
const blank=()=>Array.from({length:10},()=>Array<string|null>(10).fill(null));
function copyItem(item:Item):Item{
 assert(item&&typeof item==="object","Invalid inventory item");
 if(item.kind==="surface"){assert(item.binding?.kind==="atlas-surface","Invalid surface item");return {kind:item.kind,binding:copyMaterial(item.binding) as SurfaceBinding};}
 if(item.kind==="sprite"){assert(item.binding?.kind==="atlas-sprite","Invalid sprite item");return {kind:item.kind,binding:copyPlacementBinding(item.binding) as SpriteBinding};}
 assert(item.kind==="brush"&&Number.isFinite(item.spacing)&&item.spacing>=.5&&item.spacing<=2,"Invalid brush item");return {kind:item.kind,spacing:item.spacing,preset:parseBrushPreset(item.preset,item.spacing)};
}
export class Inventory{
 #entries=new Map<string,Entry>();#banks=blank();#bank=0;
 get bank(){return this.#bank;}
 entries(){return structuredClone([...this.#entries.values()]);}
 get(id:string){const entry=this.#entries.get(id);return entry?structuredClone(entry):undefined;}
 slots(){return [...this.#banks[this.#bank]];}
 setBank(n:number){assert(Number.isInteger(n)&&n>=0&&n<10,"Invalid hotbar bank");this.#bank=n;}
 add(name:string,item:Item){
  assert(typeof name==="string"&&name.trim().length>0&&name.length<=256,"Invalid entry name");
  const value=copyItem(item);if(value.kind!=="brush"){for(const e of this.#entries.values())if(e.item.kind===value.kind&&bindingKey(e.item.binding)===bindingKey(value.binding))return e.id;}
  assert(this.#entries.size<500,"Inventory limit reached");let n=1;while(this.#entries.has("entry:"+n))n++;const id="entry:"+n;
  this.#entries.set(id,{id,name:name.trim(),item:value});return id;
 }
 assign(slot:number,id:string|null){assert(Number.isInteger(slot)&&slot>=0&&slot<10&&(!id||this.#entries.has(id)),"Invalid hotbar assignment");this.#banks[this.#bank][slot]=id;}
 swap(a:number,b:number){assert([a,b].every(n=>Number.isInteger(n)&&n>=0&&n<10),"Invalid slot");const bank=this.#banks[this.#bank];[bank[a],bank[b]]=[bank[b],bank[a]];}
 remove(id:string){this.#entries.delete(id);for(const bank of this.#banks)for(let i=0;i<10;i++)if(bank[i]===id)bank[i]=null;}
 snapshot():InventorySave{return {schema:"atlas-worlds-inventory/1",entries:this.entries(),banks:structuredClone(this.#banks),bank:this.#bank};}
 static restore(raw:unknown){
  const s=raw as InventorySave;assert(s&&s.schema==="atlas-worlds-inventory/1"&&Array.isArray(s.entries)&&s.entries.length<=500&&Array.isArray(s.banks)&&s.banks.length===10,"Invalid inventory");
  const result=new Inventory();for(const e of s.entries){assert(e&&typeof e.id==="string"&&/^entry:[1-9]\d{0,3}$/.test(e.id)&&!result.#entries.has(e.id)&&typeof e.name==="string"&&e.name.trim().length>0&&e.name.length<=256,"Invalid inventory entry");result.#entries.set(e.id,{id:e.id,name:e.name,item:copyItem(e.item)});}
  for(const bank of s.banks)assert(Array.isArray(bank)&&bank.length===10&&bank.every(id=>id===null||typeof id==="string"&&result.#entries.has(id)),"Invalid hotbar reference");result.#banks=structuredClone(s.banks);result.setBank(s.bank);return result;
 }
}
