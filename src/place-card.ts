import type { Place, Properties, Audience, ReferralLimit, Coordinate } from './types';
import { categoryFor, familyFor, shapeSvg, type Language, type FamilyKey } from './config';
import { distance, safeGoogleMapsUrl } from './data';
import { getHours, placeHours, dailyWindows, type HoursState } from './hours';
import { glyphSvg, tileFor } from './icons';
import { is24h, isAddictions, isWomenOnly, isMenOnly, hasWomenSpace, servicesOf, weekLines } from './need';
import { isoToday } from './sheet';
import { WHATSAPP_LIMIT, whatsAppUrl } from './route';

export { safeGoogleMapsUrl };
type T = (key: string, values?: Record<string, string | number>) => string;

/* ---------- pure logic ---------- */

export interface Access { audiences: Audience[]; limit: ReferralLimit }
export interface Variant { hours: string; access: Access }
export interface ServiceRow { key: string; family: FamilyKey; variants: Variant[]; appointment: string[] }

const EXTRA_FAMILY: Record<string, FamilyKey> = { charge: 'support', dog: 'basic', storage: 'basic' };
/** Glyph / label key of a service: `papers` is shown as advice and rights. */
const serviceKey = (need: string) => (need === 'papers' ? 'info' : need);
const needKeyOf = (key: string) => (key === 'info' ? 'papers' : key);
export const familyOfService = (key: string): FamilyKey => categoryFor(key)?.family ?? EXTRA_FAMILY[key] ?? 'rights';

/** Service keys of a place: its categories first, then extra needs (charge, dog, papers...). */
export function serviceKeys(p: Properties): string[] {
  const keys: string[] = [];
  for (const key of [...(p.categories ?? [p.category]), ...p.needs.map(serviceKey)]) if (key && !keys.includes(key)) keys.push(key);
  return keys;
}

/** One row per service with its own hours values, access rules and appointment times. */
export function serviceRows(p: Properties): ServiceRow[] {
  const keys = serviceKeys(p);
  return keys.map(key => {
    const need = needKeyOf(key) as keyof NonNullable<Properties['need_hours']>;
    let values: string[] = [];
    if (p.need_hours) values = [p.need_hours[need] ?? []].flat().filter(Boolean);
    else if (keys.length === 1 && p.hours_status !== 'unknown' && p.opening_hours) values = [p.opening_hours];
    const rules = p.service_access?.[need];
    const list = [...values];
    if (!list.length || rules?.['']) list.push('');
    const variants = list.map(hours => {
      const rule = rules?.[hours];
      return { hours, access: { audiences: rule?.audiences ?? (p.audience ? [p.audience] : []), limit: rule?.referral_limit ?? p.referral_limit } };
    });
    return { key, family: familyOfService(key), variants, appointment: p.appointment_hours?.[need] ?? [] };
  });
}

/** Google Maps target used by "Check hours in Google Maps": the stored link, else a name + address search. */
export function googleMapsCheckUrl(p: Properties): string {
  const stored = safeGoogleMapsUrl(p.google_maps_url);
  if (stored) return stored;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.name, p.address].filter(Boolean).join(' '));
}

export function walkingDirectionsUrl(place: Place): string {
  if (place.geometry) {
    const [lon, lat] = place.geometry.coordinates;
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
  }
  const p = place.properties;
  return 'https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=' + encodeURIComponent([p.name, p.address].filter(Boolean).join(' '));
}

export function placeLink(base: string, id: string): string {
  return `${base}#place=${encodeURIComponent(id)}`;
}

