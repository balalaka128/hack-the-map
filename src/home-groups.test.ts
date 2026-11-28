import { describe, expect, it } from 'vitest';
import { TINT, CHIPS } from './home-groups';
import { config } from './config';
import { dictionaries } from './i18n';

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const dict = dictionaries as Record<string, Record<string, unknown>>;

describe('home groups', () => {
  it('dark text on every card colour is at least AA', () => {
    for (const c of Object.values(TINT)) expect(ratio(c, '#1f1d1a')).toBeGreaterThanOrEqual(4.5);
  });
  it('every chip opens a real category and has a text in all languages', () => {
    for (const chips of Object.values(CHIPS)) for (const c of chips) {
      expect(config.categories.some(x => x.key === c.cat)).toBe(true);
      for (const lang of Object.keys(dict)) expect(typeof dict[lang]['hc_' + c.id]).toBe('string');
    }
  });
  it('card lines exist in all languages', () => {
    for (const lang of Object.keys(dict)) for (const k of ['hg_emergency', 'hg_basic', 'hg_health', 'hg_support', 'hg_rights', 'seeAll', 'hgMissTitle', 'hgMissText'])
      expect(typeof dict[lang][k]).toBe('string');
  });
});
