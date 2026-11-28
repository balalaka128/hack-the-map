import { describe, expect, it } from 'vitest';
import { nearestArea, planDay, routeLink, trimDay, trimWindow, minutesOfDay } from './route-plan';
import type { Area, SheetDay } from './sheet';
import type { Place, Properties } from './types';

const raval: Area = { code: '1', name: 'el Raval', district: 'Ciutat Vella', centroid: [2.1704, 41.379] };
const sants: Area = { code: '9', name: 'Sants', district: 'Sants', centroid: [2.135, 41.375] };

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
const day = (windows: string[]): SheetDay => ({
  date: '2026-11-28',
  groups: [{ need: 'food', rows: [{ place: place('A', ''), windows, walkMinutes: 5, needsAppointment: false, audiences: [], referralLimit: '' }] }]
});

describe('route plan', () => {
  it('picks the nearest area', () => {
    expect(nearestArea([sants, raval], [2.171, 41.38])?.code).toBe('1');
    expect(nearestArea([], [2, 41])).toBeNull();
  });
  it('trims windows to start from now and drops finished or too short ones', () => {
    expect(trimWindow('09:00–12:00', 10 * 60 + 2)).toBe('10:05–12:00');
    expect(trimWindow('13:00–15:00', 10 * 60)).toBe('13:00–15:00');
    expect(trimWindow('09:00–10:30', 10 * 60 + 20)).toBeNull();
    expect(trimWindow('09:00–10:00', 11 * 60)).toBeNull();
    expect(trimWindow('nonsense', 0)).toBeNull();
  });
  it('removes rows without a useful window', () => {
    const trimmed = trimDay(day(['08:00–09:00', '13:00–15:00']), 12 * 60);
    expect(trimmed.groups[0].rows[0].windows).toEqual(['13:00–15:00']);
    expect(trimDay(day(['08:00–09:00']), 12 * 60).groups[0].rows).toEqual([]);
  });
  it('reads Madrid wall-clock minutes', () => {
    expect(minutesOfDay(new Date('2026-11-28T11:30:00Z'))).toBe(12 * 60 + 30);
  });
  it('plans a day through buildSheet and buildRoute', () => {
    const points = [
      place('Meals', 'Mo-Su 13:00-15:00'),
      place('Showers', 'Mo-Su 10:00-12:00', { category: 'hygiene', needs: ['hygiene'] })
    ];
    const early = planDay(points, raval, ['food', 'hygiene'], 'en', new Date('2026-11-28T08:00:00Z'));
    expect(early.steps.map(s => s.need)).toEqual(['hygiene', 'food']);
    expect(early.selection).toMatchObject({ start: '2026-11-28', needs: ['food', 'hygiene'], areaCode: '1' });
    const late = planDay(points, raval, ['food', 'hygiene'], 'en', new Date('2026-11-28T12:30:00Z'));
    expect(late.steps.map(s => s.need)).toEqual(['food']);
    expect(late.steps[0].arrive).toBe('13:30');
    expect(planDay(points, raval, [], 'en').steps).toEqual([]);
  });
  it('builds a sheet link without data overrides', () => {
    const { selection } = planDay([], raval, ['food'], 'es', new Date('2026-11-28T08:00:00Z'));
    expect(routeLink(selection, 'https://example.org/app/?data=x#place=1')).toBe('https://example.org/app/#s=es.1.food.2026-11-28');
  });
});
