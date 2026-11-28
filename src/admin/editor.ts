/** Admin-Editar: create/edit the card of one place. Only hours, services and the note reach the app; the rest stays in this browser. */
import { PANEL_SERVICES, isPanelService, type Fields, type JsonValue, type PanelService } from '../shared/overrides';
import type { Place } from '../types';
import { t, dayName, formatDate } from './i18n';
import { ui, tile } from './icons';
import { acts, esc, ins, pill, switchBtn, toast, shell, backLink, statusOf } from './ui';
import { editFields, liveFields, pick, publish, saveDraft, sendToReview, state, type Panel } from './store';
import { DAY_CODES, buildOsm, emptyWeek, parseWeek, type Week, type Win } from './hours';
import { hoursLines, hoursOf } from './format';

type Render = () => void;
let rerender: Render = () => {};
export const bindEditorRender = (fn: Render) => { rerender = fn; };

const MEALS = ['desayuno', 'comida', 'merienda', 'cena'] as const;
type MealKey = typeof MEALS[number];
interface Meal { on: boolean; days: boolean[]; from: string; to: string }
const MEAL_DEFAULT: Record<MealKey, [string, string]> = { desayuno: ['08:30', '09:45'], comida: ['12:00', '13:45'], merienda: ['16:00', '17:00'], cena: ['18:30', '19:45'] };
const mealOf = (from: string) => (from < '11:00' ? 0 : from < '15:00' ? 1 : from < '18:00' ? 2 : 3);

export function weekToMeals(week: Week): Record<MealKey, Meal> {
  const out = Object.fromEntries(MEALS.map(m => [m, { on: false, days: [true, true, true, true, true, true, false], from: MEAL_DEFAULT[m][0], to: MEAL_DEFAULT[m][1] }])) as Record<MealKey, Meal>;
  MEALS.forEach((name, bucket) => {
    const spans = new Map<string, number[]>();
    week.forEach((wins, d) => wins.forEach(w => { if (mealOf(w[0]) === bucket) spans.set(w.join('|'), [...(spans.get(w.join('|')) ?? []), d]); }));
    const best = [...spans].sort((a, b) => b[1].length - a[1].length)[0];
    if (best) { const [from, to] = best[0].split('|'); out[name] = { on: true, from, to, days: [0, 1, 2, 3, 4, 5, 6].map(d => best[1].includes(d)) }; }
  });
  return out;
}
export function mealsToWeek(meals: Record<MealKey, Meal>): Week {
  const week = emptyWeek();
  for (const m of MEALS) if (meals[m].on) meals[m].days.forEach((on, d) => { if (on && meals[m].from < meals[m].to) week[d].push([meals[m].from, meals[m].to]); });
  return week.map(d => d.sort((a, b) => a[0].localeCompare(b[0])));
}

interface Ed {
  id: string; place: Place; fields: Fields; tab: PanelService | '';
  weeks: Partial<Record<PanelService, Week>>; locked: Partial<Record<PanelService, string>>; touched: Set<PanelService>;
  meals: Record<MealKey, Meal>; panel: Panel;
}
let ed: Ed | null = null;
export const editorId = () => ed?.id ?? '';

const SPEC: Record<string, { id: string; type: 'multi' | 'radio' | 'text'; opts?: string[]; hint?: boolean }[]> = {
  dormir: [{ id: 'waitlist', type: 'radio', opts: ['yes', 'no'] }],
  alimentacion: [{ id: 'foodType', type: 'multi', opts: ['cold', 'hot'] }],
  higiene: [{ id: 'offers', type: 'multi', opts: ['showers', 'wardrobe', 'hair', 'laundry', 'podiatry', 'shaving'] }],
  empleo: [{ id: 'offers', type: 'multi', opts: ['guidance', 'search', 'courses', 'cv', 'computers', 'validation'] }, { id: 'req', type: 'multi', opts: ['docs', 'passport', 'permit', 'spanish', 'catalan', 'nothing'] }, { id: 'explain', type: 'text' }],
  consigna: [{ id: 'mode', type: 'multi', opts: ['day', 'night', 'temp', 'nolimit', 'mail', 'docs'] }],
  asesoramiento: [{ id: 'kinds', type: 'multi', hint: true, opts: ['social', 'admin', 'legal1', 'legal2', 'health', 'gbv', 'discrimination'] }],
  adicciones: [{ id: 'room', type: 'radio', opts: ['no', 'venopuncture', 'both'] }],
  sanitaria: [{ id: 'card', type: 'radio', opts: ['no', 'yes'] }],
  otros: [{ id: 'desc', type: 'text' }]
};
const ACCESS = ['directo', 'derivacion', 'limite'], CITA = ['no', 'educador', 'persona', 'canal'], PETS = ['si', 'no', 'fuera'], WOMEN = ['no', 'separado', 'exclusiva'], SUMMER = ['igual', 'cambia'], EAT = ['alli', 'llevar', 'ambos'];

