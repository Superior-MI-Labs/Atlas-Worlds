import {assert} from "../terrain/field.ts";
import {bindingKey,validateRef,validateSurface,validateSprite,type AtlasRef,type SurfaceBinding,type SpriteBinding,type MaterialBinding,type PlacementBinding} from "../composition/content-binding.ts";
export const CATALOG_URL="https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/public-catalog.json";
type MaterialProfile={schema:string;role:string;channels:{base_color:string};repeat_intent:string[];suggested_coverage_m?:number[];seam_screen?:{screening:string}};
type Asset={id:string;name?:string;kind:string;pack?:string;legacy?:boolean;discovery?:string;tags?:string[];subjects?:string[];capabilities?:string[];thumbnail?:string;material?:MaterialProfile;spatial?:{height_ft:number;views?:unknown};texture?:string;rect_px?:number[];trim_offset_px?:unknown;nine_slice_px?:unknown;logical_size_px?:number[];pivot?:number[];license?:string};
type Catalog={schema:string;packs:unknown[];assets:Asset[];concepts?:unknown[]};
type Locator={path:string;archive_sha256:string;reference:{kind:"asset";id:string;archive_sha256?:string}};
type Member={async(kind:"blob"):Promise<Blob>};
type TextureInfo={path:string;width_px:number;height_px:number;color_space?:string};
type SDK={VisualAtlasZip:{referenceLocator(index:Catalog,ref:{kind:"asset";id:string;archive_sha256?:string}):Locator|null;readPublishedReference(locator:Locator,options:unknown):Promise<{value:Asset;zip:{file(path:string):Member|null};resolved:{pack:{textures:Record<string,TextureInfo>;assets:Asset[]}}}>};VisualAtlasCollections:{rankRelated(source:Asset,candidates:Asset[],options:unknown):{id:string;score:number;shared:string[]}[]};JSZip:unknown};
const sdk=()=>{const s=globalThis as unknown as SDK;assert(s.VisualAtlasZip&&s.VisualAtlasCollections&&s.JSZip,"Atlas SDK unavailable");return s;};
export type CatalogCandidate={id:string;name:string;role:"material"|"sprite";source:Asset;related?:{score:number;shared:string[]}};
export type ResolvedImage={canvas:HTMLCanvasElement;name:string;pivot:readonly [number,number];license:string;repeat:readonly [string,string];suggestedCoverage?:readonly [number,number];suggestedHeight?:number;views?:readonly ResolvedImage[];elevation_deg?:number};
const finitePositive=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0;
function role(a:Asset):"material"|"sprite"|null{
 if(a.legacy||a.discovery==="hidden"||a.kind!=="region")return null;
 if(a.material?.schema==="smi-surface-material/1"&&a.material.role==="surface"&&a.material.channels?.base_color==="self")return "material";
 if(!a.material&&finitePositive(a.spatial?.height_ft))return "sprite";
 return null;
}
async function boundedJSON(url:string){
 const response=await fetch(url,{credentials:"omit",redirect:"error",cache:"no-cache"});assert(response.ok&&response.body,"Atlas catalog unavailable");
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;assert(total<=32*1024*1024,"Atlas catalog exceeds limit");chunks.push(value);}}
 catch(e){await reader.cancel();throw e;}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return JSON.parse(new TextDecoder().decode(bytes)) as Catalog;
}
export class AtlasProvider{
 #catalog:Catalog|null=null;
 #pending:Promise<Catalog>|null=null;
 #images=new Map<string,ResolvedImage>();
 #loading=new Map<string,Promise<ResolvedImage>>();
 async catalog(){
  if(this.#catalog)return this.#catalog;
  if(!this.#pending)this.#pending=(async()=>{const c=await boundedJSON(CATALOG_URL);assert(c.schema==="smi-public-catalog/1"&&Array.isArray(c.packs)&&c.packs.length<=1024&&Array.isArray(c.assets)&&c.assets.length<=50000,"Unsupported Atlas catalog");this.#catalog=c;return c;})();
  try{return await this.#pending;}finally{this.#pending=null;}
 }
 async candidates(query="",filter:"all"|"material"|"sprite"="all"):Promise<CatalogCandidate[]>{
  const c=await this.catalog(),q=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return c.assets.flatMap(a=>{if(!a||typeof a.id!=="string")return [];const r=role(a);if(!r||filter!=="all"&&r!==filter)return [];const text=[a.name,a.id,...(Array.isArray(a.tags)?a.tags:[]),...(Array.isArray(a.subjects)?a.subjects:[])].join(" ").toLowerCase();return q.every(t=>text.includes(t))?[{id:a.id,name:String(a.name??a.id),role:r,source:a}]:[];}).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 }
 // Metadata discovery only: use Atlas's shared ranker, never a second scoring system.
 async related(sourceId:string,query="",filter:"all"|"material"|"sprite"="all"):Promise<CatalogCandidate[]>{
  const c=await this.catalog(),source=c.assets.find(a=>a?.id===sourceId);assert(source&&role(source),"Related source is unavailable");
  const candidates=await this.candidates(query,filter),byId=new Map(candidates.map(a=>[a.id,a]));
  return sdk().VisualAtlasCollections.rankRelated(source,candidates.map(a=>a.source),{limit:60}).flatMap(match=>{
   const candidate=byId.get(match.id);return candidate?[{...candidate,related:{score:match.score,shared:match.shared}}]:[];
  });
 }
 async reference(id:string):Promise<AtlasRef>{
  const loc=sdk().VisualAtlasZip.referenceLocator(await this.catalog(),{kind:"asset",id});assert(loc,"Atlas asset unavailable");
  const ref:AtlasRef={kind:"asset",id,archive_sha256:loc.archive_sha256};validateRef(ref);return ref;
 }
 #key(ref:AtlasRef,kind:"material"|"sprite"){return kind+":"+JSON.stringify([ref.id,ref.archive_sha256]);}
 lookup(binding:MaterialBinding|PlacementBinding):ResolvedImage|undefined{
  if(typeof binding==="string")return undefined;
  return this.#images.get(this.#key(binding.ref,binding.kind==="atlas-surface"?"material":"sprite"));
 }
 async #resolve(ref:AtlasRef,kind:"material"|"sprite"):Promise<ResolvedImage>{
  validateRef(ref);const key=this.#key(ref,kind),old=this.#images.get(key);if(old)return old;
  const waiting=this.#loading.get(key);if(waiting)return waiting;
  assert(this.#images.size+this.#loading.size<64,"Atlas session image limit reached; reopen the workspace in a fresh session");
  const work=(async()=>{
   const s=sdk(),loc=s.VisualAtlasZip.referenceLocator(await this.catalog(),ref);assert(loc&&loc.archive_sha256===ref.archive_sha256,"Pinned Atlas archive unavailable");
   const result=await s.VisualAtlasZip.readPublishedReference(loc,{base:CATALOG_URL,JSZip:s.JSZip,Collections:s.VisualAtlasCollections});
   const a=result.value;assert(a.id===ref.id&&role(a)===kind,"Atlas representation is unsupported by this editor");
   const decode=async(a:Asset):Promise<ResolvedImage>=>{
   assert(a.kind==="region"&&typeof a.texture==="string"&&Array.isArray(a.rect_px)&&a.rect_px.length===4&&a.rect_px.every(Number.isSafeInteger)&&!a.trim_offset_px&&!a.nine_slice_px,"Unsupported region geometry");
   const [x,y,w,h]=a.rect_px,t=result.resolved.pack.textures[a.texture];
   assert(t&&/\.(png|jpe?g|webp)$/i.test(t.path)&&Number.isSafeInteger(t.width_px)&&Number.isSafeInteger(t.height_px)&&t.width_px>0&&t.height_px>0&&t.width_px<=4096&&t.height_px<=4096&&x>=0&&y>=0&&w>0&&h>0&&x+w<=t.width_px&&y+h<=t.height_px,"Unsupported Atlas image size or region");
   assert(!a.logical_size_px||a.logical_size_px[0]===w&&a.logical_size_px[1]===h,"Unsupported logical sprite canvas");
   assert(typeof a.license==="string"&&!["UNSPECIFIED","UNKNOWN",""].includes(a.license),"Unknown Atlas asset license");
   const member=result.zip.file(t.path);assert(member,"Atlas image missing");const blob=await member.async("blob"),url=URL.createObjectURL(blob);
   const img=new Image();try{img.src=url;await img.decode();assert(img.naturalWidth===t.width_px&&img.naturalHeight===t.height_px,"Atlas image dimensions mismatch");const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");assert(ctx,"Canvas unavailable");ctx.drawImage(img,x,y,w,h,0,0,w,h);
    const pivot=Array.isArray(a.pivot)&&a.pivot.length===2&&a.pivot.every(v=>Number.isFinite(v)&&v>=0&&v<=1)?[a.pivot[0],1-a.pivot[1]] as const:[.5,0] as const;
    const repeat=a.material?.repeat_intent??["clamp","clamp"];assert(repeat.length===2&&repeat.every(v=>["repeat","clamp","mirror"].includes(v)),"Unsupported texture repeat");
    const coverage=a.material?.suggested_coverage_m;
    const value:ResolvedImage={canvas,name:String(a.name??a.id),pivot,license:a.license,repeat:[repeat[0],repeat[1]],...(Array.isArray(coverage)&&coverage.length===2&&coverage.every(finitePositive)?{suggestedCoverage:[coverage[0],coverage[1]] as const}:{}),...(finitePositive(a.spatial?.height_ft)?{suggestedHeight:a.spatial!.height_ft*.3048}:{})};
    return value;
   }finally{URL.revokeObjectURL(url);}
   };
   const root=await decode(a),profile=a.spatial?.views as {assets?:string[];elevation_deg?:number}|undefined;
   if(kind==="sprite"&&profile){
    assert(Array.isArray(profile.assets)&&[4,6,8].includes(profile.assets.length)&&profile.assets[0]===a.id&&new Set(profile.assets).size===profile.assets.length&&Number.isFinite(profile.elevation_deg),"Invalid directional profile");
    const views=[root];for(const id of profile.assets.slice(1)){const member=result.resolved.pack.assets.find(x=>x.id===id);assert(member,"Directional asset missing from exact archive");views.push(await decode(member));}
    root.views=views.map(x=>({...x}));root.elevation_deg=profile.elevation_deg;
   }
   this.#images.set(key,root);return root;
  })();
  this.#loading.set(key,work);try{return await work;}finally{this.#loading.delete(key);}
 }
 async material(id:string):Promise<SurfaceBinding>{const ref=await this.reference(id),image=await this.#resolve(ref,"material"),coverage=image.suggestedCoverage;assert(coverage,"Material needs an authored physical coverage suggestion");const binding:SurfaceBinding={kind:"atlas-surface",ref,coverage_m:coverage};validateSurface(binding);return binding;}
 async sprite(id:string):Promise<SpriteBinding>{const ref=await this.reference(id),image=await this.#resolve(ref,"sprite");assert(image.suggestedHeight,"Sprite needs an authored height");const binding:SpriteBinding={kind:"atlas-sprite",ref,height_m:image.suggestedHeight};validateSprite(binding);return binding;}
 async ensure(bindings:readonly (MaterialBinding|PlacementBinding)[]){for(const b of new Map(bindings.map(b=>[bindingKey(b),b])).values()){if(typeof b==="string")continue;if(b.kind==="atlas-surface"){validateSurface(b);await this.#resolve(b.ref,"material");}else{validateSprite(b);await this.#resolve(b.ref,"sprite");}}}
 name(b:MaterialBinding|PlacementBinding){return typeof b==="string"?({"diagnostic:a":"Diagnostic ochre","diagnostic:b":"Diagnostic blue","diagnostic-marker/1":"Diagnostic marker"}[b]):this.lookup(b)?.name??b.ref.id;}
}
