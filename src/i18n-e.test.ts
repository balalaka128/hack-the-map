import { describe, expect, it } from 'vitest';
import x from './i18n/x-e.json';

describe('lane E texts', () => {
  it('has every key in all six languages, with the same placeholders', () => {
    const langs = ['ca', 'es', 'en', 'fr', 'ar', 'ro'] as const;
    const keys = Object.keys(x.en);
    for (const lang of langs) {
      expect(Object.keys(x[lang]).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        const holders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
        expect(holders((x[lang] as Record<string, string>)[key])).toEqual(holders((x.en as Record<string, string>)[key]));
      }
    }
  });
});
