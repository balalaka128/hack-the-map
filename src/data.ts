import Papa from 'papaparse';
import type { Place, Coordinate, Properties, Need, Audience, ServiceAccess } from './types';
import { placeHours } from './hours';
import { partition, type Criteria, type Partition } from './filters'; // lane-d
const fields='id name category subcategory address district neighbourhood hours_text opening_hours phone notes source source_url updated_at geo_quality'.split(' ');
export const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function stableId(s:string):string {let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return `import-${(h>>>0).toString(16)}`;}
const isAudience=(v:unknown):v is Audience=>v==='drug_use'||v==='women';
function isServiceAccess(value:unknown):value is ServiceAccess {
 if(!value||typeof value!=='object')return false;
 const v=value as Partial<ServiceAccess>;
 return Array.isArray(v.audiences)&&v.audiences.every(isAudience)&&(v.referral_limit===''||v.referral_limit==='3_days_year');
}
/** Only Google Maps links are accepted: https www.google.com/maps/, maps.app.goo.gl, goo.gl/maps/. */
export function safeGoogleMapsUrl(value:unknown):string {
 if(typeof value!=='string')return '';
 try{
  const u=new URL(value.trim());
  if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  const ok=(u.hostname==='www.google.com'&&u.pathname.startsWith('/maps/'))||u.hostname==='maps.app.goo.gl'||(u.hostname==='goo.gl'&&u.pathname.startsWith('/maps/'));
  return ok?u.href:'';
 }catch{return '';}
}
function place(row:Record<string,unknown>,coordinates?:unknown):Place {
 if(typeof row.name!=='string'||!row.name.trim()||typeof row.category!=='string'||!row.category.trim())throw new Error('invalid schema');
 const p=Object.fromEntries(fields.map(k=>[k,String(row[k]??'').trim()])) as unknown as Properties;
 p.direct_access=row.direct_access===true||row.direct_access==='true'?true:row.direct_access===false||row.direct_access==='false'?false:null;
 p.source=p.source||'manual';
 p.hours_status=row.hours_status==='unknown'||!p.opening_hours?'unknown':row.hours_status==='manual'?'manual':'parsed';
 p.needs_appointment=row.needs_appointment===true||row.needs_appointment==='true';
 p.needs=Array.isArray(row.needs)?row.needs.filter((v):v is Need=>typeof v==='string'):[];
 p.audience=isAudience(row.audience)?row.audience:'';
 p.referral_limit=row.referral_limit==='3_days_year'?row.referral_limit:'';
 if(row.service_access && typeof row.service_access==='object' && !Array.isArray(row.service_access)){
  p.service_access={};
  for(const need of p.needs){
   const rules=(row.service_access as Record<string,unknown>)[need];
   if(rules && typeof rules==='object' && !Array.isArray(rules))
    p.service_access[need]=Object.fromEntries(Object.entries(rules).filter((entry):entry is [string,ServiceAccess]=>isServiceAccess(entry[1])));
  }
 }
 if(row.need_hours && typeof row.need_hours==='object' && !Array.isArray(row.need_hours)){
  p.need_hours={};
  for(const need of p.needs){
   const value=(row.need_hours as Record<string,unknown>)[need];
   if(typeof value==='string')p.need_hours[need]=value;
   else if(Array.isArray(value))p.need_hours[need]=value.filter((v):v is string=>typeof v==='string'&&Boolean(v));
  }
 }
 if(row.appointment_hours && typeof row.appointment_hours==='object' && !Array.isArray(row.appointment_hours)){
  p.appointment_hours={};
  for(const need of p.needs){
   const value=(row.appointment_hours as Record<string,unknown>)[need];
   if(Array.isArray(value))p.appointment_hours[need]=value.filter((v):v is string=>typeof v==='string'&&Boolean(v));
  }
 }
 const maps=safeGoogleMapsUrl(row.google_maps_url);if(maps)p.google_maps_url=maps;
 let coords:Coordinate|null=null;
 if(Array.isArray(coordinates)&&coordinates.length>=2&&coordinates[0]!==''&&coordinates[1]!==''&&coordinates[0]!=null&&coordinates[1]!=null) {
  const [lon,lat]=coordinates.map(Number);
  if(Number.isFinite(lon)&&Number.isFinite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90)coords=[lon,lat];
 }
 p.id=p.id||stableId([p.name,p.address,p.category,coords?.join(',')??''].join('|'));
 p.geo_quality=coords?(p.geo_quality||'manual'):'missing';
 for(const key of ['categories','aliases','sources'] as const)if(Array.isArray(row[key]))p[key]=(row[key] as unknown[]).filter((x):x is string=>typeof x==='string');
 return {type:'Feature',properties:p,geometry:coords?{type:'Point',coordinates:coords}:null};
}
export type ParsedPlaces = Place[] & {skipped:number};
export function parseData(text:string,format:'csv'|'geojson'):ParsedPlaces {
 const points=Object.assign([] as Place[],{skipped:0});const ids=new Set<string>();
 function add(row:Record<string,unknown>|null,coordinates?:unknown){
  if(!row||typeof row.name!=='string'||!row.name.trim()||typeof row.category!=='string'||!row.category.trim()){points.skipped++;return;}
  const p=place(row,coordinates);
  if(ids.has(p.properties.id)){points.skipped++;return;}
  ids.add(p.properties.id);points.push(p);
 }
 if(format==='csv') {
  const parsed=Papa.parse<Record<string,string>>(text,{header:true,skipEmptyLines:'greedy',transformHeader:h=>h.trim()});
  if(parsed.errors.some(e=>e.type!=='FieldMismatch')||!['name','lat','lon','category'].every(k=>parsed.meta.fields?.includes(k)))throw new Error('invalid CSV');
  const invalidRows=new Set(parsed.errors.filter(e=>e.type==='FieldMismatch').map(e=>e.row));
  for(const [index,row] of parsed.data.entries()){
   if(invalidRows.has(index)){points.skipped++;continue;}
   add(row,[row.lon,row.lat]);
  }
 } else {
  const data=JSON.parse(text);
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw new Error('invalid GeoJSON');
  for(const f of data.features){
   if(f?.type!=='Feature'||!f.properties||(f.geometry!==null&&f.geometry?.type!=='Point')){points.skipped++;continue;}
   add(f.properties,f.geometry?.coordinates);
  }
 }
 if(!points.length)throw new Error('no valid places');
 return points;
}
export interface Filters { query:string; categories:Set<string>; direct:boolean; open:boolean; at:Date; extra?:Omit<Criteria,'query'|'categories'|'direct'|'isOpen'> } // lane-d: extra = subs, districts, flags, near, pinSocial
// lane-d: social services stay visible under any filter (see filters.ts); matches come first, kept social services last.
export function partitionPlaces(points:Place[],f:Filters):Partition {
 return partition(points,{...f.extra,query:f.query,categories:f.categories,direct:f.direct,isOpen:f.open?(p=>placeHours(p,f.at,f.categories).open):undefined});
}
export function filterPlaces(points:Place[],f:Filters):Place[] {
 const r=partitionPlaces(points,f);return [...r.matches,...r.pinned];
}
export function distance(a:Coordinate,b:Coordinate):number {
 const rad=Math.PI/180;const dlat=(b[1]-a[1])*rad;const dlon=(b[0]-a[0])*rad;
 const h=Math.sin(dlat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dlon/2)**2;
 return 6371000*2*Math.asin(Math.min(1,Math.sqrt(h)));
}
export function sortPlaces(points:Place[],location:Coordinate|null):Place[] {
 const hasDetails=(p:Place)=>Boolean(p.properties.name.trim()&&(p.properties.hours_text.trim()||p.properties.opening_hours.trim()));
 return [...points].sort((a,b)=>{
  const priority=Number(hasDetails(b))-Number(hasDetails(a));if(priority)return priority;
  if(location){
   const delta=(a.geometry?distance(location,a.geometry.coordinates):Infinity)-(b.geometry?distance(location,b.geometry.coordinates):Infinity);
   if(delta)return delta;
  }
  return a.properties.name.localeCompare(b.properties.name);
 });
}
export function parseValues(csv:string):Map<string,{value:number;label:string}> {
 const result=Papa.parse<Record<string,string>>(csv,{header:true,skipEmptyLines:'greedy'});
 if(result.errors.length||!['neighbourhood_code','value','label'].every(k=>result.meta.fields?.includes(k)))throw new Error('invalid values');
 return new Map(result.data.map(row=>{
  if(!row.neighbourhood_code||!row.value.trim()||!Number.isFinite(Number(row.value)))throw new Error('invalid value');
  return [String(Number(row.neighbourhood_code)),{value:Number(row.value),label:row.label}];
 }));
}
