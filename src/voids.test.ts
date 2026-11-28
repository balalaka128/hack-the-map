import { describe, it, expect } from 'vitest';
import { parseData } from './data';
import { openPlaces, voidGrid, summarize, stepOf, makeGrid } from './voids';
const csv='name,lat,lon,category,opening_hours\nFood A,41.38,2.17,food,Mo-Su 12:00-14:00\nFood B,41.40,2.20,food,Mo-Su 19:00-21:00\nToilet,41.39,2.18,toilet,24/7\nUnknown,41.39,2.19,food,';
const noon=new Date('2026-11-22T11:30:00Z'),night=new Date('2026-11-22T19:30:00Z');
describe('voids',()=>{
 const p=parseData(csv,'csv');
 it('counts only provably open places of the kind',()=>{
  expect(openPlaces(p,'food',noon)).toEqual([[2.17,41.38]]);
  expect(openPlaces(p,'food',night)).toEqual([[2.2,41.4]]);
  expect(openPlaces(p,'toilet',night)).toHaveLength(1);
  expect(openPlaces(p,'sleep',noon)).toHaveLength(0);
 });
 it('makes distance cells; no open place gives Infinity',()=>{
  const cells=voidGrid(p,'food',noon);expect(cells.length).toBeGreaterThan(10);
  expect(Math.min(...cells.map(c=>c.meters))).toBeLessThan(400);
  expect(voidGrid(p,'sleep',noon).every(c=>c.meters===Infinity)).toBe(true);
 });
 it('summarizes far land cells and steps',()=>{
  const s=summarize(voidGrid(p,'food',noon));expect(s.land).toBeGreaterThan(0);expect(s.far).toBeGreaterThan(0);expect(s.worstAt).not.toBeNull();
  expect(stepOf(300)).toBe(0);expect(stepOf(900)).toBe(1);expect(stepOf(1600)).toBe(2);expect(stepOf(3000)).toBe(3);expect(stepOf(9000)).toBe(4);expect(stepOf(Infinity)).toBe(4);
 });
 it('returns an empty grid without mapped places',()=>{expect(makeGrid([])).toEqual([]);});
});
