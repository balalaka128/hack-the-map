// Home groups: a few big colour tiles (one per family); a group opens into its services with a back button.
// Single-service groups pick that service right away. Group colour = colour of its icons.
import './home-groups.css';
import { familyFor, type Category, type FamilyKey, type Language } from './config';
import { glyphTile, glyphSvg } from './icons';

export interface GroupsOptions {
  t: (key: string) => string;
  getLanguage: () => Language;
  list: Category[];
  onPick: (categoryKey: string, flag?: string) => void;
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


// Card colours: soft but saturated, dark text on them stays above 4.5:1 (checked in home-groups.test.ts).
export const TINT: Record<string, string> = { emergency: '#EE6F52', basic: '#F2B53A', health: '#4FB39A', support: '#6C9BE6', rights: '#A98BE0' };
const HEAD_GLYPH: Record<string, string> = { basic: 'shelter', health: 'health', support: 'wifi', rights: 'info' };
const WARN = 'M12 3.5 2.5 20h19ZM12 10v4.5M12 17.5v.01';
const svg = (d: string, size: number) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
interface Chip { id: string; cat: string; g?: string; p?: string; flag?: string }
/** Sub-categories as chips: each opens the category the group opened before (same list, same filters). */
export const CHIPS: Record<string, Chip[]> = {
  emergency: [
    { id: 'aggression', cat: 'info', p: 'M4 20v-1a5 5 0 0 1 10 0v1M6.5 7.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 6v5M18 14.5v.01' },
    { id: 'gbv', cat: 'women', g: 'women' }
  ],
  basic: [
    { id: 'food', cat: 'food', g: 'food' }, { id: 'sleep', cat: 'sleep', g: 'sleep' }, { id: 'day', cat: 'rest', g: 'rest' },
    { id: 'hygiene', cat: 'hygiene', g: 'hygiene' }, { id: 'store', cat: 'storage', g: 'storage' }
  ],
  health: [{ id: 'medical', cat: 'health', g: 'health' }, { id: 'addict', cat: 'health', g: 'addictions', flag: 'addictions' }],
  rights: [
    { id: 'rights', cat: 'info', g: 'papers' }, { id: 'social', cat: 'info', g: 'social' },
    { id: 'work', cat: 'info', p: 'M3 8h18v11H3ZM8 8V5h8v3M3 13h18' }, { id: 'prison', cat: 'info', p: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9' }
  ]
};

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
    const card = document.createElement('section'); card.className = `grp-card grp-${g.family}`; card.style.setProperty('--g', TINT[g.family] ?? f.color);
    const head = document.createElement('button'); head.type = 'button'; head.className = 'grp-head';
    const ico = document.createElement('span'); ico.className = 'grp-fico'; ico.innerHTML = g.family === 'emergency' ? svg(WARN, 34) : glyphSvg(HEAD_GLYPH[g.family] ?? g.items[0].key, { size: 34 });
    const tx = document.createElement('span'); tx.className = 'grp-tx';
    const ti = document.createElement('b'); ti.textContent = single ? g.items[0].labels[lang] : f.labels[lang];
    const li = document.createElement('small'); li.textContent = o.t('hg_' + g.family);
    tx.append(ti, li);
    const all = document.createElement('span'); all.className = 'grp-all'; all.append(o.t('seeAll')); all.insertAdjacentHTML('beforeend', backSvg.replace('width="26" height="26"', 'width="18" height="18"').replace('d="M15 5l-7 7 7 7"', 'd="M9 5l7 7-7 7"'));
    head.append(ico, tx, all);
    head.onclick = () => { if (single) o.onPick(g.items[0].key); else { openFamily = g.family; o.rerender(); } };
    card.append(head);
    const chips = CHIPS[g.family];
    if (chips) {
      const row = document.createElement('div'); row.className = 'grp-chips';
      for (const c of chips) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'grp-chip';
        b.innerHTML = c.g ? glyphSvg(c.g, { size: 20 }) : svg(c.p!, 20);
        b.append(o.t('hc_' + c.id)); b.onclick = () => o.onPick(c.cat, c.flag);
        row.append(b);
      }
      card.append(row);
    }
    nav.append(card);
  }
  wrap.append(nav);
  return wrap;
}

/** Card under the groups: other resources (family, housing, benefits, paperwork, disability). */
export function missCard(t: (key: string) => string): HTMLAnchorElement {
  const a = document.createElement('a'); a.className = 'grp-miss'; a.href = '#resources';
  a.innerHTML = svg('M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l4.5 4.5', 26);
  const tx = document.createElement('span'); tx.className = 'grp-tx';
  const b = document.createElement('b'); b.textContent = t('hgMissTitle');
  const s = document.createElement('small'); s.textContent = t('hgMissText');
  tx.append(b, s); a.append(tx);
  a.insertAdjacentHTML('beforeend', backSvg.replace('width="26" height="26"', 'width="20" height="20"').replace('d="M15 5l-7 7 7 7"', 'd="M9 5l7 7-7 7"'));
  return a;
}
