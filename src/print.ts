import { isRtl, type Language } from './config';
import { familyForPlace, categoryForPlace, type Family } from './config';
import { glyphSvg } from './icons';
import { qrMatrix, qrPath } from './qr';
import { formatSheetDate, type SheetLang } from './sheet';
import type { Coordinate, Place } from './types';
import './print.css';

export type PrintSize = 'A4' | 'A6';
export interface PrintItem {
  /** Number drawn in the pin and in the legend. */
  n: number;
  place: Place;
  /** Service glyph key (category or need). */
  glyph: string;
  /** Route mode: planned arrival, HH:MM. */
  time?: string;
  /** Route mode: opening window shown instead of the free-text hours. */
  hours?: string;
}
export interface PrintOptions {
  items: PrintItem[];
  size: PrintSize;
  lang: Language;
  t: (key: string, values?: Record<string, string | number>) => string;
  /** Link to the online version, used for the QR code. */
  url: string;
  title: string;
  route?: boolean;
  now?: Date;
  /** Total number of places before the cap, to print the "first N of M" note. */
  total?: number;
}

export const PAGE_CAP: Record<PrintSize, number> = { A4: 12, A6: 5 };
export const MAX_ITEMS = 60;
/** Page content box in millimetres (the SVG map uses 1 unit = 1 mm). */
export const MAP_MM: Record<PrintSize, { w: number; h: number; r: number }> = {
  A4: { w: 190, h: 74, r: 4.2 },
  A6: { w: 95, h: 52, r: 3.3 }
};

export function paginate<T>(items: T[], cap: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += cap) pages.push(items.slice(i, i + cap));
  return pages;
}

/** Numbers items in order, keeps the first MAX_ITEMS and returns how many were dropped. */
export function numberItems(places: Place[], glyphOf: (p: Place) => string, max = MAX_ITEMS): PrintItem[] {
  return places.slice(0, max).map((place, i) => ({ n: i + 1, place, glyph: glyphOf(place) }));
}
export const glyphForPlace = (place: Place) => categoryForPlace(place)?.key ?? 'info';

// ---------- map geometry ----------
export interface Projection {
  toMM(c: Coordinate): [number, number];
  /** Metres per millimetre on paper. */
  metresPerMM: number;
  /** Visible area as [minLon, minLat, maxLon, maxLat]. */
  view: [number, number, number, number];
}
const M_LAT = 110574;
const mLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

/** Fits the coordinates into a w x h box (mm) with padding; a single place still gets some street context. */
export function makeProjection(coords: Coordinate[], w: number, h: number, pad: number, minSpanM = 700): Projection {
  const pts = coords.length ? coords : [[2.165, 41.392] as Coordinate];
  const lons = pts.map(c => c[0]), lats = pts.map(c => c[1]);
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2, lon0 = (Math.min(...lons) + Math.max(...lons)) / 2;
  const kx = mLon(lat0);
  const spanX = Math.max(minSpanM, (Math.max(...lons) - Math.min(...lons)) * kx);
  const spanY = Math.max(minSpanM * (h / w), (Math.max(...lats) - Math.min(...lats)) * M_LAT);
  const metresPerMM = Math.max(spanX / (w - 2 * pad), spanY / (h - 2 * pad));
  const toMM = (c: Coordinate): [number, number] => [
    w / 2 + ((c[0] - lon0) * kx) / metresPerMM,
    h / 2 - ((c[1] - lat0) * M_LAT) / metresPerMM
  ];
  const dLon = (w / 2) * metresPerMM / kx, dLat = (h / 2) * metresPerMM / M_LAT;
  return { toMM, metresPerMM, view: [lon0 - dLon, lat0 - dLat, lon0 + dLon, lat0 + dLat] };
}

export interface Pin { n: number; x: number; y: number; tx: number; ty: number; family: Family }
/** Pushes overlapping pins apart (true position kept in tx, ty) and keeps them inside the box. */
export function spreadPins(pins: Pin[], r: number, w: number, h: number, rounds = 40): Pin[] {
  const min = 2 * r + 0.5;
  const out = pins.map(p => ({ ...p }));
  for (let round = 0; round < rounds; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.01) { const angle = (j * 2.4) % (2 * Math.PI); dx = Math.cos(angle); dy = Math.sin(angle); d = 1; }
      const push = (min - Math.hypot(b.x - a.x, b.y - a.y) || min) / 2 + 0.05;
      a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push;
      moved = true;
    }
    for (const p of out) { p.x = Math.min(w - r, Math.max(r, p.x)); p.y = Math.min(h - r, Math.max(r, p.y)); }
    if (!moved) break;
  }
  return out;
}

