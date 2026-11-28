import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseData } from './data';
import { currentWeekDate, dailyWindows, madridWall, placeHours } from './hours';
import { buildSheet, decodeSheetHash, encodeSheetHash, formatSheetDate, isoToday, type Area, type SheetSelection } from './sheet';
import type { Place,Properties } from './types';

const area:Area={code:'1',name:'el Raval',district:'Ciutat Vella',centroid:[2.17,41.38]};
const selection:SheetSelection={lang:'ar',areaCode:'1',needs:['food','rest'],start:'2026-11-28'};
function place(name:string,hours:string,properties:Partial<Properties>={},lat:number|null=41.38):Place {
 return {type:'Feature',geometry:lat===null?null:{type:'Point',coordinates:[2.17,lat]},
  properties:{id:name,name,address:name,category:'food',subcategory:'',district:'',neighbourhood:'',hours_text:hours,opening_hours:hours,
   source:'arrels-guia',source_url:'',updated_at:'2026-11-18',notes:'',phone:'',geo_quality:'address',direct_access:true,
   needs:['food'],audience:'',referral_limit:'',hours_status:hours?'parsed':'unknown',needs_appointment:false,...properties}};
}

describe('Madrid dates and daily intervals',()=>{
 it('uses the Madrid date and the Monday of the current week across a calendar year',()=>{
  expect(isoToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  expect(madridWall(currentWeekDate(1,'00:00',new Date('2027-01-03T21:00:00Z'))).toISOString()).toBe('2026-12-28T00:00:00.000Z');
 });
 it('excludes the missing spring hour, includes night carry-over and clips full days at midnight',()=>{
  const sunday=dailyWindows('2026-03-29');
  expect(sunday('Su 02:00-03:00')).toEqual([]);
  expect(sunday('Sa 22:00-04:00')).toEqual(['00:00–04:00']);
  expect(sunday('24/7')).toEqual(['00:00–24:00']);
  expect(dailyWindows('2026-10-25')('Su 02:15-02:45')).toEqual(['02:15–02:45']);
 });
 it('keeps precise minutes, breaks, public holidays, seasonal and unknown exceptions',()=>{
  const friday=dailyWindows('2026-11-27');
  expect(friday('Fr 09:07-10:31,13:45-16:25')).toEqual(['09:07–10:31','13:45–16:25']);
  expect(friday('Mo-Fr 09:00-16:00; Fr unknown')).toEqual([]);
  expect(friday('Jun-Aug Mo-Fr 10:00-12:00')).toEqual([]);
  expect(friday('sunrise-sunset')).toEqual([]);
  for(const holiday of ['2026-09-11','2026-09-24']){
   expect(dailyWindows(holiday)('Mo-Fr 08:00-16:00; Sa,Su,PH 13:00-15:00')).toEqual(['13:00–15:00']);
   expect(dailyWindows(holiday)('Mo-Fr 08:00-16:00; PH off')).toEqual([]);
  }
 });
 it('formats Arabic weekday and date with Latin digits',()=>{
  const formatted=formatSheetDate('2026-11-28','ar',{weekday:'long',day:'numeric'});
  expect(formatted).toContain('28');
  expect(formatted).toContain('السبت');
 });
});

describe('sheet selection and data',()=>{
 it('round trips compact links and validates the area, language, needs and actual calendar date',()=>{
  expect(encodeSheetHash(selection)).toBe('#s=ar.1.food,rest.2026-11-28');
  expect(decodeSheetHash(encodeSheetHash(selection),[area])).toEqual({...selection,showDrugUse:false});
  const optIn={...selection,showDrugUse:true};
  expect(encodeSheetHash(optIn)).toBe('#s=ar.1.food,rest.2026-11-28.d');
  expect(decodeSheetHash(encodeSheetHash(optIn),[area])).toEqual(optIn);
  expect(decodeSheetHash(encodeSheetHash({...selection,showDrugUse:false}),[area])).toEqual({...selection,showDrugUse:false});
  expect(decodeSheetHash('#s=ar.1.food.2026-11-28.x',[area])).toBeNull();
  expect(decodeSheetHash('#s=ca.1..2028-02-29',[area])?.needs).toEqual([]);
  for(const hash of ['#sheet','#s=ar.1.food.2026-02-29','#s=eu.1.food.2026-11-28','#s=en.74.women.2026-11-28','#s=en.1.women,city.2026-11-28']){
   expect(decodeSheetHash(hash,[area])).toBeNull();
  }
 });
 it('preserves the manual status, service-specific hours, need tags and appointment through parseData',()=>{
  const data=place('A','24/7',{needs:['health','hygiene'],hours_status:'manual',need_hours:{health:'24/7'},needs_appointment:true,appointment_hours:{health:['24/7']}});
  expect(parseData(JSON.stringify({type:'FeatureCollection',features:[data]}),'geojson')[0]).toEqual(data);
 });
 it('shows only actual opening intervals for each service and each date; puts unknown sites below the days',()=>{
  const known=place('A','24/7',{needs:['food','rest'],need_hours:{food:'Sa 12:15-14:30'}});
  const unknown=place('B','24/7',{hours_status:'unknown'});
  const city=place('Library','24/7',{source:'opendata-bcn',needs:['food','charge'],updated_at:'2027-01-01'});
  const soass=place('Servei d’Orientació i Atenció al Sensellarisme (SOASS)','',{needs:['papers'],updated_at:'2026-11-21',hours_text:'amb cita'});
  const result=buildSheet([known,unknown,city,soass],area,{...selection,needs:['food','rest','charge']});
  expect(result.days.map(d=>d.date)).toEqual(['2026-11-28','2026-11-29','2026-11-30']);
  expect(result.days.map(d=>d.groups[0].rows.map(r=>r.windows))).toEqual([[['12:15–14:30']],[],[]]);
  expect(result.days.every(d=>!d.groups[1].rows.length && d.groups[2].rows[0].place===city)).toBe(true);
  expect(result.unknownRows.map(r=>r.place)).toEqual([known,unknown]);
  expect(result.unknownRows[0].needs).toEqual(['rest']);
  expect(result.papers).toEqual(soass);
  expect(result.guideDate).toBe('2026-11-21');
 });
 it('keeps a service without its own confirmed hours in the unknown section when selected alone',()=>{
  const site=place('Centre','24/7',{needs:['hygiene','rest'],need_hours:{hygiene:'24/7'}});
  const result=buildSheet([site],area,{...selection,needs:['rest']});
  expect(result.days.every(d=>!d.groups[0].rows.length)).toBe(true);
  expect(result.unknownRows).toMatchObject([{place:site,needs:['rest']}]);
 });
 it('keeps the Tuesday supper listed on a second Metzineres food card, separately from hygiene',()=>{
  const lunch='Mo,We,Th,Fr 14:00-21:00';
  const supper='Mo,We,Th,Fr 14:00-21:00; Tu 18:00-21:00';
  const item=place('Metzineres',lunch,{
   needs:['food','hygiene'],need_hours:{food:[lunch,supper],hygiene:'Tu 18:00-20:00'}
  },41.3801);
  const places=parseData(JSON.stringify({type:'FeatureCollection',features:[item]}),'geojson');
  const {days}=buildSheet(places,area,{...selection,start:'2026-11-24',needs:['food','hygiene']});
  expect(days[0].groups.map(group=>group.rows.map(row=>row.windows))).toEqual([[['18:00–21:00']],[['18:00–20:00']]]);
  expect(days[0].groups[0].rows[0].walkMinutes).toBe(5);
  expect(days[1].groups[0].rows).toHaveLength(1);
 });
 it('counts only confirmed services under each map filter and matches the sheet for overlapping food cards',()=>{
  const entree='Mo,We,Th,Fr 14:00-21:00';
  const p=place('Metzineres',entree,{categories:['food','hygiene','rest','info'],needs:['food','rest','hygiene','papers'],
   need_hours:{food:[entree,'Tu 18:00-21:00'],hygiene:'Tu 18:00-20:00',papers:'Tu 12:00-14:00'}});
  const tuesday=new Date('2026-11-24T19:30:00Z'); // Barcelona 20:30
  expect(placeHours(p,tuesday)).toEqual({known:true,open:true});
  expect(placeHours(p,tuesday,new Set(['food'])).open).toBe(true);
  expect(placeHours(p,tuesday,new Set(['hygiene']))).toMatchObject({known:true,open:false});
  expect(placeHours(p,tuesday,new Set(['info']))).toMatchObject({known:true,open:false});
  expect(placeHours(p,tuesday,new Set(['rest']))).toEqual({known:false,open:false});
  const oldImport=place('Imported','24/7',{source:'manual'});
  expect(placeHours(oldImport,tuesday,new Set(['food'])).open).toBe(true);
 });
 it('chooses earliest open duplicate by need and day, then ranks the nearest three',()=>{
  const a=place('Late','Sa 16:00-18:00',{address:'C/ Joaquín Costa, 54 baixos'});
  const b=place('Breakfast','Sa 08:00-09:00; Su 07:30-08:00',{address:'Carrer de Joaquim Costa, 54'});
  const c=place('BREAKFAST','Su 07:00-08:00',{address:'other'},41.3801);
  const d=place('D','24/7',{},41.39);
  const e=place('E','24/7',{},41.387);
  const f=place('F','24/7',{},null);
  const u=place('U','',{address:b.properties.address});
  const {days,unknownRows}=buildSheet([a,c,u,b,d,e,f],area,selection);
  expect(unknownRows).toEqual([]);
  expect(days[0].groups[0].rows.map(r=>r.place)).toEqual([b,e,d]);
  expect(days[1].groups[0].rows.map(r=>r.place)).toEqual([c,e,d]);
  expect(days[2].groups[0].rows.map(r=>r.walkMinutes)).toEqual([15,20]);
 });
 it('applies the inclusive 45-minute cutoff before rounding; otherwise selects one nearest open site',()=>{
  const atMinutes=(name:string,minutes:number)=>place(name,'24/7',{},area.centroid[1]+minutes*75/1.3/(6371000*Math.PI/180));
  const near=atMinutes('Near',44.999),edge=atMinutes('Edge',45),beyond=atMinutes('Beyond',45.001),far=atMinutes('Far',64);
  const unmapped=place('Address only','24/7',{},null);
  const rows=(points:Place[])=>buildSheet(points,area,selection).days[0].groups[0].rows;
  expect(rows([far,unmapped,beyond,edge,near]).map(r=>r.place)).toEqual([near,edge]);
  expect(rows([far,unmapped,beyond]).map(r=>[r.place,r.walkMinutes])).toEqual([[beyond,45]]);
  expect(rows([unmapped]).map(r=>r.walkMinutes)).toEqual([null]);
  expect(rows([])).toEqual([]);
 });
 it('scopes appointments to the selected time window even when a merged card has an appointment flag',()=>{
  const morning='Mo 08:00-10:00',afternoon='Mo,Tu 12:00-14:00';
  const merged=place('Mixed',morning,{needs_appointment:true,need_hours:{food:[morning,afternoon]},appointment_hours:{food:[afternoon]}});
  const days=buildSheet([merged],area,{...selection,start:'2026-11-23'}).days;
  expect(days[0].groups[0].rows[0].needsAppointment).toBe(false);
  expect(days[1].groups[0].rows[0].needsAppointment).toBe(true);
  const old=place('Single service','24/7',{needs_appointment:true});
  expect(buildSheet([old],area,selection).days[0].groups[0].rows[0].needsAppointment).toBe(true);
 });
 it('filters restricted service windows before deduplication and ranking, keeping labels on the selected service',()=>{
  const morning='Sa 07:00-09:00',lunch='Sa 12:00-14:00';
  const centre=place('Shared centre',morning,{audience:'women',referral_limit:'3_days_year',
   need_hours:{food:[morning,lunch]},service_access:{food:{
    [morning]:{audiences:['women','drug_use'],referral_limit:''},
    [lunch]:{audiences:[],referral_limit:'3_days_year'}
   }}});
  const restricted=place('Restricted','24/7',{audience:'drug_use',address:centre.properties.address});
  const open=place('General','24/7',{},41.39);
  const points=parseData(JSON.stringify({type:'FeatureCollection',features:[centre,restricted,open]}),'geojson');
  const food=(selected:SheetSelection)=>buildSheet(points,area,selected).days[0].groups[0].rows;
  expect(food(selection).map(r=>[r.place.properties.name,r.windows,r.audiences,r.referralLimit])).toEqual([
   ['Shared centre',['12:00–14:00'],[],'3_days_year'],['General',['00:00–24:00'],[],'']
  ]);
  const withoutDuplicate=(selected:SheetSelection)=>buildSheet([points[0]],area,selected).days[0].groups[0].rows[0];
  expect(withoutDuplicate({...selection,showDrugUse:true}).windows).toEqual(['12:00–14:00']);
  expect(withoutDuplicate({...selection,needs:['food','women']}).windows).toEqual(['12:00–14:00']);
  expect(withoutDuplicate({...selection,needs:['food','women'],showDrugUse:true})).toMatchObject({
   windows:['07:00–09:00'],audiences:['women','drug_use'],referralLimit:''
  });
 });
 it('keeps unknown services with different access conditions distinct and never lists excluded known hours as unknown',()=>{
  const placeWithUnknown=place('Centre','Sa 07:00-10:00',{needs:['food','rest','women'],audience:'drug_use',
   need_hours:{food:'Sa 07:00-10:00'},service_access:{
    food:{'':{audiences:[],referral_limit:''}},rest:{'':{audiences:['women'],referral_limit:'3_days_year'}}
   }});
  const restricted=place('Hidden','24/7',{audience:'drug_use'});
  const unknownRestricted=place('Hidden unknown','',{audience:'women'});
  const places=[placeWithUnknown,restricted,unknownRestricted];
  const result=buildSheet(places,area,selection);
  expect(result.days[0].groups[0].rows).toEqual([]);
  expect(result.unknownRows).toMatchObject([{place:placeWithUnknown,needs:['food'],audiences:[],referralLimit:''}]);
  const women=buildSheet(places,area,{...selection,needs:['food','rest','women']});
  expect(women.unknownRows.filter(r=>r.place===placeWithUnknown)).toMatchObject([
   {needs:['food'],audiences:[],referralLimit:''},{needs:['rest'],audiences:['women'],referralLimit:'3_days_year'}
  ]);
  const optedIn=buildSheet(places,area,{...selection,showDrugUse:true});
  expect(optedIn.days[0].groups[0].rows.map(r=>r.audiences)).toEqual([['drug_use'],['drug_use']]);
  expect(optedIn.unknownRows).toEqual([]);
 });
 it('retains the published Santa Anna breakfast, Meridiana rest and shower, and Wednesday ARD clothing service',()=>{
  const data=parseData(readFileSync(new URL('../public/data/points.geojson',import.meta.url),'utf8'),'geojson');
  const service=(id:string,need:'food'|'hygiene'|'rest',showDrugUse=false)=>{
   const points=data.filter(p=>p.properties.id===id);
   return buildSheet(points,area,{...selection,needs:[need],start:'2026-11-25',showDrugUse}).days[0].groups[0].rows[0];
  };
  expect(service('arrels-90daa1706ce4dd11233c','food')).toMatchObject({windows:['08:30–09:45'],needsAppointment:true});
  expect(service('arrels-42e20f3f9dd6e9e9ed3b','rest')).toMatchObject({windows:['09:00–19:00'],needsAppointment:false});
  expect(service('arrels-42e20f3f9dd6e9e9ed3b','hygiene')).toMatchObject({windows:['09:00–11:00'],needsAppointment:true});
  expect(service('arrels-5c1ef4bac4dd239d1eb4','hygiene')).toBeUndefined();
  expect(service('arrels-5c1ef4bac4dd239d1eb4','hygiene',true)).toMatchObject({windows:['07:30–10:30','14:30–17:30'],needsAppointment:true,audiences:['drug_use']});
  const metzineres=data.filter(p=>p.properties.name==='Metzineres');
  const tuesdayFood=(needs:SheetSelection['needs'],showDrugUse:boolean)=>buildSheet(metzineres,area,
   {...selection,start:'2026-11-24',needs,showDrugUse}).days[0].groups[0].rows;
  expect(tuesdayFood(['food'],true)).toEqual([]);
  expect(tuesdayFood(['food','women'],false)).toEqual([]);
  expect(tuesdayFood(['food','women'],true)).toMatchObject([{windows:['18:00–21:00'],audiences:['drug_use','women']}]);
  const canteen=data.find(p=>p.properties.name==='Menjador social del Paral·lel'&&p.properties.source==='arrels-guia')!;
  expect(service(canteen.properties.id,'food')).toMatchObject({referralLimit:'3_days_year',audiences:[]});
 });
});

import { buildRoute, buildWhatsAppText, whatsAppUrl } from './route';
import type { SheetDay } from './sheet';

describe('day route',()=>{
 const row=(name:string,windows:string[],walk=10)=>({place:place(name,''),windows,walkMinutes:walk,needsAppointment:false,audiences:[],referralLimit:'' as const});
 const day=(groups:SheetDay['groups']):SheetDay=>({date:'2026-11-28',groups});
 it('orders steps by time and keeps visits apart',()=>{
  const steps=buildRoute(day([
   {need:'food',rows:[row('Menjador',['13:00–15:00'])]},
   {need:'hygiene',rows:[row('Dutxa',['09:00–12:00'])]},
   {need:'rest',rows:[row('Descans',['09:30–17:00'])]}
  ]));
  expect(steps.map(s=>s.need)).toEqual(['hygiene','rest','food']);
  expect(steps.map(s=>s.arrive)).toEqual(['09:00','09:45','13:00']);
  expect(steps.every(s=>s.fits)).toBe(true);
 });
 it('skips a need that has nothing open and does not fail',()=>{
  const steps=buildRoute(day([{need:'food',rows:[]},{need:'rest',rows:[row('Descans',['10:00–12:00'])]}]));
  expect(steps.map(s=>s.need)).toEqual(['rest']);
 });
 it('handles one need and no places at all',()=>{
  const one=buildRoute(day([{need:'food',rows:[row('A',['12:00–14:00'])]}]));
  expect(one).toHaveLength(1);
  expect(one[0].arrive).toBe('12:00');
  expect(buildRoute(day([]))).toEqual([]);
  expect(buildRoute(day([{need:'food',rows:[]}]))).toEqual([]);
 });
 it('uses another place when the nearest leaves no free slot',()=>{
  const steps=buildRoute(day([
   {need:'hygiene',rows:[row('Dutxa',['09:00–10:00'])]},
   {need:'food',rows:[row('Prop',['09:00–10:00']),row('Lluny',['11:00–13:00'],30)]}
  ]));
  expect(steps.map(s=>s.place.properties.name)).toEqual(['Dutxa','Lluny']);
  expect(steps[1].arrive).toBe('11:00');
 });
 it('overlaps only when there is no other way',()=>{
  const steps=buildRoute(day([
   {need:'hygiene',rows:[row('A',['09:00–09:30'])]},
   {need:'food',rows:[row('B',['09:00–09:30'])]}
  ]));
  expect(steps).toHaveLength(2);
  expect(steps.some(s=>!s.fits)).toBe(true);
 });
 it('builds a short WhatsApp text with a link and encodes it',()=>{
  const steps=buildRoute(day([
   {need:'hygiene',rows:[row('Dutxa',['09:00–12:00'])]},
   {need:'food',rows:[row('Menjador',['13:00–15:00'])]}
  ]));
  const link='https://htm-mapa.vercel.app/#s=en.1.food,hygiene.2026-11-28';
  const text=buildWhatsAppText(steps,{routeTitle:'My day'},'Saturday, 28 November',link);
  expect(text).toBe(`My day · Saturday, 28 November\n🚿 09:00 Dutxa, Dutxa\n🍽️ 13:00 Menjador, Menjador\n${link}`);
  expect(whatsAppUrl(text).startsWith('https://wa.me/?text=')).toBe(true);
  expect(decodeURIComponent(whatsAppUrl(text).slice('https://wa.me/?text='.length))).toBe(text);
 });
 it('keeps the WhatsApp text within 600 characters',()=>{
  const long=Array.from({length:9},(_,i)=>({need:(['food','rest','hygiene','charge','storage','women','dog','papers','health'] as const)[i],
   rows:[row('Un nom molt llarg de centre '+i+' '.repeat(1)+'x'.repeat(30),[`${String(8+i).padStart(2,'0')}:00–${String(9+i).padStart(2,'0')}:30`])]}));
  const steps=buildRoute(day(long));
  const text=buildWhatsAppText(steps,{routeTitle:'My day'},'Saturday, 28 November','https://htm-mapa.vercel.app/#s=en.1.food.2026-11-28');
  expect(text.length).toBeLessThanOrEqual(600);
  expect(text.endsWith('2026-11-28')).toBe(true);
 });
});
