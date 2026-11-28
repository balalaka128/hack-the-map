import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { districtAt, ensureDistricts, fillDistricts, type DistrictCollection } from './district';
import { DISTRICTS } from './filters';
import { parseData } from './data';

const square = (x: number, y: number, s = 1) => [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]];
const sample: DistrictCollection = { features: [
  { properties: { district: 'Alpha' }, geometry: { type: 'Polygon', coordinates: [...square(0, 0, 10), [[3, 3], [3, 6], [6, 6], [6, 3], [3, 3]]] } },
  { properties: { district: 'Beta' }, geometry: { type: 'MultiPolygon', coordinates: [square(20, 20), square(30, 30)] } }
] };
const place = (props: Record<string, unknown>, coordinates: [number, number] | null) => parseData(JSON.stringify({
  type: 'FeatureCollection', features: [{ type: 'Feature', geometry: coordinates && { type: 'Point', coordinates }, properties: { name: 'P', category: 'food', ...props } }]
}), 'geojson')[0];

describe('districtAt', () => {
  it('finds polygons, respects holes and multipolygons', () => {
    expect(districtAt([1, 1], sample)).toBe('Alpha');
    expect(districtAt([4, 4], sample)).toBeNull(); // hole
    expect(districtAt([30.5, 30.5], sample)).toBe('Beta');
    expect(districtAt([25, 25], sample)).toBeNull();
  });
  it('finds the real Barcelona districts', () => {
    const data = JSON.parse(readFileSync('public/data/districts.geojson', 'utf8')) as DistrictCollection;
    expect(new Set(data.features.map(f => f.properties?.district))).toEqual(new Set(DISTRICTS));
    expect(districtAt([2.1734, 41.3851], data)).toBe('Ciutat Vella');
    expect(districtAt([2.2, 41.2], data)).toBeNull();
  });
});
describe('fillDistricts', () => {
  it('fills only places with a point and no district', () => {
    const missing = place({}, [1, 1]), set = place({ district: 'Keep' }, [1, 1]), noPoint = place({}, null);
    expect(fillDistricts([missing, set, noPoint], sample)).toBe(1);
    expect(missing.properties.district).toBe('Alpha');
    expect(set.properties.district).toBe('Keep');
    expect(noPoint.properties.district).toBe('');
  });
  it('does not fetch when nothing is missing and survives a failed fetch', async () => {
    let calls = 0;
    const fetcher = (async () => { calls++; throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await ensureDistricts([place({ district: 'X' }, [1, 1])], fetcher)).toBe(0);
    expect(calls).toBe(0);
    expect(await ensureDistricts([place({}, [1, 1])], fetcher)).toBe(0);
    expect(calls).toBe(1);
  });
});
