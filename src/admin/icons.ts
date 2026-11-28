/** Icon shapes of the designer's panel: ui glyphs (24 grid) and the service tiles (colour = family, glyph = service). */
const UI: Record<string, string> = {
  building: 'M4 21V5l8-3 8 3v16M9 21v-5h6v5M8 9h2M14 9h2M8 13h2M14 13h2',
  inbox: 'M3 13l3-8h12l3 8v6H3ZM3 13h5l1 3h6l1-3h5',
  users: 'M6 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M2 20a7 7 0 0 1 14 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 4 6',
  plus: 'M12 5v14M5 12h14',
  search: 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0M16.5 16.5L21 21',
  pencil: 'M4 20h4L19 9l-4-4L4 16ZM13 7l4 4',
  back: 'M15 5l-7 7 7 7',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5Z',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8v.01',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  check: 'M5 12l4 4 10-10',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  upload: 'M12 20V8M7 13l5-5 5 5M5 4h14',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  reset: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5'
};
export function ui(name: keyof typeof UI | string, size = 20, stroke = 'currentColor', cls = ''): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false" class="ui ${cls}"><path d="${UI[name]}" stroke="${stroke}"/></svg>`;
}

const SQ = 'M50 2C86 2 98 14 98 50S86 98 50 98 2 86 2 50 14 2 50 2Z';
const GT = 'translate(22.4 22.4) scale(2.3)';
// [fill, edge, ink]
const FAM = { basicas: ['#F2B53A', '#8C5E0A', '#1F1D1A'], apoyo: ['#2457A6', '#2457A6', '#FFFFFF'], salud: ['#4FB39A', '#1D6B58', '#1F1D1A'], derechos: ['#5B2C83', '#5B2C83', '#FFFFFF'] } as const;
const BED = 'M3 6v13M21 14v5M3 16h18M10 16v-5h8a3 3 0 0 1 3 3M4.5 12.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0';
const GLYPH: Record<string, [keyof typeof FAM, string]> = {
  dormir: ['basicas', BED],
  dia: ['basicas', BED],
  alimentacion: ['basicas', 'M3 12h18a9 7 0 0 1-18 0ZM8 8.5c-1-1.2 1-2.3 0-3.5M12 8.5c-1-1.2 1-2.3 0-3.5M16 8.5c-1-1.2 1-2.3 0-3.5'],
  higiene: ['basicas', 'M5 21V8a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1M11 9h8M12 13v1.5M15 13v1.5M18 13v1.5M13.5 17v1.5M16.5 17v1.5'],
  consigna: ['apoyo', 'M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2ZM9.5 4.6V4a2.5 2.5 0 0 1 5 0v.6M10 15v-1.5a2 2 0 0 1 4 0V15M9 15h6v3.5H9Z'],
  empleo: ['apoyo', 'M4 8h16v12H4ZM9 8V5h6v3M4 13h16'],
  asesoramiento: ['derechos', 'M12 3v18M8 21h8M4 7h16M5 7l-3 7M5 7l3 7M2 14h6M2 14a3 3 0 0 0 6 0M19 7l-3 7M19 7l3 7M16 14h6M16 14a3 3 0 0 0 6 0'],
  adicciones: ['salud', 'M5.17 13.17L13.17 5.17A4 4 0 0 1 18.83 10.83L10.83 18.83A4 4 0 0 1 5.17 13.17ZM9.17 9.17L14.83 14.83'],
  sanitaria: ['salud', 'M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z'],
  otros: ['apoyo', 'M6 12h.01M12 12h.01M18 12h.01M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0']
};
export function tile(service: string, size = 28): string {
  const g = GLYPH[service] ?? GLYPH.otros, f = FAM[g[0]];
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${SQ}" fill="${f[0]}" stroke="${f[1]}" class="tile"/><g transform="${GT}"><path d="${g[1]}" stroke="${f[2]}" class="gl"/></g></svg>`;
}
