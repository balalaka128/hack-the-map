import { describe, it, expect } from 'vitest';
import copy from './i18n/volunteer.json';
import { cardLines, emptyState, isEmpty, isRtl, normalizeState, toggle, volunteerHash, volunteerText, SKILLS, TIMES, VOLUNTEER_LANGUAGES } from './volunteer';

describe('volunteer screen', () => {
  it('has every string in all 7 languages', () => {
    const dict = copy as Record<string, Record<string, string>>;
    const keys = Object.keys(dict.es).sort();
    expect(Object.keys(dict).sort()).toEqual([...VOLUNTEER_LANGUAGES].sort());
    for (const lang of VOLUNTEER_LANGUAGES) {
      expect(Object.keys(dict[lang]).sort()).toEqual(keys);
      for (const value of Object.values(dict[lang])) expect(value.trim().length).toBeGreaterThan(0);
    }
    for (const s of SKILLS) expect(keys).toContain('skill_' + s);
    for (const t of TIMES) expect(keys).toContain('time_' + t);
  });
  it('marks Arabic and Urdu as right-to-left only', () => {
    expect(VOLUNTEER_LANGUAGES.filter(isRtl)).toEqual(['ar', 'ur']);
  });
  it('toggles choices and drops unknown or orphan values', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
    expect(normalizeState({ skills: ['food', 'hack'], langs: ['fr', 'xx'], times: ['weekend'] }))
      .toEqual({ skills: ['food'], langs: [], times: ['weekend'] });
    expect(normalizeState('junk')).toEqual(emptyState());
    expect(isEmpty(emptyState())).toBe(true);
  });
  it('builds the card with the language list and a Spanish line for staff', () => {
    const state = normalizeState({ skills: ['lang', 'food'], langs: ['ur', 'ar'], times: ['morning'] });
    const lines = cardLines(state, 'ar');
    expect(lines).toHaveLength(3);
    expect(lines[0].text).toContain('العربية · اردو');
    expect(lines[0].staff).toBe('Hablo idiomas: العربية · اردو');
    expect(lines[1].staff).toBe('Puedo llevar comida');
    expect(cardLines(state, 'es').every(l => l.staff === '')).toBe(true);
  });
  it('recognises only its own hash', () => {
    expect(volunteerHash('#volunteer')).toBe(true);
    expect(volunteerHash('#sheet')).toBe(false);
  });
});
