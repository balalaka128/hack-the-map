import type { Place, Properties, Audience, ReferralLimit, Coordinate } from './types';
import { categoryFor, familyFor, shapeSvg, type Language, type FamilyKey } from './config';
import { distance, safeGoogleMapsUrl } from './data';
import { getHours, placeHours, dailyWindows, type HoursState } from './hours';
import { glyphSvg } from './icons';
import { is24h, isAddictions, isWomenOnly, hasWomenSpace, servicesOf, weekLines } from './need';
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
  const f = familyFor(family);
  const tile = el('span', 'pc-tile');
  tile.style.setProperty('--size', `${size}px`);
  tile.innerHTML = shapeSvg(f) + `<span>${glyphSvg(key, { size: Math.round(size * 0.58), color: f.iconColor })}</span>`;
  return tile;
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
  const chips: string[] = [];
  if (access.audiences.includes('drug_use')) chips.push(t('pcDrugUse'));
  if (access.audiences.includes('women')) chips.push(t('pcWomenOnly'));
  if (access.limit === '3_days_year') chips.push(t('pcLimit3'));
  return chips.map(c => el('span', 'pc-cond', c));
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
        list.append(el('dt', '', w.from === w.to ? day(w.from) : `${day(w.from)}–${day(w.to)}`));
        const dd = el('dd'); dd.append(ltr(w.text)); list.append(dd);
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

function flagChips(p: Place, t: T): HTMLElement[] {
  const flags: string[] = [];
  if (is24h(p)) flags.push(t('pcFlag24h'));
  if (servicesOf(p).includes('dog')) flags.push(t('pcFlagDog'));
  if (isWomenOnly(p)) flags.push(t('pcFlagWomenOnly'));
  else if (hasWomenSpace(p)) flags.push(t('pcFlagWomen'));
  if (isAddictions(p)) flags.push(t('pcFlagAddictions'));
  return flags.map(f => el('span', 'pc-flag', f));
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

  // Header: family tiles, name, address, state.
  const head = el('div', 'pc-head');
  const tiles = el('div', 'pc-tiles');
  tiles.setAttribute('aria-hidden', 'true');
  const seenFamily = new Set<string>();
  for (const row of rows) if (!seenFamily.has(row.family)) { seenFamily.add(row.family); tiles.append(glyphTile(row.key, row.family, 44)); }
  const title = el('h1', '', p.name);
  title.id = 'detail-title';
  const address = el('p', 'pc-address', p.address);
  head.append(tiles, title, address);
  if (!place.geometry) head.append(el('p', 'pc-muted', t('pcNoCoords')));
  const state = el('div', 'pc-state');
  const badge = statusBadge(placeHours(place, ctx.instant), ctx);
  if (badge) state.append(badge);
  if (p.direct_access === true) state.append(el('span', 'pc-badge is-open', t('pcDirect')));
  else if (p.direct_access === false) state.append(el('span', 'pc-badge is-closed', t('pcNotDirect')));
  for (const chip of flagChips(place, t)) state.append(chip);
  if (state.childElementCount) head.append(state);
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
