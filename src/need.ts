import { distance } from './data';
import { dailyWindows, getHours, placeHours, type HoursState } from './hours';
import type { Coordinate, Place } from './types';

/** «Что мне нужно сегодня»: цель → уточнение → флаги → карта. */
export type Goal = 'hygiene' | 'food' | 'legal' | 'sleep';
export type Flag = '24h' | 'dog' | 'women' | 'addictions';
export type Service =
  | 'shower' | 'barber' | 'laundry' | 'breakfast' | 'lunch' | 'dinner' | 'legal' | 'papers'
  | 'sleep' | 'rest' | 'storage' | 'health' | 'dog' | 'women' | 'work' | 'mail'
  | 'water' | 'toilet' | 'wifi' | 'shelter';

export const GOALS: Goal[] = ['hygiene', 'food', 'legal', 'sleep'];
export const SUBS: Record<Goal, string[]> = {
  hygiene: ['shower', 'barber', 'laundry'],
  food: ['breakfast', 'lunch', 'dinner'],
  legal: ['advice', 'papers'],
  sleep: ['tonight', 'day']
};
export const FLAGS: Flag[] = ['24h', 'dog', 'women', 'addictions'];

export interface NeedState {
  goal: Goal | null;
  sub: string | null;
  flags: Flag[];
  open: boolean;
  near: boolean;
  area: string | null;
}
export const emptyNeed = (): NeedState => ({ goal: null, sub: null, flags: [], open: false, near: false, area: null });

export const goalColor: Record<Goal, string> = { hygiene: '#1b6380', food: '#9b481b', legal: '#3c477b', sleep: '#36704c' };
export const WOMEN_COLOR = '#8a3c79';

// Значки вместо слов. У мест только для женщин свой набор (см. womenIcons).
export const serviceIcons: Record<Service, string> = {
  shower: '🚿', barber: '✂️', laundry: '🧺', breakfast: '☕', lunch: '🍲', dinner: '🌙',
  legal: '⚖️', papers: '📄', sleep: '🛏️', rest: '🪑', storage: '🔐', health: '🩺', dog: '🐕',
  women: '♀', work: '💼', mail: '✉️', water: '💧', toilet: '🚻', wifi: '📶', shelter: '🏠'
};
export const womenIcons: Partial<Record<Service, string>> = {
  shower: '🚿♀', barber: '✂️♀', laundry: '🧺♀', breakfast: '☕♀', lunch: '🍲♀', dinner: '🌙♀',
  rest: '🪑♀', health: '🩺♀', legal: '⚖️♀', papers: '📄♀', storage: '🔐♀', sleep: '🛏️♀'
};
export const goalIcon: Record<Goal, string> = { hygiene: '🚿', food: '🍲', legal: '⚖️', sleep: '🛏️' };
export const subIcon: Record<string, string> = {
  shower: '🚿', barber: '✂️', laundry: '🧺', breakfast: '☕', lunch: '🍲', dinner: '🌙', advice: '⚖️', papers: '📄', tonight: '🌙', day: '🪑'
};
export const flagIcon: Record<Flag, string> = { '24h': '🕛', dog: '🐕', women: '♀', addictions: '🤝' };

const rules: [RegExp, Service[]][] = [
  [/dutx/i, ['shower']],
  [/tallar-se el cabell/i, ['barber']],
  [/roba|rentar/i, ['laundry']],
  [/esmorzar/i, ['breakfast']],
  [/dinar/i, ['lunch']],
  [/berenar|sopar/i, ['dinner']],
  [/menjadors/i, ['lunch', 'dinner']],
  [/jur[ií]dic|legal|drets/i, ['legal']],
  [/padr[óo]|administrativa|serveis socials|migrades/i, ['papers']],
  [/descansar/i, ['rest']],
  [/consign|guardar|protegeix/i, ['storage']],
  [/correspond/i, ['mail']],
  [/feina/i, ['work']],
  [/animal de companyia/i, ['dog']],
  [/sanit|metge/i, ['health']],
  [/dones|viol[eè]ncia|treballadora sexual/i, ['women']]
];
const sleepName = /alberg|sostre|primera acollida|centre d.acollida|dispositius socials d.acollida|persones sense sostre/i;
const notForHomeless = /acci[oó] educativa|gent gran|llar d.acollida/i;
const needToService: Record<string, Service> = { storage: 'storage', rest: 'rest', dog: 'dog', women: 'women', health: 'health' };

