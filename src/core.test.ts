import { describe, it, expect } from 'vitest';
import { parseData, filterPlaces, sortPlaces, distance } from './data';
import { config, families, familyFor, categoryForPlace as _c } from './config';
import { getHours, madridWall, pickedDate } from './hours';
const csv='name,lat,lon,category,direct_access,opening_hours,address\n"Centre, A",41.38,2.17,food,true,Mo-Su 12:00-14:00,"Carrer, 2"\nOther,41.4,2.2,water,false,,Street';
describe('import',()=>{
 it('parses quoted CSV and booleans',()=>{const p=parseData(csv,'csv');expect(p).toHaveLength(2);expect(p[0].properties.name).toBe('Centre, A');expect(p[0].properties.direct_access).toBe(true);expect(p[1].properties.direct_access).toBe(false);});
 it('keeps missing coordinates out of map instead of coercing to zero',()=>{expect(parseData('name,lat,lon,category\nA,,,food','csv')[0].geometry).toBe(null);});
 it('rejects malformed data and missing fields',()=>{expect(()=>parseData('name,lat\na,41','csv')).toThrow();expect(()=>parseData('{"type":"FeatureCollection","features":[{}]}','geojson')).toThrow();});
 it('keeps stable ids on reordering',()=>{const a=parseData(csv,'csv');const b=parseData(csv.split('\n')[0]+'\n'+csv.split('\n').slice(1).reverse().join('\n'),'csv');expect(a[0].properties.id).toBe(b[1].properties.id);});
});
describe('Madrid opening hours independent of device timezone',()=>{
 it('uses CET in winter',()=>{expect(getHours('Mo-Su 12:00-14:00',new Date('2026-11-22T11:30:00Z')).open).toBe(true);expect(getHours('Mo-Su 12:00-14:00',new Date('2026-11-22T13:00:00Z')).open).toBe(false);});
 it('does not normalize Madrid time across a device DST gap',()=>{expect(madridWall(new Date('2026-03-08T01:30:00Z')).getHours()).toBe(2);expect(getHours('Mo-Su 02:00-03:00',new Date('2026-03-08T01:30:00Z')).open).toBe(true);});
 it('uses CEST in summer',()=>{expect(getHours('Mo-Su 12:00-14:00',new Date('2026-07-12T10:30:00Z')).open).toBe(true);});
 it('handles DST boundaries and overnight ranges',()=>{expect(madridWall(new Date('2026-03-29T01:30:00Z')).getHours()).toBe(3);expect(getHours('Sa 22:00-04:00',new Date('2026-03-29T01:30:00Z')).open).toBe(true);});
 it('returns unknown for missing and invalid schedules',()=>{expect(getHours('',new Date()).known).toBe(false);expect(getHours('nonsense!',new Date()).known).toBe(false);});
 it('finds the next change and the selected Sunday',()=>{const s=getHours('Mo-Fr 09:00-18:00',new Date('2026-11-22T12:00:00Z'));expect(s.open).toBe(false);expect(s.next?.getDay()).toBe(1);expect(s.next?.getHours()).toBe(9);expect(madridWall(pickedDate(0,'15:00',new Date('2026-11-20T00:00:00Z'))).getDay()).toBe(0);});
});
describe('filters and proximity',()=>{
 it('combines text, referral, category and hours',()=>{const p=parseData(csv,'csv');expect(filterPlaces(p,{query:'carrer',categories:new Set(['food']),direct:true,open:true,at:new Date('2026-11-22T11:30:00Z')})).toHaveLength(1);expect(filterPlaces(p,{query:'',categories:new Set(),direct:false,open:true,at:new Date('2026-11-22T15:00:00Z')})).toHaveLength(0);});
 it('sorts by distance with unmapped places last',()=>{const p=parseData(csv,'csv');p[1].properties.opening_hours='24/7';p.push({...p[0],geometry:null});expect(sortPlaces(p,[2.2,41.4])[0].properties.name).toBe('Other');expect(sortPlaces(p,[2.2,41.4])[2].geometry).toBe(null);expect(distance([2.17,41.38],[2.17,41.38])).toBe(0);});
});

describe('partial imports and multiple categories',()=>{
 it('skips rows missing name/category and reports the count',()=>{
  const p=parseData('name,lat,lon,category\n,41.38,2.17,food\nValid,41.38,2.17,food\nNo category,41.38,2.17,','csv');
  expect(p).toHaveLength(1);expect(p.skipped).toBe(2);
  const g=parseData(JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',geometry:null,properties:{name:'',category:'food'}},p[0]]}),'geojson');
  expect(g).toHaveLength(1);expect(g.skipped).toBe(1);
  expect(()=>parseData('name,lat,lon,category\n,41.38,2.17,food','csv')).toThrow();
 });
 it('finds any category and uses the first category for the map',async()=>{
  const {categoryForPlace}=await import('./config');const p=parseData(csv,'csv')[0];
  p.properties.categories=['water','food'];
  for(const category of p.properties.categories)expect(filterPlaces([p],{query:'',categories:new Set([category]),direct:false,open:false,at:new Date()})).toHaveLength(1);
  expect(categoryForPlace(p)?.key).toBe('water');expect(familyFor(categoryForPlace(p)!.family).color).toBe("#F2B53A");expect(categoryForPlace(p)?.family).toBe("basic");expect(categoryForPlace(p)?.icon).toBe('◉');
 });
});

it('skips CSV field-count errors rather than accepting a shifted row',()=>{
 const data=parseData('name,lat,lon,category\nValid,41.38,2.17,food\nBroken,41.38,2.17,food,unexpected','csv');
 expect(data).toHaveLength(1);expect(data.skipped).toBe(1);
});

it('sorts places with a name and hours first, alphabetically within groups',()=>{
 const points=parseData('name,lat,lon,category,hours_text,opening_hours\nZulu,41.38,2.17,food,Weekdays,\nBeta,41.4,2.2,food,,24/7\nAlpha,41.39,2.18,water,,\nDelta,41.39,2.18,water,,','csv');
 const before=points.map(p=>p.properties.name);
 expect(sortPlaces(points,null).map(p=>p.properties.name)).toEqual(['Beta','Zulu','Alpha','Delta']);
 expect(points.map(p=>p.properties.name)).toEqual(before);
});
it('uses distance within the priority groups when geolocation is available',()=>{
 const points=parseData('name,lat,lon,category,hours_text\nZulu,41.38,2.17,food,Weekdays\nBeta,41.4,2.2,food,Weekdays\nAlpha,41.38,2.17,water,','csv');
 expect(sortPlaces(points,[2.17,41.38]).map(p=>p.properties.name)).toEqual(['Zulu','Beta','Alpha']);
});
