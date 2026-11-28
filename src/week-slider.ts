// Own lightweight week slider: 336 half-hour slots, Monday 00:00 .. Sunday 23:30.
// Pointer (finger/mouse) and keyboard driven, no libraries.
export const SLOTS = 336;
const MAX = SLOTS - 1;

export function clampSlot(value: number) {
  return Math.min(MAX, Math.max(0, Math.round(value)));
}

export function slotFromFraction(fraction: number) {
  return clampSlot(fraction * MAX);
}

// Keyboard rules: arrows move by 30 min, Shift+arrows by 1 hour, PageUp/PageDown by 1 day,
// Home/End jump to week start/end. Returns null for keys the slider ignores.
export function slotForKey(slot: number, key: string, shift = false) {
  const step = shift ? 2 : 1;
  switch (key) {
    case 'ArrowRight': case 'ArrowUp': return clampSlot(slot + step);
    case 'ArrowLeft': case 'ArrowDown': return clampSlot(slot - step);
    case 'PageUp': return clampSlot(slot + 48);
    case 'PageDown': return clampSlot(slot - 48);
    case 'Home': return 0;
    case 'End': return MAX;
    default: return null;
  }
}

// Weekday short labels Monday..Sunday for any BCP-47 language (ca es en fr ar ro ur ...).
export function dayLabels(language: string) {
  const format = new Intl.DateTimeFormat(language, {weekday: 'short', timeZone: 'UTC'});
  // 2026-11-23 is a Monday.
  return Array.from({length: 7}, (_, i) => format.format(new Date(Date.UTC(2026, 10, 23 + i))));
}

export function createWeekSlider(onInput: (slot: number) => void) {
  const root = document.createElement('div');
  root.className = 'ws';
  root.dir = 'ltr';
  root.tabIndex = 0;
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-orientation', 'horizontal');
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-valuemax', String(MAX));
  root.innerHTML = '<div class="ws-track"><i class="ws-now" hidden></i><b class="ws-thumb"><output class="ws-tip"></output></b></div><div class="ws-days" aria-hidden="true"></div>';
  const thumb = root.querySelector<HTMLElement>('.ws-thumb')!;
  const tip = root.querySelector<HTMLElement>('.ws-tip')!;
  const track = root.querySelector<HTMLElement>('.ws-track')!;
  const nowMark = root.querySelector<HTMLElement>('.ws-now')!;
  const days = root.querySelector<HTMLElement>('.ws-days')!;
  let slot = 0;
  let language = '';

  function place(el: HTMLElement, value: number) {
    el.style.left = (value / MAX * 100) + '%';
  }
  function set(value: number, text = '', time = '') {
    slot = clampSlot(value);
    place(thumb, slot);
    root.setAttribute('aria-valuenow', String(slot));
    if (text) root.setAttribute('aria-valuetext', text);
    tip.textContent = time;
  }
  function setNow(value: number | null) {
    nowMark.hidden = value === null;
    if (value !== null) place(nowMark, clampSlot(value));
  }
  function setLanguage(next: string) {
    if (next === language) return;
    language = next;
    days.replaceChildren(...dayLabels(next).map((label, index) => {
      const span = document.createElement('span');
      span.textContent = label;
      span.dataset.day = String(index);
      return span;
    }));
  }
  function emit(next: number) {
    if (next === slot) return;
    slot = next;
    onInput(next);
  }
  function fromPointer(event: PointerEvent) {
    const box = track.getBoundingClientRect();
    return slotFromFraction(box.width ? (event.clientX - box.left) / box.width : 0);
  }
  let dragging = false;
  root.addEventListener('pointerdown', event => {
    if (event.button) return;
    dragging = true;
    root.classList.add('ws-drag');
    try { root.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
    root.focus({preventScroll: true});
    emit(fromPointer(event));
  });
  root.addEventListener('pointermove', event => { if (dragging) emit(fromPointer(event)); });
  const stop = () => { dragging = false; root.classList.remove('ws-drag'); };
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('keydown', event => {
    const next = slotForKey(slot, event.key, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    emit(next);
  });
  return {el: root, set, setNow, setLanguage, get value() { return slot; }};
}
