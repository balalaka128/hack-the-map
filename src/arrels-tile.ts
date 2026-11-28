import { glyphFamily, tileFor } from './icons';

/** Arrels tile as drawn in the designer's icon set: one rounded shape for every family, family colours. */
export function designerTile(key: string): string {
  return tileFor(key, glyphFamily(key), 100, 'squircle').replace(/ width="100" height="100"/, '').replace('<svg ', '<svg class="atile" ');
}

/** Speech bubble in the 24px stroke style (no emoji). */
export const chatGlyph = '<svg class="ui-i" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 20l1.4-4.2A8 8 0 1 1 8.4 18.7L4 20Z"/></svg>';