/** Cuts to `max` UTF-16 units without splitting a surrogate pair. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = Math.max(0, max - 1);
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut--;
  return text.slice(0, cut).trimEnd() + '…';
}

/** Merges overlapping "HH:MM–HH:MM" windows from several services into one sorted list. */
export function mergeWindows(windows: string[]): string[] {
  const toMin = (c: string) => { const [h, m] = c.split(':').map(Number); return h * 60 + m; };
  const clock = (n: number) => [Math.floor(n / 60), n % 60].map(x => String(x).padStart(2, '0')).join(':');
  const spans = windows.map(w => w.split('–').map(toMin)).filter(s => s.length === 2 && s.every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
  const out: number[][] = [];
  for (const [from, to] of spans) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  return out.map(([a, b]) => `${clock(a)}–${clock(b)}`);
}

export interface WhatsAppCard { name: string; address: string; hours: string; services: string[]; placeUrl: string; directionsUrl: string }

/**
 * Plain-text place card, at most `limit` characters. Links always stay whole;
 * services, hours, address and name give way (in that order) when space runs out.
 */
export function buildPlaceWhatsAppText(card: WhatsAppCard, limit = WHATSAPP_LIMIT): string {
  const compose = (c: { name: string; address: string; hours: string; services: string }) => [
    `📍 ${c.name}`,
    c.address,
    c.hours && `🕒 ${c.hours}`,
    c.services && `🧩 ${c.services}`,
    `🔗 ${card.placeUrl}`,
    `🧭 ${card.directionsUrl}`
  ].filter(Boolean).join('\n');
  const parts = { name: card.name.trim(), address: card.address.trim(), hours: card.hours.trim(), services: card.services.join(' · ') };
  let text = compose(parts);
  if (text.length <= limit) return text;
  const shrink: ['services' | 'hours' | 'address' | 'name', number][] = [['services', 0], ['hours', 90], ['address', 70], ['name', 80]];
  for (const [field, max] of shrink) {
    parts[field] = max ? clip(parts[field], max) : '';
    text = compose(parts);
    if (text.length <= limit) return text;
  }
  // Last resort: only name and the place link.
  text = `📍 ${clip(parts.name, 40)}\n🔗 ${card.placeUrl}`;
  return text.length <= limit ? text : clip(text, limit);
}

export interface AlternativeItem { place: Place; meters: number; open: boolean }
export interface Alternatives { service: string; items: AlternativeItem[]; rights: AlternativeItem | null }

/** The service the "where else" list is about: one that carries a limit or audience, else the main one. */
export function referenceService(place: Place): string {
  const rows = serviceRows(place.properties).filter(r => r.key !== 'info');
  const limited = rows.find(r => r.variants.every(v => v.access.limit || v.access.audiences.length));
  return (limited ?? rows[0])?.key ?? 'info';
}

export function isRestricted(place: Place): boolean {
  const p = place.properties;
  return p.direct_access === false || Boolean(p.referral_limit) || serviceRows(p).some(r => r.variants.some(v => v.access.limit));
}

const SAME_SITE_METRES = 40;
const hasService = (p: Properties, key: string) => serviceKeys(p).includes(key);

/**
 * Up to `max` nearest OTHER direct-access places with the same service (open now first)
 * plus the nearest advice-and-rights place. Straight-line distance, no routing.
 */
export function alternatives(place: Place, points: Place[], instant: Date, max = 3, service = referenceService(place)): Alternatives {
  const from = place.geometry?.coordinates ?? null;
  const empty: Alternatives = { service, items: [], rights: null };
  if (!from) return empty;
  const near = (key: string, limit: number, direct: boolean) => points
    .filter(o => o !== place && o.properties.id !== place.properties.id && o.geometry && (!direct || o.properties.direct_access === true) && hasService(o.properties, key))
    .map(o => ({ place: o, meters: distance(from, o.geometry!.coordinates) }))
    .filter(x => x.meters >= SAME_SITE_METRES) // duplicate guide records of this same site are not another option
    .sort((a, b) => a.meters - b.meters)
    .reduce<{ place: Place; meters: number }[]>((kept, x) => (kept.some(k => distance(k.place.geometry!.coordinates, x.place.geometry!.coordinates) < SAME_SITE_METRES) ? kept : [...kept, x]), [])
    .slice(0, limit);
  const withState = (list: { place: Place; meters: number }[], key: string): AlternativeItem[] =>
    list.map(x => ({ ...x, open: placeHours(x.place, instant, new Set([key])).open }));
  const items = withState(near(service, 12, true), service)
    .sort((a, b) => Number(b.open) - Number(a.open) || a.meters - b.meters).slice(0, max);
  const rights = service === 'info' ? null : withState(near('info', 1, false), 'info')[0] ?? null;
  return { service, items, rights };
}

export function formatDistance(meters: number, t: T, language: Language): string {
  const nf = (n: number, digits: number) => new Intl.NumberFormat(language === 'ar' ? 'ar-u-nu-latn' : language, { maximumFractionDigits: digits }).format(n);
  return meters < 950 ? t('pcMeters', { n: nf(Math.max(10, Math.round(meters / 10) * 10), 0) }) : t('pcKm', { n: nf(meters / 1000, 1) });
}

/** Opening state over several hours values: open if any is open, else the soonest change. */
export function combineStates(states: HoursState[]): HoursState {
  const known = states.filter(s => s.known);
  if (!known.length) return { known: false, open: false };
  if (known.some(s => s.open)) return { known: true, open: true, next: known.filter(s => s.open && s.next).map(s => s.next!).sort((a, b) => a.getTime() - b.getTime())[0] };
  const next = known.flatMap(s => (s.next ? [s.next] : [])).sort((a, b) => a.getTime() - b.getTime())[0];
  return { known: true, open: false, next };
}

/* ---------- DOM ---------- */

export interface CardContext {
  place: Place; points: Place[]; language: Language; t: T; instant: Date;
  location: Coordinate | null; open: (p: Place) => void; pageUrl: string;
  isSaved?: (id: string) => boolean; onSave?: (id: string, on: boolean) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function link(text: string, href: string, cls = ''): HTMLAnchorElement {
  const a = el('a', cls, text);
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
const ltr = (text: string) => { const b = el('bdi', 'pc-ltr', text); b.dir = 'ltr'; return b; };

/** Family-coloured shape with the service glyph on it; the shape keeps families apart in black and white. */
export function glyphTile(key: string, family: FamilyKey, size = 36): HTMLElement {
  const tile = el('span', 'pc-tile');
  tile.style.setProperty('--size', `${size}px`);
  tile.innerHTML = tileFor(key, familyFor(family), size, 'squircle');
  return tile;
}

const UI = {
  clock: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  check: 'M5 12l4 4 10-10',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  bookmark: 'M6 3h12v18l-6-4-6 4Z',
  back: 'M15 5l-7 7 7 7',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8v.01'
};
export function uiIcon(name: keyof typeof UI, size = 18, color = 'currentColor', cls = 'ui-i'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${UI[name]}"/></svg>`;
}

/** Access badge as in the Arrels cards: green "Acceso directo" or a quiet "Con derivación". Null when unknown. */
export function accessBadge(p: Properties, t: T): HTMLElement | null {
  if (p.direct_access === true) { const b = el('span', 'pc-badge is-direct'); b.innerHTML = uiIcon('check', 16, 'currentColor', 'ui-i ui-b'); b.append(t('pcDirect')); return b; }
  if (p.direct_access === false) { const b = el('span', 'pc-badge is-referral'); b.innerHTML = uiIcon('arrow', 16, 'currentColor', 'ui-i ui-b'); b.append(t('pcNotDirect')); return b; }
  return null;
}

export function saveButton(name: string, t: T, on: boolean, toggle: (on: boolean) => void): HTMLButtonElement {
  const b = el('button', 'pc-save');
  b.type = 'button';
  b.setAttribute('aria-label', t('saveLabel', { name }));
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = uiIcon('bookmark', 22, 'currentColor', 'ui-i ui-bm');
  b.addEventListener('click', e => { e.stopPropagation(); const next = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(next)); toggle(next); });
  return b;
}

/** Cream pills with the services of a place. */
export function servicePills(p: Properties, t: T, withTiles = false): HTMLElement {
  const box = el('div', 'pc-pills');
  for (const row of serviceRows(p)) {
    const tiled = withTiles || row.key === 'women';
    const pill = el('span', tiled ? 'pc-pill pc-pill-tile' : 'pc-pill');
    if (tiled) pill.append(glyphTile(row.key, row.family, 24));
    pill.append(t(`pcSvc_${row.key}`));
    box.append(pill);
  }
  return box;
}

/** Short icon lines under the hours ("Open 24 hours", dog service...). Only facts that exist in the data. */
export function flagLines(place: Place, t: T): HTMLElement | null {
  const keys: [string, string][] = [];
  if (is24h(place)) keys.push(['24h', 'pcFlag24h']);
  if (servicesOf(place).includes('dog')) keys.push(['dog', 'pcFlagDog']);
  if (isWomenOnly(place)) keys.push(['venus', 'pcFlagWomenOnly']);
  else if (isMenOnly(place)) keys.push(['mars', 'menOnlyMark']);
  else if (hasWomenSpace(place)) keys.push(['women', 'pcFlagWomen']);
  if (isAddictions(place)) keys.push(['addictions', 'pcFlagAddictions']);
  if (!keys.length) return null;
  const box = el('div', 'pc-flaglines');
  for (const [icon, text] of keys) { const s = el('span', 'pc-flagline'); s.innerHTML = glyphSvg(icon, { size: 16, color: '#5E5850' }); s.append(t(text)); box.append(s); }
  return box;
}

/** Cream hours block: today's state, the days, then one line per service. */
export function hoursBlock(place: Place, ctx: { language: Language; t: T; instant: Date }, maxLines = 6): HTMLElement | null {
  const { t, language } = ctx;
  const rows = serviceRows(place.properties);
  const iso = isoToday(ctx.instant);
  const dayName = (i: number) => new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 23 + i)));
  const span = (a: number, b: number) => (a === 0 && b === 6 ? t('hrAllDays') : a === b ? dayName(a) : `${dayName(a)} – ${dayName(b)}`);
  const per = rows.map(r => {
    const segs = new Map<string, { from: number; to: number; text: string }>();
    for (const v of r.variants) if (v.hours) for (const w of weekLines(v.hours, iso)) segs.set(`${w.from}-${w.to}-${w.text}`, w);
    return { key: r.key, segs: [...segs.values()] };
  }).filter(r => r.segs.length);
  const state = placeHours(place, ctx.instant);
  const box = el('div', 'pc-hours');
  box.innerHTML = uiIcon('clock', 18, 'currentColor', 'ui-i ui-clock');
  const body = el('div', 'pc-hours-body');
  if (state.known) {
    const time = state.next ? new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(state.next) : '';
    const day = state.next ? new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(state.next) : '';
    const text = state.open ? (state.next ? t('pcOpenUntil', { time }) : t('pcOpenNow')) : (state.next ? t('pcClosedUntil', { day, time }) : t('pcClosed'));
    body.append(el('span', `pc-hours-state ${state.open ? 'is-open' : 'is-closed'}`, text));
  }
  if (!per.length) { if (!state.known) body.append(el('span', 'pc-hours-none', t('hrNone'))); box.append(body); return box; }
  const covered = new Set<number>();
  for (const r of per) for (const w of r.segs) for (let d = w.from; d <= w.to; d++) covered.add(d);
  const days = [...covered].sort((a, b) => a - b);
  const contiguous = days.length > 0 && days[days.length - 1] - days[0] + 1 === days.length;
  const from = days[0], to = days[days.length - 1];
  if (contiguous) body.append(el('span', 'pc-hours-days', span(from, to)));
  const lines: HTMLElement[] = [];
  for (const r of per) {
    for (const w of r.segs) {
      const line = el('span', 'pc-hours-line');
      line.append(`${t(`pcSvc_${r.key}`)} `);
      if (!contiguous || w.from !== from || w.to !== to) line.append(`(${span(w.from, w.to)}) `);
      line.append(ltr(w.text));
      lines.push(line);
    }
  }
  body.append(...lines.slice(0, maxLines));
  if (lines.length > maxLines) body.append(el('span', 'pc-hours-more', '…'));
  box.append(body);
  return box;
}
function statusBadge(state: HoursState, ctx: CardContext, cls = ''): HTMLElement | null {
  if (!state.known) return null;
  const { t, language } = ctx;
  const time = state.next ? new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(state.next) : '';
  const day = state.next ? new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(state.next) : '';
  const text = state.open ? (state.next ? t('pcOpenUntil', { time }) : t('pcOpenNow')) : (state.next ? t('pcClosedUntil', { day, time }) : t('pcClosed'));
  const badge = el('span', `pc-badge ${state.open ? 'is-open' : 'is-closed'} ${cls}`.trim(), text);
  return badge;
}

