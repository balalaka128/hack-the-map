import { describe, it, expect } from 'vitest';
import { chooseNearest, formatClock, pickVoice, walkMinutes, mapsUrl, isEasy, matchesSimple } from './simple-mode';
import type { Place } from './types';

const noon = new Date('2026-11-25T11:00:00Z'); // Wednesday 12:00 in Madrid
const mk = (id: string, lon: number, lat: number, hours: string, extra: Record<string, unknown> = {}, category = 'food'): Place => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: {
    id, name: id, category, categories: [category], subcategory: category === 'food' ? 'Menjadors' : 'Dutxes', address: '', district: '', neighbourhood: '',
    hours_text: hours, opening_hours: hours, direct_access: true, phone: '', notes: '', source: 'arrels-guia', source_url: '', updated_at: '',
    geo_quality: '', hours_status: 'parsed', needs_appointment: false, needs: [], audience: '', referral_limit: '', ...extra
  } as Place['properties']
});
const here: [number, number] = [2.17, 41.38];

describe('walkMinutes', () => {
  it('uses 80 m per minute with a floor of one', () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(400)).toBe(5);
    expect(walkMinutes(1000)).toBe(13);
  });
});

describe('chooseNearest', () => {
  it('picks the nearest open place', () => {
    const pts = [mk('far', 2.19, 41.38, 'Mo-Su 00:00-24:00'), mk('near', 2.172, 41.38, 'Mo-Su 00:00-24:00'), mk('shut', 2.1701, 41.38, 'Mo-Su 03:00-04:00')];
    const c = chooseNearest(pts, 'food', here, noon);
    expect(c.open?.place.properties.id).toBe('near');
    expect(c.next).toBeNull();
  });
  it('prefers direct access without a referral limit even if farther', () => {
    const pts = [mk('limited', 2.1705, 41.38, 'Mo-Su 00:00-24:00', { referral_limit: '3_days_year' }), mk('free', 2.18, 41.38, 'Mo-Su 00:00-24:00')];
    expect(chooseNearest(pts, 'food', here, noon).open?.place.properties.id).toBe('free');
    expect(isEasy(pts[0])).toBe(false);
  });
  it('falls back to a limited place when it is the only open one', () => {
    const pts = [mk('limited', 2.1705, 41.38, 'Mo-Su 00:00-24:00', { referral_limit: '3_days_year' })];
    expect(chooseNearest(pts, 'food', here, noon).open?.place.properties.id).toBe('limited');
  });
  it('returns the place that opens soonest when nothing is open', () => {
    const pts = [mk('late', 2.1701, 41.38, 'Mo-Su 20:00-22:00'), mk('soon', 2.1702, 41.38, 'Mo-Su 15:00-17:00')];
    const c = chooseNearest(pts, 'food', here, noon);
    expect(c.open).toBeNull();
    expect(c.next?.place.properties.id).toBe('soon');
  });
  it('ignores places of other goals, unknown hours and unmapped places', () => {
    const pts = [mk('shower', 2.1701, 41.38, 'Mo-Su 00:00-24:00', {}, 'hygiene'), mk('nohours', 2.1701, 41.38, ''), { ...mk('nomap', 2.17, 41.38, '24/7'), geometry: null }];
    const c = chooseNearest(pts, 'food', here, noon);
    expect(c.open).toBeNull();
    expect(c.next).toBeNull();
    expect(matchesSimple(pts[0], 'hygiene')).toBe(true);
  });
});

describe('formatClock', () => {
  it('shows HH:MM and day offset in Madrid wall time', () => {
    const pts = [mk('tomorrow', 2.1701, 41.38, 'Mo-Su 09:05-10:00')];
    const c = chooseNearest(pts, 'food', here, new Date('2026-11-25T10:00:00Z'));
    const k = formatClock(c.next!.hours.next!, new Date('2026-11-25T10:00:00Z'));
    expect(k).toEqual({ time: '09:05', dayOffset: 1 });
  });
  it('is same-day for a later opening today', () => {
    const c = chooseNearest([mk('x', 2.1701, 41.38, 'Mo-Su 15:00-17:00')], 'food', here, noon);
    expect(formatClock(c.next!.hours.next!, noon)).toEqual({ time: '15:00', dayOffset: 0 });
  });
});

describe('speech and links', () => {
  it('picks a voice by exact tag then by language and tolerates none', () => {
    const voices = [{ lang: 'en_GB' }, { lang: 'es-MX' }, { lang: 'ar-EG' }];
    expect(pickVoice(voices, 'en')).toEqual({ lang: 'en_GB' });
    expect(pickVoice(voices, 'es')).toEqual({ lang: 'es-MX' });
    expect(pickVoice(voices, 'ar')).toEqual({ lang: 'ar-EG' });
    expect(pickVoice(voices, 'ro')).toBeUndefined();
    expect(pickVoice([], 'ca')).toBeUndefined();
  });
  it('builds a walking directions URL with lat,lon order', () => {
    expect(mapsUrl([2.17, 41.38])).toBe('https://www.google.com/maps/dir/?api=1&destination=41.38,2.17&travelmode=walking');
  });
});