const cache = new WeakMap<Place, Service[]>();
/** Все услуги места: из подписей гида Arrels и из полей needs. */
export function servicesOf(place: Place): Service[] {
  const hit = cache.get(place);
  if (hit) return hit;
  const p = place.properties;
  const out = new Set<Service>();
  if (p.source === 'arrels-guia') {
    for (const part of p.subcategory.split(';')) for (const [re, list] of rules) if (re.test(part)) list.forEach(s => out.add(s));
    for (const n of p.needs) if (needToService[n]) out.add(needToService[n]);
    if (p.needs.includes('papers')) out.add('papers');
    if (p.needs.includes('hygiene') && !['shower', 'laundry', 'barber'].some(s => out.has(s as Service))) out.add('shower');
  }
  const cats = p.categories ?? [p.category];
  if (cats.includes('sleep') && isSleepPlace(place)) out.add('sleep');
  for (const c of cats) if (c === 'water' || c === 'toilet' || c === 'wifi' || c === 'shelter') out.add(c);
  const list = [...out];
  cache.set(place, list);
  return list;
}

export function isSleepPlace(place: Place): boolean {
  const p = place.properties;
  if (!(p.categories ?? [p.category]).includes('sleep')) return false;
  if (p.source === 'arrels-guia') return true;
  return sleepName.test(p.name) && !notForHomeless.test(p.name);
}
export const is24h = (p: Place) => /00:00\s*-\s*24:00|24\/7/.test(p.properties.opening_hours) || /24 hores|24 h\b/i.test(p.properties.hours_text);
export const isAddictions = (p: Place) => p.properties.audience === 'drug_use' ||
  Object.values(p.properties.service_access ?? {}).some(r => Object.values(r).some(a => a.audiences.includes('drug_use')));
/** Место только для женщин: свой набор значков и фиолетовый цвет. */
export const isWomenOnly = (p: Place) => p.properties.audience === 'women' || p.properties.category === 'women';
export const isMenOnly = (p: Place) => p.properties.audience === 'men';
export const hasWomenSpace = (p: Place) => isWomenOnly(p) || (p.properties.categories ?? []).includes('women') || p.properties.needs.includes('women');

const flagTest: Record<Flag, (p: Place) => boolean> = {
  '24h': is24h,
  dog: p => servicesOf(p).includes('dog'),
  women: hasWomenSpace,
  addictions: isAddictions
};

export function matchesGoal(place: Place, goal: Goal, sub: string | null): boolean {
  const p = place.properties;
  const s = servicesOf(place);
  if (goal === 'sleep') {
    if (sub === 'day') return p.source === 'arrels-guia' && s.includes('rest');
    if (sub === 'tonight') return isSleepPlace(place);
    return isSleepPlace(place) || (p.source === 'arrels-guia' && s.includes('rest'));
  }
  if (p.source !== 'arrels-guia') return false;
  if (goal === 'hygiene') return sub ? s.includes(sub as Service) : ['shower', 'barber', 'laundry'].some(x => s.includes(x as Service));
  if (goal === 'food') return sub ? s.includes(sub as Service) : ['breakfast', 'lunch', 'dinner'].some(x => s.includes(x as Service)) || p.category === 'food';
  if (sub === 'advice') return s.includes('legal');
  if (sub === 'papers') return s.includes('papers');
  return s.includes('legal') || s.includes('papers');
}

const goalCategories = (goal: Goal | null): Set<string> | undefined =>
  goal === 'hygiene' ? new Set(['hygiene']) : goal === 'food' ? new Set(['food']) : goal === 'legal' ? new Set(['info']) :
  goal === 'sleep' ? new Set(['sleep', 'rest']) : undefined;

export interface NeedRow { place: Place; n: number; hours: HoursState; services: Service[]; meters: number | null; reported: boolean }
export interface NeedContext { instant: Date; location: Coordinate | null; closed: ReadonlySet<string>; all?: Place[] }

export const NEAR_METERS = 1800;
const rank = (h: HoursState) => (h.known ? (h.open ? 0 : 2) : 1);