function accessChips(access: Access, t: T): HTMLElement[] {
  const chips: HTMLElement[] = [];
  const chip = (text: string, tile = '') => { const c = el('span', 'pc-cond'); if (tile) { c.innerHTML = tile; c.append(' '); } c.append(text); chips.push(c); };
  if (access.audiences.includes('drug_use')) chip(t('pcDrugUse'));
  if (access.audiences.includes('women')) chip(t('pcWomenOnly'), tileFor('women', familyFor('emergency'), 18, 'squircle'));
  if (access.limit === '3_days_year') chip(t('pcLimit3'));
  return chips;
}

function renderService(row: ServiceRow, ctx: CardContext, windows: (v: string) => string[]): HTMLElement {
  const { t } = ctx;
  const box = el('li', 'pc-service');
  box.style.setProperty('--family', familyFor(row.family).color);
  const head = el('div', 'pc-service-head');
  head.append(glyphTile(row.key, row.family, 40), el('h3', '', t(`pcSvc_${row.key}`)));
  const values = row.variants.map(v => v.hours).filter(Boolean);
  const badge = statusBadge(combineStates(values.map(v => getHours(v, ctx.instant))), ctx);
  if (badge) head.append(badge);
  box.append(head);
  const lines = el('div', 'pc-lines');
  for (const v of row.variants) {
    const line = el('div', 'pc-line');
    if (v.hours) {
      const today = windows(v.hours);
      const known = getHours(v.hours, ctx.instant).known;
      if (today.length) { line.append(el('span', 'pc-when', t('pcToday') + ': '), ltr(today.join(' · '))); }
      else line.append(el('span', 'pc-when', known ? t('pcClosedToday') : t('pcNoHoursSvc')));
    } else line.append(el('span', 'pc-when', t('pcNoHoursSvc')));
    const chips = accessChips(v.access, t);
    if (chips.length) { const c = el('span', 'pc-conds'); c.append(...chips); line.append(c); }
    lines.append(line);
  }
  if (row.appointment.length) lines.append(el('div', 'pc-line pc-appointment', t('pcAppointment', { hours: row.appointment.join(' · ') })));
  box.append(lines);
  return box;
}

