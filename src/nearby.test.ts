import { describe, it, expect } from 'vitest';
import { parseData } from './data';
import { nearbyOpen, districtCentres } from './nearby';
const csv='name,lat,lon,category,opening_hours,address,district\nFar open,41.40,2.20,food,Mo-Su 00:00-24:00,A,Gràcia\nNear open,41.381,2.171,food,Mo-Su 00:00-24:00,B,Eixample\nNear closed,41.3805,2.1705,food,Mo-Su 03:00-04:00,C,Eixample\nNo hours,41.3806,2.1706,food,,D,Eixample\nMid open,41.39,2.18,food,Mo-Su 00:00-24:00,E,Gràcia';
const at=new Date('2026-11-22T11:30:00Z');
describe('nearby open',()=>{
 it('sorts open places by distance and drops closed and unknown',()=>{
  const r=nearbyOpen(parseData(csv,'csv'),[2.17,41.38],at);
  expect(r.map(x=>x.place.properties.name)).toEqual(['Near open','Mid open','Far open']);
  expect(r[0].meters).toBeLessThan(r[1].meters);expect(r.every(x=>x.state.open)).toBe(true);
 });
 it('skips unmapped places and respects the limit',()=>{
  const p=parseData(csv,'csv');p.push({...p[0],geometry:null});
  expect(nearbyOpen(p,[2.17,41.38],at)).toHaveLength(3);expect(nearbyOpen(p,[2.17,41.38],at,1)).toHaveLength(1);
 });
 it('changes with the time of day',()=>{expect(nearbyOpen(parseData(csv,'csv'),[2.17,41.38],new Date('2026-11-22T02:30:00Z')).map(x=>x.place.properties.name)).toContain('Near closed');});
 it('builds district centres for people without geolocation',()=>{
  const c=districtCentres(parseData(csv,'csv'));expect([...c.keys()]).toEqual(['Eixample','Gràcia']);expect(c.get('Gràcia')![1]).toBeCloseTo(41.395,3);
 });
});
