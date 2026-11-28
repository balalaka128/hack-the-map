import { describe, it, expect } from 'vitest';
import { parseData, filterPlaces, partitionPlaces } from './data';
import {
  activeCount, buildHash, decodeFilters, defaultFilters, encodeFilters, hashParam, isSocialService, isWomenOnly,
  loadFilters, partition, placeFlags, DISTRICTS
} from './filters';
import { config } from './config';
import type { Place } from './types';

const keys = config.categories.map(c => c.key);
const mk = (rows: Record<string, unknown>[]): Place[] =>
  parseData(JSON.stringify({ type: 'FeatureCollection', features: rows.map((p, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [2.17 + i / 1000, 41.38] }, properties: { id: 'p' + i, ...p } })) }), 'geojson');
const base = { source: 'arrels-guia', direct_access: true };
const ids = (l: Place[]) => l.map(p => p.properties.id);

const places = mk([
  { ...base, name: 'Shower A', category: 'hygiene', subcategory: 'Dutxar-te', district: 'Eixample' },
  { ...base, name: 'Haircut B', category: 'hygiene', subcategory: 'Tallar-se el cabell', district: 'Gràcia' },
  { ...base, name: 'Food C', category: 'food', subcategory: 'Esmorzar', district: 'Eixample' },
  { ...base, name: 'Advice D', category: 'info', subcategory: 'Si necessites orientació jurídica', district: 'Sants-Montjuïc' },
  { source: 'opendata-bcn', name: 'Rights E', category: 'info', direct_access: '', district: 'Nou Barris' },
  { ...base, name: 'Appointment F', category: 'info', direct_access: false, needs_appointment: true, district: 'Gràcia' },
  { source: 'opendata-bcn', name: 'Fountain G', category: 'water', direct_access: '', district: 'Eixample' },
  { ...base, name: 'Women H', category: 'women', audience: 'women', district: 'Eixample', opening_hours: '24/7' },
  { ...base, name: 'Dogs I', category: 'rest', needs: ['dog'], district: 'Les Corts' }
]);
const by = (n: string) => places.find(p => p.properties.name === n)!;
const crit = (over: Record<string, unknown> = {}) => ({ categories: new Set<string>(), direct: false, ...over }) as Parameters<typeof partition>[1];

describe('social services are always visible', () => {
  it('defines social services', () => {
    expect(isSocialService(by('Advice D'))).toBe(true);
    expect(isSocialService(by('Rights E'))).toBe(true);
    expect(isSocialService(by('Shower A'))).toBe(false);
  });
  it('keeps them under service, district and flag filters, after the matches', () => {
    const r = partition(places, crit({ categories: new Set(['hygiene']), districts: new Set(['Eixample']), flags: new Set(['24h']) }));
    expect(r.matches).toHaveLength(0);
    expect(ids(r.pinned)).toEqual(['p3', 'p4', 'p5']);
    const r2 = partition(places, crit({ categories: new Set(['hygiene']) }));
    expect(ids(r2.matches)).toEqual(['p0', 'p1']);
    expect(ids(r2.pinned)).toEqual(expect.arrayContaining(['p3', 'p4']));
  });
  it('keeps them under the open filter and near filter', () => {
    const r = partition(places, crit({ isOpen: () => false, near: { location: [0, 0] } }));
    expect(ids(r.pinned)).toContain('p3');
  });
  it('an explicit text search can remove them', () => {
    expect(partition(places, crit({ query: 'shower', categories: new Set(['hygiene']) })).pinned).toHaveLength(0);
    expect(ids(partition(places, crit({ query: 'advice' })).matches)).toEqual(['p3']);
  });
  it('direct access removes only the ones known to need an appointment', () => {
    const r = partition(places, crit({ direct: true, categories: new Set(['food']) }));
    expect(ids(r.pinned)).toContain('p4');
    expect(ids(r.pinned)).not.toContain('p5');
    expect(ids(r.pinned)).toContain('p3');
  });
  it('can be switched off by the caller, and filterPlaces lists matches first', () => {
    expect(partition(places, crit({ categories: new Set(['food']), pinSocial: false })).pinned).toHaveLength(0);
    const f = { query: '', categories: new Set(['food']), direct: false, open: false, at: new Date() };
    expect(ids(filterPlaces(places, f))[0]).toBe('p2');
    expect(ids(partitionPlaces(places, f).matches)).toEqual(['p2']);
  });
});

