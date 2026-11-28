// Arrels service glyphs (24x24 grid, 2px round stroke, no fill). The first block is taken from the Arrels icon set;
// the second block is drawn in the same style for services Arrels has no glyph for.
// key = category key ('food','hygiene','rest','sleep','storage','health','women','info','water','toilet','shelter','wifi'),
// need key ('charge','dog','papers',...) or flag key ('24h','dog','women','addictions').
import { familyFor, categoryFor, type Family } from './config';

export interface GlyphOptions { size?: number; color?: string }
export interface TileOptions { size?: number; shape?: 'family' | 'squircle' }

const arrels = {
  rest: 'M3 6v13M21 14v5M3 16h18M10 16v-5h8a3 3 0 0 1 3 3M4.5 12.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  food: 'M3 12h18a9 7 0 0 1-18 0ZM8 8.5c-1-1.2 1-2.3 0-3.5M12 8.5c-1-1.2 1-2.3 0-3.5M16 8.5c-1-1.2 1-2.3 0-3.5',
  hygiene: 'M5 21V8a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1M11 9h8M12 13v1.5M15 13v1.5M18 13v1.5M13.5 17v1.5M16.5 17v1.5',
  social: 'M6 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 20v-1a6 6 0 0 1 12 0v1M14.5 8.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M17 14a4 4 0 0 1 4 4v2',
  storage: 'M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2ZM9.5 4.6V4a2.5 2.5 0 0 1 5 0v.6M10 15v-1.5a2 2 0 0 1 4 0V15M9 15h6v3.5H9Z',
  women: 'M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V5.5a1.5 1.5 0 0 1 3 0V12M17 12V8a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1.5A6.5 6.5 0 0 1 5 14.5V12a1.5 1.5 0 0 1 3 0M8 16c2-1.2 4.5-1.2 6.5 0',
  health: 'M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z',
  addictions: 'M5.17 13.17L13.17 5.17A4 4 0 0 1 18.83 10.83L10.83 18.83A4 4 0 0 1 5.17 13.17ZM9.17 9.17L14.83 14.83',
  info: 'M12 3v18M8 21h8M4 7h16M5 7l-3 7M5 7l3 7M2 14h6M2 14a3 3 0 0 0 6 0M19 7l-3 7M19 7l3 7M16 14h6M16 14a3 3 0 0 0 6 0'
};
const drawn = {
  venus: 'M6.5 8.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M12 14v8M8.5 18.5h7',
  mars: 'M4.5 14.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M14 10l6.5-6.5M15 3.5h5.5V9',
  sleep: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  water: 'M12 3S5.5 10 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10 12 3 12 3ZM9 15a3 3 0 0 0 3 3',
  toilet: 'M7 3h10v5H7ZM4 10h16c0 5-3.5 8-8 8s-8-3-8-8ZM9 18l-.8 3h7.6L15 18',
  shelter: 'M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-5h4v5',
  wifi: 'M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.8 16a5 5 0 0 1 6.4 0M12 19.5v.01',
  dog: 'M5 11.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M8.4 6.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M12.4 6.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M15.8 11.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M12 12c-3 0-5.5 3-5.5 5.2 0 1.6 1.4 2 2.8 1.8 1-.2 1.8-.5 2.7-.5s1.7.3 2.7.5c1.4.2 2.8-.2 2.8-1.8C17.5 15 15 12 12 12Z',
  '24h': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2',
  charge: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0ZM12 17v4',
  papers: 'M6 3h9l4 4v14H6ZM15 3v4h4M9 12h7M9 16h7'
};
const paths: Record<string, string> = { ...arrels, ...drawn };
const familyOfKey: Record<string, Family['key']> = { charge: 'basic', dog: 'basic', '24h': 'basic', papers: 'support', addictions: 'health', women: 'emergency' };
const fallback = 'M6 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0';

/** Path data (24x24 grid) for the key; a plain circle for unknown keys. */
export function glyphPath(key: string): string { return paths[key] ?? fallback; }

/** Inline SVG (24x24 stroke glyph) for the key; always returns valid markup. */
export function glyphSvg(key: string, opts: GlyphOptions = {}): string {
  const s = opts.size ?? 24, c = opts.color ?? 'currentColor';
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-glyph="${key}"><path d="${glyphPath(key)}"/></svg>`;
}

/** Family of a category, need or flag key. */
export function glyphFamily(key: string): Family {
  const cat = categoryFor(key);
  return familyFor(cat ? cat.family : (familyOfKey[key] ?? 'rights'));
}

/** Glyph inside its family shape (shape + colour = family, glyph = service); readable in black and white. */
export function glyphTile(key: string, opts: TileOptions = {}): string {
  return tileFor(key, glyphFamily(key), opts.size ?? 32, opts.shape);
}

/** Same tile for an explicit family (proportions of the Arrels set: glyph ~57% of the tile, 2.2 stroke, family border colour). */
const SQUIRCLE = 'M50 2C86 2 98 14 98 50S86 98 50 98 2 86 2 50 14 2 50 2Z';
export function tileFor(key: string, f: Family, s = 32, shape: 'family' | 'squircle' = 'family'): string {
  // The designer's icon set draws every family on one rounded shape (tiles/*.svg).
  if (shape === 'squircle') return `<svg viewBox="0 0 100 100" width="${s}" height="${s}" aria-hidden="true" focusable="false" data-glyph="${key}" data-shape="squircle" data-fam="${f.key}"><path d="${SQUIRCLE}" fill="${f.color}" stroke="${f.border}" stroke-width="3" stroke-linejoin="round"/><g transform="translate(22.4 22.4) scale(2.3)" fill="none" stroke="${f.iconColor}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphPath(key)}"/></g></svg>`;
  return `<svg viewBox="0 0 32 32" width="${s}" height="${s}" aria-hidden="true" focusable="false" data-glyph="${key}" data-shape="${f.shape}" data-fam="${f.key}"><path d="${f.path}" fill="${f.color}" stroke="${f.border}" stroke-width="1.2" stroke-linejoin="round"/><g transform="translate(6.9 6.9) scale(.76)" fill="none" stroke="${f.iconColor}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphPath(key)}"/></g></svg>`;
}
