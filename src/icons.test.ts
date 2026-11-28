import { describe, expect, it } from 'vitest';
import { config, families } from './config';
import { glyphFamily, glyphPath, glyphSvg, glyphTile } from './icons';
import { dictionaries, languages } from './i18n';

describe('icons', () => {
  const keys = [...config.categories.map(c => c.key), 'charge', 'dog', 'papers', '24h', 'addictions'];
  it('has a real glyph for every category, need and flag key', () => {
    for (const k of keys) {
      expect(glyphPath(k), k).not.toBe(glyphPath('unknown-key'));
      expect(glyphSvg(k)).toContain(`d="${glyphPath(k)}"`);
    }
  });
  it('keeps the family of each category inside the tile', () => {
    for (const c of config.categories) {
      const f = glyphFamily(c.key);
      expect(f.key).toBe(c.family);
      expect(glyphTile(c.key)).toContain(`fill="${f.color}"`);
      expect(glyphTile(c.key)).toContain(`data-shape="${f.shape}"`);
    }
  });
  it('falls back to a valid glyph for unknown keys', () => {
    expect(glyphSvg('nope', { size: 10, color: '#000' })).toContain('width="10"');
  });
  it('has labels in every language', () => {
    for (const l of languages) {
      for (const f of families) expect(f.labels[l]).toBeTruthy();
      for (const c of config.categories) expect(c.labels[l]).toBeTruthy();
    }
    expect(config.categories[0].labels.fr).not.toBe(config.categories[0].labels.en);
  });
  it('translates the base dictionaries', () => {
    for (const l of ['fr', 'ar', 'ro'] as const) expect(dictionaries[l].search).not.toBe(dictionaries.en.search);
  });
});
