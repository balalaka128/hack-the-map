import { distance } from './data';
import { placeHours } from './hours';
import { isSleepPlace } from './need';
import type { Coordinate, Place } from './types';

/** Internal team tool: where the city has no open place of a given kind at a given time of day. */
export type VoidKind = 'food' | 'shower' | 'sleep' | 'toilet';
export const KINDS: VoidKind[] = ['food', 'shower', 'sleep', 'toilet'];
export interface Slot { key: string; time: string }
export const SLOTS: Slot[] = [{ key: 'morning', time: '09:00' }, { key: 'afternoon', time: '13:00' }, { key: 'evening', time: '19:00' }, { key: 'night', time: '03:00' }];
/** Distance steps in metres: 7, 15, 30 and 60 min walk. */
export const STEPS = [500, 1000, 2000, 4000];

const has = (p: Place, c: string) => (p.properties.categories ?? [p.properties.category]).includes(c);
const kindTest: Record<VoidKind, (p: Place) => boolean> = {
  food: p => has(p, 'food'),
  shower: p => has(p, 'hygiene'),
  sleep: p => isSleepPlace(p),
  toilet: p => has(p, 'toilet')
};
const kindCategories: Record<VoidKind, ReadonlySet<string> | undefined> = {
  food: new Set(['food']), shower: new Set(['hygiene']), sleep: new Set(['sleep', 'rest']), toilet: undefined
};

/** Places of this kind that are provably open at `instant` (unknown hours never count as open). */
export function openPlaces(places: Place[], kind: VoidKind, instant: Date): Coordinate[] {
  const out: Coordinate[] = [];
  for (const p of places) {
    if (!p.geometry || !kindTest[kind](p)) continue;
    const h = placeHours(p, instant, kindCategories[kind]);
    if (h.known && h.open) out.push(p.geometry.coordinates);
  }
  return out;
}

export interface Cell { lon: number; lat: number; w: number; h: number; meters: number; land: boolean }

/** Square-ish grid over the bounding box of all mapped places. */
export function makeGrid(places: Place[], cellMeters = 500): Pick<Cell, 'lon' | 'lat' | 'w' | 'h'>[] {
  const pts = places.flatMap(p => p.geometry ? [p.geometry.coordinates] : []);
  if (!pts.length) return [];
  const lons = pts.map(c => c[0]), lats = pts.map(c => c[1]);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons), minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const h = cellMeters / 111_320;
  const w = h / Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const cells = [];
  for (let lat = minLat; lat < maxLat; lat += h) for (let lon = minLon; lon < maxLon; lon += w) cells.push({ lon, lat, w, h });
  return cells;
}

const nearest = (c: Coordinate, list: Coordinate[]) => {
  let best = Infinity;
  for (const q of list) { const d = distance(c, q); if (d < best) best = d; }
  return best;
};

/**
 * Distance from each cell centre to the nearest open place of the kind (Infinity when none is open).
 * `land` = some guide place within landRadius, which drops sea and hills.
 */
export function voidGrid(places: Place[], kind: VoidKind, instant: Date, cellMeters = 500, landRadius = 2500): Cell[] {
  const open = openPlaces(places, kind, instant);
  const any = places.flatMap(p => p.geometry ? [p.geometry.coordinates] : []);
  return makeGrid(places, cellMeters).map(c => {
    const centre: Coordinate = [c.lon + c.w / 2, c.lat + c.h / 2];
    return { ...c, meters: nearest(centre, open), land: nearest(centre, any) <= landRadius };
  });
}

export const stepOf = (meters: number) => { const i = STEPS.findIndex(s => meters <= s); return i === -1 ? STEPS.length : i; };

export interface Summary { land: number; far: number; worst: number; worstAt: Coordinate | null }
/** `far` = land cells whose nearest open place is over 1 km away. */
export function summarize(cells: Cell[]): Summary {
  let land = 0, far = 0, worst = 0, worstAt: Coordinate | null = null;
  for (const c of cells) {
    if (!c.land) continue;
    land++;
    if (c.meters > STEPS[1]) far++;
    if (c.meters > worst) { worst = c.meters; worstAt = [c.lon + c.w / 2, c.lat + c.h / 2]; }
  }
  return { land, far, worst, worstAt };
}
