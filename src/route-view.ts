import L from 'leaflet';
import { familyForPlace, isRtl, type Language } from './config';
import sheetCopy from './i18n/sheet.json';
import { glyphSvg } from './icons';
import { askPrintSize, printNow, type PrintItem } from './print';
import { buildWhatsAppText, whatsAppUrl, type RouteStep } from './route';
import { nearestArea, planDay, ROUTE_NEEDS, routeLink } from './route-plan';
import { formatSheetDate, type Area, type Need, type SheetLang } from './sheet';
import type { Coordinate, Place } from './types';
import './route-view.css';

type T = (key: string, values?: Record<string, string | number>) => string;
export interface RouteDeps {
  map: L.Map;
  /** Element the entry button is added to (the map container's parent). */
  host: HTMLElement;
  getPoints: () => Place[];
  getLocation: () => Coordinate | null;
  setLocation: (c: Coordinate) => void;
  getLanguage: () => Language;
  t: T;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}
/** Times keep their left-to-right order inside right-to-left text. */
function ltr(text: string) { const b = document.createElement('bdi'); b.dir = 'ltr'; b.textContent = text; return b; }
const copyOf = (lang: Language) => sheetCopy[lang as SheetLang] as Record<string, string>;

export function createRouteView(deps: RouteDeps) {
  const { map, host } = deps;
  const t: T = (k, v) => deps.t(k, v);
  let areas: Area[] | undefined;
  let areaRequest: Promise<void> | undefined;
  let areaCode = '';
  let needs = new Set<Need>(ROUTE_NEEDS);
  let steps: RouteStep[] = [];
  let layer: L.LayerGroup | undefined;
  let busy = '';
  let lastFocus: HTMLElement | null = null;

  const entry = el('button', '', 'route-entry');
  entry.type = 'button';
  entry.setAttribute('aria-controls', 'route-panel');
  entry.setAttribute('aria-expanded', 'false');
  const panel = el('section', '', 'rp');
  panel.id = 'route-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'rp-title');
  host.append(entry, panel);

  function clearLayer() { layer?.remove(); layer = undefined; }
  function close() {
    panel.hidden = true; panel.classList.remove('rp-peek');
    entry.setAttribute('aria-expanded', 'false');
    clearLayer();
    lastFocus?.focus();
  }
  function open() {
    lastFocus = document.activeElement as HTMLElement | null;
    panel.hidden = false;
    entry.setAttribute('aria-expanded', 'true');
    if (!areas && !areaRequest) {
      busy = 'loading';
      areaRequest = fetch('/data/areas.json').then(r => (r.ok ? r.json() : Promise.reject(new Error('areas'))))
        .then((v: Area[]) => { areas = v; busy = ''; }).catch(() => { areaRequest = undefined; busy = 'error'; }).then(render);
    }
    render();
    panel.querySelector<HTMLElement>('button, select')?.focus();
  }
  entry.onclick = () => (panel.hidden ? open() : close());
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  function currentArea(): Area | null {
    if (!areas) return null;
    return areas.find(a => a.code === areaCode) ?? null;
  }
  function stepGlyph(need: Need) { const s = el('span', '', 'rp-glyph'); s.innerHTML = glyphSvg(need === 'hygiene' ? 'hygiene' : need, { size: 22, color: 'currentColor' }); return s; }

  function pinIcon(place: Place, n: number) {
    const f = familyForPlace(place);
    const html = el('span', '', 'rp-pin');
    // Shape, number and colours come from config constants and the step number only.
    html.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="${f.path}" fill="${f.color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>` +
      `<text x="16" y="16.5" text-anchor="middle" dominant-baseline="central" font-size="${n > 9 ? 13 : 16}" font-weight="800" fill="${f.iconColor}">${n}</text></svg>`;
    return L.divIcon({ html, className: 'route-pin', iconSize: [38, 38], iconAnchor: [19, 19] });
  }
  function showOnMap() {
    clearLayer();
    const located = steps.filter(s => s.place.geometry);
    if (!located.length) return;
    const latlng = (s: RouteStep) => [s.place.geometry!.coordinates[1], s.place.geometry!.coordinates[0]] as [number, number];
    layer = L.layerGroup().addTo(map);
    L.polyline(located.map(latlng), { color: '#1F1D1A', weight: 4, dashArray: '8 7', opacity: 0.95 }).addTo(layer);
    steps.forEach((s, i) => {
      if (s.place.geometry) L.marker(latlng(s), { icon: pinIcon(s.place, i + 1), title: `${i + 1}. ${s.place.properties.name}`, alt: s.place.properties.name, zIndexOffset: 800 }).addTo(layer!);
    });
    const mapBox = map.getContainer().getBoundingClientRect();
    const list = document.getElementById('panel')?.getBoundingClientRect();
    // Keep the route clear of the place list (bottom sheet on phones, left column on desktop) and of this panel's bar.
    const sheetPart = list && list.height && list.width > mapBox.width * 0.9 ? Math.max(0, mapBox.bottom - list.top) : 0;
    const key = document.getElementById('family-legend')?.getBoundingClientRect();
    const bottom = Math.max(sheetPart, key && key.height ? Math.max(0, mapBox.bottom - key.top) : 0);
    const left = list && list.width <= mapBox.width * 0.9 ? Math.max(0, list.right - mapBox.left) : 0;
    map.fitBounds(L.latLngBounds(located.map(latlng)), {
      paddingTopLeft: [left + 40, 60], paddingBottomRight: [40, Math.max(bottom, 0) + 90], maxZoom: 16, animate: false
    });
    panel.classList.add('rp-peek');
  }

  function dateLabel(lang: Language, iso: string) { return formatSheetDate(iso, lang as SheetLang, { weekday: 'long', day: 'numeric', month: 'long' }); }

  function items(): PrintItem[] {
    return steps.map((s, i) => ({ n: i + 1, place: s.place, glyph: s.need, time: s.arrive, hours: s.window }));
  }

  function render() {
    const lang = deps.getLanguage();
    const copy = copyOf(lang);
    entry.textContent = t('myDay');
    entry.title = t('myDay');
    panel.dir = isRtl(lang) ? 'rtl' : 'ltr';
    panel.replaceChildren();
    const head = el('div', '', 'rp-head');
    const title = el('h2', t('myDay'), 'rp-title'); title.id = 'rp-title';
    const back = el('button', t('routeBack'), 'rp-back'); back.type = 'button'; back.onclick = () => { panel.classList.remove('rp-peek'); };
    const closeButton = el('button', '×', 'rp-close'); closeButton.type = 'button'; closeButton.setAttribute('aria-label', t('routeClose')); closeButton.onclick = close;
    head.append(title, back, closeButton);
    const body = el('div', '', 'rp-body');
    panel.append(head, body);

    // 1. Needs
    const group = el('fieldset', '', 'rp-needs');
    group.append(el('legend', t('routeNeeds')));
    for (const need of ROUTE_NEEDS) {
      const chip = el('button', '', 'rp-chip'); chip.type = 'button';
      chip.setAttribute('aria-pressed', String(needs.has(need)));
      chip.append(stepGlyph(need), el('span', copy[`need_${need}`]));
      chip.onclick = () => {
        if (needs.has(need)) needs.delete(need); else needs.add(need);
        clearLayer(); render();
        panel.querySelectorAll<HTMLElement>('.rp-chip')[ROUTE_NEEDS.indexOf(need)]?.focus();
      };
      group.append(chip);
    }
    body.append(group);

    // 2. Area: the nearest one to the user, or a picker
    const location = deps.getLocation();
    if (areas && !areaCode && location) areaCode = nearestArea(areas, location)?.code ?? '';
    const areaBox = el('div', '', 'rp-area');
    const label = el('label', t('routeArea')); label.htmlFor = 'rp-area-select';
    const select = el('select'); select.id = 'rp-area-select';
    const placeholder = el('option', t('routeAreaPick')); placeholder.value = ''; select.append(placeholder);
    const byDistrict = new Map<string, Area[]>();
    for (const a of areas ?? []) byDistrict.set(a.district, [...(byDistrict.get(a.district) ?? []), a]);
    for (const [district, list] of byDistrict) {
      const optgroup = el('optgroup'); optgroup.label = district;
      for (const a of list) { const o = el('option', a.name); o.value = a.code; optgroup.append(o); }
      select.append(optgroup);
    }
    select.value = areaCode;
    select.onchange = () => { areaCode = select.value; clearLayer(); render(); };
    const near = el('button', busy === 'locating' ? t('routeLocating') : t('routeNearMe'), 'rp-near'); near.type = 'button';
    near.onclick = () => {
      if (!navigator.geolocation) return;
      busy = 'locating'; render();
      navigator.geolocation.getCurrentPosition(pos => {
        const at: Coordinate = [pos.coords.longitude, pos.coords.latitude];
        deps.setLocation(at); areaCode = areas ? nearestArea(areas, at)?.code ?? '' : ''; busy = ''; clearLayer(); render();
      }, () => { busy = ''; render(); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
    };
    areaBox.append(label, select, near);
    body.append(areaBox);

    // 3. Result
    const area = currentArea();
    if (busy === 'loading') { body.append(el('p', t('routeLoading'), 'rp-note')); return; }
    if (busy === 'error') { body.append(el('p', t('routeError'), 'rp-note')); return; }
    if (!area) { body.append(el('p', t('routeAreaHint'), 'rp-note')); steps = []; return; }
    if (!needs.size) { body.append(el('p', t('routeNoNeeds'), 'rp-note')); steps = []; return; }
    const now = new Date();
    const plan = planDay(deps.getPoints(), area, [...needs], lang as SheetLang, now);
    steps = plan.steps;
    body.append(el('p', `${dateLabel(lang, plan.selection.start)} · ${t('routeFromNow')}`, 'rp-date'));
    if (!steps.length) { body.append(el('p', t('routeEmpty'), 'rp-note')); return; }
    const list = el('ol', '', 'rp-steps');
    steps.forEach((s, i) => {
      const li = el('li', '', 'rp-step');
      const time = el('span', s.arrive, 'rp-time');
      const num = el('span', String(i + 1), 'rp-n');
      const text = el('div', '', 'rp-text');
      const name = el('strong', s.place.properties.name);
      const meta = el('span', '', 'rp-meta');
      meta.append(stepGlyph(s.need), el('span', copy[`need_${s.need}`]));
      const window_ = el('span', '', 'rp-window'); window_.append(ltr(s.window));
      text.append(name, meta, el('span', s.address, 'rp-addr'), window_);
      if (s.walkMinutes !== null && s.walkMinutes > 0) text.append(el('span', copy.walk.replace('{min}', String(s.walkMinutes)), 'rp-walk'));
      if (!s.fits) text.append(el('span', t('routeTight'), 'rp-tight'));
      li.append(time, num, text);
      list.append(li);
    });
    body.append(list);

    const actions = el('div', '', 'rp-actions');
    const show = el('button', t('routeShow'), 'rp-primary'); show.type = 'button'; show.onclick = showOnMap;
    const url = routeLink(plan.selection, window.location.href);
    const wa = el('a', copy.whatsapp, 'rp-secondary');
    wa.href = whatsAppUrl(buildWhatsAppText(steps, { routeTitle: copy.routeTitle }, dateLabel(lang, plan.selection.start), url));
    wa.target = '_blank'; wa.rel = 'noopener noreferrer';
    const print = el('button', t('print'), 'rp-secondary'); print.type = 'button';
    print.onclick = async () => {
      const size = await askPrintSize(t);
      if (!size) return;
      await printNow({ items: items(), size, lang, t, url, route: true, title: `${copy.routeTitle} · ${dateLabel(lang, plan.selection.start)}` });
    };
    actions.append(show, wa, print);
    body.append(actions);
  }

  document.getElementById('language')?.addEventListener('change', () => { render(); });
  render();
  return { refresh: render, close };
}
