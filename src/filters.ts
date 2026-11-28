// lane-d: filter model for the Arrels brief (service, district, flags, direct access, social services always visible).
import { isWomenOnly, isMenOnly, hasWomenSpace, is24h, isAddictions, servicesOf, NEAR_METERS, type Flag, type Service } from './need';
import { distance } from './data';
import type { Coordinate, Place } from './types';

export { isWomenOnly, isMenOnly, hasWomenSpace, NEAR_METERS };
export type { Flag };

/** The ten districts of Barcelona, as written in the data field `district`. */
export const DISTRICTS = [
  'Ciutat Vella', 'Eixample', 'Sants-Montjuïc', 'Les Corts', 'Sarrià-Sant Gervasi',
  'Gràcia', 'Horta-Guinardó', 'Nou Barris', 'Sant Andreu', 'Sant Martí'
] as const;
export const FLAG_LIST: Flag[] = ['24h', 'dog', 'women', 'addictions'];
/** Depth inside a service: parent category -> sub services (see need.ts servicesOf). */
export const SUB_GROUPS: Record<string, Service[]> = {
  hygiene: ['shower', 'barber', 'laundry'],
  food: ['breakfast', 'lunch', 'dinner']
};
export const subLabelKey = (s: string) => `sub_${s}`;

export interface FilterState {
  services: Set<string>; subs: Set<string>; districts: Set<string>; flags: Set<Flag>;
  direct: boolean; open: boolean; near: boolean;
}
/** Prototype default: everything is visible (fountains, wifi, toilets have no referral data); "No referral needed" is an opt-in filter. */
export const defaultFilters = (): FilterState => ({
  services: new Set(), subs: new Set(), districts: new Set(), flags: new Set(), direct: false, open: false, near: false
});
/** Number of choices that differ from the default; this is the number shown on the filters button. */
export function activeCount(s: FilterState): number {
  return s.services.size + s.subs.size + s.districts.size + s.flags.size +
    Number(s.direct) + Number(s.open) + Number(s.near);
}

const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ---- brief rule: social services are always visible ----
/**
 * Social services = places of the `info` category (advice and rights) and guide places (source arrels-guia)
 * that offer paperwork help (need or service 'papers'). Service, district, flag, near and open filters
 * never remove them; only an explicit text search can. The direct-access switch only removes the ones
 * that are known to need an appointment.
 */
export function isSocialService(place: Place): boolean {
  const p = place.properties;
  if ((p.categories ?? [p.category]).includes('info')) return true;
  return p.source === 'arrels-guia' && (p.needs.includes('papers') || servicesOf(place).includes('papers'));
}

const hasDog = (p: Place) => p.properties.needs.includes('dog') || servicesOf(p).includes('dog');
const flagTests: Record<Flag, (p: Place) => boolean> = { '24h': is24h, dog: hasDog, women: hasWomenSpace, addictions: isAddictions };
/** Flags a lane A pin can use: women-only places get their own marker, social services a pinned label. */
export function placeFlags(p: Place) {
  return { womenOnly: isWomenOnly(p), social: isSocialService(p), open24h: is24h(p), dogs: hasDog(p) };
}

export interface Criteria {
  query?: string; categories: ReadonlySet<string>; direct: boolean;
  isOpen?: (p: Place) => boolean;
  subs?: ReadonlySet<string>; districts?: ReadonlySet<string>; flags?: ReadonlySet<string>;
  near?: { location: Coordinate | null; meters?: number } | null;
  /** default true: keep social services visible */
  pinSocial?: boolean;
}
export interface Partition { matches: Place[]; pinned: Place[] }

function categoryMatch(p: Place, c: Criteria): boolean {
  const effective = new Set(c.categories);
  const subs = c.subs ?? new Set<string>();
  const active = Object.keys(SUB_GROUPS).filter(g => SUB_GROUPS[g].some(s => subs.has(s)));
  for (const g of active) effective.add(g);
  if (!effective.size) return true;
  const services = active.length ? servicesOf(p) : [];
  return (p.properties.categories ?? [p.properties.category]).some(cat => {
    if (!effective.has(cat)) return false;
    const chosen = (SUB_GROUPS[cat] ?? []).filter(s => subs.has(s));
    return !chosen.length || chosen.some(s => services.includes(s));
  });
}

