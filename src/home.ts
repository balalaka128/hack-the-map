// Home screen (designer's App-Inicio and App-Inicio-Desplegable): the family question, a 112 banner and one tile per service.
// Built with DOM calls; the only innerHTML is static markup made from code constants (icons).
import { config, type Category, type Language } from './config';
import { themeButton } from './theme';
import { glyphTile } from './icons';
import { staffLink } from './staff-link';
import { groupsView, missCard } from './home-groups';

export interface HomeOptions {
  host: HTMLElement;
  t: (key: string) => string;
  getLanguage: () => Language;
  languages: Language[];
  langNames: Record<Language, string>;
  onPick: (categoryKey: string, flag?: string) => void;
  onAll: () => void;
  onLanguage: (language: Language) => void;
  /** 'grid' = App-Inicio (tiles), 'list' = App-Inicio-Desplegable (dropdown). */
  variant?: 'grid' | 'list';
  /** Optional extra block under the intro (layer switch). */
  extra?: () => HTMLElement;
}

const ICON = {
  globe: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  grid: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
  chevron: 'M6 9l6 6 6-6'
};
export const uiSvg = (name: keyof typeof ICON, size: number, cls = 'ui') =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" class="${cls}"><path d="${ICON[name]}"/></svg>`;

/** Designer order: emergency, basic needs, health, support, rights. */
export function homeCategories(): Category[] {
  const rank: Record<string, number> = { emergency: 0, basic: 1, health: 2, support: 3, rights: 4 };
  const basicOrder = ['food', 'rest', 'sleep', 'hygiene', 'storage', 'water', 'toilet'];
  const weight = (c: Category) => (rank[c.family] ?? 9) * 100 + (c.family === 'basic' ? basicOrder.indexOf(c.key) : 0);
  return [...config.categories].sort((a, b) => weight(a) - weight(b));
}

/** Language pill: globe + current language name, a transparent native select on top (works everywhere, never overflows). */
export function languagePill(select: HTMLSelectElement, o: Pick<HomeOptions, 'languages' | 'langNames' | 'getLanguage' | 't'>): HTMLElement {
  const pill = document.createElement('label');
  pill.className = 'lang-pill';
  pill.insertAdjacentHTML('afterbegin', uiSvg('globe', 20));
  const name = document.createElement('span');
  name.className = 'lang-name';
  pill.append(name);
  select.classList.add('lang-select');
  select.setAttribute('aria-label', o.t('language'));
  pill.append(select);
  const sync = () => { name.textContent = o.langNames[o.getLanguage()]; select.value = o.getLanguage(); select.setAttribute('aria-label', o.t('language')); };
  sync();
  (pill as unknown as { sync: () => void }).sync = sync;
  return pill;
}

