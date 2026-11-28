import { describe, expect, it } from 'vitest';
import { atMadridHour, demoLink, demoPlan, eatThenShower, parseDemo } from './plan';
import { minutesOfDay } from '../route-plan';
import type { Area } from '../sheet';
import type { Place, Properties } from '../types';

const raval: Area = { code: '1', name: 'el Raval', district: 'Ciutat Vella', centroid: [2.1704, 41.379] };
function place(name: string, hours: string, properties: Partial<Properties> = {}): Place {
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: [2.17, 41.38] },
    properties: {
      id: name, name, address: name + ' street', category: 'food', subcategory: '', district: '', neighbourhood: '', hours_text: hours,
      opening_hours: hours, source: 'arrels-guia', source_url: '', updated_at: '2026-11-18', notes: '', phone: '', geo_quality: 'address',
      direct_access: true, needs: ['food'], audience: '', referral_limit: '', hours_status: 'parsed', needs_appointment: false, ...properties
    }
  };
}
const NOW = new Date('2026-11-28T14:20:00Z');

describe('demo link parameter', () => {
  it('accepts only known demo ids', () => {
    expect(parseDemo('?demo=eat-shower')).toBe('eat-shower');
    expect(parseDemo('?x=1&demo=Eat-Shower ')).toBe('eat-shower');
    expect(parseDemo('?demo=other')).toBeNull();
    expect(parseDemo('?demo=')).toBeNull();
    expect(parseDemo('')).toBeNull();
    expect(parseDemo('?data=eat-shower')).toBeNull();
  });
  it('builds the QR link on the same origin', () => {
    expect(demoLink('https://htm-mapa.vercel.app')).toBe('https://htm-mapa.vercel.app/?demo=eat-shower');
    expect(demoLink('https://htm-mapa.vercel.app/')).toBe('https://htm-mapa.vercel.app/?demo=eat-shower');
  });
});

describe('demo plan', () => {
  it('moves the clock to a Madrid hour of the same day', () => {
    const moved = atMadridHour(NOW, 10);
    expect(minutesOfDay(moved)).toBe(600);
    expect(moved.toISOString().slice(0, 10)).toBe('2026-11-28');
  });
  it('gives a meal and then a shower, whatever time it is now', () => {
    const points = [
      place('Meals', 'Mo-Su 12:00-16:00'),
      place('Showers', 'Mo-Su 13:00-18:00', { category: 'hygiene', needs: ['hygiene'] })
    ];
    const plan = demoPlan(points, [raval], 'en', NOW);
    expect(plan?.steps.map(s => s.need)).toEqual(['food', 'hygiene']);
    expect(plan?.area.code).toBe('1');
  });
  it('returns null when the shower is missing', () => {
    expect(demoPlan([place('Meals', 'Mo-Su 12:00-16:00')], [raval], 'en', NOW)).toBeNull();
    expect(demoPlan([], [raval], 'en', NOW)).toBeNull();
    expect(eatThenShower([])).toBeNull();
  });
});
