import type { Coordinate, Place } from './types';

/** Barcelona district boundaries as shipped in public/data/districts.geojson (neighbourhood polygons carrying a `district` name). */
interface DistrictFeature { properties?: { district?: string }; geometry: { type: string; coordinates: unknown } | null }
export interface DistrictCollection { features: DistrictFeature[] }
type Ring = number[][];

function inRing([x, y]: Coordinate, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** First ring is the outline, the others are holes. */
const inPolygon = (c: Coordinate, rings: Ring[]) => rings.length > 0 && inRing(c, rings[0]) && !rings.slice(1).some(hole => inRing(c, hole));

/** Name of the district that contains the point, or null (outside Barcelona or no data). */
export function districtAt(c: Coordinate, data: DistrictCollection): string | null {
  for (const f of data.features) {
    const g = f.geometry, name = f.properties?.district;
    if (!g || !name) continue;
    const polygons = g.type === 'Polygon' ? [g.coordinates as Ring[]] : g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]) : [];
    if (polygons.some(poly => inPolygon(c, poly))) return name;
  }
  return null;
}
/** Fills `district` for places that have a point but no district in the data. Returns how many were filled. */
export function fillDistricts(places: Place[], data: DistrictCollection): number {
  let n = 0;
  for (const place of places) {
    const p = place.properties;
    if (p.district || !place.geometry) continue;
    const name = districtAt(place.geometry.coordinates, data);
    if (name) { p.district = name; n++; }
  }
  return n;
}
let request: Promise<DistrictCollection> | undefined;
/** Loads the boundaries once, and only when some place needs them. The file is not part of the offline precache. */
export async function ensureDistricts(places: Place[], fetcher: typeof fetch = fetch): Promise<number> {
  if (!places.some(p => !p.properties.district && p.geometry)) return 0;
  try {
    request ??= fetcher('/data/districts.geojson').then(r => { if (!r.ok) throw new Error('HTTP error'); return r.json() as Promise<DistrictCollection>; });
    return fillDistricts(places, await request);
  } catch { request = undefined; return 0; }
}