const obj = (v: JsonValue | undefined): { [k: string]: JsonValue } => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function det(svc: string): { [k: string]: JsonValue } {
  const all = (ed!.panel.details = obj(ed!.panel.details)) as { [k: string]: JsonValue };
  return (all[svc] = obj(all[svc])) as { [k: string]: JsonValue };
}
const internal = () => (ed!.panel.internal = obj(ed!.panel.internal)) as { [k: string]: JsonValue };
const str = (v: JsonValue | undefined, d = '') => (typeof v === 'string' ? v : d);
const list = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function startEditor(id: string, tab = '') {
  const place = state.byId.get(id);
  if (!place) { ed = null; return; }
  const ov = state.overrides[id];
  const fields = editFields(place, ov, state.role);
  if (state.role === 'entidad' && !fields.notePublic) { fields.note = ''; fields.notePublic = true; } // an entity never sees the team's private note
  const first = isPanelService(tab) && fields.services.includes(tab) ? tab : fields.services[0] ?? '';
  const next: Ed = { id, place, fields, tab: first, weeks: {}, locked: {}, touched: new Set(), meals: weekToMeals(emptyWeek()), panel: JSON.parse(JSON.stringify(ov?.panel ?? {})) };
  ed = next;
  for (const s of PANEL_SERVICES) loadWeek(s);
}
function loadWeek(svc: PanelService) {
  const e = ed!, raw = hoursOf(e.fields, svc);
  const week = parseWeek(raw);
  if (week) { e.weeks[svc] = week; delete e.locked[svc]; } else { e.weeks[svc] = emptyWeek(); e.locked[svc] = raw; }
  if (svc === 'alimentacion') e.meals = weekToMeals(e.weeks[svc]!);
}
const touch = (svc: PanelService) => { ed!.touched.add(svc); delete ed!.locked[svc]; };

/** Fields to save: the form, with the schedules that were edited turned into OSM hours. */
export function collect(): { fields: Fields; panel: Panel } | null {
  const e = ed; if (!e) return null;
  const f = pick(e.fields), sh = { ...(f.serviceHours ?? {}) };
  for (const s of PANEL_SERVICES) if (!f.services.includes(s)) delete sh[s];
  for (const s of e.touched) if (f.services.includes(s)) sh[s] = buildOsm(e.weeks[s] ?? emptyWeek()) || 'off';
  if (Object.keys(sh).length) f.serviceHours = sh; else delete f.serviceHours;
  if (e.touched.size) f.hours = f.services.map(s => sh[s]).find(Boolean) ?? f.hours;
  if (state.role === 'entidad') {
    f.notePublic = true;
    if (!f.note.trim()) { const live = liveFields(e.place, state.overrides[e.id]); f.note = live.note; f.notePublic = live.notePublic; }
  }
  return { fields: f, panel: e.panel };
}

// ---------------------------------------------------------------- markup
const radioGroup = (name: string, label: string, hint: string, opts: [string, string][], value: string, act: string, g: string) =>
  `<div class="ap-fieldset"><span id="rg-${name}" class="ap-label">${esc(label)}</span>${hint ? `<span class="ap-muted">${esc(hint)}</span>` : ''}<div role="radiogroup" aria-labelledby="rg-${name}" class="ap-options">${opts.map(([v, l]) =>
    `<button type="button" role="radio" aria-checked="${value === v}" class="ap-option" data-act="${act}" data-g="${g}" data-v="${esc(v)}"><span class="ap-radio"><span></span></span>${esc(l)}</button>`).join('')}</div></div>`;
const multiGroup = (name: string, label: string, hint: string, opts: [string, string][], values: string[], g: string) =>
  `<div class="ap-fieldset"><span id="mg-${name}" class="ap-label">${esc(label)}</span>${hint ? `<span class="ap-muted">${esc(hint)}</span>` : ''}<div role="group" aria-labelledby="mg-${name}" class="ap-options">${opts.map(([v, l]) =>
    `<button type="button" aria-pressed="${values.includes(v)}" class="ap-option" data-act="spec-multi" data-g="${g}" data-v="${esc(v)}"><span class="ap-box-check">${ui('check', 13, '#fff')}</span>${esc(l)}</button>`).join('')}</div></div>`;
