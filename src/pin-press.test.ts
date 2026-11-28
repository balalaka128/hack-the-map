import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Regression: pressing a map pin used to add .m-down (transform: scale !important), which replaced
// Leaflet's translate3d and sent the pin flying to the corner of the map pane.
const css = readFileSync(new URL('./motion.css', import.meta.url), 'utf8');
const ts = readFileSync(new URL('./motion.ts', import.meta.url), 'utf8');

describe('map pins are never press-scaled or transitioned by the motion layer', () => {
  it('every .m-down rule that sets transform skips Leaflet marker icons', () => {
    const rules = css.split('}').filter((r) => /\.m-down/.test(r) && /transform\s*:\s*(scale|none)/.test(r) && !/\.place-row\.m-down/.test(r));
    expect(rules.length).toBeGreaterThanOrEqual(2);
    for (const r of rules) expect(r).toContain('.m-down:not(.leaflet-marker-icon)');
  });
  it('the role=button transition does not apply to marker icons (they carry role=button)', () => {
    const rule = css.split('}').find((r) => r.includes('[role=button]') && r.includes('transition:transform 460ms'))!;
    expect(rule).toContain('[role=button]:not(.leaflet-control *):not(.leaflet-marker-icon)');
  });
  it('the pointerdown handler ignores marker icons', () => {
    expect(ts).toMatch(/closest\('\.leaflet-control, \.leaflet-marker-icon'\)/);
  });
});
