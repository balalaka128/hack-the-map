import { distance, normalize } from './data';
import { dailyWindows, madridWall } from './hours';
import type { Place, Need, Coordinate, Audience, ReferralLimit } from './types';
import { config } from './config';

export type { Need, Audience, ReferralLimit };
export const NEEDS=['food','rest','hygiene','charge','storage','women','dog','papers','health'] as const;
export const SHEET_LANGUAGES=['es','ca','en','fr','ar','ro','ur'] as const;
export type SheetLang=typeof SHEET_LANGUAGES[number];
export interface Area {code:string;name:string;district:string;centroid:Coordinate}
export interface SheetSelection {lang:SheetLang;areaCode:string;needs:Need[];start:string;showDrugUse?:boolean}
interface SheetAccess {audiences:Audience[];referralLimit:ReferralLimit}
export interface SheetRow extends SheetAccess {place:Place;windows:string[];walkMinutes:number|null;needsAppointment:boolean}
export interface UnknownRow extends SheetAccess {place:Place;needs:Need[]}
export interface SheetDay {date:string;groups:{need:Need;rows:SheetRow[]}[]}
export interface Sheet {days:SheetDay[];unknownRows:UnknownRow[];papers:Place|null;guideDate:string}

export function isoToday(now=new Date()):string {
 return madridWall(now).toISOString().slice(0,10);
}
export function addDays(iso:string,n:number):string {
 const date=new Date(iso+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+n);
 return date.toISOString().slice(0,10);
}
export function formatSheetDate(iso:string,lang:SheetLang,options:Intl.DateTimeFormatOptions={dateStyle:'long'}):string {
 return new Intl.DateTimeFormat(lang==='ar'?'ar-u-nu-latn':lang,{...options,timeZone:config.timezone}).format(new Date(iso+'T12:00:00Z'));
}
export function encodeSheetHash({lang,areaCode,needs,start,showDrugUse}:SheetSelection):string {
 return `#s=${lang}.${areaCode}.${[...new Set(needs)].join(',')}.${start}${showDrugUse?'.d':''}`;
}
export function decodeSheetHash(hash:string,areas:Area[]):SheetSelection|null {
 const match=/^#s=([a-z]{2})\.(\d{1,2})\.([a-z,]*)\.(\d{4}-\d{2}-\d{2})(\.d)?$/.exec(hash);
 if(!match)return null;
 const [,lang,areaCode,keys,start,optIn]=match;
 if(!SHEET_LANGUAGES.some(l=>l===lang)||!areas.some(a=>a.code===areaCode))return null;
 const needs=keys?keys.split(','):[];
 if(needs.some(k=>!NEEDS.some(n=>n===k)))return null;
 const date=new Date(start+'T12:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==start||start>'9999-12-29')return null;
 return {lang:lang as SheetLang,areaCode,needs:[...new Set(needs)] as Need[],start,showDrugUse:Boolean(optIn)};
}

const normalizedName=(name:string)=>normalize(name).replace(/[’‘ꞌˈ']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function normalizedAddress(address:string):string {
 return normalize(address)
  .replace(/\b(?:carrer|calle|c(?=[./\s]))[./]?\s*/g,' ')
  .replace(/\b(?:avinguda|avenida|av)\b/g,'av')
  .replace(/\bd['’](?:en\b)?|\b(?:de|del|baixos)\b/g,' ')
  .replace(/\bjoaquin\b/g,'joaquim')
  .replace(/[^a-z0-9]+/g,' ').trim();
}

interface Candidate extends SheetAccess {
 place:Place; schedule:string; address:string; name:string; walkingTime:number;
}
function sameSite(a:Candidate,b:Candidate):boolean {
 return a.place.properties.id===b.place.properties.id || Boolean(a.address && a.address===b.address) ||
  Boolean(a.name && a.name===b.name && a.place.geometry && b.place.geometry &&
   distance(a.place.geometry.coordinates,b.place.geometry.coordinates)<=50);
}
function candidatesFor(points:Place[],area:Area,need:Need,selection:SheetSelection):Candidate[][] {
 const groups:Candidate[][]=[];
 for(const place of points) {
  const p=place.properties;
  if(!p.needs.includes(need))continue;
  if(p.source!==(need==='charge'?'opendata-bcn':'arrels-guia'))continue;
  const schedule=p.need_hours===undefined?p.opening_hours:p.need_hours[need];
  const schedules=p.hours_status==='unknown'||!schedule?[]:[schedule].flat().filter(Boolean);
  const rules=p.service_access?.[need];
  // A merged centre may also have an unverified general service alongside
  // confirmed times restricted to another audience.
  if(!schedules.length||rules?.[''])schedules.push('');
  // 4.5 km/h = 75 metres per minute. Compare the unrounded estimate to the radius.
  const walkingTime=place.geometry?distance(area.centroid,place.geometry.coordinates)*1.3/75:Infinity;
  const base={place,address:normalizedAddress(p.address),name:normalizedName(p.name),walkingTime};
  const group:Candidate[]=[];
  for(const schedule of schedules){
   const rule=rules?.[schedule];
   const audiences=rule?.audiences??(p.audience?[p.audience]:[]);
   if(audiences.includes('drug_use')&&!selection.showDrugUse)continue;
   if(audiences.includes('women')&&!selection.needs.includes('women'))continue;
   group.push({...base,schedule,audiences,referralLimit:rule?.referral_limit??p.referral_limit});
  }
  if(!group.length)continue;
  // One variant can join a name match to a different address match.
  for(let i=groups.length-1;i>=0;i--){
   if(groups[i].some(candidate=>sameSite(candidate,group[0])))group.push(...groups.splice(i,1)[0]);
  }
  groups.push(group);
 }
 return groups;
}
const nearest=(a:Candidate,b:Candidate)=>a.walkingTime-b.walkingTime||a.place.properties.name.localeCompare(b.place.properties.name,'ca');
function roundedWalk(minutes:number):number|null {
 if(!Number.isFinite(minutes))return null;
 if(minutes===0)return 0;
 return Math.max(5,5*Math.round(minutes/5));
}

export function buildSheet(points:Place[],area:Area,selection:SheetSelection):Sheet {
 const groups=selection.needs.map(need=>({need,sites:candidatesFor(points,area,need,selection)}));
 const days:SheetDay[]=Array.from({length:3},(_,index)=>{
  const date=addDays(selection.start,index);
  const windowsFor=dailyWindows(date);
  return {date,groups:groups.map(({need,sites})=>{
   const entries:{candidate:Candidate;windows:string[]}[]=[];
   for(const site of sites){
    const open=site.map(candidate=>({candidate,windows:windowsFor(candidate.schedule)}))
     .filter(entry=>entry.windows.length);
    open.sort((a,b)=>a.windows[0].localeCompare(b.windows[0])||nearest(a.candidate,b.candidate));
    if(open.length)entries.push(open[0]);
   }
   entries.sort((a,b)=>nearest(a.candidate,b.candidate));
   const nearby=entries.filter(entry=>entry.candidate.walkingTime<=45);
   const recommended=nearby.length?nearby.slice(0,3):entries.slice(0,1);
   const rows=recommended.map(({candidate,windows})=>{
    const {schedule,audiences,referralLimit}=candidate;
    const p=candidate.place.properties;
    const needsAppointment=p.appointment_hours===undefined?p.needs_appointment:
     Boolean(p.appointment_hours[need]?.includes(schedule));
    return {place:candidate.place,windows,walkMinutes:roundedWalk(candidate.walkingTime),needsAppointment,audiences,referralLimit};
   });
   return {need,rows};
  })};
 });
 const unknown:{candidate:Candidate;needs:Need[]}[]=[];
 for(const {need,sites} of groups){
  if(need==='charge')continue;
  for(const site of sites) {
   if(site.some(c=>c.schedule))continue;
   const first=[...site].sort((a,b)=>a.audiences.length-b.audiences.length||nearest(a,b))[0];
   // Different services at this address may need different warning labels.
   const existing=unknown.find(({candidate})=>sameSite(candidate,first)
    &&candidate.referralLimit===first.referralLimit&&candidate.audiences.length===first.audiences.length
    &&candidate.audiences.every(a=>first.audiences.includes(a)));
   if(existing)existing.needs.push(need);
   else unknown.push({candidate:first,needs:[need]});
  }
 }
 const guide=points.filter(p=>p.properties.source==='arrels-guia');
 const papers=guide.find(p=>normalizedName(p.properties.name).includes('servei dorientacio i atencio al sensellarisme'))??null;
 const guideDate=guide.reduce((latest,p)=>p.properties.updated_at>latest?p.properties.updated_at:latest,'');
 const unknownRows=unknown.sort((a,b)=>nearest(a.candidate,b.candidate)).map(({candidate,needs})=>({
  place:candidate.place,needs,audiences:candidate.audiences,referralLimit:candidate.referralLimit
 }));
 return {days,unknownRows,papers,guideDate};
}
