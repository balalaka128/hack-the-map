// Home groups: a few big colour tiles (one per family); a group opens into its services with a back button.
// Single-service groups pick that service right away. Group colour = colour of its icons.
import './home-groups.css';
import { familyFor, type Category, type FamilyKey, type Language } from './config';
import { glyphTile } from './icons';

export interface GroupsOptions {
  t: (key: string) => string;
  getLanguage: () => Language;
  list: Category[];
  onPick: (categoryKey: string) => void;
  /** Called after the open group changed, so the host can re-render. */
  rerender: () => void;
}

export interface Group { family: FamilyKey; items: Category[] }
/** Groups in the order of the list (designer order), each with its services. */
export function groupsOf(list: Category[]): Group[] {
  const out: Group[] = [];
  for (const c of list) {
    let g = out.find(x => x.family === c.family);
    if (!g) { g = { family: c.family, items: [] }; out.push(g); }
    g.items.push(c);
  }
  return out;
}

let openFamily: FamilyKey | null = null;
export const resetGroups = () => { openFamily = null; };

const backSvg = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" class="grp-flip"><path d="M15 5l-7 7 7 7"/></svg>';
const icoBox = (key: string, size: number) => {
  const s = document.createElement('span'); s.className = 'grp-ico'; s.innerHTML = glyphTile(key, { size, shape: 'squircle' }); return s;
};

export function groupsView(o: GroupsOptions): HTMLElement {
  const lang = o.getLanguage();
  const groups = groupsOf(o.list);
  const wrap = document.createElement('div'); wrap.className = 'grp';
  const open = groups.find(g => g.family === openFamily && g.items.length > 1);
  if (!open) openFamily = null;

  if (open) {
    const f = familyFor(open.family);
    wrap.style.setProperty('--g', f.color);
    const bar = document.createElement('div'); bar.className = 'grp-bar';
    const back = document.createElement('button'); back.type = 'button'; back.className = 'grp-back';
    back.setAttribute('aria-label', o.t('grpBack')); back.innerHTML = backSvg;
    back.onclick = () => { openFamily = null; o.rerender(); };
    const h = document.createElement('h2'); h.className = 'grp-title'; h.textContent = f.labels[lang];
    bar.append(back, h); wrap.append(bar);
    const grid = document.createElement('nav'); grid.className = 'grp-sub'; grid.setAttribute('aria-label', f.labels[lang]);
    for (const c of open.items) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'home-tile grp-subtile'; b.dataset.key = c.key;
      const l = document.createElement('span'); l.className = 'home-tile-label'; l.textContent = c.labels[lang];
      b.append(icoBox(c.key, 56), l); b.onclick = () => o.onPick(c.key); grid.append(b);
    }
    wrap.append(grid);
    queueMicrotask(() => back.focus({ preventScroll: true }));
    return wrap;
  }

  const nav = document.createElement('nav'); nav.className = 'grp-main'; nav.setAttribute('aria-label', o.t('homeNeed'));
  for (const g of groups) {
    const f = familyFor(g.family);
    const single = g.items.length === 1;
    const b = document.createElement('button'); b.type = 'button';
    b.className = `home-tile grp-tile grp-${g.family}${single ? ' grp-single' : ''}`; b.dataset.group = g.family;
    b.style.setProperty('--g', f.color); b.style.setProperty('--gi', f.iconColor);
    const icons = document.createElement('span'); icons.className = 'grp-icons';
    for (const c of g.items.slice(0, single ? 1 : 4)) icons.append(icoBox(c.key, single ? 52 : 44));
    const l = document.createElement('span'); l.className = 'home-tile-label grp-label';
    l.textContent = single ? g.items[0].labels[lang] : f.labels[lang];
    b.append(icons, l);
    if (!single) { const n = document.createElement('span'); n.className = 'grp-count'; n.textContent = String(g.items.length); n.setAttribute('aria-hidden', 'true'); b.append(n); }
    b.onclick = () => { if (single) o.onPick(g.items[0].key); else { openFamily = g.family; o.rerender(); } };
    nav.append(b);
  }
  wrap.append(nav);
  return wrap;
}
