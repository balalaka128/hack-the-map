import './simple-mode.css';
import type L from 'leaflet';
import { config, familyFor, isRtl, type Language } from './config';
import { distance } from './data';
import { madridWall, placeHours, type HoursState } from './hours';
import { glyphTile } from './icons';
import { initialLanguage, languages, translate } from './i18n';
import { matchesGoal, servicesOf } from './need';
import type { Coordinate, Place } from './types';

// ---- pure core -------------------------------------------------------------
export type SimpleGoal = 'food' | 'hygiene' | 'rest' | 'storage' | 'health' | 'legal';
export interface SimpleGoalDef { key: SimpleGoal; glyph: string; category: string; categories: string[] }
export const SIMPLE_GOALS: SimpleGoalDef[] = [
  { key: 'food', glyph: 'food', category: 'food', categories: ['food'] },
  { key: 'hygiene', glyph: 'hygiene', category: 'hygiene', categories: ['hygiene'] },
  { key: 'rest', glyph: 'sleep', category: 'rest', categories: ['sleep', 'rest'] },
  { key: 'storage', glyph: 'storage', category: 'storage', categories: ['storage'] },
  { key: 'health', glyph: 'health', category: 'health', categories: ['health'] },
  { key: 'legal', glyph: 'info', category: 'info', categories: ['info'] }
];
export const goalDef = (key: SimpleGoal) => SIMPLE_GOALS.find(g => g.key === key)!;

export function matchesSimple(place: Place, goal: SimpleGoal): boolean {
  if (goal === 'rest') return matchesGoal(place, 'sleep', null);
  if (goal === 'legal') return matchesGoal(place, 'legal', null);
  if (goal === 'storage') return servicesOf(place).includes('storage');
  if (goal === 'health') return servicesOf(place).includes('health') || (place.properties.categories ?? [place.properties.category]).includes('health');
  return matchesGoal(place, goal, null);
}

/** Walking minutes for a straight-line distance (about 80 m per minute), at least 1. */
export const walkMinutes = (meters: number) => Math.max(1, Math.round(meters / 80));

/** Direct access with no referral limit and no appointment: the preferred kind of place. */
export function isEasy(place: Place): boolean {
  const p = place.properties;
  return p.direct_access === true && !p.referral_limit && !p.needs_appointment;
}

export interface Pick { place: Place; meters: number; minutes: number; hours: HoursState }
export interface Choice { open: Pick | null; next: Pick | null }

/**
 * One nearest place that is open now (easy-access places win over the others);
 * when nothing is open, the place among the nearest few that opens soonest.
 */
export function chooseNearest(points: Place[], goal: SimpleGoal, from: Coordinate, instant: Date): Choice {
  const cats = new Set(goalDef(goal).categories);
  const picks: Pick[] = [];
  for (const place of points) {
    if (!place.geometry || !matchesSimple(place, goal)) continue;
    const meters = distance(from, place.geometry.coordinates);
    picks.push({ place, meters, minutes: walkMinutes(meters), hours: placeHours(place, instant, cats) });
  }
  const byDistance = (a: Pick, b: Pick) => a.meters - b.meters;
  const prefer = (list: Pick[]) => { const easy = list.filter(p => isEasy(p.place)); return (easy.length ? easy : list).sort(byDistance); };
  const open = prefer(picks.filter(p => p.hours.known && p.hours.open))[0] ?? null;
  if (open) return { open, next: null };
  const later = prefer(picks.filter(p => p.hours.known && !p.hours.open && p.hours.next)).slice(0, 5);
  later.sort((a, b) => a.hours.next!.getTime() - b.hours.next!.getTime() || a.meters - b.meters);
  return { open: null, next: later[0] ?? null };
}

/** Clock digits HH:MM and how many days ahead (0 = today) for an opening time from `getHours`. */
export function formatClock(next: Date, instant: Date): { time: string; dayOffset: number } {
  const two = (n: number) => String(n).padStart(2, '0');
  const dayOffset = Math.floor(next.getTime() / 86_400_000) - Math.floor(madridWall(instant).getTime() / 86_400_000);
  return { time: `${two(next.getUTCHours())}:${two(next.getUTCMinutes())}`, dayOffset };
}

export const mapsUrl = (c: Coordinate) => `https://www.google.com/maps/dir/?api=1&destination=${c[1]},${c[0]}&travelmode=walking`;

