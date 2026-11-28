import { isRtl, type Language } from './config';
import { translate } from './i18n';
// French, Arabic and Romanian are supplied machine translations pending native review.
import sheetCopy from './i18n/sheet.json';
import {
  addDays, buildSheet, decodeSheetHash, encodeSheetHash, formatSheetDate, isoToday,
  NEEDS, SHEET_LANGUAGES, type Area, type Need, type SheetLang, type SheetRow, type SheetSelection
} from './sheet';
import { buildRoute, buildWhatsAppText, whatsAppUrl } from './route';
import { designerTile, chatGlyph } from './arrels-tile';
import { uiIcon } from './place-card';
import type { Place } from './types';
import './sheet.css';

const languageNames: Record<SheetLang, string> = {
  es: 'Español', ca: 'Català', en: 'English', fr: 'Français', ar: 'العربية', ro: 'Română', ur: 'اردو'
};
const gapKeys = {
  no_hours: 'gapNoHours', manual_hours: 'gapManualHours', no_location: 'gapNoLocation',
  approx_location: 'gapApproxLocation', needs_appointment: 'gapAppointment'
};
interface Gap {
  id: string;
  name: string;
  address: string;
  problems: (keyof typeof gapKeys)[];
  source_url: string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function icon(symbol: string) {
  const span = el('span', symbol, 'sheet-icon');
  span.setAttribute('aria-hidden', 'true');
  return span;
}

function needIcon(need: Need) {
  const span = el('span', '', 'sheet-icon');
  span.innerHTML = designerTile(need);
  span.setAttribute('aria-hidden', 'true');
  span.dataset.need = need;
  return span;
}

function mapLink(label: string, id: string) {
  const link = el('a', '', 'sheet-map-link');
  link.id = id;
  link.href = '#';
  const arrow = el('span', '', 'sheet-icon flip');
  arrow.innerHTML = uiIcon('back', 20, 'currentColor', 'ui-i');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow, label);
  return link;
}

function phoneLine(phone: string, label: string) {
  const line = el('span', '', 'sheet-phone');
  const link = el('a');
  link.href = 'tel:' + phone.split(';')[0].replace(/[^+\d]/g, '');
  const number = el('bdi', phone);
  number.dir = 'ltr';
  link.append(label, ' ', number);
  line.append(link);
  return line;
}

function sourceText(text: string) {
  const bdi = el('bdi', text);
  bdi.dir = 'ltr';
  return bdi;
}

function appendAccess(parent: HTMLElement, access: Pick<SheetRow, 'audiences' | 'referralLimit'>, lang: SheetLang) {
  const copy = sheetCopy[lang];
  if (access.audiences.includes('drug_use')) parent.append(el('span', copy.drugUse, 'sheet-access'));
  if (access.audiences.includes('women')) { const w = el('span', '', 'sheet-access'); w.innerHTML = designerTile('women'); w.append(' ' + copy.need_women); parent.append(w); }
  if (access.referralLimit === '3_days_year') parent.append(el('span', copy.limit3, 'sheet-access'));
}

// Keep the reading order the same on paper. A need that continues at the top
// of the next column carries its heading with it; each place stays together.
function balancePrintColumns(columns: HTMLElement) {
  if (columns.children.length <= 2) return;
  const places: {row: Element, section: Element, first: boolean, before: number}[] = [];
  let lines = 0;
  for (const section of columns.children) {
    const rows = section.querySelectorAll('.sheet-place, .closed-day');
    rows.forEach((row, index) => {
      places.push({row, section, first:index === 0, before:lines});
      if (index === 0) lines += section.querySelector('.city-data') ? 2 : 1;
      lines += row.childElementCount || 2;
    });
  }
  if (places.length < 2) return;
  const split = places.slice(1).reduce((best, entry) =>
    Math.abs(lines - 2 * entry.before) < Math.abs(lines - 2 * best.before) ? entry : best
  );
  columns.classList.add('balanced-print');
  if (split.first) {
    split.section.classList.add('print-column-start');
  } else {
    const repeated = el('div', '', 'print-need-continuation print-column-start');
    repeated.setAttribute('aria-hidden', 'true');
    for (const label of split.section.querySelectorAll('h3, .city-data'))
      repeated.append(label.cloneNode(true));
    split.row.before(repeated);
  }
}

