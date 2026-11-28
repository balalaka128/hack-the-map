import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import x from './i18n/x-staff.json';

describe('staff link', () => {
  it('has the text in all seven languages', () => {
    for (const l of ['ca', 'es', 'en', 'fr', 'ar', 'ro', 'ur'] as const) expect(x[l].staffLink.length).toBeGreaterThan(3);
  });
  it('is the last block of the home screen and opens the admin page', () => {
    expect(readFileSync('src/home.ts', 'utf8')).toContain('main.append(head, intro, emergency(), body, staffLink(t));');
    expect(readFileSync('src/staff-link.ts', 'utf8')).toContain("a.href = '/admin.html'");
  });
});
