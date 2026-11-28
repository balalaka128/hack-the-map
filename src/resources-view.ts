// "Other resources" screens: Family and childhood, Disability. Plain DOM calls; all text comes from i18n or resources-data.json.
import './resources.css';
import data from './resources-data.json';
import type { Language } from './config';
import { familyFor } from './config';
import type { ResourcesEntryOptions } from './resources-entry';

type L10n = Record<string, string>;
interface Card { id: string; org: string; title: L10n; text: L10n; note?: L10n; tags: string[]; web: string | null; domain: string | null; phone: string }
const NS = 'http://www.w3.org/2000/svg';
const TILE = 'M50 2C86 2 98 14 98 50S86 98 50 98 2 86 2 50 14 2 50 2Z';
// Glyphs on the 24px grid, 2px round stroke, drawn in the style of the Arrels set.
const GLYPHS: Record<string, string> = {
  family: 'M5.5 6.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M13.5 8.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M3 20v-1.5a5 5 0 0 1 10 0V20M14.5 14.2A4.2 4.2 0 0 1 21 18v2',
  disab: 'M9 4.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M10.8 8.5V14h5l2 5M10.8 11.5h4.5M8.2 12.5a5 5 0 1 0 6.6 7',
  move: 'M9 4.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M10.8 8.5V14h5l2 5M10.8 11.5h4.5M8.2 12.5a5 5 0 1 0 6.6 7',
  emotion: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20Z',
  understand: 'M9.5 17.5h5M10 20.5h4M8 14c-1.5-1.2-2.5-2.6-2.5-4.7a6.5 6.5 0 0 1 13 0C18.5 11.4 17.5 12.8 16 14c-.7.6-1 1.2-1 2.5H9c0-1.3-.3-1.9-1-2.5Z',
  see: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  hear: 'M7 9a5 5 0 0 1 10 0c0 3-2.5 3.7-3.2 5.7-.6 1.8-1.2 3.8-3.3 3.8a2.5 2.5 0 0 1-2.5-2.5M10 9a2 2 0 1 1 4 0c0 1.5-1.4 1.8-2 3',
  illness: 'M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z',
  chev: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  info: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8v.01',
  web: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  search: 'M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l4.5 4.5',
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  map: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  saved: 'M6 3h12v18l-6-4-6 4Z',
  sheet: 'M6 3h9l4 4v14H6ZM15 3v4h4M9 12h7M9 16h7'
};
function svg(path: string, size: number, cls = 'res-i', stroke = 2): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', String(stroke));
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  s.setAttribute('class', cls);
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', path); s.append(p);
  return s;
}
/** Squircle tile in a family colour with a white glyph (same proportions as the Arrels tiles). */
function tile(glyph: string, familyKey: string, size: number): SVGSVGElement {
  const f = familyFor(familyKey);
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); s.setAttribute('class', 'res-tile');
  s.innerHTML = `<path d="${TILE}" fill="${f.color}" stroke="${f.border}" stroke-width="3" stroke-linejoin="round"/><g transform="translate(22.4 22.4) scale(2.3)" fill="none" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="${GLYPHS[glyph]}"/></g>`;
  return s;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
}
const pick = (m: L10n, lang: Language) => m[lang] ?? m.en ?? m.es ?? '';

let illnessOpen: string = 'illness';