function weekBlock(rows: ServiceRow[], ctx: CardContext, iso: string): HTMLElement | null {
  const { t, language } = ctx;
  const day = (i: number) => new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 23 + i)));
  const body = el('div', 'pc-week-body');
  let any = false;
  for (const row of rows) {
    const seen = new Set<string>();
    const list = el('dl', 'pc-week-list');
    for (const v of row.variants) {
      if (!v.hours) continue;
      for (const w of weekLines(v.hours, iso)) {
        const key = `${w.from}-${w.to}-${w.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const today = (ctx.instant.getDay() + 6) % 7;
        const isToday = w.from <= today && today <= w.to;
        const dt = el('dt', isToday ? 'is-today' : '', w.from === w.to ? day(w.from) : `${day(w.from)}–${day(w.to)}`);
        list.append(dt);
        const dd = el('dd', isToday ? 'is-today' : ''); dd.append(ltr(w.text)); list.append(dd);
      }
    }
    if (!list.childElementCount) continue;
    any = true;
    body.append(el('h4', '', t(`pcSvc_${row.key}`)), list);
  }
  if (!any) return null;
  const d = el('details', 'pc-week');
  const summary = el('summary', '', t('pcWeek'));
  summary.tabIndex = 0;
  d.append(summary, body);
  return d;
}

function alternativeButton(item: AlternativeItem, ctx: CardContext, service: string): HTMLElement {
  const b = el('button', 'pc-alt');
  b.type = 'button';
  const p = item.place.properties;
  b.setAttribute('aria-label', ctx.t('pcOpenCard', { name: p.name }));
  const top = el('span', 'pc-alt-top');
  top.append(glyphTile(service, familyOfService(service), 28), el('strong', '', p.name));
  const meta = el('span', 'pc-alt-meta');
  meta.append(el('span', '', formatDistance(item.meters, ctx.t, ctx.language)));
  if (item.open) meta.append(el('span', 'pc-badge is-open', ctx.t('pcOpenNow')));
  b.append(top, meta);
  b.onclick = () => ctx.open(item.place);
  return b;
}

function elseBlock(ctx: CardContext, restricted: boolean): HTMLElement {
  const { t } = ctx;
  const d = el('details', 'pc-else');
  d.open = restricted;
  const summary = el('summary', '', t('pcElseTitle'));
  summary.tabIndex = 0;
  const content = el('div', 'pc-else-body');
  d.append(summary, content);
  // Filled when open and emptied when closed, so closed content never holds focusable elements.
  const fill = () => {
    content.replaceChildren();
    if (!d.open) return;
    const alt = alternatives(ctx.place, ctx.points, ctx.instant);
    content.append(el('p', 'pc-else-intro', t('pcElseIntro')));
    if (alt.items.length) {
      content.append(el('h3', '', t('pcElseService', { service: t(`pcSvc_${alt.service}`) })));
      const list = el('div', 'pc-alt-list');
      for (const item of alt.items) list.append(alternativeButton(item, ctx, alt.service));
      content.append(list);
    } else content.append(el('p', 'pc-muted', t('pcElseNone')));
    if (alt.rights) {
      content.append(el('h3', '', t('pcElseRights')));
      const list = el('div', 'pc-alt-list');
      list.append(alternativeButton(alt.rights, ctx, 'info'));
      content.append(list);
    }
  };
  d.addEventListener('toggle', fill);
  fill();
  return d;
}

export function renderPlaceCard(body: HTMLElement, ctx: CardContext): void {
  const { place, t } = ctx;
  const p = place.properties;
  const rows = serviceRows(p);
  const iso = isoToday(ctx.instant);
  const windows = dailyWindows(iso);
  body.replaceChildren();
  const root = el('div', 'pc');

  // Header as in the Arrels card: access badge + save, big name, address with pin, service pills, hours, flags.
  const head = el('div', 'pc-head');
  // Top bar as in Arrels App-Ficha: back (the dialog's own close button, restyled) on the left, share and save on the right.
  const top = el('div', 'pc-top pc-bar');
  const toast = el('span', 'pc-toast');
  toast.setAttribute('role', 'status');
  const share = el('button', 'pc-circle pc-share');
  share.type = 'button';
  share.setAttribute('aria-label', t('pcShare'));
  share.innerHTML = uiIcon('share', 20, 'currentColor', 'ui-i');
  share.onclick = async () => {
    const url = placeLink(ctx.pageUrl, p.id);
    try {
      if (navigator.share) { await navigator.share({ title: p.name, url }); return; }
      await navigator.clipboard.writeText(url);
      toast.textContent = t('linkCopied');
      setTimeout(() => { toast.textContent = ''; }, 3000);
    } catch { /* cancelled or clipboard blocked: nothing to report */ }
  };
  const tools = el('div', 'pc-tools');
  tools.append(share);
  if (ctx.onSave) tools.append(saveButton(p.name, t, !!ctx.isSaved?.(p.id), on => ctx.onSave!(p.id, on)));
  top.append(tools);
  head.append(top, servicePills(p, t, true));
  { const hs = placeHours(place, ctx.instant); if (hs.known && !hs.open) head.classList.add('tile-closed'); }
  const title = el('h1', '', p.name);
  title.id = 'detail-title';
  const address = el('p', 'pc-address');
  if (p.address) { address.innerHTML = uiIcon('pin', 17, '#5E5850', 'ui-i ui-pin'); address.append(p.address); }
  const badges = el('div', 'pc-state');
  const access = accessBadge(p, t);
  if (access) badges.append(access);
  head.append(title);
  if (p.address) head.append(address);
  if (badges.childElementCount) head.append(badges);
  head.append(toast);
  if (!place.geometry) head.append(el('p', 'pc-muted', t('pcNoCoords')));
  const hb = hoursBlock(place, ctx, 30);
  if (hb) head.append(hb);
  const fl = flagLines(place, t);
  if (fl) head.append(fl);
  if (ctx.location && place.geometry) head.append(el('p', 'pc-muted', t('pcWalk', { min: Math.max(1, Math.round(distance(ctx.location, place.geometry.coordinates) / 80)) }) + ' · ' + t('pcStraight')));
  root.append(head);

  // Actions.
  const actions = el('div', 'pc-actions');
  actions.append(link(t('pcDirections'), walkingDirectionsUrl(place), 'pc-btn pc-primary'));
  if (p.phone) {
    const number = p.phone.split(';')[0].replace(/[^+\d]/g, '');
    if (number) { const a = el('a', 'pc-btn pc-secondary', t('pcCall')); a.href = `tel:${number}`; actions.append(a); }
  }
  const text = buildPlaceWhatsAppText({
    name: p.name, address: p.address,
    hours: (() => {
      const today = mergeWindows(rows.flatMap(r => r.variants.map(v => v.hours).filter(Boolean)).flatMap(v => windows(v)));
      return today.length ? t('pcWaToday', { hours: today.join(', ') }) : '';
    })(),
    services: rows.map(r => t(`pcSvc_${r.key}`)),
    placeUrl: placeLink(ctx.pageUrl, p.id), directionsUrl: walkingDirectionsUrl(place)
  });
  actions.append(link(t('pcWhatsApp'), whatsAppUrl(text), 'pc-btn pc-secondary pc-wide'));
  root.append(actions);

  // Services and hours.
  const services = el('section', 'pc-section');
  services.append(el('h2', '', t('pcServices')));
  const list = el('ul', 'pc-services');
  for (const row of rows) list.append(renderService(row, ctx, windows));
  services.append(list);
  const week = weekBlock(rows, ctx, iso);
  if (week) services.append(week);
  // Hours source: stored data, never presented as live fact.
  const source = p.source === 'arrels-guia' ? t('pcSourceArrels') : p.source;
  const src = el('div', 'pc-hours-source');
  src.append(el('p', '', p.updated_at ? t('pcHoursSource', { source, date: p.updated_at.replace(/-/g, '\u2011') }) : t('pcHoursSourceNoDate', { source })), el('p', 'pc-note', t('pcNotVerified')));
  src.append(link(t('pcCheckHours'), googleMapsCheckUrl(p), 'pc-btn pc-secondary'));
  services.append(src);
  root.append(services);

  if (p.notes) {
    const notes = el('details', 'pc-notes');
    const summary = el('summary', '', t('pcNotes'));
    summary.tabIndex = 0;
    notes.append(summary, el('p', '', p.notes));
    root.append(notes);
  }

  root.append(elseBlock(ctx, isRestricted(place)));

  if (place.geometry) {
    const [lon, lat] = place.geometry.coordinates;
    const more = el('div', 'pc-more');
    more.append(el('span', 'pc-muted', t('pcRoutesWith')), link(t('osm'), `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=;${lat},${lon}`, 'pc-link'));
    root.append(more);
  }

  const footer = el('footer', 'pc-footer');
  footer.append(el('span', '', t('pcSource') + ': '));
  try {
    const u = new URL(p.source_url);
    if (u.protocol === 'https:' || u.protocol === 'http:') footer.append(link(p.source, u.href, 'pc-link'));
    else footer.append(el('span', '', p.source));
  } catch { footer.append(el('span', '', p.source)); }
  if (p.updated_at) footer.append(el('p', '', t('pcUpdated') + ': ' + p.updated_at));
  root.append(footer);
  body.append(root);
}