function renderPaper(points: Place[], area: Area, selection: SheetSelection) {
  const data = buildSheet(points, area, selection);
  const lang = selection.lang;
  const copy = sheetCopy[lang];
  const paper = el('article', '', 'personal-sheet');
  paper.id = 'sheet-preview';
  paper.lang = lang;
  paper.dir = isRtl(lang) ? 'rtl' : 'ltr';
  const head = el('div', '', 'paper-head');
  const title = el('h1', copy.title);
  // Isolate the original neighbourhood name inside the translated sentence.
  const subtitle = el('p');
  const [prefix, suffix] = copy.subtitle.split('{area}');
  subtitle.append(prefix, sourceText(area.name), suffix);
  head.append(title, subtitle);
  paper.append(head);

  const today = isoToday();
  const tomorrow = addDays(today, 1);
  for (const { date, groups } of data.days) {
    const day = el('section', '', 'sheet-day');
    const heading = el('h2', '', 'day-heading');
    const dateLabel = el('time', formatSheetDate(date, lang, {weekday:'long', day:'numeric', month:'long'}));
    dateLabel.dateTime = date;
    heading.append(dateLabel);
    if (date === today || date === tomorrow)
      heading.append(el('span', date === today ? copy.today : copy.tomorrow, 'relative-day'));
    day.append(heading);
    const columns = el('div', '', 'day-needs');
    for (const { need, rows } of groups) {
      const group = el('section', '', 'day-need');
      const label = el('h3');
      label.append(needIcon(need), copy[`need_${need}`]);
      group.append(label);
      if (need === 'charge') group.append(el('small', copy.cityData, 'city-data'));
      if (!rows.length) group.append(el('p', copy.closedDay, 'closed-day'));
      for (const entry of rows) {
        const {place, windows, walkMinutes, needsAppointment} = entry;
        const p = place.properties;
        const row = el('div', '', 'sheet-place');
        const name = el('strong');
        name.append(sourceText(p.name));
        const time = el('span', windows.join(' · '), 'daily-windows');
        time.dir = 'ltr';
        row.append(name, time);
        const location = el('span', '', 'sheet-location');
        if (p.address) {
          const address = sourceText(p.address);
          address.className = 'sheet-address';
          location.append(address);
        }
        if (walkMinutes !== null) {
          const walk = el('span', '', 'sheet-walk');
          const [prefix, suffix] = copy.walk.split('{min}');
          walk.append(sourceText(prefix + walkMinutes), suffix);
          location.append(' ', walk);
        }
        if (location.childElementCount) row.append(location);
        appendAccess(row, entry, lang);
        if (needsAppointment) row.append(el('span', copy.appointment, 'sheet-appointment'));
        if (p.phone) row.append(phoneLine(p.phone, copy.phone));
        // Whitespace separates bidi isolates when the print layout is inline.
        for (const child of Array.from(row.children).slice(1)) child.before(' ');
        group.append(row);
      }
      columns.append(group);
    }
    balancePrintColumns(columns);
    day.append(columns);
    paper.append(day);
  }

  if (data.unknownRows.length) {
    const section = el('section', '', 'sheet-note sheet-unknown');
    section.append(el('h2', copy.unknownTitle));
    const order: Need[] = ['food', 'hygiene', 'rest', 'storage', 'health', 'papers', 'dog', 'women', 'charge'];
    const byNeed = new Map<Need, typeof data.unknownRows>();
    for (const entry of data.unknownRows) {
      // Same labels as before; a place with several services is listed under each one.
      let needs = entry.needs.filter(need => need !== 'women' || !entry.audiences.includes('women'));
      if (!needs.length) needs = entry.needs;
      for (const need of needs) byNeed.set(need, [...(byNeed.get(need) ?? []), entry]);
    }
    const groups = el('div', '', 'unknown-groups');
    for (const need of [...order.filter(n => byNeed.has(n)), ...[...byNeed.keys()].filter(n => !order.includes(n))]) {
      const entries = byNeed.get(need)!;
      const group = el('section', '', 'unknown-group');
      const head = el('h3', '', 'unknown-head');
      head.append(needIcon(need), el('span', copy[`need_${need}`]), el('small', String(entries.length), 'unknown-count'));
      const list = el('ul');
      for (const entry of entries) {
        const p = entry.place.properties;
        const item = el('li', '', 'unknown-item');
        const name = el('strong');
        name.append(sourceText(p.name));
        item.append(name);
        if (p.address) {
          const address = sourceText(p.address);
          address.className = 'unknown-address';
          item.append(address);
        }
        if (p.phone) item.append(phoneLine(p.phone, copy.phone));
        appendAccess(item, entry, lang);
        list.append(item);
      }
      group.append(head, list);
      groups.append(group);
    }
    section.append(groups);
    paper.append(section);
  }
  if (data.papers) {
    const section = el('section', '', 'sheet-note sheet-papers');
    const p = data.papers.properties;
    const contact = el('p');
    const name = el('strong');
    name.append(sourceText(p.name));
    contact.append(name, ' · ', sourceText(p.address));
    if (p.phone) contact.append(' ', phoneLine(p.phone, copy.phone));
    const hours = el('p');
    hours.append(sourceText(p.hours_text));
    section.append(el('h2', copy.papersStep), contact, hours);
    paper.append(section);
  }
  const phrases = el('section', '', 'sheet-note door-phrases');
  phrases.append(el('h2', copy.door));
  for (const [language, text] of [['es', 'Hola. ¿Me pueden ayudar, por favor?'], ['ca', 'Hola. Em podeu ajudar, si us plau?']]) {
    const phrase = el('p', text);
    phrase.lang = language;
    phrase.dir = 'ltr';
    phrases.append(phrase);
  }
  const footer = el('footer', '', 'paper-footer');
  if (data.guideDate) footer.append(el('p', copy.footer.replace('{date}', formatSheetDate(data.guideDate, lang, {dateStyle:'long'}))));
  footer.append(el('p', copy.offline, 'sheet-offline'));
  paper.append(phrases, footer);
  return paper;
}

