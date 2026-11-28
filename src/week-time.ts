import { currentWeekDate, madridWall, type HoursState } from './hours';
import type { Language } from './config';
import type { Place } from './types';
import { createWeekSlider } from './week-slider';
import './week-slider.css';

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function slotFor(day: number, time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return ((day + 6) % 7) * 48 + hours * 2 + Math.floor(minutes / 30);
}

export function wallSlot(slot: number) {
  const halfHours = slot % 48;
  const hour = String(Math.floor(halfHours / 2)).padStart(2, '0');
  return {day: (Math.floor(slot / 48) + 1) % 7, time: hour + (halfHours % 2 ? ':30' : ':00')};
}

export function countGuide(points: Place[], categories: Set<string>, state: (p: Place) => HoursState) {
  let total = 0, open = 0, unknown = 0;
  for (const p of points) {
    const prop = p.properties;
    if (prop.source !== 'arrels-guia') continue;
    if (categories.size && !(prop.categories || [prop.category]).some(c => categories.has(c))) continue;
    const hours = state(p);
    if (hours.known) {
      total++;
      if (hours.open) open++;
    } else unknown++;
  }
  return {open, total, unknown};
}

export function weekTime(onChange: () => void) {
  const bar = document.getElementById('week-bar')!;
  bar.innerHTML = `
    <output id="week-label" for="week-range"><strong id="week-summary"></strong><small id="week-unknown"></small></output>
    <div id="week-range-host" class="week-range-host"></div>
    <div class="week-chips"><button id="week-now" data-i18n="timeNow"></button><button id="week-sunday" data-i18n="timeSunday"></button></div>`;
  const button = document.getElementById('week-button')!;
  const slider = createWeekSlider(slot => choose(slot));
  slider.el.id = 'week-range';
  slider.el.dataset.label = 'timeButton';
  document.getElementById('week-range-host')!.append(slider.el);
  const summary = document.getElementById('week-summary')!;
  const unknown = document.getElementById('week-unknown')!;
  const nowButton = document.getElementById('week-now')!;
  const sunday = document.getElementById('week-sunday')!;
  const pick = document.getElementById('pick') as HTMLInputElement;
  const controls = document.getElementById('time-controls')!;
  const day = document.getElementById('day') as HTMLSelectElement;
  const time = document.getElementById('time') as HTMLInputElement;
  let frame = 0;
  function changed() {
    controls.hidden = !pick.checked;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; onChange(); });
  }
  function choose(slot: number) {
    const value = wallSlot(slot);
    pick.checked = true;
    day.value = String(value.day);
    time.value = value.time;
    changed();
  }
  nowButton.onclick = () => { pick.checked = false; changed(); };
  const sundaySlot = slotFor(0, '15:00');
  sunday.onclick = () => choose(sundaySlot);
  pick.onchange = day.onchange = time.onchange = changed;
  button.onclick = () => {
    bar.hidden = !bar.hidden;
    button.setAttribute('aria-expanded', String(!bar.hidden));
    onChange();
  };
  return {
    get active() { return !bar.hidden; },
    get picked() { return pick.checked; },
    instant: () => pick.checked ? currentWeekDate(Number(day.value), time.value || '15:00') : new Date(),
    update(instant: Date, counts: ReturnType<typeof countGuide>, language: Language, t: Translate) {
      const wall = madridWall(instant);
      const hhmm = [wall.getHours(), wall.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
      if (!pick.checked) {
        day.value = String(wall.getDay());
        time.value = hhmm;
      }
      const weekday = new Intl.DateTimeFormat(language, {weekday:'long', timeZone:'Europe/Madrid'}).format(instant);
      summary.textContent = t('timeLabel', {day:weekday, time:hhmm, ...counts});
      unknown.textContent = t('timeUnknown', counts);
      slider.setLanguage(language);
      const realNow = madridWall(new Date());
      slider.setNow(slotFor(realNow.getDay(), [realNow.getHours(), realNow.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')));
      slider.set(slotFor(wall.getDay(), hhmm), weekday + ' ' + hhmm, hhmm);
      nowButton.setAttribute('aria-pressed', String(!pick.checked));
      sunday.setAttribute('aria-pressed', String(pick.checked && day.value === '0' && time.value === '15:00'));
    }
  };
}