export function niceScale(metresPerMM: number): { metres: number; mm: number } {
  const options = [50, 100, 200, 250, 500, 1000, 2000, 5000];
  const pick = options.find(m => m / metresPerMM >= 14) ?? options[options.length - 1];
  return { metres: pick, mm: pick / metresPerMM };
}

type Ring = number[][];
function polygonsOf(geometry: { type: string; coordinates: unknown } | null): Ring[][] {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates as Ring[]];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as Ring[][];
  return [];
}
interface DistrictFeature { properties?: { district_code?: string }; geometry: { type: string; coordinates: unknown } | null }
export interface DistrictCollection { features: DistrictFeature[] }

/** Backdrop paths (alternating light greys by district so borders show in black and white). */
export function backdropSvg(data: DistrictCollection | undefined, proj: Projection): string {
  if (!data) return '';
  const [minLon, minLat, maxLon, maxLat] = proj.view;
  let out = '';
  for (const feature of data.features) {
    const shade = Number(feature.properties?.district_code) % 2 ? '#f1f1f1' : '#dcdcdc';
    let d = '';
    for (const polygon of polygonsOf(feature.geometry)) {
      const outer = polygon[0] ?? [];
      if (!outer.some(([lon, lat]) => lon >= minLon - 0.01 && lon <= maxLon + 0.01 && lat >= minLat - 0.01 && lat <= maxLat + 0.01)) continue;
      for (const ring of polygon) {
        let last: [number, number] | null = null;
        const pts: string[] = [];
        for (const c of ring) {
          const p = proj.toMM([c[0], c[1]]);
          if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.25) continue;
          last = p;
          pts.push(`${p[0].toFixed(1)} ${p[1].toFixed(1)}`);
        }
        if (pts.length > 2) d += 'M' + pts.join('L') + 'z';
      }
    }
    if (d) out += `<path d="${d}" fill="${shade}" stroke="#6b6b6b" stroke-width=".25" stroke-linejoin="round"/>`;
  }
  return out;
}

const num = (v: number) => v.toFixed(2);
/** Static vector map: district backdrop, numbered pins in family shapes, optional route line. */
export function mapSvg(items: PrintItem[], districts: DistrictCollection | undefined, size: PrintSize, route: boolean): string {
  const { w, h, r } = MAP_MM[size];
  const placed = items.filter(i => i.place.geometry);
  const proj = makeProjection(placed.map(i => i.place.geometry!.coordinates), w, h, r + 4);
  const pins = spreadPins(placed.map(i => {
    const [x, y] = proj.toMM(i.place.geometry!.coordinates);
    return { n: i.n, x, y, tx: x, ty: y, family: familyForPlace(i.place) };
  }), r, w, h);
  let body = backdropSvg(districts, proj);
  if (route && pins.length > 1) {
    body += `<polyline points="${pins.map(p => `${num(p.tx)},${num(p.ty)}`).join(' ')}" fill="none" stroke="#000" stroke-width=".6" stroke-dasharray="2 1.2" stroke-linejoin="round"/>`;
  }
  const k = (2 * r) / 32;
  for (const p of pins) {
    const moved = Math.hypot(p.x - p.tx, p.y - p.ty) > r * 0.6;
    if (moved) body += `<line x1="${num(p.tx)}" y1="${num(p.ty)}" x2="${num(p.x)}" y2="${num(p.y)}" stroke="#000" stroke-width=".35"/><circle cx="${num(p.tx)}" cy="${num(p.ty)}" r=".9" fill="#000"/>`;
  }
  for (const p of pins) {
    const f = p.family;
    const place = `translate(${num(p.x - r)} ${num(p.y - r)}) scale(${num(k)})`;
    body += `<g transform="${place}"><path d="${f.path}" fill="#fff"/><path d="${f.path}" fill="${f.color}" fill-opacity=".3" stroke="#000" stroke-width="2.2" stroke-linejoin="round"/></g>` +
      `<text x="${num(p.x)}" y="${num(p.y + (f.shape === 'shield' ? -0.2 : 0))}" text-anchor="middle" dominant-baseline="central" font-size="${num(r * (p.n > 9 ? 1.05 : 1.3))}" font-weight="800" fill="#000">${p.n}</text>`;
  }
  const scale = niceScale(proj.metresPerMM);
  body += `<g transform="translate(4 ${h - 5})"><path d="M0 0v-2M${num(scale.mm)} 0v-2M0 0h${num(scale.mm)}" stroke="#000" stroke-width=".5" fill="none"/>` +
    `<text x="${num(scale.mm + 1.5)}" y="-.2" font-size="3" fill="#000">${scale.metres >= 1000 ? scale.metres / 1000 + ' km' : scale.metres + ' m'}</text></g>` +
    `<g transform="translate(${w - 6} 7)"><path d="M0 2V-3.5M-1.6 -1.6L0 -3.5L1.6 -1.6" stroke="#000" stroke-width=".5" fill="none"/><text x="0" y="5.6" font-size="3" text-anchor="middle" fill="#000">N</text></g>`;
  return `<svg class="pp-map-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Map">` +
    `<rect width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width=".4"/><svg x="0" y="0" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${body}</svg></svg>`;
}