/** Splits places into the ones that match every filter and social services kept despite the filters. */
export function partition(points: Place[], c: Criteria): Partition {
  const q = norm((c.query ?? '').trim());
  const districts = c.districts?.size ? new Set([...c.districts].map(norm)) : null;
  const meters = c.near?.meters ?? NEAR_METERS;
  const matches: Place[] = [], pinned: Place[] = [];
  for (const place of points) {
    const p = place.properties;
    if (q && !norm(p.name + ' ' + p.address).includes(q)) continue;
    const strict = categoryMatch(place, c) &&
      (!districts || districts.has(norm(p.district))) &&
      (!c.direct || p.direct_access === true) &&
      [...(c.flags ?? [])].every(f => flagTests[f as Flag]?.(place) ?? true) &&
      (!c.isOpen || c.isOpen(place)) &&
      (!c.near?.location || (place.geometry ? distance(c.near.location, place.geometry.coordinates) <= meters : false));
    if (strict) { matches.push(place); continue; }
    if (!q && c.pinSocial !== false && isSocialService(place) && !(c.direct && (p.direct_access === false || p.needs_appointment))) pinned.push(place);
  }
  return { matches, pinned };
}
export const filterWithSocial = (points: Place[], c: Criteria): Place[] => { const r = partition(points, c); return [...r.matches, ...r.pinned]; };

// ---- state in URL hash (#f=...) and localStorage ----
// format: services.subs.districts(indexes).flags.direct.open.near, lists joined with "-"
const KEY = 'htm-filters';
const join = (a: Iterable<string>) => [...a].join('-');
export function encodeFilters(s: FilterState): string {
  return [join(s.services), join(s.subs), [...s.districts].map(d => DISTRICTS.indexOf(d as typeof DISTRICTS[number]) + 1).filter(n => n > 0).join('-'),
    join(s.flags), s.direct ? 1 : 0, s.open ? 1 : 0, s.near ? 1 : 0].join('.');
}
export function decodeFilters(text: string | null | undefined, serviceKeys: readonly string[]): FilterState | null {
  if (!text) return null;
  const part = text.split('.');
  if (part.length !== 7) return null;
  const list = (v: string) => (v ? v.split('-') : []);
  const services = list(part[0]), subs = list(part[1]), dist = list(part[2]), flags = list(part[3]);
  const allSubs = Object.values(SUB_GROUPS).flat() as string[];
  if (services.some(x => !serviceKeys.includes(x)) || subs.some(x => !allSubs.includes(x))) return null;
  if (dist.some(x => !/^\d+$/.test(x) || +x < 1 || +x > DISTRICTS.length) || flags.some(x => !FLAG_LIST.includes(x as Flag))) return null;
  if (part.slice(4).some(x => x !== '0' && x !== '1')) return null;
  return {
    services: new Set(services), subs: new Set(subs), districts: new Set(dist.map(n => DISTRICTS[+n - 1])),
    flags: new Set(FLAG_LIST.filter(f => flags.includes(f))), direct: part[4] === '1', open: part[5] === '1', near: part[6] === '1'
  };
}
export const sameFilters = (a: FilterState, b: FilterState) => encodeFilters(a) === encodeFilters(b);
/** `#f=..&place=..`; the default state is left out, so ordinary links stay `#place=..`. */
export function buildHash(s: FilterState, placeId?: string | null): string {
  const out = new URLSearchParams();
  if (!sameFilters(s, defaultFilters())) out.set('f', encodeFilters(s));
  if (placeId) out.set('place', placeId);
  const text = out.toString();
  return text ? '#' + text.replace(/%2C/gi, ',') : '';
}
export const hashParam = (hash: string, key: string) => new URLSearchParams(hash.replace(/^#/, '')).get(key);
export function loadFilters(hash: string, serviceKeys: readonly string[], storage?: Pick<Storage, 'getItem'> | null): FilterState {
  const fromHash = decodeFilters(hashParam(hash, 'f'), serviceKeys);
  if (fromHash) return fromHash;
  let saved: string | null = null;
  try { saved = (storage ?? localStorage).getItem(KEY); } catch { /* storage may be disabled */ }
  return decodeFilters(saved, serviceKeys) ?? defaultFilters();
}
export function saveFilters(s: FilterState, storage?: Pick<Storage, 'setItem'> | null) {
  try { (storage ?? localStorage).setItem(KEY, encodeFilters(s)); } catch { /* storage may be disabled */ }
}
