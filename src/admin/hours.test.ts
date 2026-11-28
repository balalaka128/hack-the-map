import { describe, expect, it } from 'vitest';
import { buildOsm, emptyWeek, parseWeek, summarize } from './hours';

describe('panel hours', () => {
  it('parses and rebuilds simple weekly hours', () => {
    const text = 'Mo 11:30-13:30,15:00-17:30; Tu,Th,Fr 10:00-13:30; We 10:00-13:30,15:00-17:30';
    const week = parseWeek(text)!;
    expect(week[0]).toEqual([['11:30', '13:30'], ['15:00', '17:30']]);
    expect(week[3]).toEqual([['10:00', '13:30']]);
    expect(week[5]).toEqual([]);
    expect(parseWeek(buildOsm(week))).toEqual(week);
  });
  it('groups equal days and uses ranges from three days up', () => {
    const w = parseWeek('Mo-Fr 09:00-12:00,15:30-18:30; Sa 09:00-12:00')!;
    expect(buildOsm(w)).toBe('Mo-Fr 09:00-12:00,15:30-18:30; Sa 09:00-12:00');
    expect(buildOsm(parseWeek('Mo,Tu 10:00-11:00')!)).toBe('Mo,Tu 10:00-11:00');
    expect(buildOsm(parseWeek('Mo,We,Fr 10:00-11:00')!)).toBe('Mo,We,Fr 10:00-11:00');
  });
  it('handles 24/7, off, and later rules overriding earlier ones', () => {
    expect(parseWeek('24/7')!.every(d => d[0][1] === '24:00')).toBe(true);
    expect(parseWeek('off')).toEqual(emptyWeek());
    expect(parseWeek('Mo-Su 09:00-12:00; Sa 10:00-11:00')![5]).toEqual([['10:00', '11:00']]);
  });
  it('refuses syntax it cannot edit, so the original text is kept', () => {
    for (const text of ['Mo-Fr 09:00-12:00; PH off', 'Jun-Aug Mo 09:00-12:00', 'sunrise-sunset', 'Mo-Fr 9am-5pm', 'week 1-3 Mo 10:00-11:00']) expect(parseWeek(text)).toBeNull();
  });
  it('drops windows that end before they start and builds an empty string for a closed week', () => {
    const w = emptyWeek(); w[0] = [['12:00', '10:00']];
    expect(buildOsm(w)).toBe('');
  });
  it('summarizes for the preview', () => {
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    expect(summarize(parseWeek('Mo-Fr 09:00-14:00; Sa 10:00-12:00')!, names)).toEqual([
      { days: 'Mon–Fri', text: '9:00–14:00' }, { days: 'Sat', text: '10:00–12:00' }
    ]);
  });
});