function renderRoute(points: Place[], area: Area, selection: SheetSelection) {
  const lang = selection.lang;
  const copy = sheetCopy[lang];
  const day = buildSheet(points, area, selection).days[0];
  const steps = buildRoute(day);
  const route = el('article', '', 'route-sheet');
  route.id = 'route-preview';
  route.lang = lang;
  route.dir = isRtl(lang) ? 'rtl' : 'ltr';
  const heading = el('h1', copy.routeTitle);
  const date = el('time', formatSheetDate(day.date, lang, {weekday:'long', day:'numeric', month:'long'}), 'route-date');
  date.dateTime = day.date;
  route.append(heading, date);
  if (!steps.length) {
    route.append(el('p', copy.routeEmpty, 'closed-day'));
    return route;
  }
  const chain = el('div', '', 'route-chain');
  chain.setAttribute('aria-hidden', 'true');
  steps.forEach((step, index) => {
    if (index) chain.append(el('span', '→', 'route-arrow'));
    chain.append(needIcon(step.need));
  });
  const list = el('ol', '', 'route-steps');
  for (const step of steps) {
    const p = step.place.properties;
    const item = el('li', '', 'route-step');
    item.dataset.need = step.need;
    const mark = needIcon(step.need);
    mark.classList.add('route-icon');
    const time = el('time', step.arrive, 'route-time');
    time.dir = 'ltr';
    const body = el('div', '', 'route-body');
    const name = el('strong');
    name.append(sourceText(p.name));
    body.append(name);
    const small = el('span', '', 'route-small');
    const window = el('bdi', step.window);
    window.dir = 'ltr';
    small.append(window);
    if (step.walkMinutes !== null) {
      const [prefix, suffix] = copy.walk.split('{min}');
      small.append(' · ', sourceText(prefix + step.walkMinutes), suffix);
    }
    body.append(small);
    if (step.address) {
      const address = sourceText(step.address);
      const line = el('span', '', 'route-small');
      line.append(address);
      body.append(line);
    }
    item.append(mark, time, body);
    list.append(item);
  }
  route.append(chain, list);
  return route;
}

