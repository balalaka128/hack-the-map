import copy from './i18n/volunteer.json';
import './volunteer.css';

export const VOLUNTEER_LANGUAGES = ['ca', 'es', 'en', 'fr', 'ar', 'ro', 'ur'] as const;
export type VolLang = (typeof VOLUNTEER_LANGUAGES)[number];
export const SKILLS = ['lang', 'walk', 'food', 'clothes', 'car', 'health', 'papers'] as const;
export const TIMES = ['morning', 'afternoon', 'weekend'] as const;
export type Skill = (typeof SKILLS)[number];
export type TimeSlot = (typeof TIMES)[number];
export interface VolunteerState { skills: Skill[]; langs: VolLang[]; times: TimeSlot[] }

const names: Record<VolLang, string> = { ca: 'Català', es: 'Español', en: 'English', fr: 'Français', ar: 'العربية', ro: 'Română', ur: 'اردو' };
const dictionary = copy as Record<VolLang, Record<string, string>>;
const STORE = 'volunteerState', LANG_STORE = 'volunteerLang';
export const volunteerText = (lang: VolLang, key: string) => dictionary[lang]?.[key] ?? dictionary.es[key] ?? key;
export const isRtl = (lang: VolLang) => lang === 'ar' || lang === 'ur';
export const emptyState = (): VolunteerState => ({ skills: [], langs: [], times: [] });

export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter(x => x !== value) : [...list, value];
}
export function normalizeState(raw: unknown): VolunteerState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T extends string>(value: unknown, allowed: readonly T[]) =>
    Array.isArray(value) ? allowed.filter(a => value.includes(a)) : [];
  const state = { skills: pick(r.skills, SKILLS), langs: pick(r.langs, VOLUNTEER_LANGUAGES), times: pick(r.times, TIMES) };
  if (!state.skills.includes('lang')) state.langs = [];
  return state;
}
export function isEmpty(state: VolunteerState) {
  return !state.skills.length && !state.times.length;
}
/** Lines of the card in the volunteer's language plus Spanish for the staff member. */
export function cardLines(state: VolunteerState, lang: VolLang) {
  const line = (key: string, extra = '') => ({
    key, text: volunteerText(lang, key) + extra, staff: lang === 'es' ? '' : volunteerText('es', key) + extra
  });
  const langs = state.langs.map(l => names[l]).join(' · ');
  return [
    ...state.skills.map(s => line('skill_' + s, s === 'lang' && langs ? ': ' + langs : '')),
    ...state.times.map(t => line('time_' + t))
  ];
}
export function volunteerHash(hash: string) { return hash === '#volunteer'; }

const SVG = 'http://www.w3.org/2000/svg';
const glyphs: Record<string, string> = {
  lang: 'M3 5h12v8H8l-3 3v-3H3zM17 9h4v8h-2v3l-3-3h-5v-2',
  walk: 'M8 4.5a2.5 2.5 0 1 0 .01 0M3 20v-3a4 4 0 0 1 8 0v3M17 8a2 2 0 1 0 .01 0M14 20v-2.5a3.5 3.5 0 0 1 7 0V20',
  food: 'M3 11h18a9 9 0 0 1-18 0zM8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4',
  clothes: 'M8 3 3 6l2 4 3-1v11h8V9l3 1 2-4-5-3a4 4 0 0 1-8 0z',
  car: 'M3 15l2-6h14l2 6v4h-3v-2H6v2H3zM3 15h18M7 12h.01M17 12h.01',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  papers: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
  morning: 'M12 8a4 4 0 1 0 .01 0M12 2v2M4 12H2M22 12h-2M5.5 5.5 7 7M18.5 5.5 17 7M3 19h18',
  afternoon: 'M7 17a5 5 0 0 1 10 0M3 17h18M12 5v3M5 9l2 2M19 9l-2 2M6 21h12',
  weekend: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15h2M13 15h2'
};
function svgIcon(name: string) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.classList.add('vol-glyph');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', glyphs[name]);
  s.append(p);
  return s;
}
function badge(name: string) {
  const b = document.createElement('span');
  b.className = 'vol-badge vol-' + name;
  b.setAttribute('aria-hidden', 'true');
  b.append(svgIcon(name));
  return b;
}
const heart = 'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}
function readJson(key: string): unknown { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function save(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage may be disabled */ } }