describe('service depth, districts and flags', () => {
  it('separates shower and haircut inside hygiene', () => {
    expect(ids(partition(places, crit({ subs: new Set(['shower']), pinSocial: false })).matches)).toEqual(['p0']);
    expect(ids(partition(places, crit({ subs: new Set(['barber']), pinSocial: false })).matches)).toEqual(['p1']);
    expect(ids(partition(places, crit({ subs: new Set(['shower', 'barber']), pinSocial: false })).matches)).toEqual(['p0', 'p1']);
  });
  it('a sub filter only narrows its own parent when another service is on', () => {
    const r = partition(places, crit({ categories: new Set(['food']), subs: new Set(['barber']), pinSocial: false }));
    expect(ids(r.matches)).toEqual(['p1', 'p2']);
  });
  it('filters by district with accents ignored, and lists ten districts', () => {
    expect(DISTRICTS).toHaveLength(10);
    expect(ids(partition(places, crit({ districts: new Set(['Gracia']), pinSocial: false })).matches)).toEqual(['p1', 'p5']);
  });
  it('flags: 24h, dogs, women', () => {
    expect(ids(partition(places, crit({ flags: new Set(['24h']), pinSocial: false })).matches)).toEqual(['p7']);
    expect(ids(partition(places, crit({ flags: new Set(['dog']), pinSocial: false })).matches)).toEqual(['p8']);
    expect(ids(partition(places, crit({ flags: new Set(['women']), pinSocial: false })).matches)).toEqual(['p7']);
  });
  it('exports a women-only marker hook', () => {
    expect(isWomenOnly(by('Women H'))).toBe(true);
    expect(placeFlags(by('Women H')).womenOnly).toBe(true);
    expect(placeFlags(by('Shower A')).womenOnly).toBe(false);
  });
});

describe('direct access default and persistence', () => {
  it('direct access is off by default (fountains, wifi, toilets stay visible) and counts as a change when on', () => {
    const d = defaultFilters();
    expect(d.direct).toBe(false);
    expect(activeCount(d)).toBe(0);
    d.direct = true;
    expect(activeCount(d)).toBe(1);
  });
  it('round-trips through the hash string and rejects junk', () => {
    const s = defaultFilters();
    s.services.add('food'); s.subs.add('lunch'); s.districts.add('Gràcia'); s.flags.add('dog'); s.open = true; s.direct = true;
    expect(decodeFilters(encodeFilters(s), keys)).toEqual(s);
    expect(decodeFilters('food.x.1.dog.1.0.0', keys)).toBeNull();
    expect(decodeFilters('nope....1.0.0', keys)).toBeNull();
    expect(decodeFilters('.......', keys)).toBeNull();
    expect(decodeFilters('', keys)).toBeNull();
  });
  it('builds hashes that keep #place= working', () => {
    const s = defaultFilters();
    expect(buildHash(s)).toBe('');
    expect(buildHash(s, 'abc')).toBe('#place=abc');
    s.services.add('food');
    const h = buildHash(s, 'abc');
    expect(hashParam(h, 'place')).toBe('abc');
    expect(decodeFilters(hashParam(h, 'f'), keys)?.services.has('food')).toBe(true);
  });
  it('loads from hash first, then storage, then defaults', () => {
    const s = defaultFilters(); s.services.add('sleep');
    const store = { getItem: () => encodeFilters(defaultFilters()) };
    expect(loadFilters('#' + 'f=' + encodeFilters(s), keys, store).services.has('sleep')).toBe(true);
    const saved = defaultFilters(); saved.near = true;
    expect(loadFilters('#place=x', keys, { getItem: () => encodeFilters(saved) }).near).toBe(true);
    expect(loadFilters('', keys, { getItem: () => 'garbage' }).direct).toBe(false);
  });
});