function field(label: string, className: string) {
  const section = el('fieldset', '', 'sheet-field');
  const choices = el('div', '', className);
  section.append(el('legend', label), choices);
  return {section, choices};
}

function choice(label: string, id: string, active: boolean, click: () => void) {
  const button = el('button', label, 'sheet-choice');
  button.type = 'button';
  button.id = id;
  button.setAttribute('aria-pressed', String(active));
  button.onclick = click;
  return button;
}

function gapDetails(gaps: Gap[], lang: Language) {
  const details = el('details', '', 'sheet-gaps');
  details.append(el('summary', translate(lang, 'gapsTitle', {n:gaps.length})));
  details.append(el('p', translate(lang, 'gapsHint')));
  const list = el('ul');
  for (const gap of gaps) {
    const item = el('li');
    const anchor = el('a', gap.name);
    const url = new URL(gap.source_url, window.location.href);
    if (url.protocol === 'https:' || url.protocol === 'http:') anchor.href = url.href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    item.append(anchor, el('span', gap.problems.map(k => translate(lang, gapKeys[k])).join(' · ')));
    list.append(item);
  }
  details.append(list);
  return details;
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(response.statusText);
  return response.json();
}

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const input = el('textarea');
    const focused = document.activeElement;
    input.value = url;
    input.style.cssText = 'position:fixed;inset:0;opacity:0;pointer-events:none';
    document.body.append(input);
    input.focus();
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    if (focused instanceof HTMLElement) focused.focus({preventScroll:true});
    if (!copied) throw new Error('Clipboard unavailable');
  }
}