const textField = (id: string, label: string, value: string, inKey: string, g: string, placeholder = '', hint = '') =>
  `<div class="ap-fieldset"><label for="${id}" class="ap-label">${esc(label)}</label>${hint ? `<span id="${id}-hint" class="ap-muted">${esc(hint)}</span>` : ''}<input id="${id}" type="text" class="ap-input" value="${esc(value)}" ${hint ? `aria-describedby="${id}-hint"` : ''} placeholder="${esc(placeholder)}" data-in="${inKey}" data-g="${g}"></div>`;
const roField = (id: string, label: string, value: string, hint = '') =>
  `<div class="ap-fieldset"><label for="${id}" class="ap-label">${esc(label)}</label>${hint ? `<span id="${id}-hint" class="ap-muted ap-lockline">${ui('lock', 16, '#5E5850')}${esc(hint)}</span>` : ''}<input id="${id}" type="text" class="ap-input ap-input--ro" value="${esc(value)}" readonly ${hint ? `aria-describedby="${id}-hint"` : ''}></div>`;

function sectionData(e: Ed): string {
  const p = e.place.properties, entity = state.role === 'entidad';
  const extra = (Array.isArray(e.panel.addresses) ? e.panel.addresses : []).map(obj);
  const addrHtml = extra.map((a, i) => `<div class="ap-subcard"><div class="ap-subcard-head"><span class="ap-label">${esc(t('ed.address', { n: i + 2 }))}</span><button type="button" class="ap-linkbtn" data-act="addr-del" data-i="${i}" aria-label="${esc(t('ed.removeAddr', { n: i + 2 }))}">${esc(t('ed.remove'))}</button></div>
<div class="ap-grid2"><div class="ap-fieldset"><label for="addr-${i}-street" class="ap-label">${esc(t('ed.street'))}</label><input id="addr-${i}-street" class="ap-input" type="text" value="${esc(str(a.street))}" data-in="addr" data-i="${i}" data-g="street"></div>
<div class="ap-fieldset"><label for="addr-${i}-maps" class="ap-label">${esc(t('ed.mapsLink'))}</label><input id="addr-${i}-maps" class="ap-input" type="url" value="${esc(str(a.maps))}" data-in="addr" data-i="${i}" data-g="maps"></div></div>
<div class="ap-fieldset"><label for="addr-${i}-how" class="ap-label">${esc(t('ed.howToGet'))}</label><input id="addr-${i}-how" class="ap-input" type="text" value="${esc(str(a.how))}" placeholder="${esc(t('ed.howPlaceholder2'))}" data-in="addr" data-i="${i}" data-g="how"></div></div>`).join('');
  const coords = e.place.geometry ? `${e.place.geometry.coordinates[1].toFixed(5)}, ${e.place.geometry.coordinates[0].toFixed(5)}` : t('ed.noPoint');
  return `<section class="ap-card" aria-labelledby="s-data"><div class="ap-section-head"><h2 id="s-data" class="ap-h2">${esc(t('ed.dataTitle'))}</h2><p class="ap-muted">${esc(t('ed.dataSub'))}</p></div>
<div class="ap-note ap-note--soft">${ui('info', 18, '#5E5850')}<span>${esc(t('ed.dataDemo'))}</span></div>
${roField('f-name', t('ed.name'), p.name, entity ? t('ed.nameLocked') : '')}
<div class="ap-grid3">${roField('f-street', t('ed.street'), p.address)}${roField('f-district', t('ed.district'), p.district || '—')}${roField('f-hood', t('ed.neighbourhood'), p.neighbourhood || '—')}</div>
<div class="ap-fieldset"><span class="ap-label">${esc(t('ed.mapLocation'))}</span>
<div class="ap-map" role="img" aria-label="${esc(t('ed.mapAlt'))}"><span class="ap-map-pin">${ui('pin', 40, '#8A2003')}</span><span class="ap-map-coords">${esc(coords)}</span></div>
<span class="ap-muted">${esc(t('ed.mapHint'))}</span></div>
${textField('f-how', t('ed.howOpt'), str(e.panel.how), 'panel-text', 'how', t('ed.howPlaceholder'), t('ed.howHint'))}
<div class="ap-fieldset"><div class="ap-section-head ap-section-head--tight"><span class="ap-label">${esc(t('ed.otherAddr'))}</span><span class="ap-muted">${esc(t('ed.otherAddrHint'))}</span></div>
${extra.length ? addrHtml : `<span class="ap-muted">${esc(t('ed.noOtherAddr'))}</span>`}
<button type="button" class="ap-btn ap-self-start" data-act="addr-add">${esc(t('ed.addAddr'))}</button></div></section>`;
}
function sectionServices(e: Ed): string {
  const chips = PANEL_SERVICES.map(s => {
    const on = e.fields.services.includes(s);
    return `<button type="button" class="ap-chip" aria-pressed="${on}" data-act="svc-toggle" data-v="${s}">${tile(s, 32)}<span>${esc(t('svc.' + s))}</span>${on ? ui('check', 20, '#8A2003') : ''}</button>`;
  }).join('');
  return `<section class="ap-card" aria-labelledby="s-svc"><div class="ap-section-head"><h2 id="s-svc" class="ap-h2">${esc(t('ed.svcTitle'))}</h2><p class="ap-muted">${esc(t('ed.svcSub'))}</p></div><div class="ap-chips">${chips}</div></section>`;
}
const timeInput = (value: string, label: string, d: number, i: number, p: number) =>
  `<input type="time" class="ap-input ap-time" value="${esc(value)}" aria-label="${esc(label)}" data-in="win" data-d="${d}" data-i="${i}" data-g="${p}">`;