export function createVolunteerView() {
  let state = normalizeState(readJson(STORE));
  let lang: VolLang = (() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(LANG_STORE) || localStorage.getItem('language'); } catch { /* ignore */ }
    const guess = saved || navigator.language.split('-')[0];
    return (VOLUNTEER_LANGUAGES as readonly string[]).includes(guess) ? guess as VolLang : 'es';
  })();
  let active = false, showing = false;
  const root = el('section', 'vol-screen');
  root.id = 'volunteer';
  root.hidden = true;
  document.body.append(root);

  const entry = el('a', 'vol-entry');
  entry.href = '#volunteer';
  const entryIcon = document.createElementNS(SVG, 'svg');
  entryIcon.setAttribute('viewBox', '0 0 24 24');
  entryIcon.setAttribute('aria-hidden', 'true');
  const hp = document.createElementNS(SVG, 'path');
  hp.setAttribute('d', heart);
  entryIcon.append(hp);
  const entryText = el('span');
  entry.append(entryIcon, entryText);
  document.querySelector('.search-row')?.append(entry);
  const syncEntry = () => { entryText.textContent = volunteerText(lang, 'entry'); entry.title = entryText.textContent; };
  syncEntry();

  function persist() { save(STORE, JSON.stringify(state)); save(LANG_STORE, lang); }
  function set(next: VolunteerState) { state = normalizeState(next); persist(); draw(); }

  function tile(skill: Skill) {
    const on = state.skills.includes(skill);
    const b = el('button', 'vol-tile' + (on ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    b.dataset.skill = skill;
    b.append(badge(skill), el('span', 'vol-label', volunteerText(lang, 'skill_' + skill)), el('span', 'vol-check'));
    b.onclick = () => set({ ...state, skills: toggle(state.skills, skill) });
    return b;
  }
  function chip(label: string, on: boolean, onClick: () => void, icon?: string, lng?: string) {
    const b = el('button', 'vol-chip' + (on ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    if (icon) b.append(badge(icon));
    const t = el('span', '', label);
    if (lng) t.lang = lng;
    b.append(t);
    b.onclick = onClick;
    return b;
  }
  function card(big: boolean) {
    const c = el('article', 'vol-card' + (big ? ' is-big' : ''));
    const head = el('div', 'vol-head');
    const h = el('h2', '', volunteerText(lang, 'card'));
    head.append(h);
    if (lang !== 'es') head.append(el('p', 'vol-staff', volunteerText('es', 'card')));
    c.append(head);
    const lines = cardLines(state, lang);
    if (!lines.length) { c.append(el('p', 'vol-empty', volunteerText(lang, 'cardEmpty'))); }
    else {
      const ul = el('ul');
      for (const l of lines) {
        const li = el('li');
        const name = l.key.slice(l.key.indexOf('_') + 1);
        li.append(badge(name), (() => { const w = el('span', 'vol-line'); w.append(el('strong', '', l.text)); if (l.staff) w.append(el('small', 'vol-staff', l.staff)); return w; })());
        ul.append(li);
      }
      c.append(ul);
    }
    c.append(el('p', 'vol-note', volunteerText('es', 'cardNote')));
    return c;
  }
  function draw() {
    root.replaceChildren();
    root.lang = lang;
    root.dir = isRtl(lang) ? 'rtl' : 'ltr';
    root.hidden = !active;
    if (!active) return;
    const top = el('div', 'vol-top');
    const back = el('a', 'vol-back', '← ' + volunteerText(lang, 'back'));
    back.href = '#';
    const picker = el('select', 'vol-picker');
    picker.setAttribute('aria-label', names[lang]);
    for (const l of VOLUNTEER_LANGUAGES) { const o = el('option', '', names[l]); o.value = l; o.selected = l === lang; picker.append(o); }
    picker.onchange = () => { lang = picker.value as VolLang; persist(); syncEntry(); draw(); };
    top.append(back, picker);
    const intro = el('div', 'vol-intro');
    intro.append(el('h1', '', volunteerText(lang, 'title')), el('p', '', volunteerText(lang, 'hint')));
    const grid = el('div', 'vol-grid');
    for (const s of SKILLS) grid.append(tile(s));
    root.append(top, intro, grid);
    if (state.skills.includes('lang')) {
      const group = el('div', 'vol-group');
      group.append(el('h2', '', volunteerText(lang, 'langsTitle')));
      const row = el('div', 'vol-row');
      for (const l of VOLUNTEER_LANGUAGES) row.append(chip(names[l], state.langs.includes(l), () => set({ ...state, langs: toggle(state.langs, l) }), undefined, l));
      group.append(row);
      root.append(group);
    }
    const when = el('div', 'vol-group');
    when.append(el('h2', '', volunteerText(lang, 'timeTitle')));
    const row = el('div', 'vol-row');
    for (const t of TIMES) row.append(chip(volunteerText(lang, 'time_' + t), state.times.includes(t), () => set({ ...state, times: toggle(state.times, t) }), t));
    when.append(row);
    root.append(when, card(false));
    const actions = el('div', 'vol-actions');
    const show = el('button', 'vol-show', volunteerText(lang, 'show'));
    show.type = 'button';
    show.disabled = isEmpty(state);
    show.onclick = () => { showing = true; overlay(); };
    const clear = el('button', 'vol-clear', volunteerText(lang, 'clear'));
    clear.type = 'button';
    clear.disabled = isEmpty(state);
    clear.onclick = () => set(emptyState());
    actions.append(show, clear);
    root.append(actions);
    if (showing) overlay();
  }
  function overlay() {
    root.querySelector('.vol-overlay')?.remove();
    if (!showing) return;
    const o = el('div', 'vol-overlay');
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    const close = el('button', 'vol-close', volunteerText(lang, 'close'));
    close.type = 'button';
    close.onclick = () => { showing = false; overlay(); };
    o.append(card(true), close);
    root.append(o);
    close.focus();
  }

  return {
    update(hash: string) {
      const next = volunteerHash(hash);
      if (next !== active) {
        active = next; showing = false;
        if (active) window.scrollTo(0, 0);
        document.body.classList.toggle('volunteer-active', active);
        document.body.classList.toggle('sheet-active', active);
      }
      syncEntry();
      draw();
      return active;
    }
  };
}