export function runNeed(points: Place[], s: NeedState, ctx: NeedContext): NeedRow[] {
  const cats = goalCategories(s.goal);
  const lookup = new Map<string, HoursState>();
  const cached = (v: string) => { let x = lookup.get(v); if (!x) { x = getHours(v, ctx.instant); lookup.set(v, x); } return x; };
  let rows: NeedRow[] = [];
  for (const place of points) {
    const p = place.properties;
    if (s.goal && !matchesGoal(place, s.goal, s.sub)) continue;
    // Услуги для зависимостей: отдельный фильтр, по умолчанию их не показываем.
    if (s.flags.includes('addictions') ? !isAddictions(place) : isAddictions(place)) continue;
    if (s.flags.some(f => f !== 'addictions' && !flagTest[f](place))) continue;
    const hours = placeHours(place, ctx.instant, cats, cached);
    const reported = ctx.closed.has(p.id);
    const meters = ctx.location && place.geometry ? distance(ctx.location, place.geometry.coordinates) : null;
    rows.push({ place, n: 0, hours, services: servicesOf(place), meters, reported });
  }
  if (s.open) rows = rows.filter(r => r.hours.open && !r.reported);
  if (s.near && ctx.location) {
    const near = rows.filter(r => r.meters !== null && r.meters <= NEAR_METERS);
    rows = near.length ? near : [...rows].sort((a, b) => (a.meters ?? Infinity) - (b.meters ?? Infinity)).slice(0, 3);
  }
  rows.sort((a, b) =>
    Number(a.reported) - Number(b.reported) || rank(a.hours) - rank(b.hours) ||
    (a.meters ?? Infinity) - (b.meters ?? Infinity) || a.place.properties.name.localeCompare(b.place.properties.name, 'ca'));
  rows.forEach((r, i) => { r.n = i + 1; });
  return rows;
}

// ---- состояние: хранение в браузере и ссылка ----
export function encodeNeed(s: NeedState): string {
  return [s.goal ?? '', s.sub ?? '', s.flags.join('-'), s.open ? 1 : 0, s.near ? 1 : 0, s.area ?? ''].join('.');
}
export function decodeNeed(text: string | null | undefined): NeedState | null {
  if (!text) return null;
  const [goal, sub, flags, open, near, area] = text.split('.');
  if (goal === undefined || text.split('.').length !== 6) return null;
  if (goal && !GOALS.includes(goal as Goal)) return null;
  if (goal && sub && !SUBS[goal as Goal].includes(sub)) return null;
  if (!goal && sub) return null;
  const list = flags ? flags.split('-') : [];
  if (list.some(f => !FLAGS.includes(f as Flag))) return null;
  if (!/^\d{0,3}$/.test(area)) return null;
  return {
    goal: (goal || null) as Goal | null, sub: sub || null, flags: FLAGS.filter(f => list.includes(f)),
    open: open === '1', near: near === '1', area: area || null
  };
}

// Сообщения «здесь закрыто» живут только на этом телефоне и сутки.
const CLOSED_KEY = 'htm-closed';
const DAY = 86_400_000;
export function loadClosed(now = Date.now()): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) || '{}') as Record<string, number>;
    return new Set(Object.entries(raw).filter(([, t]) => now - t < DAY).map(([id]) => id));
  } catch { return new Set(); }
}
export function toggleClosed(id: string, now = Date.now()): boolean {
  let raw: Record<string, number> = {};
  try { raw = JSON.parse(localStorage.getItem(CLOSED_KEY) || '{}'); } catch { /* storage may be disabled */ }
  const on = !(raw[id] && now - raw[id] < DAY);
  if (on) raw[id] = now; else delete raw[id];
  try { localStorage.setItem(CLOSED_KEY, JSON.stringify(raw)); } catch { /* storage may be disabled */ }
  return on;
}

// ---- расписание для карточки: недельная сводка по услугам ----
const monday = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
};
/** 7 строк «день недели → окна» от понедельника текущей недели; соседние одинаковые дни склеены. */
export function weekLines(osm: string, todayIso: string): { from: number; to: number; text: string }[] {
  const start = monday(todayIso);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start); d.setUTCDate(d.getUTCDate() + i);
    days.push(dailyWindows(d.toISOString().slice(0, 10))(osm).join(' · '));
  }
  const out: { from: number; to: number; text: string }[] = [];
  days.forEach((text, i) => {
    const last = out[out.length - 1];
    if (last && last.text === text && last.to === i - 1) last.to = i; else out.push({ from: i, to: i, text });
  });
  return out.filter(x => x.text);
}

export function toCsv(rows: NeedRow[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [['n', 'name', 'address', 'hours', 'phone', 'checked'].join(',')];
  for (const r of rows) {
    const p = r.place.properties;
    lines.push([String(r.n), esc(p.name), esc(p.address), esc(p.hours_text), esc(p.phone), p.updated_at].join(','));
  }
  return lines.join('\n');
}
