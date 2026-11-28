import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseData, safeGoogleMapsUrl } from './data';
import { mergeWindows, alternatives, buildPlaceWhatsAppText, clip, googleMapsCheckUrl, isRestricted, serviceRows, serviceKeys, formatDistance, combineStates } from './place-card';
import { whatsAppUrl } from './route';
import type { Place, Properties } from './types';

function place(id: string, over: Partial<Properties> = {}, lon = 2.17, lat = 41.38): Place {
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: {
      id, name: id, address: 'Carrer Test 1', category: 'food', subcategory: '', district: '', neighbourhood: '',
      hours_text: '', opening_hours: 'Mo-Su 00:00-24:00', source: 'arrels-guia', source_url: '', updated_at: '2026-08-12', notes: '', phone: '',
      geo_quality: 'address', direct_access: true, needs: ['food'], audience: '', referral_limit: '', hours_status: 'parsed', needs_appointment: false, ...over
    }
  };
}

describe('Google Maps link', () => {
  it('accepts only the three Google Maps hosts over https', () => {
    expect(safeGoogleMapsUrl('https://www.google.com/maps/place/Arrels')).toContain('google.com/maps/place');
    expect(safeGoogleMapsUrl('https://maps.app.goo.gl/abc123')).toBe('https://maps.app.goo.gl/abc123');
    expect(safeGoogleMapsUrl('https://goo.gl/maps/xyz')).toBe('https://goo.gl/maps/xyz');
    for (const bad of ['http://www.google.com/maps/x', 'https://www.google.com/search?q=1', 'https://evil.com/maps/', 'https://www.google.com.evil.com/maps/', 'javascript:alert(1)', 'https://user:pw@www.google.com/maps/', 'https://goo.gl/other', '', 'nonsense'])
      expect(safeGoogleMapsUrl(bad)).toBe('');
    expect(safeGoogleMapsUrl(undefined)).toBe('');
  });
  it('is parsed from data and ignored when unsafe', () => {
    const rows = [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [2, 41] }, properties: { name: 'A', category: 'food', google_maps_url: 'https://maps.app.goo.gl/q' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [2, 41.1] }, properties: { name: 'B', category: 'food', google_maps_url: 'https://evil.example/maps/' } }
    ];
    const parsed = parseData(JSON.stringify({ type: 'FeatureCollection', features: rows }), 'geojson');
    expect(parsed[0].properties.google_maps_url).toBe('https://maps.app.goo.gl/q');
    expect(parsed[1].properties.google_maps_url).toBeUndefined();
  });
  it('builds a search URL from name and address when no link is stored', () => {
    const url = googleMapsCheckUrl(place('x', { name: 'CAS Baluard', address: 'Av. Drassanes, 13' }).properties);
    expect(url).toBe('https://www.google.com/maps/search/?api=1&query=CAS%20Baluard%20Av.%20Drassanes%2C%2013');
    expect(googleMapsCheckUrl(place('y', { google_maps_url: 'https://goo.gl/maps/k' }).properties)).toBe('https://goo.gl/maps/k');
  });
});

describe('WhatsApp place card', () => {
  const base = { name: 'CAS Baluard', address: 'Av. Drassanes, 13-15', hours: 'Today: 07:30–09:30, 16:00–18:30', services: ['Food', 'Rest during the day'], placeUrl: 'https://app.example/#place=arrels-1', directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=41.37,2.17&travelmode=walking' };
  it('contains name, address, hours, services and both links', () => {
    const text = buildPlaceWhatsAppText(base);
    for (const part of [base.name, base.address, base.hours, 'Food', base.placeUrl, base.directionsUrl]) expect(text).toContain(part);
    expect(text.length).toBeLessThanOrEqual(600);
  });
  it('never exceeds 600 characters and keeps the links whole', () => {
    const long = { ...base, name: 'N'.repeat(300), address: 'A'.repeat(300), hours: 'H'.repeat(400), services: Array.from({ length: 30 }, (_, i) => `Service number ${i}`) };
    const text = buildPlaceWhatsAppText(long);
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text).toContain(base.placeUrl);
    expect(text).toContain(base.directionsUrl);
  });
  it('works with Arabic text and emoji without cutting surrogate pairs', () => {
    const ar = { ...base, name: 'مركز الاستقبال '.repeat(30), address: 'شارع '.repeat(60), hours: 'اليوم: 07:30–09:30', services: ['طعام', 'استحمام وغسيل'] };
    const text = buildPlaceWhatsAppText(ar);
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text).toContain(base.placeUrl);
    expect(decodeURIComponent(whatsAppUrl(text).split('text=')[1])).toBe(text);
    expect(clip('ab😀cd', 3)).toBe('ab…');
  });
  it('opens through wa.me', () => {
    expect(whatsAppUrl(buildPlaceWhatsAppText(base)).startsWith('https://wa.me/?text=')).toBe(true);
  });
});

