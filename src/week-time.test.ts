import { expect, it } from 'vitest';
import { countGuide, slotFor, wallSlot } from './week-time';
import { parseData } from './data';
import { getHours, currentWeekDate, madridWall } from './hours';

it('round-trips all 336 half-hours in the current Madrid week', () => {
  for (let slot = 0; slot < 336; slot++) {
    const {day, time} = wallSlot(slot);
    expect(slotFor(day, time)).toBe(slot);
  }
  expect(wallSlot(0)).toEqual({day:1, time:'00:00'});
  expect(wallSlot(335)).toEqual({day:0, time:'23:30'});
  expect(madridWall(currentWeekDate(1, '00:00', new Date('2026-11-22T12:00Z'))).getDate()).toBe(16);
});

it('counts known, open and unknown guide places within active categories, including unmapped places', () => {
  const places = parseData('name,lat,lon,source,category,opening_hours\nA,,,arrels-guia,food,24/7\nB,,,arrels-guia,food,Mo 12:00-13:00\nC,,,arrels-guia,food,\nD,,,opendata-bcn,food,24/7\nE,,,arrels-guia,rest,24/7','csv');
  const instant = new Date('2026-11-22T15:00Z');
  expect(countGuide(places, new Set(['food']), p => getHours(p.properties.opening_hours,instant))).toEqual({open:1,total:2,unknown:1});
});