function weekEditor(e: Ed, svc: PanelService): string {
  if (e.locked[svc]) return `<div class="ap-fieldset"><span class="ap-label">${esc(t('ed.weekly'))}</span><div class="ap-note"><span>${ui('info', 20, '#7A4E00')}</span><span>${esc(t('ed.complexHours', { text: e.locked[svc]! }))}</span></div><button type="button" class="ap-btn ap-self-start" data-act="week-reset">${esc(t('ed.replaceHours'))}</button></div>`;
  const week = e.weeks[svc] ?? emptyWeek();
  const rowsHtml = week.map((wins, d) => {
    const on = wins.length > 0, name = dayName(d, 'long');
    const inner = on ? `<div class="ap-wins">${wins.map((w, i) => `<div class="ap-win">${timeInput(w[0], t('ed.opensAt', { day: name }), d, i, 0)}<span aria-hidden="true">${esc(t('ed.to'))}</span>${timeInput(w[1], t('ed.closesAt', { day: name }), d, i, 1)}${wins.length > 1 ? `<button type="button" class="ap-linkbtn" data-act="win-del" data-d="${d}" data-i="${i}" aria-label="${esc(t('ed.removeSlot', { day: name }))}">${esc(t('ed.remove'))}</button>` : ''}</div>`).join('')}<button type="button" class="ap-linkbtn" data-act="win-add" data-d="${d}">${esc(t('ed.addSlot'))}</button></div>` : `<span class="ap-muted">${esc(t('ed.closed'))}</span>`;
    return `<div class="ap-day"><div class="ap-day-head"><button type="button" role="switch" aria-checked="${on}" aria-label="${esc(t('ed.opensOn', { day: name }))}" class="ap-switch ap-switch--label" data-act="day-toggle" data-d="${d}"><span class="ap-switch-track"><span class="ap-switch-knob"></span></span><span class="ap-day-name">${esc(name.charAt(0).toUpperCase() + name.slice(1))}</span></button></div>${inner}</div>`;
  }).join('');
  return `<div class="ap-fieldset"><span class="ap-label">${esc(t('ed.weekly'))}</span><div class="ap-days">${rowsHtml}</div></div>`;
}
function mealsEditor(e: Ed): string {
  const rowsHtml = MEALS.map(m => {
    const meal = e.meals[m];
    const days = meal.days.map((on, d) => `<button type="button" class="ap-daybtn" aria-pressed="${on && meal.on}" aria-label="${esc(dayName(d, 'long'))}" ${meal.on ? '' : 'disabled'} data-act="meal-day" data-g="${m}" data-d="${d}">${esc(dayName(d, 'narrow').toUpperCase())}</button>`).join('');
    const title = t('meal.' + m);
    return `<div class="ap-meal ${meal.on ? '' : 'is-off'}"><button type="button" class="ap-option ap-option--bare" aria-pressed="${meal.on}" data-act="meal-toggle" data-g="${m}"><span class="ap-box-check">${ui('check', 14, '#fff')}</span>${esc(title)}</button>
<div role="group" aria-label="${esc(t('ed.mealDays', { meal: title }))}" class="ap-daybtns">${days}</div>
<div class="ap-win"><input type="time" class="ap-input ap-time" value="${esc(meal.from)}" aria-label="${esc(t('ed.mealFrom', { meal: title }))}" ${meal.on ? '' : 'disabled'} data-in="meal-time" data-g="${m}" data-f="from"><span aria-hidden="true">${esc(t('ed.to'))}</span><input type="time" class="ap-input ap-time" value="${esc(meal.to)}" aria-label="${esc(t('ed.mealTo', { meal: title }))}" ${meal.on ? '' : 'disabled'} data-in="meal-time" data-g="${m}" data-f="to"></div></div>`;
  }).join('');
  const eat = str(e.panel.eat, 'alli');
  return `<div class="ap-fieldset"><span class="ap-label">${esc(t('ed.mealsTitle'))}</span><div class="ap-meals">${rowsHtml}</div></div>${radioGroup('eat', t('ed.whereEat'), '', EAT.map(v => [v, t('eat.' + v)] as [string, string]), eat, 'panel-radio', 'eat')}`;
}
function sectionHours(e: Ed): string {
  const tabs = e.fields.services.map(s => `<button type="button" role="tab" aria-selected="${e.tab === s}" class="ap-tab" data-act="tab" data-v="${s}">${tile(s, 24)}${esc(t('svc.' + s))}</button>`).join('');
  if (!e.tab) return `<section class="ap-card" aria-labelledby="s-hours"><div class="ap-section-head"><h2 id="s-hours" class="ap-h2">${esc(t('ed.hoursTitle'))}</h2></div><p class="ap-muted">${esc(t('ed.pickService'))}</p></section>`;
  const svc = e.tab, d = det(svc);
  const opt = (keys: string[], prefix: string) => keys.map(v => [v, t(prefix + v)] as [string, string]);
  const spec = (SPEC[svc] ?? []).map(g => {
    const label = t(`spec.${svc}.${g.id}`), hint = g.hint ? t(`spec.${svc}.${g.id}.hint`) : '';
    const specs = obj(d.spec);
    if (g.type === 'text') return `<div class="ap-fieldset"><label for="sp-${svc}-${g.id}" class="ap-label">${esc(label)}</label><textarea id="sp-${svc}-${g.id}" rows="2" class="ap-textarea" placeholder="${esc(t(`spec.${svc}.${g.id}.ph`))}" data-in="spec-text" data-g="${g.id}">${esc(str(specs[g.id]))}</textarea></div>`;
    const options = g.opts!.map(o => [o, t(`opt.${svc}.${o}`)] as [string, string]);
    return g.type === 'multi' ? multiGroup(`${svc}-${g.id}`, label, hint, options, list(specs[g.id]), g.id) : radioGroup(`${svc}-${g.id}`, label, hint, options, str(specs[g.id]), 'spec-radio', g.id);
  }).join('');
  const access = str(d.access, e.place.properties.direct_access === false ? 'derivacion' : 'directo'), cita = str(d.cita, 'no'), pets = str(d.pets, 'no'), women = str(d.women, 'no'), summer = str(d.summer, 'igual');
  return `<section class="ap-card" aria-labelledby="s-hours"><div class="ap-section-head"><h2 id="s-hours" class="ap-h2">${esc(t('ed.hoursTitle'))}</h2><p class="ap-muted">${esc(t('ed.hoursSub'))}</p></div>
<div role="tablist" aria-label="${esc(t('ed.serviceTabs'))}" class="ap-tabs ap-tabs--svc">${tabs}</div>
<div class="ap-note ap-note--soft">${ui('info', 18, '#5E5850')}<span>${esc(t('ed.hoursDemo'))}</span></div>
${radioGroup('access', t('ed.access'), t('ed.accessHint'), opt(ACCESS, 'access.'), access, 'radio', 'access')}
${svc === 'alimentacion' ? mealsEditor(e) : weekEditor(e, svc)}
${spec}
${radioGroup('cita', t('ed.cita'), '', opt(CITA, 'cita.'), cita, 'radio', 'cita')}
${cita === 'persona' || cita === 'canal' ? textField('f-cita', t('ed.citaHow'), str(d.citaHow), 'det-text', 'citaHow', t('ed.citaPlaceholder')) : ''}
${radioGroup('pets', t('ed.pets'), '', opt(PETS, 'pets.'), pets, 'radio', 'pets')}
${pets !== 'no' ? textField('f-pets', t('ed.petsHow'), str(d.petsHow), 'det-text', 'petsHow', t('ed.petsPlaceholder'), t('ed.petsHint')) : ''}
${radioGroup('women', t('ed.women'), '', opt(WOMEN, 'women.'), women, 'radio', 'women')}
${women !== 'no' ? textField('f-women', t('ed.womenHow'), str(d.womenHow), 'det-text', 'womenHow', t('ed.womenPlaceholder')) : ''}
${radioGroup('summer', t('ed.summer'), '', opt(SUMMER, 'summer.'), summer, 'radio', 'summer')}
${summer === 'cambia' ? textField('f-summer', t('ed.summerHow'), str(d.summerHow), 'det-text', 'summerHow', t('ed.summerPlaceholder')) : ''}
</section>`;
}
const NOTE_MAX = 280;
function sectionNote(e: Ed): string {
  const entity = state.role === 'entidad', f = e.fields;
  return `<section class="ap-card" aria-labelledby="s-note"><div class="ap-section-head"><h2 id="s-note" class="ap-h2">${esc(t('ed.noteTitle'))}</h2><p class="ap-muted">${esc(t(entity ? 'ed.noteSubEntity' : 'ed.noteSub'))}</p></div>
<div class="ap-fieldset"><label for="f-note" class="ap-label">${esc(t('ed.noteLabel'))}</label><span id="f-note-hint" class="ap-muted">${esc(t('ed.noteHint', { max: NOTE_MAX }))}</span>
<textarea id="f-note" rows="3" maxlength="${NOTE_MAX}" class="ap-textarea" aria-describedby="f-note-hint" data-in="note">${esc(f.note)}</textarea><span class="ap-muted ap-counter" id="note-count">${f.note.length}/${NOTE_MAX}</span></div>
${entity ? '' : `<div class="ap-visibility"><span class="ap-vis-text"><span class="ap-label" id="vis-label">${esc(t('ed.showInApp'))}</span><span class="ap-muted" id="vis-state">${esc(t(f.notePublic ? 'ed.visPublic' : 'ed.visPrivate'))}</span></span>${switchBtn(f.notePublic, t('ed.showInApp'), 'note-public', '', 'ap-switch--green')}</div>`}</section>`;
}
function sectionInternal(): string {
  if (state.role === 'entidad') return `<div class="ap-box">${ui('info', 22, '#8A2003')}<span>${esc(t('ed.entityInfo'))}</span></div>`;
  const i = internal();
  const field = (id: string, key: string, type = 'text', ph = '') => `<input id="i-${id}" class="ap-input" type="${type}" value="${esc(str(i[key]))}" placeholder="${esc(ph)}" data-in="internal" data-g="${key}">`;
  const refs = ['none', 'sis', 'saier', 'cuesb'].map(v => `<option value="${v}" ${str(i.ref, 'none') === v ? 'selected' : ''}>${esc(t('ref.' + v))}</option>`).join('');
  return `<section class="ap-card ap-card--internal" aria-labelledby="s-int"><div class="ap-section-head ap-section-head--split"><div><h2 id="s-int" class="ap-h2">${ui('lock', 20, '#1F1D1A')}${esc(t('ed.internalTitle'))}</h2><p class="ap-muted">${esc(t('ed.internalSub'))}</p></div><span class="ap-pill ap-pill--borrador">${esc(t('ed.notPublished'))}</span></div>
<div class="ap-grid2"><div class="ap-fieldset"><label for="i-contact" class="ap-label">${esc(t('ed.contact'))}</label>${field('contact', 'contact', 'text', t('ed.contactPh'))}</div><div class="ap-fieldset"><label for="i-email" class="ap-label">${esc(t('ed.email'))}</label>${field('email', 'email', 'text', 'nombre@entidad.org')}</div></div>
<div class="ap-grid2"><div class="ap-fieldset"><label for="i-lastCall" class="ap-label">${esc(t('ed.lastCall'))}</label>${field('lastCall', 'lastCall', 'date')}</div><div class="ap-fieldset"><label for="i-caller" class="ap-label">${esc(t('ed.caller'))}</label>${field('caller', 'caller', 'text', t('ed.callerPh'))}</div></div>
<div class="ap-fieldset"><label for="i-ref" class="ap-label">${esc(t('ed.ref'))}</label><span id="i-ref-hint" class="ap-muted">${esc(t('ed.refHint'))}</span><select id="i-ref" class="ap-select" aria-describedby="i-ref-hint" data-in="internal" data-g="ref">${refs}</select></div>
<div class="ap-fieldset"><label for="i-team" class="ap-label">${esc(t('ed.teamNotes'))}</label><textarea id="i-team" rows="3" class="ap-textarea" placeholder="${esc(t('ed.teamPh'))}" data-in="internal" data-g="team">${esc(str(i.team))}</textarea></div></section>`;
}
function previewHtml(e: Ed): string {
  const p = e.place.properties, f = e.fields, svc = e.tab;
  const access = svc ? str(det(svc).access, p.direct_access === false ? 'derivacion' : 'directo') : 'directo';
  let lines: string[] = [];
  if (svc) {
    if (svc === 'alimentacion' && e.touched.has(svc)) lines = hoursLines(buildOsm(mealsToWeek(e.meals)));
    else if (e.touched.has(svc)) lines = hoursLines(buildOsm(e.weeks[svc] ?? emptyWeek()) || 'off');
    else lines = hoursLines(hoursOf(f, svc));
  }
  const notes = f.note.trim() ? `<div class="ap-pv-note ${f.notePublic ? '' : 'is-private'}">${f.notePublic ? esc(f.note.trim()) : `${ui('lock', 14, '#5E5850')}${esc(t('pv.private'))}`}</div>` : '';
  return `<div class="ap-pv-head">${ui('eye', 20, '#1F1D1A')}${esc(t('pv.title'))}</div>
<div class="ap-pv-card"><span class="ap-pill ap-pill--${access === 'derivacion' ? 'desactualizada' : 'publicada'}">${esc(t('access.' + access))}</span>
<span class="ap-pv-name">${esc(p.name)}</span><span class="ap-pv-addr">${ui('pin', 16, '#5E5850')}${esc(p.address)}</span>
<div class="ap-pv-tiles">${f.services.map(s => `<span class="ap-pv-svc">${tile(s, 22)}${esc(t('svc.' + s))}</span>`).join('')}</div>
${svc ? `<div class="ap-pv-hours"><span class="ap-pv-svcname">${esc(t('svc.' + svc))}</span>${lines.length ? lines.map(l => `<span>${esc(l)}</span>`).join('') : `<span class="ap-muted">${esc(t('hours.none'))}</span>`}</div>` : ''}${notes}</div>
<p class="ap-muted">${esc(t('pv.note'))}</p><a href="/#place=${encodeURIComponent(e.id)}" target="_blank" rel="noopener" class="ap-link">${esc(t('act.viewInApp'))}${ui('external', 14)}</a>`;
}
export function refreshPreview() { const el = document.getElementById('ed-preview'); if (el && ed) el.innerHTML = previewHtml(ed); }