const speechTag: Record<Language, string> = { ca: 'ca-ES', es: 'es-ES', en: 'en-GB', fr: 'fr-FR', ar: 'ar-SA', ro: 'ro-RO', ur: 'ur-PK' };
/** Best installed voice for the interface language, or undefined (the browser default then speaks). */
export function pickVoice(voices: { lang: string }[], lang: Language): { lang: string } | undefined {
  const norm = (s: string) => s.toLowerCase().replace('_', '-');
  const want = norm(speechTag[lang]);
  return voices.find(v => norm(v.lang) === want) ?? voices.find(v => norm(v.lang).split('-')[0] === lang);
}
export function speak(text: string, lang: Language): void {
  try {
    const synth = typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis;
    if (!synth || !text) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechTag[lang];
    const v = pickVoice(synth.getVoices(), lang) as SpeechSynthesisVoice | undefined;
    if (v) u.voice = v;
    synth.speak(u);
  } catch { /* speech is optional */ }
}

// ---- pictograms (own, tiny) ---------------------------------------------------
const svg = (body: string, size = 24, extra = '') =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ${extra}>${body}</svg>`;
const icons = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0113 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
  walk: '<circle cx="13.5" cy="4.5" r="1.8"/><path d="M12.5 8.5L11 14M12.5 9.5L16 12M12.5 9.5L9.2 12M11 14l3 3.5V21M11 14l-2.2 4L7.5 21"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  denied: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'
};
const icon = (k: keyof typeof icons, size = 28) => svg(icons[k], size, k === 'back' || k === 'go' ? 'class="flip"' : '');
const checkSvg = `<svg class="verdict-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><circle cx="48" cy="48" r="44" fill="#0b6b2e"/><path d="M26 50l15 15 30-33" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const crossSvg = `<svg class="verdict-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><path d="M30 6h36l24 24v36L66 90H30L6 66V30z" fill="#b3261e"/><path d="M31 31l34 34M65 31L31 65" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/></svg>`;

// ---- the mode ------------------------------------------------------------------
export interface SimpleDeps {
  getPlaces: () => Place[];
  getLanguage: () => Language;
  setLanguage: (lang: Language) => void;
  getLocation?: () => Coordinate | null;
  now?: () => Date;
}
type Step = 1 | 2 | 3;

