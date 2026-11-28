// Demo mode of the app: `/?demo=eat-shower` opens straight on the prepared route, no sign-up.
// Steps are highlighted one after another, on the card and on the map. All text comes from the dictionaries.
import L from 'leaflet';
import { isRtl, type Language } from '../config';
import { glyphTile } from '../icons';
import type { RouteStep } from '../route';
import type { Area, SheetLang } from '../sheet';
import type { Place } from '../types';
import { demoPlan, parseDemo } from './plan';
import './demo.css';

type T = (key: string, values?: Record<string, string | number>) => string;
export interface DemoDeps {
  map: L.Map;
  host: HTMLElement;
  getPoints: () => Place[];
  getLanguage: () => Language;
  t: T;
  /** Switches the app to the map view. */
  showMap: () => void;
}
const STEP_MS = 3200;
const NEED_KEY: Record<string, string> = { food: 'demoEat', hygiene: 'demoShower' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}
const latlng = (s: RouteStep) => [s.place.geometry!.coordinates[1], s.place.geometry!.coordinates[0]] as [number, number];

/** Starts the demo when the address has `?demo=`; returns null (and does nothing) otherwise. */
export function mountDemo(deps: DemoDeps) {
  if (!parseDemo(window.location.search)) return null;
  const { map, host, t } = deps;
  let steps: RouteStep[] = [];
  let active = 0;
  let state: 'loading' | 'ready' | 'none' = 'loading';
  let timer = 0;
  let layer: L.LayerGroup | undefined;
  const pins: HTMLElement[] = [];

  const panel = el('section', '', 'dm');
  panel.setAttribute('role', 'region');
  host.append(panel);
  document.documentElement.classList.add('demo-on');
  deps.showMap();

  function stop() { window.clearInterval(timer); timer = 0; }
  function leave() {
    stop(); layer?.remove(); panel.remove();
    document.documentElement.classList.remove('demo-on');
    const url = new URL(window.location.href);
    url.searchParams.delete('demo');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  function select(i: number) {
    active = i;
    panel.querySelectorAll('.dm-step').forEach((li, k) => { li.classList.toggle('dm-on', k === i); li.classList.toggle('dm-done', k < i); });
    pins.forEach((p, k) => p.classList.toggle('dm-pin-on', k === i));
    const progress = panel.querySelector('.dm-progress');
    if (progress) progress.textContent = t('demoStep', { n: i + 1, total: steps.length });
    if (steps[i]?.place.geometry) {
      // Centre the pin in the part of the map the card leaves free (card height / 2 lower than the map centre).
      const zoom = Math.max(map.getZoom(), 16), low = window.matchMedia('(min-width: 700px)').matches ? 0 : panel.offsetHeight / 2;
      map.flyTo(map.unproject(map.project(latlng(steps[i]), zoom).add([0, low]), zoom), zoom, { duration: 0.9 });
    }
  }
  function play() {
    stop();
    if (steps.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    timer = window.setInterval(() => select((active + 1) % steps.length), STEP_MS);
  }
  function draw() {
    layer?.remove(); pins.length = 0;
    const located = steps.filter(s => s.place.geometry);
    if (!located.length) return;
    layer = L.layerGroup().addTo(map);
    L.polyline(located.map(latlng), { color: '#1F1D1A', weight: 4, dashArray: '8 7', opacity: 0.95 }).addTo(layer);
    steps.forEach((s, i) => {
      if (!s.place.geometry) return;
      const html = el('span', '', 'dm-pin');
      html.innerHTML = glyphTile(s.need, { size: 46, shape: 'squircle' }) + `<b>${i + 1}</b>`;
      pins[i] = html;
      L.marker(latlng(s), { icon: L.divIcon({ html, className: 'dm-pin-wrap', iconSize: [46, 46], iconAnchor: [23, 23] }), title: `${i + 1}. ${s.place.properties.name}`, alt: s.place.properties.name, zIndexOffset: 900 }).addTo(layer!);
    });
    map.invalidateSize(false);
    const wide = window.matchMedia('(min-width: 700px)').matches;
    map.fitBounds(L.latLngBounds(located.map(latlng)), { paddingTopLeft: [40, 60], paddingBottomRight: [40, wide ? 60 : panel.offsetHeight + 24], maxZoom: 16, animate: false });
  }

  function render() {
    const lang = deps.getLanguage();
    panel.dir = isRtl(lang) ? 'rtl' : 'ltr';
    panel.setAttribute('aria-label', t('demoRoute'));
    panel.replaceChildren();
    const grip = el('button', '', 'dm-grip'); grip.type = 'button';
    grip.setAttribute('aria-label', t('demoRoute')); grip.setAttribute('aria-expanded', String(!panel.classList.contains('dm-min')));
    grip.onclick = () => { panel.classList.toggle('dm-min'); grip.setAttribute('aria-expanded', String(!panel.classList.contains('dm-min'))); };
    panel.append(grip);
    const head = el('div', '', 'dm-head');
    head.append(el('span', t('demoRoute'), 'dm-badge'), el('h2', t('demoTitle'), 'dm-title'));
    panel.append(head);
    if (state !== 'ready') {
      panel.append(el('p', t(state === 'loading' ? 'demoLoading' : 'demoNone'), 'dm-note'));
    } else {
      const list = el('ol', '', 'dm-steps');
      steps.forEach((s, i) => {
        const li = el('li', '', 'dm-step');
        const icon = el('span', '', 'dm-icon'); icon.innerHTML = glyphTile(s.need, { size: 52, shape: 'squircle' });
        const text = el('div', '', 'dm-text');
        const time = el('bdi', s.arrive, 'dm-time'); time.dir = 'ltr';
        text.append(el('span', t(NEED_KEY[s.need] ?? 'demoEat'), 'dm-need'), el('strong', s.place.properties.name), el('span', s.address, 'dm-addr'));
        li.append(icon, text, time);
        li.tabIndex = 0;
        const choose = () => { stop(); select(i); };
        li.onclick = choose;
        li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } };
        list.append(li);
      });
      panel.append(list);
    }
    const foot = el('div', '', 'dm-foot');
    if (state === 'ready') {
      foot.append(el('span', '', 'dm-progress'));
      const next = el('button', t('demoNext'), 'dm-next'); next.type = 'button';
      next.onclick = () => { stop(); select((active + 1) % steps.length); };
      foot.append(next);
    }
    const open = el('button', t('demoOpen'), 'dm-open'); open.type = 'button'; open.onclick = leave;
    foot.append(open);
    panel.append(foot);
    if (state === 'ready') select(Math.min(active, steps.length - 1));
  }

  async function start() {
    render();
    let areas: Area[] = [];
    try { const r = await fetch('/data/areas.json'); if (r.ok) areas = await r.json(); } catch { /* demo falls back to its note */ }
    for (let waited = 0; !deps.getPoints().length && waited < 60000; waited += 250) await new Promise(r => setTimeout(r, 250));
    const found = areas.length ? demoPlan(deps.getPoints(), areas, deps.getLanguage() as SheetLang) : null;
    if (!panel.isConnected) return;
    steps = found?.steps ?? [];
    state = steps.length ? 'ready' : 'none';
    render();
    if (state === 'ready') { draw(); select(0); play(); }
  }
  document.getElementById('language')?.addEventListener('change', () => { if (panel.isConnected) { render(); if (state === 'ready') select(active); } });
  void start();
  return { leave };
}