export function editor(): string {
  const e = ed;
  if (!e) return shell('editar', `<div class="ap-col"><p class="ap-empty">${esc(t('ed.notFound'))}</p><a class="ap-link" href="#/entidades">${esc(t('nav.entities'))}</a></div>`);
  const ov = state.overrides[e.id], status = statusOf(ov), entity = state.role === 'entidad';
  const primary = entity ? t('ed.send') : t('ed.publish');
  const buttons = `<div class="ap-actions"><button type="button" class="ap-btn" data-act="save-draft">${esc(t('ed.saveDraft'))}</button><button type="button" class="ap-btn ap-btn--primary" data-act="${entity ? 'send' : 'publish'}">${esc(primary)}</button></div>`;
  const when = ov ? ` · ${t('ed.lastSaved', { date: formatDate(ov.updatedAt) })}` : '';
  return shell('editar', `<div class="ap-col"><div class="ap-head ap-head--edit"><div class="ap-head-text">${entity ? '' : backLink('#/entidades', t('nav.entities'))}<h1>${esc(e.place.properties.name)}</h1>
<div class="ap-statusline">${pill(status)}<span class="ap-muted">${esc(t(entity ? 'ed.statusEntity' : 'ed.statusTeam') + when)}</span></div></div>${buttons}</div>
<div class="ap-edit-layout"><div class="ap-col ap-edit-main">${sectionData(e)}${sectionServices(e)}${sectionHours(e)}${sectionNote(e)}${sectionInternal()}<div class="ap-actions ap-actions--end">${buttons.replace(/^<div class="ap-actions">/, '').replace(/<\/div>$/, '')}</div></div>
<aside class="ap-preview" aria-label="${esc(t('pv.aria'))}" id="ed-preview">${previewHtml(e)}</aside></div></div>`);
}