/** Small shape with a number, used in the legend table. */
export function numberBadge(item: PrintItem): string {
  const f = familyForPlace(item.place);
  return `<svg viewBox="0 0 32 32" class="pp-badge" aria-hidden="true"><path d="${f.path}" fill="#fff"/><path d="${f.path}" fill="${f.color}" fill-opacity=".3" stroke="#000" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<text x="16" y="17" text-anchor="middle" dominant-baseline="central" font-size="${item.n > 9 ? 15 : 18}" font-weight="800" fill="#000">${item.n}</text></svg>`;
}

export function updatedDate(items: PrintItem[]): string {
  return items.reduce((latest, i) => (i.place.properties.updated_at > latest ? i.place.properties.updated_at : latest), '');
}
const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** Replaces the English day codes of an opening-hours string by short local weekday names. */
export function localWeekdays(text: string, lang: Language): string {
  const names = DAY_CODES.map((_, i) => new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 23 + i))));
  return text.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, code => names[DAY_CODES.indexOf(code)]).replace(/\bPH\b/g, '★');
}
/** Compact opening hours for the table: language-neutral OSM string when parsed, else the free text; always short. */
export function hoursText(p: Place['properties'], size: PrintSize, fallback: string, lang: Language = 'en'): string {
  const parsed = p.hours_status !== 'unknown' && p.opening_hours;
  let raw = (parsed ? p.opening_hours : p.hours_text || '').replace(/\s+/g, ' ').trim();
  if (parsed) raw = localWeekdays(raw, lang);
  if (!raw) return fallback;
  const max = size === 'A4' ? 110 : 60;
  return raw.length <= max ? raw : raw.slice(0, max - 1).replace(/[\s;,]+\S*$/, '') + '…';
}
export const onlineLabel = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

// ---------- DOM ----------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}
const svgHolder = (html: string, className: string) => {
  const e = el('span', '', className);
  e.innerHTML = html; // markup assembled from config constants, numbers and map coordinates only
  return e;
};

function dateText(date: string, lang: Language): string {
  return /^\d{4}-\d{2}-\d{2}/.test(date) ? formatSheetDate(date.slice(0, 10), lang as SheetLang) : date;
}

function qrSvg(url: string): string {
  const m = qrMatrix(url);
  if (!m) return '';
  const n = m.length;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="pp-qr" role="img" aria-label="QR" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${qrPath(m)}" fill="#000"/></svg>`;
}