describe('service rows', () => {
  const multi = place('multi', {
    categories: ['food', 'rest', 'women', 'info'], needs: ['food', 'rest', 'women', 'papers'], audience: 'drug_use',
    need_hours: { food: 'Mo-Fr 07:30-09:30', rest: ['Mo-Fr 07:00-14:00', 'Sa 08:00-12:00'], papers: 'Mo-Fr 09:00-12:00' },
    service_access: { women: { '': { audiences: [], referral_limit: '' } }, papers: { 'Mo-Fr 09:00-12:00': { audiences: ['women'], referral_limit: '3_days_year' } } },
    appointment_hours: { rest: ['Sa 08:00-12:00'] }
  });
  it('lists every service with its own hours and access', () => {
    const rows = serviceRows(multi.properties);
    expect(rows.map(r => r.key)).toEqual(['food', 'rest', 'women', 'info']);
    expect(rows[0].variants).toEqual([{ hours: 'Mo-Fr 07:30-09:30', access: { audiences: ['drug_use'], limit: '' } }]);
    expect(rows[1].variants.map(v => v.hours)).toEqual(['Mo-Fr 07:00-14:00', 'Sa 08:00-12:00']);
    expect(rows[1].appointment).toEqual(['Sa 08:00-12:00']);
    expect(rows[2].variants).toEqual([{ hours: '', access: { audiences: [], limit: '' } }]);
    expect(rows[3].variants[0].access).toEqual({ audiences: ['women'], limit: '3_days_year' });
    expect(rows[3].family).toBe('rights');
  });
  it('maps papers to info, keeps extra needs and uses the place hours for single-service places', () => {
    expect(serviceKeys(place('k', { categories: ['rest'], needs: ['rest', 'charge', 'papers'] }).properties)).toEqual(['rest', 'charge', 'info']);
    expect(serviceRows(place('s').properties)[0].variants[0].hours).toBe('Mo-Su 00:00-24:00');
  });
  it('flags restricted places', () => {
    expect(isRestricted(multi)).toBe(true);
    expect(isRestricted(place('open'))).toBe(false);
    expect(isRestricted(place('n', { direct_access: false }))).toBe(true);
    expect(isRestricted(place('l', { referral_limit: '3_days_year' }))).toBe(true);
  });
});

describe('where else', () => {
  const me = place('me', { categories: ['food'], referral_limit: '3_days_year' });
  const near = place('near', { categories: ['food'], opening_hours: 'Mo-Su 00:00-01:00' }, 2.171, 41.381);
  const mid = place('mid', { categories: ['food'] }, 2.172, 41.382);
  const far = place('far', { categories: ['food'] }, 2.2, 41.4);
  const indirect = place('indirect', { categories: ['food'], direct_access: false }, 2.171, 41.381);
  const other = place('other', { categories: ['hygiene'], needs: ['hygiene'] }, 2.171, 41.381);
  const rights = place('rights', { categories: ['info'], needs: ['papers'], need_hours: { papers: 'Mo-Su 00:00-24:00' }, direct_access: false }, 2.19, 41.39);
  const noGeo: Place = { ...place('nogeo', { categories: ['food'] }), geometry: null };
  const noon = new Date('2026-11-25T12:00:00Z');
  it('lists up to 3 nearest direct-access places with the same service, open first', () => {
    const r = alternatives(me, [me, near, mid, far, indirect, other, rights, noGeo], noon);
    expect(r.service).toBe('food');
    expect(r.items.length).toBe(3);
    expect(r.items.map(i => i.place.properties.id)).not.toContain('me');
    expect(r.items.map(i => i.place.properties.id)).not.toContain('indirect');
    expect(r.items.map(i => i.place.properties.id)).not.toContain('other');
    // 'near' is closed at noon, so the open places come before it
    expect(r.items.map(i => i.place.properties.id)).toEqual(['mid', 'far', 'near']);
    expect(r.items.map(i => i.open)).toEqual([true, true, false]);
    expect(r.rights?.place.properties.id).toBe('rights');
  });
  it('returns nothing without coordinates', () => {
    expect(alternatives(noGeo, [me], noon)).toEqual({ service: 'food', items: [], rights: null });
  });
});

describe('small helpers', () => {
  it('merges overlapping windows', () => {
    expect(mergeWindows(['16:00–21:00', '08:30–10:30', '08:00–14:45', '16:00–18:30'])).toEqual(['08:00–14:45', '16:00–21:00']);
    expect(mergeWindows([])).toEqual([]);
  });
  it('formats distances', () => {
    const t = (k: string, v: Record<string, string | number> = {}) => `${k}:${v.n}`;
    expect(formatDistance(430, t, 'en')).toBe('pcMeters:430');
    expect(formatDistance(1530, t, 'en')).toBe('pcKm:1.5');
  });
  it('combines states', () => {
    expect(combineStates([]).known).toBe(false);
    expect(combineStates([{ known: true, open: false }, { known: true, open: true }]).open).toBe(true);
  });
});

describe('translations', () => {
  it('has the same keys in all six languages', () => {
    const x = JSON.parse(readFileSync(new URL('./i18n/x-c.json', import.meta.url), 'utf8')) as Record<string, Record<string, string>>;
    const keys = Object.keys(x.en).sort();
    for (const l of ['ca', 'es', 'fr', 'ar', 'ro']) expect(Object.keys(x[l]).sort()).toEqual(keys);
    for (const l of Object.keys(x)) for (const [k, v] of Object.entries(x[l])) {
      expect(v.trim(), `${l}.${k}`).not.toBe('');
      expect([...x.en[k].matchAll(/\{\w+\}/g)].map(m => m[0]).sort()).toEqual([...v.matchAll(/\{\w+\}/g)].map(m => m[0]).sort());
    }
  });
});
