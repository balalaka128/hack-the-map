// Arrels service glyphs. Lane A replaces the body; the exported API is fixed so other lanes can import it now.
// key = category key ('food','hygiene','rest','sleep','storage','health','women','info','water','toilet','shelter','wifi'),
// need key ('charge','dog','papers',...) or flag key ('24h','dog','women','addictions').
export interface GlyphOptions { size?: number; color?: string }
/** Inline SVG (24x24 stroke glyph) for the key; always returns valid markup. */
export function glyphSvg(key: string, opts: GlyphOptions = {}): string {
  const s = opts.size ?? 24, c = opts.color ?? 'currentColor';
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-glyph="${key}"><circle cx="12" cy="12" r="6"/></svg>`;
}
