import { describe, expect, it } from 'vitest';
import { families } from './config';
import { backdropSvg, hoursText, localWeekdays, mapSvg, makeProjection, MAP_MM, MAX_ITEMS, niceScale, numberBadge, numberItems, onlineLabel, paginate, PAGE_CAP, spreadPins, updatedDate, type DistrictCollection, type PrintItem } from './print';
import type { Place } from './types';

function place(id: string, category: string, lon: number | null, lat = 41.39, updated = '2026-11-18'): Place {
  return {
    type: 'Feature', geometry: lon === null ? null : { type: 'Point', coordinates: [lon, lat] },
    properties: {
      id, name: id, address: '', category, subcategory: '', district: '', neighbourhood: '', hours_text: '', opening_hours: '', direct_access: true,
      phone: '', notes: '', source: 'arrels-guia', source_url: '', updated_at: updated, geo_quality: '', hours_status: 'unknown', needs_appointment: false,
      needs: [], audience: '', referral_limit: ''
    }
  };
}
const item = (n: number, p: Place): PrintItem => ({ n, place: p, glyph: p.properties.category });

describe('print paging', () => {
  it('splits into pages of the size cap', () => {
    expect(paginate([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(paginate([], 12)).toEqual([]);
    expect(PAGE_CAP.A4).toBe(12);
  });
  it('numbers places from 1 and keeps at most MAX_ITEMS', () => {
    const places = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => place('p' + i, 'food', 2.17));
    const items = numberItems(places, p => p.properties.category);
    expect(items).toHaveLength(MAX_ITEMS);
    expect(items[0].n).toBe(1);
    expect(items[items.length - 1].n).toBe(MAX_ITEMS);
  });
  it('finds the latest update date and shortens the link', () => {
    expect(updatedDate([item(1, place('a', 'food', 2, 41, '2026-10-01')), item(2, place('b', 'food', 2, 41, '2026-11-18'))])).toBe('2026-11-18');
    expect(onlineLabel('https://example.org/app/')).toBe('example.org/app');
  });
});

describe('static map', () => {
  it('puts the middle of the places in the middle of the box and north up', () => {
    const proj = makeProjection([[2.16, 41.38], [2.18, 41.4]], 190, 92, 8);
    const [cx, cy] = proj.toMM([2.17, 41.39]);
    expect(cx).toBeCloseTo(95, 1);
    expect(cy).toBeCloseTo(46, 1);
    expect(proj.toMM([2.17, 41.4])[1]).toBeLessThan(proj.toMM([2.17, 41.38])[1]);
    expect(proj.toMM([2.18, 41.39])[0]).toBeGreaterThan(proj.toMM([2.16, 41.39])[0]);
  });
  it('keeps street context for a single place', () => {
    const proj = makeProjection([[2.17, 41.39]], 190, 92, 8);
    expect(proj.metresPerMM).toBeGreaterThan(3);
    expect(proj.view[0]).toBeLessThan(2.17);
  });
  it('separates overlapping pins and keeps them inside the box', () => {
    const f = families[0];
    const pins = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, x: 50, y: 30, tx: 50, ty: 30, family: f }));
    const out = spreadPins(pins, 4, 100, 60);
    for (let i = 0; i < out.length; i++) {
      expect(out[i].x).toBeGreaterThanOrEqual(4);
      expect(out[i].x).toBeLessThanOrEqual(96);
      for (let j = i + 1; j < out.length; j++) expect(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y)).toBeGreaterThan(7);
    }
    expect(out[0].tx).toBe(50);
  });
  it('picks a scale bar between 14 mm and a readable length', () => {
    const s = niceScale(5);
    expect(s.metres).toBe(100);
    expect(s.mm).toBe(20);
  });
  it('draws a numbered pin in the family shape for every place with a position', () => {
    const items = [item(1, place('a', 'food', 2.17)), item(2, place('b', 'health', 2.172)), item(3, place('c', 'info', null))];
    const svg = mapSvg(items, undefined, 'A4', false);
    expect(svg).toContain(families.find(f => f.key === 'basic')!.path);
    expect(svg).toContain(families.find(f => f.key === 'health')!.path);
    expect(svg).toContain('>1</text>');
    expect(svg).toContain('>2</text>');
    expect(svg).not.toContain('>3</text>');
    expect(svg).not.toContain('<polyline');
    expect(svg).toContain(`viewBox="0 0 ${MAP_MM.A4.w} ${MAP_MM.A4.h}"`);
  });
  it('adds the route line in route mode', () => {
    const items = [item(1, place('a', 'food', 2.17)), item(2, place('b', 'food', 2.18))];
    expect(mapSvg(items, undefined, 'A6', true)).toContain('<polyline');
  });
  it('draws only district outlines near the view, shaded by district', () => {
    const square = (lon: number, lat: number) => [[[lon, lat], [lon + 0.01, lat], [lon + 0.01, lat + 0.01], [lon, lat + 0.01], [lon, lat]]];
    const data: DistrictCollection = { features: [
      { properties: { district_code: '1' }, geometry: { type: 'Polygon', coordinates: square(2.165, 41.385) } },
      { properties: { district_code: '2' }, geometry: { type: 'Polygon', coordinates: square(2.2, 41.385) } },
      { properties: { district_code: '3' }, geometry: { type: 'Polygon', coordinates: square(2.3, 41.5) } }
    ] };
    const proj = makeProjection([[2.17, 41.39], [2.205, 41.39]], 190, 92, 8);
    const svg = backdropSvg(data, proj);
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect(svg).toContain('#f1f1f1');
    expect(svg).toContain('#dcdcdc');
    expect(backdropSvg(undefined, proj)).toBe('');
  });
  it('numbers the legend badge with the same shape', () => {
    expect(numberBadge(item(12, place('a', 'women', 2.17)))).toContain('>12</text>');
  });
});

describe('hours in the legend', () => {
  it('uses local weekday names and keeps the text short', () => {
    expect(localWeekdays('Mo-Fr 09:00-13:00', 'en')).toBe('Mon-Fri 09:00-13:00');
    expect(localWeekdays('Mo-Fr 09:00-13:00', 'es')).toMatch(/^lun.*-vie/);
    const p = place('a', 'food', 2.17).properties;
    p.hours_status = 'parsed';
    p.opening_hours = 'Mo-Fr 09:00-13:00,15:30-20:00; Sa 10:00-14:00; Su 10:00-14:00; Mo 08:00-09:00; Tu 08:00-09:00; We 08:00-09:00';
    const long = hoursText(p, 'A6', 'none', 'en');
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('…')).toBe(true);
    p.hours_status = 'unknown'; p.hours_text = ''; p.opening_hours = '';
    expect(hoursText(p, 'A4', 'none')).toBe('none');
  });
});