export function drawResources(hash: string, o: ResourcesEntryOptions): void {
  const lang = o.getLanguage(), t = o.t;
  const kind = hash.split('/')[1] ?? 'hub';
  let root = document.getElementById('resources');
  if (!root) { root = el('section', 'res-screen'); root.id = 'resources'; document.body.append(root); }
  root.dataset.view = kind;
  root.replaceChildren();

  const back = el('a', 'res-back'); back.href = kind === 'hub' ? '#' : '#resources'; back.setAttribute('aria-label', t('resBack'));
  back.append(svg(GLYPHS.back, 22, 'res-i', 2.4));
  if (kind === 'hub') back.addEventListener('click', e => { e.preventDefault(); window.location.hash = ''; o.onTab('home'); });
  root.append(back);

  const head = (glyph: string, family: string, title: string) => {
    const h = el('header', 'res-head'); h.append(tile(glyph, family, 48));
    const w = el('div'); w.append(el('p', 'res-eyebrow', t('resTitle')), el('h1', '', title)); h.append(w); root!.append(h);
  };
  const note = (text: string, tone: '' | 'warm' = '') => {
    const n = el('div', 'res-note' + (tone ? ' ' + tone : ''));
    if (!tone) n.append(svg(GLYPHS.info, 20, 'res-i res-note-i'));
    n.append(el('p', '', text)); return n;
  };
  const reviewed = () => {
    const date = (data as { reviewed: string | null }).reviewed;
    root!.append(el('p', 'res-reviewed', date ? t('resReviewed').replace('{date}', date) : t('resReviewedPending')));
  };
  const card = (c: Card) => {
    const a = el('article', 'res-card');
    a.append(el('p', 'res-org', c.org), el('h3', '', pick(c.title, lang)), el('p', 'res-text', pick(c.text, lang)));
    if (c.note) a.append(el('p', 'res-inset', pick(c.note, lang)));
    if (c.tags.length) { const g = el('div', 'res-tags'); for (const k of c.tags) g.append(el('span', 'res-tag', t('resTag' + k[0].toUpperCase() + k.slice(1)))); a.append(g); }
    const row = el('div', 'res-actions');
    if (c.web) { const w = el('a', 'res-btn res-btn-main'); w.href = c.web; w.target = '_blank'; w.rel = 'noopener'; w.append(svg(GLYPHS.web, 18), el('span', '', t('resWeb'))); row.append(w); }
    const p = el('a', 'res-btn res-btn-line' + (c.web ? '' : ' res-btn-wide')); p.href = 'tel:' + c.phone;
    p.append(svg(GLYPHS.phone, 18), el('span', '', t('resCall').replace('{n}', '')), el('b', '', c.phone)); row.append(p);
    a.append(row);
    if (c.domain) a.append(el('p', 'res-domain', c.domain));
    return a;
  };
  const pending = (org: string, title: string, text: string) => {
    const a = el('article', 'res-card res-card-pending');
    const top = el('div', 'res-pend-top'); top.append(el('p', 'res-org', org), el('span', 'res-badge', t('resPending')));
    a.append(top, el('h3', '', title), el('p', 'res-text', text)); return a;
  };

  if (kind === 'hub') {
    head('family', 'rights', t('resTitle'));
    const list = el('nav', 'res-hub');
    for (const [href, glyph, fam, label] of [['#resources/family', 'family', 'rights', t('resFamily')], ['#resources/disability', 'disab', 'support', t('resDisab')]] as const) {
      const a = el('a', 'res-row'); a.href = href; a.append(tile(glyph, fam, 44), el('span', '', label), svg(GLYPHS.chev, 20, 'res-i res-chev')); list.append(a);
    }
    root.append(list, el('p', 'res-sub', t('resHubText')));
  } else if (kind === 'family') {
    head('family', 'rights', t('resFamily'));
    root.append(note(t('resFamilyNote')));
    for (const c of data.family as Card[]) root.append(card(c));
    reviewed();
  } else {
    head('disab', 'support', t('resDisab'));
    root.append(note(t('resDisabNote'), 'warm'));
    root.append(el('h2', 'res-h2', t('resHelpQ')));
    const grid = el('div', 'res-tiles');
    for (const k of data.disability.tiles) {
      const b = el('button', 'res-choice'); b.type = 'button'; b.setAttribute('aria-pressed', String(illnessOpen === k));
      b.append(svg(GLYPHS[k], 22, 'res-i'), el('span', '', t('resTile_' + k)));
      b.onclick = () => { illnessOpen = k; drawResources(hash, o); };
      grid.append(b);
    }
    root.append(grid);
    const label = t('resTile_' + illnessOpen);
    const ans = (data.disability.answers as Record<string, { guide: L10n; pending: { org: L10n; title: L10n; text: L10n }[] }>)[illnessOpen];
    root.append(el('h2', 'res-h2', t('resForPrefix').replace('{x}', label)));
    if (ans) {
      const g = el('a', 'res-guide'); g.href = '#sheet';
      const ic = el('span', 'res-guide-ic'); ic.append(svg(GLYPHS.search, 20));
      const tx = el('span', 'res-guide-tx'); tx.append(el('small', '', t('resInGuide')), el('strong', '', pick(ans.guide, lang)));
      g.append(ic, tx, svg(GLYPHS.chev, 20, 'res-i res-chev')); root.append(g);
      for (const p of ans.pending) root.append(pending(pick(p.org, lang), pick(p.title, lang), pick(p.text, lang)));
    } else {
      root.append(pending(t('resPending'), label, t('resPendingText')));
    }
    root.append(el('h2', 'res-h2 res-h2-rule', t('resForAny')));
    for (const c of data.disability.any as Card[]) root.append(card(c));
    reviewed();
  }

  const bar = el('nav', 'res-tabbar'); bar.setAttribute('aria-label', t('navMain'));
  for (const [id, key] of [['home', 'navHome'], ['map', 'navMap'], ['saved', 'navSaved'], ['sheet', 'navSheet']] as const) {
    const b = el('button', 'res-tab'); b.type = 'button'; b.append(svg(GLYPHS[id], 24), el('span', '', t(key)));
    b.onclick = () => o.onTab(id); bar.append(b);
  }
  root.append(bar);
}