export function createSheetView() {
  const screen = el('div', '', 'sheet-screen');
  screen.id = 'sheet-screen';
  screen.hidden = true;
  screen.setAttribute('role', 'main');
  document.body.append(screen);
  let points: Place[] = [];
  let staff: Language = 'es';
  let hash = '';
  let areas: Area[] | undefined;
  let gaps: Gap[] | undefined;
  let areaRequest: Promise<void> | undefined;
  let gapRequest: Promise<void> | undefined;
  let guideError = false;
  let gapError = false;
  let areaError = false;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let from = 0;
  let mode: 'sheet' | 'route' = 'sheet';
  const draft: SheetSelection = {lang:'es', areaCode:'1', needs:['food','rest'], start:isoToday(), showDrugUse:false};
  const t = (key: string) => translate(staff, key);

  function showMessage(key: string) {
    const message = el('p', t(key), 'sheet-message');
    message.setAttribute('role', 'status');
    screen.replaceChildren(message, mapLink(t('map'), 'sheet-map'));
  }

  function controls(refresh: () => void) {
    const settings = el('div', '', 'sheet-controls');
    const langField = field(t('personLanguage'), 'sheet-languages');
    for (const lang of SHEET_LANGUAGES) {
      const button = choice(languageNames[lang], 'sheet-language-' + lang, draft.lang === lang, () => {
        draft.lang = lang;
        refresh();
      });
      button.lang = lang;
      button.dir = isRtl(lang) ? 'rtl' : 'ltr';
      langField.choices.append(button);
    }

    const areaField = el('div', '', 'sheet-field');
    const areaLabel = el('label', t('neighbourhood'));
    areaLabel.htmlFor = 'sheet-area';
    const select = el('select');
    select.id = 'sheet-area';
    const districts = new Map<string, HTMLOptGroupElement>();
    for (const area of areas!) {
      if (!districts.has(area.district)) {
        const group = el('optgroup');
        group.label = area.district;
        districts.set(area.district, group);
        select.append(group);
      }
      const option = el('option', area.name);
      option.value = area.code;
      districts.get(area.district)!.append(option);
    }
    select.value = draft.areaCode;
    select.onchange = () => { draft.areaCode = select.value; refresh(); };
    areaField.append(areaLabel, select);

    const needsField = field(t('needs'), 'sheet-needs');
    const copy = sheetCopy[staff] ?? sheetCopy.en;
    for (const need of NEEDS) {
      const button = choice('', 'sheet-need-' + need, draft.needs.includes(need), () => {
        const selected = new Set(draft.needs);
        if (selected.has(need)) selected.delete(need);
        else selected.add(need);
        draft.needs = NEEDS.filter(key => selected.has(key));
        refresh();
      });
      button.append(needIcon(need), el('span', copy[`need_${need}`]));
      if (need === 'charge') button.append(el('small', copy.cityData));
      needsField.choices.append(button);
    }
    const accessLabel = el('label', '', 'sheet-access-toggle');
    const drugUse = el('input');
    drugUse.type = 'checkbox';
    drugUse.id = 'sheet-drug-use';
    drugUse.checked = Boolean(draft.showDrugUse);
    drugUse.onchange = () => {
      draft.showDrugUse = drugUse.checked;
      refresh();
    };
    accessLabel.append(drugUse, el('span', t('drugUseToggle')));
    needsField.section.append(accessLabel);
    const dateField = field(t('from'), 'sheet-start');
    for (const [offset, key] of ['today','tomorrow'].entries()) {
      dateField.choices.append(choice(t(key), 'sheet-from-' + key, offset === from, () => {
        from = offset;
        refresh();
      }));
    }
    settings.append(langField.section, areaField, needsField.section, dateField.section);
    return settings;
  }

  function sheetUrl(selection: SheetSelection) {
    const url = new URL(window.location.href);
    url.searchParams.delete('data');
    url.hash = encodeSheetHash(selection);
    return url;
  }

  function whatsAppLink(selection: SheetSelection, area: Area) {
    const copy = sheetCopy[selection.lang];
    const steps = buildRoute(buildSheet(points, area, selection).days[0]);
    const dateLabel = formatSheetDate(selection.start, selection.lang, {weekday:'long', day:'numeric', month:'long'});
    return whatsAppUrl(buildWhatsAppText(steps, copy, dateLabel, sheetUrl(selection).href));
  }

  async function share(selection: SheetSelection, toast: HTMLElement) {
    const url = sheetUrl(selection);
    try {
      if (navigator.share) {
        await navigator.share({url:url.href, title:sheetCopy[selection.lang].title});
        return;
      }
      await copyLink(url.href);
      toast.textContent = t('linkCopied');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      toast.textContent = t('error');
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 3500);
  }

  function render() {
    if (screen.hidden) return;
    if (areaError || guideError) { showMessage('error'); return; }
    if (!areas || !points.length) { showMessage('loading'); return; }
    const readonly = hash.startsWith('#s=');
    draft.start = addDays(isoToday(), from);
    const selection = readonly ? decodeSheetHash(hash, areas) : draft;
    const area = areas.find(a => a.code === selection?.areaCode);
    if (!selection || !area) { showMessage('unavailable'); return; }

    document.title = readonly ? sheetCopy[selection.lang].title : t('sheetTitle');
    if (readonly) {
      const mapLanguage = selection.lang === 'ro' ? 'en' : selection.lang;
      const map = mapLink(translate(mapLanguage, 'map'), 'sheet-map');
      map.lang = mapLanguage;
      map.dir = isRtl(mapLanguage) ? 'rtl' : 'ltr';
      screen.replaceChildren(renderPaper(points, area, selection), map);
      return;
    }

    const layout = el('div', '', 'builder-layout');
    const intro = el('div', '', 'sheet-intro');
    const headline = el('h1', t('sheetTitle'));
    intro.append(mapLink(t('map'), 'sheet-back'), headline, el('p', t('sheetIntro')));
    const holder = el('div', '', 'sheet-paper-holder');
    const refresh = () => {
      draft.start = addDays(isoToday(), from);
      for (const lang of SHEET_LANGUAGES)
        document.getElementById('sheet-language-' + lang)?.setAttribute('aria-pressed', String(lang === draft.lang));
      for (const need of NEEDS)
        document.getElementById('sheet-need-' + need)?.setAttribute('aria-pressed', String(draft.needs.includes(need)));
      for (const [offset, key] of ['today','tomorrow'].entries())
        document.getElementById('sheet-from-' + key)?.setAttribute('aria-pressed', String(from === offset));
      const area = areas!.find(a => a.code === draft.areaCode)!;
      for (const key of ['sheet', 'route'])
        document.getElementById('sheet-mode-' + key)?.setAttribute('aria-pressed', String(mode === key));
      holder.replaceChildren(mode === 'route' ? renderRoute(points, area, draft) : renderPaper(points, area, draft));
      print.hidden = mode === 'route';
      whatsapp.href = whatsAppLink(draft, area);
    };
    const settings = controls(refresh);
    const staffCopy = sheetCopy[staff];
    const modes = el('div', '', 'sheet-modes');
    for (const [key, label] of [['sheet', staffCopy.viewSheet], ['route', staffCopy.viewRoute]] as const)
      modes.append(choice(label, 'sheet-mode-' + key, mode === key, () => { mode = key; refresh(); }));
    const actions = el('div', '', 'sheet-actions');
    const print = el('button', t('printSheet'));
    print.id = 'sheet-print';
    print.onclick = () => window.print();
    const send = el('button', t('shareSheet'));
    send.id = 'sheet-share';
    const toast = el('span', '', 'sheet-toast');
    toast.setAttribute('role', 'status');
    const whatsapp = el('a', '', 'sheet-whatsapp');
    whatsapp.id = 'sheet-whatsapp';
    const chat = el('span', '', 'sheet-icon');
    chat.innerHTML = chatGlyph;
    chat.setAttribute('aria-hidden', 'true');
    whatsapp.append(chat, staffCopy.whatsapp);
    whatsapp.target = '_blank';
    whatsapp.rel = 'noopener noreferrer';
    send.onclick = () => { void share(draft, toast); };
    actions.append(print, send, whatsapp, toast);
    const result = el('div', '', 'sheet-result');
    result.append(modes, actions, holder, mapLink(t('map'), 'sheet-map'));
    layout.append(intro, settings, result);
    if (gaps) layout.append(gapDetails(gaps, staff));
    else if (gapError) layout.append(el('p', t('error')));
    screen.replaceChildren(layout);
    refresh();
  }

  return {
    showGuideError() { guideError = true; render(); },
    update(nextHash: string, nextPoints: Place[], nextStaff: Language) {
      const active = nextHash === '#sheet' || nextHash.startsWith('#s=');
      const routeChanged = hash !== nextHash;
      const changed = routeChanged || points !== nextPoints || staff !== nextStaff;
      if (nextPoints.length || hash !== nextHash) guideError = false;
      hash = nextHash;
      points = nextPoints;
      staff = nextStaff;
      screen.hidden = !active;
      document.body.classList.toggle('sheet-active', active);
      document.body.classList.toggle('sheet-readonly', nextHash.startsWith('#s='));
      if (!active) { document.title = t('search'); return false; }

      if (!areas && !areaRequest) {
        areaError = false;
        areaRequest = readJson<Area[]>('/data/areas.json').then(value => { areas = value; })
          .catch(() => { areaError = true; }).finally(() => { areaRequest = undefined; render(); });
      }
      if (hash === '#sheet' && !gaps && !gapRequest) {
        gapError = false;
        gapRequest = readJson<Gap[]>('/data/gaps.json').then(value => { gaps = value; })
          .catch(() => { gapError = true; }).finally(() => { gapRequest = undefined; render(); });
      }
      if (changed) render();
      if (routeChanged) window.scrollTo(0, 0);
      return true;
    }
  };
}
