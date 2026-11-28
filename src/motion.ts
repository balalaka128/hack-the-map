// Motion layer. Loaded once from main.ts; it observes the DOM instead of editing views.
// Only transform and opacity are animated (WAAPI, Safari 14+). Reduced motion disables everything.
const OUT = 'cubic-bezier(.2,.8,.2,1)';
const SHEET = 'cubic-bezier(.16,.9,.2,1)';
const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const canAnimate = () => !reduce.matches && typeof Element.prototype.animate === 'function';

type Spec = { sel: string; dur: number; ease: string; from: string; kind?: 'dialog'; child?: string };
const overlays: Spec[] = [
  { sel: '#filters', dur: 340, ease: SHEET, from: 'translateY(28px)' },
  { sel: '#detail-backdrop', dur: 260, ease: OUT, from: '', kind: 'dialog', child: '#detail' },
  { sel: '#notice', dur: 260, ease: OUT, from: 'translateY(10px)' },
  { sel: '#offline', dur: 260, ease: OUT, from: 'translateY(10px)' },
  { sel: '#week-bar', dur: 300, ease: SHEET, from: 'translateY(16px)' },
  { sel: '#sheet-screen', dur: 280, ease: OUT, from: 'translateY(8px)' },
  { sel: '#legend', dur: 220, ease: OUT, from: 'translateY(6px)' },
];
const ids = new Set(overlays.map((o) => o.sel.slice(1)));
const lastDisplay = new WeakMap<HTMLElement, string>();
const running = new WeakMap<HTMLElement, Animation[]>();

function compose(el: Element, extra: string) {
  const base = getComputedStyle(el).transform;
  return (base && base !== 'none' ? base + ' ' : '') + extra;
}

function play(el: Element, from: string, to: 'in' | 'out', spec: Spec, done?: () => void) {
  const base = getComputedStyle(el).transform;
  const rest = base && base !== 'none' ? base : 'none';
  const moved = from ? compose(el, from) : rest;
  const frames: Keyframe[] = to === 'in'
    ? [{ opacity: 0, transform: moved }, { opacity: 1, transform: rest }]
    : [{ opacity: 1, transform: rest }, { opacity: 0, transform: moved }];
  const dur = to === 'in' ? spec.dur : Math.round(spec.dur * 0.7);
  const a = el.animate(frames, { duration: dur, easing: to === 'in' ? spec.ease : 'cubic-bezier(.4,0,1,1)', fill: to === 'out' ? 'forwards' : 'none' });
  let finished = false;
  const end = () => { if (finished) return; finished = true; done?.(); };
  a.onfinish = end;
  window.setTimeout(end, dur + 80); // fallback if the animation never reports finish
  return a;
}

function animateIn(el: HTMLElement, spec: Spec) {
  running.get(el)?.forEach((a) => a.cancel());
  el.classList.remove('m-exit');
  el.style.removeProperty('display');
  el.style.removeProperty('pointer-events');
  const list: Animation[] = [];
  if (spec.kind === 'dialog') {
    list.push(play(el, '', 'in', spec));
    const card = el.querySelector<HTMLElement>(spec.child!);
    if (card) {
      const mobile = window.matchMedia('(max-width:700px)').matches;
      list.push(play(card, mobile ? 'translateY(40px)' : 'translateY(18px) scale(.97)', 'in', { ...spec, dur: 380, ease: SHEET }));
    }
  } else list.push(play(el, spec.from, 'in', spec));
  running.set(el, list);
}

function animateOut(el: HTMLElement, spec: Spec) {
  const shown = lastDisplay.get(el);
  if (!shown || shown === 'none') return;
  running.get(el)?.forEach((a) => a.cancel());
  el.style.setProperty('display', shown, 'important');
  el.classList.add('m-exit');
  const cleanup = () => {
    if (!el.classList.contains('m-exit')) return;
    el.classList.remove('m-exit');
    el.style.removeProperty('display');
    running.get(el)?.forEach((a) => a.cancel());
  };
  const list: Animation[] = [];
  if (spec.kind === 'dialog') {
    list.push(play(el, '', 'out', spec, cleanup));
    const card = el.querySelector<HTMLElement>(spec.child!);
    if (card) list.push(play(card, window.matchMedia('(max-width:700px)').matches ? 'translateY(30px)' : 'translateY(12px) scale(.98)', 'out', spec));
  } else list.push(play(el, spec.from, 'out', spec, cleanup));
  running.set(el, list);
}