// ---------------------------------------------------------------- handlers
const redo = () => { rerender(); };
const live = () => { refreshPreview(); };
acts['svc-toggle'] = el => {
  const e = ed!, s = el.dataset.v as PanelService, on = e.fields.services.includes(s);
  e.fields.services = on ? e.fields.services.filter(x => x !== s) : [...e.fields.services, s];
  if (!on) { e.tab = s; if (!e.touched.has(s)) { loadWeek(s); } } else if (e.tab === s) e.tab = e.fields.services[0] ?? '';
  if (!e.tab) e.tab = e.fields.services[0] ?? '';
  redo();
};
acts.tab = el => { ed!.tab = el.dataset.v as PanelService; redo(); };
acts.radio = el => { det(ed!.tab)[el.dataset.g!] = el.dataset.v!; redo(); };
acts['panel-radio'] = el => { ed!.panel[el.dataset.g!] = el.dataset.v!; redo(); };
acts['spec-radio'] = el => { const d = det(ed!.tab), s = (d.spec = obj(d.spec)) as { [k: string]: JsonValue }; s[el.dataset.g!] = el.dataset.v!; redo(); };
acts['spec-multi'] = el => {
  const d = det(ed!.tab), s = (d.spec = obj(d.spec)) as { [k: string]: JsonValue }, cur = list(s[el.dataset.g!]), v = el.dataset.v!;
  s[el.dataset.g!] = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]; redo();
};
ins['spec-text'] = el => { const d = det(ed!.tab), s = (d.spec = obj(d.spec)) as { [k: string]: JsonValue }; s[(el as HTMLElement).dataset.g!] = (el as HTMLTextAreaElement).value; };
ins['det-text'] = el => { det(ed!.tab)[el.dataset.g!] = (el as HTMLInputElement).value; };
ins['panel-text'] = el => { ed!.panel[el.dataset.g!] = (el as HTMLInputElement).value; };
ins.internal = el => { internal()[el.dataset.g!] = (el as HTMLInputElement).value; };
ins.note = el => {
  const v = (el as HTMLTextAreaElement).value; ed!.fields.note = v;
  const c = document.getElementById('note-count'); if (c) c.textContent = `${v.length}/${NOTE_MAX}`; live();
};
acts['note-public'] = () => { ed!.fields.notePublic = !ed!.fields.notePublic; redo(); };
acts['addr-add'] = () => { const a = Array.isArray(ed!.panel.addresses) ? [...ed!.panel.addresses] : []; a.push({ street: '', maps: '', how: '' }); ed!.panel.addresses = a; redo(); };
acts['addr-del'] = el => { ed!.panel.addresses = (Array.isArray(ed!.panel.addresses) ? ed!.panel.addresses : []).filter((_, i) => i !== Number(el.dataset.i)); redo(); };
ins.addr = el => { const a = (ed!.panel.addresses = Array.isArray(ed!.panel.addresses) ? ed!.panel.addresses : []); const row = (a[Number(el.dataset.i)] = obj(a[Number(el.dataset.i)])) as { [k: string]: JsonValue }; row[el.dataset.g!] = (el as HTMLInputElement).value; };
// weekly schedule
const week = () => (ed!.weeks[ed!.tab as PanelService] ??= emptyWeek());
acts['day-toggle'] = el => { const d = Number(el.dataset.d), w = week(); w[d] = w[d].length ? [] : [['09:00', '14:00']]; touch(ed!.tab as PanelService); redo(); };
acts['win-add'] = el => { const w = week()[Number(el.dataset.d)], last = w[w.length - 1]; w.push([last ? last[1] : '16:00', last && last[1] < '22:00' ? '22:00' : '23:00'].map(x => x) as Win); touch(ed!.tab as PanelService); redo(); };
acts['win-del'] = el => { week()[Number(el.dataset.d)].splice(Number(el.dataset.i), 1); touch(ed!.tab as PanelService); redo(); };
ins.win = el => { const w = week()[Number(el.dataset.d)][Number(el.dataset.i)]; if (w) w[Number(el.dataset.g)] = (el as HTMLInputElement).value; touch(ed!.tab as PanelService); live(); };
acts['week-reset'] = () => { const s = ed!.tab as PanelService; ed!.weeks[s] = emptyWeek(); touch(s); redo(); };
// meals (Alimentación)
const syncMeals = () => { ed!.weeks.alimentacion = mealsToWeek(ed!.meals); touch('alimentacion'); };
acts['meal-toggle'] = el => { const m = ed!.meals[el.dataset.g as MealKey]; m.on = !m.on; syncMeals(); redo(); };
acts['meal-day'] = el => { const m = ed!.meals[el.dataset.g as MealKey]; m.days[Number(el.dataset.d)] = !m.days[Number(el.dataset.d)]; syncMeals(); redo(); };
ins['meal-time'] = el => { const m = ed!.meals[el.dataset.g as MealKey]; m[el.dataset.f as 'from' | 'to'] = (el as HTMLInputElement).value; syncMeals(); live(); };
// save
function validate(): boolean {
  if (!ed!.fields.services.length) { toast(t('toast.needService')); return false; }
  return true;
}
const done = (ok: boolean, key: string) => { toast(ok ? t(key) : t('toast.storageFailed')); redo(); };
acts['save-draft'] = () => { const c = collect(); if (!c) return; done(saveDraft(ed!.place, c.fields, c.panel, state.role === 'entidad' ? 'entidad' : 'equipo'), 'toast.draftSaved'); };
acts.publish = () => { if (!validate()) return; const c = collect()!; done(publish(ed!.place, c.fields, c.panel), 'toast.published'); };
acts.send = () => { if (!validate()) return; const c = collect()!; done(sendToReview(ed!.place, c.fields, c.panel), 'toast.sent'); };