export function createSimpleMode(deps: SimpleDeps) {
  const now = deps.now ?? (() => new Date());
  let root: HTMLElement | null = null;
  let step: Step = 1;
  let goal: SimpleGoal | null = null;
  let where: Coordinate | null = null;
  let denied = false;
  let locating = false;
  let lastFocus: HTMLElement | null = null;
  let tapMap: L.Map | undefined;
  const lang = () => deps.getLanguage() ?? initialLanguage();
  const t = (k: string, v: Record<string, string | number> = {}) => translate(lang(), k, v);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const button = (cls: string, html: string, label: string, onClick: () => void) => {
    const b = el('button', cls, html); b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = onClick; return b;
  };
  const num = (n: number) => new Intl.NumberFormat(lang(), { useGrouping: false }).format(n);

  function instruction(): string {
    if (step === 1) return t('sm_q_need');
    if (step === 2) return t('sm_q_where');
    return summary();
  }
  function summary(): string {
    if (!goal || !where) return '';
    const c = chooseNearest(deps.getPlaces(), goal, where, now());
    if (c.open) return `${c.open.place.properties.name}. ${t('sm_open')}. ${t('sm_walk', { min: num(c.open.minutes) })}`;
    if (c.next) { const k = formatClock(c.next.hours.next!, now()); return `${t('sm_closed')}. ${t('sm_opens', { time: k.time })}. ${c.next.place.properties.name}`; }
    return t('sm_none');
  }

  function open() {
    if (root) return;
    lastFocus = document.activeElement as HTMLElement | null;
    step = 1; goal = null; denied = false; locating = false;
    where = deps.getLocation?.() ?? null;
    root = el('div', 'sm');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
    document.body.append(root);
    document.body.classList.add('sm-active');
    render();
    document.addEventListener('keydown', onKey);
  }
  function close() {
    if (!root) return;
    speechSynthesisCancel();
    tapMap?.remove(); tapMap = undefined;
    root.remove(); root = null;
    document.body.classList.remove('sm-active');
    document.removeEventListener('keydown', onKey);
    lastFocus?.focus();
  }
  const speechSynthesisCancel = () => { try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch { /* ignore */ } };
  function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close(); }
  function go(to: Step) { step = to; render(); }
  function back() { if (step === 3) go(2); else if (step === 2) go(1); else close(); }

  function render() {
    if (!root) return;
    tapMap?.remove(); tapMap = undefined;
    const l = lang();
    root.lang = l; root.dir = isRtl(l) ? 'rtl' : 'ltr';
    root.setAttribute('aria-label', t('sm_title'));
    root.replaceChildren();

    const head = el('header', 'sm-head');
    head.append(button('sm-icon-btn', icon('back'), t('sm_back'), back));
    const dots = el('ol', 'sm-dots'); dots.setAttribute('aria-label', `${step}/3`);
    for (let i = 1; i <= 3; i++) dots.append(el('li', i === step ? 'on' : i < step ? 'done' : '', i < step ? svg('<path d="M5 12l5 5 9-10"/>', 16) : String(i)));
    head.append(dots, button('sm-icon-btn', icon('close'), t('sm_close'), close));

    const ask = el('div', 'sm-ask');
    const q = el('h1', 'sm-q'); q.tabIndex = -1;
    q.textContent = step === 1 ? t('sm_q_need') : step === 2 ? t('sm_q_where') : (goal ? t('sm_goal_' + goal) : '');
    ask.append(q, button('sm-speaker', icon('speaker', 40), t('sm_speak'), () => speak(instruction(), l)));

    const body = el('main', 'sm-body');
    if (step === 1) body.append(stepNeed());
    else if (step === 2) body.append(stepWhere());
    else body.append(stepResult());

    const foot = el('footer', 'sm-foot');
    foot.setAttribute('role', 'group'); foot.setAttribute('aria-label', t('sm_lang'));
    for (const code of languages) {
      const b = button('sm-lang', code.toUpperCase(), code.toUpperCase(), () => { deps.setLanguage(code); render(); });
      b.lang = code; b.setAttribute('aria-pressed', String(code === l));
      foot.append(b);
    }
    root.append(head, ask, body, foot);
    if (step === 2) void mountMap(body.querySelector('.sm-map') as HTMLElement);
    q.focus({ preventScroll: true });
  }

  // step 1: what do you need
  function stepNeed(): HTMLElement {
    const grid = el('div', 'sm-grid');
    for (const g of SIMPLE_GOALS) {
      const color = familyFor(config.categories.find(c => c.key === g.category)?.family ?? 'basic').color;
      const name = t('sm_goal_' + g.key);
      const b = button('sm-tile', `<span class="sm-glyph" style="--c:${color}">${glyphTile(g.glyph, { size: 88, shape: 'squircle' })}</span><span class="sm-cap">${name}</span>`, name, () => {
        speak(name, lang()); goal = g.key; go(2);
      });
      grid.append(b);
    }
    return grid;
  }

  // step 2: where are you
  function stepWhere(): HTMLElement {
    const box = el('div', 'sm-where');
    const here = button('sm-here', `${icon('pin', 56)}<span>${locating ? t('sm_locating') : t('sm_here')}</span>`, t('sm_here'), () => { speak(t('sm_here'), lang()); locate(); });
    here.disabled = locating;
    const map = el('div', 'sm-map'); map.setAttribute('aria-label', t('sm_tap_map')); map.tabIndex = 0;
    box.append(here);
    if (denied) { const d = el('p', 'sm-denied', `${icon('denied', 28)}<span>${t('sm_loc_denied')}</span>`); d.setAttribute('role', 'status'); box.append(d); }
    box.append(map, el('p', 'sm-hint', `${icon('pin', 22)}<span>${t('sm_tap_map')}</span>`));
    return box;
  }
  function locate() {
    if (!navigator.geolocation) { denied = true; render(); return; }
    locating = true; render();
    navigator.geolocation.getCurrentPosition(pos => {
      locating = false; where = [pos.coords.longitude, pos.coords.latitude]; go(3);
    }, () => { locating = false; denied = true; render(); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }
  async function mountMap(host: HTMLElement) {
    const Lf = (await import('leaflet')).default;
    if (!root || step !== 2 || !host.isConnected) return;
    const start = where ?? (config.center as [number, number]);
    const centre: [number, number] = where ? [where[1], where[0]] : [start[0], start[1]];
    const map = Lf.map(host, { zoomControl: true, attributionControl: false, fadeAnimation: false, maxZoom: 19 }).setView(centre, 14);
    Lf.control.attribution({ prefix: false }).addTo(map);
    Lf.tileLayer(config.tiles.primary, { maxZoom: 19, attribution: config.tiles.attribution }).addTo(map);
    tapMap = map;
    map.on('click', (e: L.LeafletMouseEvent) => {
      where = [e.latlng.lng, e.latlng.lat];
      Lf.circleMarker(e.latlng, { radius: 11, color: '#fff', weight: 4, fillColor: '#1F1D1A', fillOpacity: 1 }).addTo(map);
      speak(t('sm_here'), lang());
      setTimeout(() => { if (root && step === 2) go(3); }, 350);
    });
    setTimeout(() => { if (tapMap === map) map.invalidateSize(); }, 50);
  }

  // step 3: the answer
  function stepResult(): HTMLElement {
    const box = el('div', 'sm-result');
    if (!goal || !where) return box;
    const places = deps.getPlaces();
    if (!places.length) { box.append(el('p', 'sm-none', `${icon('clock', 56)}<span>${t('sm_loading')}</span>`)); return box; }
    const instant = now();
    const c = chooseNearest(places, goal, where, instant);
    const pick = c.open ?? c.next;
    const def = goalDef(goal);
    const color = familyFor(config.categories.find(x => x.key === def.category)?.family ?? 'basic').color;
    if (!pick) {
      const v = el('div', 'sm-verdict is-closed', crossSvg); v.setAttribute('role', 'img'); v.setAttribute('aria-label', t('sm_none'));
      box.append(v, el('p', 'sm-none', `<span>${t('sm_none')}</span>`));
      return box;
    }
    const isOpen = Boolean(c.open);
    const word = isOpen ? t('sm_open') : t('sm_closed');
    const verdict = button(`sm-verdict ${isOpen ? 'is-open' : 'is-closed'}`, isOpen ? checkSvg : crossSvg, word, () => speak(word, lang()));
    const big = el('span', 'sm-bigglyph', glyphTile(def.glyph, { size: 112, shape: 'squircle' })); big.style.setProperty('--c', color);
    const top = el('div', 'sm-top'); top.append(big, verdict);
    const mins = el('div', 'sm-walkrow');
    mins.setAttribute('role', 'img'); mins.setAttribute('aria-label', t('sm_walk', { min: num(pick.minutes) }));
    mins.innerHTML = `${svg(icons.walk, 64)}<span class="sm-num">${num(pick.minutes)}</span><span class="sm-unit">${t('sm_min')}</span>`;
    box.append(top, mins);
    if (!isOpen) {
      const k = formatClock(pick.hours.next!, instant);
      const day = k.dayOffset > 0 ? `<span class="sm-day">+${num(k.dayOffset)}</span>` : '';
      const when = el('div', 'sm-when', `${icon('clock', 44)}<span class="sm-clock">${k.time}</span>${day}`);
      when.setAttribute('role', 'img'); when.setAttribute('aria-label', t('sm_opens', { time: k.time }));
      box.append(when);
    }
    const href = mapsUrl(pick.place.geometry!.coordinates);
    const goBtn = el('a', 'sm-go', `${icon('go', 48)}<span>${t('sm_go')}</span>`); goBtn.href = href; goBtn.target = '_blank'; goBtn.rel = 'noopener noreferrer';
    goBtn.setAttribute('aria-label', `${t('sm_go')}: ${pick.place.properties.name}`);
    box.append(goBtn, el('p', 'sm-place', ''));
    (box.lastElementChild as HTMLElement).textContent = pick.place.properties.name;
    return box;
  }

  return { open, close, isOpen: () => root !== null, rerender: render };
}

/** Entry button for the first screen: big glyph first, small label under it. */
export function simpleEntryButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = el0('button'); b.type = 'button'; b.className = 'sm-entry';
  b.innerHTML = `<span class="sm-entry-icons">${svg(icons.pin, 36)}${svg(icons.walk, 36)}</span><span class="sm-entry-label" data-i18n="sm_open_btn"></span>`;
  b.dataset.label = 'sm_open_btn'; // main.ts localize() fills the label text and aria-label
  (b.querySelector('.sm-entry-label') as HTMLElement).textContent = label;
  b.setAttribute('aria-label', label); b.onclick = onClick;
  return b;
}
const el0 = <K extends keyof HTMLElementTagNameMap>(tag: K) => document.createElement(tag);
