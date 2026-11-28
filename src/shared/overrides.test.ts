import { describe, expect, it } from 'vitest';
import { parseData } from '../data';
import {
  OVERRIDES_KEY, applyOverride, applyOverrides, baseFields, categoriesOf, exportOverrides, importOverrides,
  loadOverrides, sanitizeOverrides, saveOverrides, subscribeOverrides, type PlaceOverride
} from './overrides';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const places = parseData(JSON.stringify({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [2.17, 41.38] }, properties: {
      id: 'a', name: 'Soup kitchen', category: 'food', categories: ['food', 'women'], needs: ['food', 'women', 'papers'], address: 'C/ X 1',
      opening_hours: 'Mo-Fr 12:00-14:00', hours_status: 'parsed', need_hours: { food: 'Mo-Fr 12:00-14:00', papers: 'Mo 10:00-12:00' }, appointment_hours: { papers: ['Tu 10:00-11:00'] }
    } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [2.18, 41.39] }, properties: { id: 'b', name: 'Other', category: 'hygiene', address: 'C/ Y 2' } }
  ]
}), 'geojson');
const base = (over: Partial<PlaceOverride> = {}): PlaceOverride => ({
  id: 'a', hours: '', services: ['alimentacion'], note: '', notePublic: false, updatedAt: '2026-11-28T10:00:00.000Z', published: true, ...over
});

describe('applyOverride', () => {
  it('ignores unpublished overrides, drafts and pending proposals', () => {
    const draft = base({ published: false, hours: 'Mo 09:00-10:00', note: 'x', notePublic: true, pending: { ...base(), at: '2026-11-28T10:00:00.000Z', hours: 'Su 01:00-02:00' } });
    expect(applyOverride(places[0], draft)).toBe(places[0]);
    expect(applyOverrides(places, { a: draft })[0]).toBe(places[0]);
  });
  it('replaces hours for every service and drops stale appointment hours', () => {
    const out = applyOverride(places[0], base({ hours: 'Mo-Sa 08:00-10:00', services: ['alimentacion', 'asesoramiento'] }));
    expect(out.properties.opening_hours).toBe('Mo-Sa 08:00-10:00');
    expect(out.properties.need_hours).toEqual({ food: 'Mo-Sa 08:00-10:00', papers: 'Mo-Sa 08:00-10:00' });
    expect(out.properties.hours_status).toBe('manual');
    expect(out.properties.appointment_hours).toBeUndefined();
    expect(out.properties.updated_at).toBe('2026-11-28');
  });
  it('uses own hours per service when given and keeps the original object untouched', () => {
    const before = JSON.stringify(places[0]);
    const out = applyOverride(places[0], base({ hours: 'Mo-Fr 09:00-10:00', serviceHours: { alimentacion: 'Mo-Su 13:00-15:00' }, services: ['alimentacion', 'asesoramiento'] }));
    expect(out.properties.need_hours).toEqual({ food: 'Mo-Su 13:00-15:00', papers: 'Mo-Fr 09:00-10:00' });
    expect(JSON.stringify(places[0])).toBe(before);
  });
  it('replaces managed services but keeps others (women) and their needs', () => {
    const out = applyOverride(places[0], base({ services: ['higiene', 'dormir'] }));
    expect(out.properties.categories).toEqual(['hygiene', 'sleep', 'women']);
    expect(out.properties.category).toBe('hygiene');
    expect(out.properties.needs).toEqual(['hygiene', 'sleep', 'women']);
    expect(out.properties.need_hours).toEqual({});
  });
  it('shows a public note and never a private one', () => {
    expect(applyOverride(places[0], base({ note: 'Bring your ID', notePublic: true })).properties.notes).toBe('Bring your ID');
    const hidden = applyOverride(places[0], base({ note: 'Call Maria on Monday', notePublic: false, hours: 'Mo 09:00-10:00' }));
    expect(hidden.properties.notes).toBe('');
    expect(JSON.stringify(hidden)).not.toContain('Maria');
  });
  it('never copies panel-only data to a place', () => {
    const out = applyOverride(places[0], base({ panel: { internal: { contact: 'secret@example.org' } }, reviewMessage: 'private', hours: 'Mo 09:00-10:00' }));
    expect(JSON.stringify(out)).not.toContain('secret');
    expect(JSON.stringify(out)).not.toContain('private');
  });
  it('applyOverrides keeps untouched places and the skipped counter', () => {
    const list = Object.assign([...places], { skipped: 3 });
    const out = applyOverrides(list, { a: base({ hours: 'Mo 09:00-10:00' }) });
    expect(out.skipped).toBe(3);
    expect(out[1]).toBe(places[1]);
    expect(out[0]).not.toBe(places[0]);
  });
});

describe('storage', () => {
  it('round-trips through the shared key and survives corrupt data', () => {
    const s = memory();
    expect(saveOverrides({ a: base({ hours: 'Mo 09:00-10:00' }) }, s)).toBe(true);
    expect(loadOverrides(s).a.hours).toBe('Mo 09:00-10:00');
    s.setItem(OVERRIDES_KEY, '{not json');
    expect(loadOverrides(s)).toEqual({});
  });
  it('sanitizes hostile entries', () => {
    const out = sanitizeOverrides({ x: { id: 'x', hours: 5, services: ['alimentacion', 'hack', 7], note: 'n'.repeat(5000), notePublic: 'yes', updatedAt: 'nope', published: 1 } });
    expect(out.x.hours).toBe('');
    expect(out.x.services).toEqual(['alimentacion']);
    expect(out.x.note.length).toBe(2000);
    expect(out.x.notePublic).toBe(false);
    expect(out.x.published).toBe(false);
  });
  it('exports and imports, and rejects other files', () => {
    const all = { a: base({ note: 'hello', notePublic: true }) };
    expect(importOverrides(exportOverrides(all)).a.note).toBe('hello');
    expect(() => importOverrides('[1,2]')).toThrow();
    expect(() => importOverrides('{"foo":1}')).toThrow();
    expect(() => importOverrides('nope')).toThrow();
  });
  it('notifies a listener when another tab changes the key', () => {
    const handlers: ((e: Event) => void)[] = [];
    const target = { addEventListener: (_: string, h: (e: Event) => void) => void handlers.push(h), removeEventListener: () => void handlers.splice(0) };
    const seen: number[] = [];
    const off = subscribeOverrides(all => seen.push(Object.keys(all).length), target);
    handlers[0](Object.assign(new Event('storage'), { key: 'other' }));
    expect(seen).toEqual([]);
    handlers[0](Object.assign(new Event('storage'), { key: OVERRIDES_KEY }));
    expect(seen).toEqual([0]);
    off();
    expect(handlers).toHaveLength(0);
  });
});

describe('form helpers', () => {
  it('maps panel services to categories without repeats', () => {
    expect(categoriesOf(['asesoramiento', 'empleo', 'otros', 'sanitaria', 'adicciones'])).toEqual(['info', 'health']);
  });
  it('pre-fills the form from the guide data', () => {
    const f = baseFields(places[0]);
    expect(f.services).toEqual(['alimentacion']);
    expect(f.hours).toBe('Mo-Fr 12:00-14:00');
    expect(f.serviceHours).toEqual({ alimentacion: 'Mo-Fr 12:00-14:00', asesoramiento: 'Mo 10:00-12:00' });
    expect(baseFields(places[1]).hours).toBe('');
  });
});