function onHidden(el: HTMLElement, spec: Spec) {
  if (!canAnimate()) return;
  if (el.hidden) animateOut(el, spec);
  else {
    lastDisplay.set(el, getComputedStyle(el).display);
    animateIn(el, spec);
  }
}

// Press: spring scale via a class (also works on iOS where :active needs a touch listener).
const PRESSABLE = 'button:not(:disabled):not(#expand),.place-row,.routes a,a.pc-btn,[role=button]';
let pressed: Element | null = null;
function release() { pressed?.classList.remove('m-down'); pressed = null; }

function stagger(list: HTMLElement[]) {
  list.slice(0, 8).forEach((row, i) => {
    row.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 32, easing: OUT, fill: 'backwards' });
  });
}

function init() {
  const root = document.documentElement;

  // Overlays: observe the hidden attribute on the known containers (created later by sheet-view too).
  const watch = (el: HTMLElement) => {
    const spec = overlays.find((o) => o.sel === '#' + el.id);
    if (!spec || (el as HTMLElement & { _m?: boolean })._m) return;
    (el as HTMLElement & { _m?: boolean })._m = true;
    if (!el.hidden) lastDisplay.set(el, getComputedStyle(el).display);
    new MutationObserver(() => onHidden(el, spec)).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  };
  const scan = (scope: ParentNode) => ids.forEach((id) => { const e = scope.querySelector<HTMLElement>('#' + id); if (e) watch(e); });
  scan(document);
  new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => { if (n instanceof HTMLElement) { if (ids.has(n.id)) watch(n); scan(n); } });
  }).observe(document.body, { childList: true });

  // Soft screen transition when the family screen toggles.
  const app = document.getElementById('app');
  const panel = document.getElementById('panel');
  if (app && panel) {
    let was = app.classList.contains('fam-screen');
    new MutationObserver(() => {
      const now = app.classList.contains('fam-screen');
      if (now === was) return;
      was = now;
      if (canAnimate()) panel.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: OUT });
    }).observe(app, { attributes: true, attributeFilter: ['class'] });
  }

  // List stagger-in: only first rows of a fresh batch, skipped on rapid re-renders (typing).
  const list = document.getElementById('list');
  if (list) {
    let last = 0;
    new MutationObserver((records) => {
      const rows: HTMLElement[] = [];
      for (const r of records) r.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.classList.contains('place-row')) rows.push(n); });
      const now = performance.now();
      const fresh = now - last > 700;
      if (rows.length) last = now;
      if (rows.length && fresh && canAnimate()) stagger(rows);
    }).observe(list, { childList: true });
  }

  // Press feedback and pin pop.
  document.addEventListener('pointerdown', (e) => {
    if (!canAnimate() || !(e.target instanceof Element)) return;
    const hit = e.target.closest(PRESSABLE);
    // map pins are positioned by Leaflet through transform: never press-scale them
    if (hit && !hit.closest('.leaflet-control, .leaflet-marker-icon')) { release(); pressed = hit; hit.classList.add('m-down'); }
  }, { passive: true });
  for (const type of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, release, { passive: true });
  document.addEventListener('pointerleave', release, { passive: true });
  window.addEventListener('blur', release);

  root.addEventListener('click', (e) => {
    if (!canAnimate() || !(e.target instanceof Element)) return;
    const pin = e.target.closest('.place-pin')?.firstElementChild;
    if (pin) pin.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 420, easing: SPRING });
  });
}

// main.ts renders the shell synchronously after its imports; defer one task.
window.setTimeout(init, 0);
export {};