export function createHome(o: HomeOptions) {
  const { host, t } = o;
  const list = homeCategories();
  let open = false;
  const select = document.createElement('select');
  for (const l of o.languages) { const op = document.createElement('option'); op.value = l; op.textContent = o.langNames[l]; select.append(op); }
  select.addEventListener('change', () => o.onLanguage(select.value as Language));
  const pill = languagePill(select, o) as HTMLElement & { sync: () => void };

  function emergency() {
    const a = document.createElement('a');
    a.className = 'home-112'; a.href = 'tel:112';
    a.insertAdjacentHTML('afterbegin', uiSvg('phone', 22));
    const s = document.createElement('span'); s.textContent = t('home112'); a.append(s);
    return a;
  }
  function tile(c: Category) {
    const span = document.createElement('span'); span.className = 'home-tile-icon';
    span.innerHTML = glyphTile(c.key, { size: 44, shape: 'squircle' });
    const label = document.createElement('span'); label.className = 'home-tile-label'; label.textContent = c.labels[o.getLanguage()];
    return { span, label };
  }

  function renderGrid(main: HTMLElement) {
    const nav = document.createElement('nav'); nav.className = 'home-grid'; nav.setAttribute('aria-label', t('homeNeed'));
    nav.removeAttribute('aria-label'); nav.className = 'home-grid home-groups';
    nav.append(groupsView({ t, getLanguage: o.getLanguage, list, onPick: o.onPick, rerender: render }));
    const all = document.createElement('button'); all.type = 'button'; all.className = 'home-tile home-all';
    const ic = document.createElement('span'); ic.className = 'home-tile-icon'; ic.innerHTML = uiSvg('grid', 44, 'ui home-all-svg');
    const lb = document.createElement('span'); lb.className = 'home-tile-label'; lb.textContent = t('homeAll');
    all.append(ic, lb); all.onclick = () => o.onAll(); nav.append(all);
    main.append(nav);
  }

  function renderList(main: HTMLElement) {
    const wrap = document.createElement('div'); wrap.className = 'home-pick';
    const lab = document.createElement('div'); lab.className = 'home-pick-label'; lab.id = 'home-pick-label'; lab.textContent = t('homeNeed');
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'home-pick-btn';
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-labelledby', 'home-pick-label home-pick-value');
    const val = document.createElement('span'); val.id = 'home-pick-value'; val.textContent = t('homeChoose');
    btn.append(val); btn.insertAdjacentHTML('beforeend', uiSvg('chevron', 20, 'ui home-pick-chev'));
    wrap.append(lab, btn);
    if (open) {
      const ul = document.createElement('ul'); ul.className = 'home-options'; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-labelledby', 'home-pick-label');
      for (const c of list) {
        const li = document.createElement('li'); li.setAttribute('role', 'option'); li.tabIndex = -1; li.dataset.key = c.key;
        const x = tile(c); x.span.innerHTML = glyphTile(c.key, { size: 36, shape: 'squircle' });
        li.append(x.span, x.label);
        li.onclick = () => o.onPick(c.key);
        li.onkeydown = e => {
          const items = [...ul.children] as HTMLElement[]; const i = items.indexOf(li);
          if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(i + 1, items.length - 1)].focus(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? items[i - 1] : btn).focus(); }
          else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onPick(c.key); }
          else if (e.key === 'Escape') { open = false; render(); (host.querySelector('.home-pick-btn') as HTMLElement).focus(); }
        };
        ul.append(li);
      }
      wrap.append(ul);
    }
    btn.onclick = () => { open = !open; render(); (host.querySelector('.home-pick-btn') as HTMLElement).focus(); };
    btn.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) { open = true; render(); } (host.querySelector('.home-options li') as HTMLElement | null)?.focus(); } };
    main.append(wrap);
  }

  function render() {
    pill.sync();
    host.replaceChildren();
    const variant = o.variant ?? 'grid';
    host.classList.toggle('home-variant-list', variant === 'list');
    const main = document.createElement('div'); main.className = 'home-main';
    const head = document.createElement('header'); head.className = 'home-head';
    const logo = document.createElement('img'); logo.className = 'home-logo'; logo.src = '/arrels-logo.png'; logo.alt = 'Arrels Fundació'; logo.height = 46;
    head.append(logo, pill, themeButton());
    const intro = document.createElement('div'); intro.className = 'home-intro';
    const h1 = document.createElement('h1'); h1.textContent = t('homeTitle');
    const p = document.createElement('p'); p.textContent = t(variant === 'list' ? 'homeSubList' : 'homeSub');
    intro.append(h1, p);
    const body = document.createElement('div'); body.className = 'home-body';
    if (variant === 'list') renderList(body); else renderGrid(body);
    body.append(missCard(t));
    // Desktop: intro and 112 on the left, choices on the right. Mobile: stacked in the designer's order (intro, 112, choices; list variant: intro, choices, 112).
    main.append(head, intro, emergency(), body, staffLink(t));
    if (o.extra) body.before(o.extra());
    host.append(main);
  }
  render();
  return { render, el: host };
}

