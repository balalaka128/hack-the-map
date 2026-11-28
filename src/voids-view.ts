import L from 'leaflet';
import './voids.css';
import { config } from './config';
import { parseData } from './data';
import { pickedDate } from './hours';
import { serviceIcons } from './need';
import { KINDS, SLOTS, STEPS, stepOf, summarize, voidGrid, type Cell, type Slot, type VoidKind } from './voids';
import type { Place } from './types';

/** Internal gap map, opened only with ?voids=1. Not linked from any public menu; Russian and English only. */
const text = {
  ru: {
    title: 'Карта пустот (внутренняя)', food: 'Еда', shower: 'Душ', sleep: 'Сон', toilet: 'Туалет',
    morning: 'утро 09:00', afternoon: 'день 13:00', evening: 'вечер 19:00', night: 'ночь 03:00',
    day: 'День недели', days: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], close: 'Закрыть',
    legend: 'Расстояние до ближайшего открытого места', none: 'нет открытых вовсе',
    sum: (far: number, land: number, worst: string) => `Дальше 1 км: ${far} из ${land} клеток по 500 м. Худшая: ${worst}.`,
    table: 'Клеток дальше 1 км (из всех на суше)', note: 'Место без известных часов считается закрытым. Данные: Arrels и городские открытые.', error: 'Не удалось загрузить данные'
  },
  en: {
    title: 'Gap map (internal)', food: 'Food', shower: 'Shower', sleep: 'Sleep', toilet: 'Toilet',
    morning: 'morning 09:00', afternoon: 'midday 13:00', evening: 'evening 19:00', night: 'night 03:00',
    day: 'Weekday', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], close: 'Close',
    legend: 'Distance to nearest open place', none: 'nothing open at all',
    sum: (far: number, land: number, worst: string) => `Farther than 1 km: ${far} of ${land} cells of 500 m. Worst: ${worst}.`,
    table: 'Cells farther than 1 km (share of land cells)', note: 'A place with unknown hours counts as closed. Data: Arrels and city open data.', error: 'Could not load data'
  }
};
type Lang = keyof typeof text;
const COLORS = ['#2f8f5b', '#c9b037', '#e0802b', '#b02a2a', '#4a1020'];
const iconOf: Record<VoidKind, string> = { food: serviceIcons.lunch, shower: serviceIcons.shower, sleep: serviceIcons.sleep, toilet: serviceIcons.toilet };
const km = (m: number) => m === Infinity ? '∞' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', txt = '') {
  const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e;
}

export async function openVoids() {
  let lang: Lang = navigator.language.startsWith('ru') ? 'ru' : 'en';
  let kind: VoidKind = 'food', slot: Slot = SLOTS[0], weekday = (new Date().getDay() + 6) % 7;
  const root = el('section', 'voids'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
  document.body.append(root);
  let places: Place[] = [];
  try {
    const r = await fetch(new URL('/data/points.geojson', window.location.href)); if (!r.ok) throw new Error();
    places = parseData(await r.text(), 'geojson');
  } catch { root.textContent = text[lang].error; return; }

  const head = el('header'), title = el('h1'), langBtn = el('button', 'v-lang'), closeBtn = el('button', 'v-close');
  const side = el('div', 'v-side'), mapBox = el('div', 'v-map');
  const kindRow = el('div', 'v-row'), slotRow = el('div', 'v-row'), daySel = el('select'), info = el('p', 'v-info');
  const table = el('div', 'v-table'), legend = el('div', 'v-legend'), note = el('p', 'v-note');
  head.append(title, langBtn, closeBtn);
  side.append(kindRow, slotRow, daySel, info, legend, table, note);
  root.append(head, side, mapBox);
  const map = L.map(mapBox, { zoomControl: true }).setView(config.center, 12);
  L.tileLayer(config.tiles.primary, { attribution: config.tiles.attribution, maxZoom: 18, opacity: .55 }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const cache = new Map<string, Cell[]>();
  const when = (s: Slot) => pickedDate((weekday + 1) % 7, s.time);
  const grid = (k: VoidKind, s: Slot) => {
    const key = `${k}|${s.key}|${weekday}`;
    if (!cache.has(key)) cache.set(key, voidGrid(places, k, when(s)));
    return cache.get(key)!;
  };

  function paint() {
    const T = text[lang];
    title.textContent = T.title; langBtn.textContent = lang === 'ru' ? 'EN' : 'RU'; closeBtn.textContent = T.close;
    kindRow.replaceChildren(...KINDS.map(k => {
      const b = el('button', 'v-chip' + (k === kind ? ' on' : ''));
      b.append(el('span', 'v-ic', iconOf[k]), el('span', '', T[k])); b.onclick = () => { kind = k; paint(); }; return b;
    }));
    slotRow.replaceChildren(...SLOTS.map(s => {
      const b = el('button', 'v-chip' + (s.key === slot.key ? ' on' : ''), T[s.key as 'morning']); b.onclick = () => { slot = s; paint(); }; return b;
    }));
    daySel.setAttribute('aria-label', T.day);
    daySel.replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map(i => { const o = el('option', '', T.days[(i + 1) % 7]); o.value = String(i); o.selected = i === weekday; return o; }));
    daySel.onchange = () => { weekday = +daySel.value; paint(); };
    const cells = grid(kind, slot), s = summarize(cells);
    layer.clearLayers();
    for (const c of cells) if (c.land) L.rectangle([[c.lat, c.lon], [c.lat + c.h, c.lon + c.w]], { stroke: false, fillColor: COLORS[stepOf(c.meters)], fillOpacity: .62 })
      .bindTooltip(c.meters === Infinity ? T.none : km(c.meters)).addTo(layer);
    info.textContent = T.sum(s.far, s.land, km(s.worst));
    legend.replaceChildren(el('b', '', T.legend), ...[...STEPS.map((m, i) => '≤ ' + km(m)), '> ' + km(STEPS[3])].map((label, i) => {
      const row = el('span', 'v-key'); const sw = el('i'); sw.style.background = COLORS[i]; row.append(sw, label); return row;
    }));
    table.replaceChildren(el('b', '', T.table));
    const t = el('table'); const hr = el('tr'); hr.append(el('th'));
    for (const sl of SLOTS) hr.append(el('th', '', T[sl.key as 'morning'].split(' ')[0]));
    t.append(hr);
    for (const k of KINDS) {
      const tr = el('tr'); tr.append(el('th', '', iconOf[k] + ' ' + T[k]));
      for (const sl of SLOTS) {
        const sm = summarize(grid(k, sl)), share = sm.land ? sm.far / sm.land : 0;
        const td = el('td', k === kind && sl.key === slot.key ? 'on' : '', Math.round(share * 100) + '%');
        td.style.background = `hsl(${Math.round(130 - share * 130)} 55% ${88 - share * 28}%)`;
        td.onclick = () => { kind = k; slot = sl; paint(); }; tr.append(td);
      }
      t.append(tr);
    }
    table.append(t); note.textContent = T.note;
  }
  langBtn.onclick = () => { lang = lang === 'ru' ? 'en' : 'ru'; paint(); };
  closeBtn.onclick = () => { map.remove(); root.remove(); const u = new URL(window.location.href); u.searchParams.delete('voids'); history.replaceState(null, '', u); };
  paint();
  map.invalidateSize();
  map.fitBounds(L.latLngBounds(places.flatMap(p => p.geometry ? [[p.geometry.coordinates[1], p.geometry.coordinates[0]] as [number, number]] : [])).pad(-.15));
}