export function buildPrintPages(opts: PrintOptions, districts?: DistrictCollection): HTMLElement {
  const { t, lang, size } = opts;
  const now = opts.now ?? new Date();
  const root = el('div', '', `pp-root pp-${size.toLowerCase()}`);
  root.id = 'print-root';
  root.dir = isRtl(lang) ? 'rtl' : 'ltr';
  root.lang = lang;
  const pages = paginate(opts.items.slice(0, MAX_ITEMS), PAGE_CAP[size]);
  const printed = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : lang, { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(now);
  const updated = updatedDate(opts.items);
  const slogan = lang === 'ca' ? '#ningúdormintalcarrer' : '#nadiedurmiendoenlacalle';
  pages.forEach((page, index) => {
    const section = el('section', '', 'pp-page');
    const head = el('div', '', 'pp-head');
    const brand = el('div', '', 'pp-brand');
    const logo = el('img');
    logo.src = '/arrels-logo.png'; logo.alt = ''; logo.onerror = () => logo.remove();
    const sloganEl = el('span', slogan, 'pp-slogan'); sloganEl.dir = 'ltr';
    brand.append(logo, el('strong', 'Fundació Arrels'), sloganEl);
    const meta = el('div', '', 'pp-meta');
    meta.append(el('span', t('printDate', { date: printed })));
    if (updated) meta.append(el('span', t('printUpdated', { date: dateText(updated, lang) })));
    head.append(brand, el('h1', opts.title), meta);

    const map = svgHolder(mapSvg(page, districts, size, Boolean(opts.route)), 'pp-map');
    const table = el('table', '', 'pp-table');
    const header = el('tr');
    const cols = ['printColNumber', 'printColName', 'printColAddress', opts.route ? 'printColTime' : 'printColHours', 'printColService'];
    for (const key of cols) { const th = el('th', t(key)); th.scope = 'col'; header.append(th); }
    const thead = el('thead'); thead.append(header);
    const tbody = el('tbody');
    for (const item of page) {
      const p = item.place.properties;
      const row = el('tr');
      const nCell = el('td', '', 'pp-n'); nCell.append(svgHolder(numberBadge(item), 'pp-badge-wrap'));
      const name = el('td', '', 'pp-name'); name.append(el('strong', p.name));
      if (!item.place.geometry) name.append(el('small', t('printNoPosition')));
      const addr = el('td', p.address, 'pp-addr');
      const hours = el('td', '', 'pp-hours');
      const clamp = el('div', '', 'pp-clamp');
      hours.append(clamp);
      if (item.time) {
        const window_ = el('small'); const b = document.createElement('bdi'); b.dir = 'ltr'; b.textContent = item.hours ?? ''; window_.append(b);
        clamp.append(el('strong', item.time), window_);
      }
      else clamp.append(document.createTextNode(hoursText(p, size, t('noHours'), lang)));
      const glyph = el('td', '', 'pp-glyph'); glyph.append(svgHolder(glyphSvg(item.glyph, { size: 20, color: '#000' }), 'pp-glyph-wrap'));
      row.append(nCell, name, addr, hours, glyph);
      tbody.append(row);
    }
    table.append(thead, tbody);

    const foot = el('footer', '', 'pp-foot');
    const info = el('div', '', 'pp-foot-text');
    const urlEl = el('span', onlineLabel(opts.url), 'pp-url'); urlEl.dir = 'ltr';
    info.append(el('strong', t('printOnline')), urlEl, el('span', t('printEmergency'), 'pp-112'));
    if (opts.total && opts.total > opts.items.length) info.append(el('small', t('printMore', { n: opts.items.length, total: opts.total })));
    foot.append(svgHolder(qrSvg(opts.url), 'pp-qr-wrap'), info, el('span', t('printPage', { n: index + 1, m: pages.length }), 'pp-pageno'));
    section.append(head, map, table, foot);
    root.append(section);
  });
  return root;
}

// ---------- page lifecycle ----------
let districtsCache: DistrictCollection | undefined;
let districtsRequest: Promise<void> | undefined;
export function preloadDistricts(): Promise<void> {
  districtsRequest ??= fetch('/data/districts.geojson').then(r => (r.ok ? r.json() : Promise.reject(new Error('districts')))).then(d => { districtsCache = d; }).catch(() => { districtsRequest = undefined; });
  return districtsRequest;
}

export function mountPrint(opts: PrintOptions): void {
  document.getElementById('print-root')?.remove();
  document.body.append(buildPrintPages(opts, districtsCache));
  let page = document.getElementById('print-page-style');
  if (!page) { page = el('style'); page.id = 'print-page-style'; document.head.append(page); }
  // A6 is not a named page size in CSS, so both sizes are given in millimetres.
  page.textContent = opts.size === 'A4' ? '@page{size:210mm 297mm;margin:10mm}' : '@page{size:105mm 148mm;margin:5mm}';
  document.body.classList.add('print-mode');
}
export function unmountPrint(): void {
  document.body.classList.remove('print-mode');
  document.getElementById('print-root')?.remove();
}
if (typeof window !== 'undefined') window.addEventListener('afterprint', unmountPrint);

export async function printNow(opts: PrintOptions): Promise<void> {
  await preloadDistricts();
  mountPrint(opts);
  // One frame so the new layout is styled before the dialog opens.
  await new Promise(resolve => requestAnimationFrame(() => resolve(null)));
  window.print();
}

/** Small dialog asking for the paper size; resolves to null when cancelled. */
export function askPrintSize(t: PrintOptions['t']): Promise<PrintSize | null> {
  return new Promise(resolve => {
    const previous = document.activeElement as HTMLElement | null;
    const backdrop = el('div', '', 'pd-backdrop');
    const box = el('div', '', 'pd-box');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t('printSizeTitle'));
    const done = (value: PrintSize | null) => { backdrop.remove(); previous?.focus(); resolve(value); };
    const a4 = el('button', t('printA4'), 'pd-choice'), a6 = el('button', t('printA6'), 'pd-choice'), cancel = el('button', t('printCancel'), 'pd-cancel');
    a4.onclick = () => done('A4'); a6.onclick = () => done('A6'); cancel.onclick = () => done(null);
    backdrop.onclick = e => { if (e.target === backdrop) done(null); };
    box.onkeydown = e => { if (e.key === 'Escape') done(null); };
    box.append(el('h2', t('printSizeTitle')), a4, a6, cancel);
    backdrop.append(box);
    document.body.append(backdrop);
    a4.focus();
  });
}
