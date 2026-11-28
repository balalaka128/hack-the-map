// Room demo page (demo.html): a big QR code and the prepared "eat, then shower" route below it.
// The QR opens the app on the same route (`/?demo=eat-shower`), no sign-up. Projector page, not part of the phone's offline download.
import { isRtl, type Language } from '../config';
import { glyphTile } from '../icons';
import { initialLanguage, languages, translate } from '../i18n';
import { qrMatrix, qrPath } from '../qr';
import { demoLink } from './plan';
import './page.css';

const NAMES: Record<Language, string> = { ca: 'Català', es: 'Castellano', en: 'English', fr: 'Français', ar: 'العربية', ro: 'Română', ur: 'اردو' };
const root = document.getElementById('app')!;
let language: Language = initialLanguage();
const link = demoLink(window.location.origin);

function qrSvg(): string {
  const m = qrMatrix(link);
  if (!m) return '';
  const n = m.length;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="dp-qr" role="img" aria-label="QR" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${qrPath(m)}" fill="#000"/></svg>`;
}
const arrow = (rtl: boolean) => `<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ${rtl ? 'style="transform:scaleX(-1)"' : ''}><path d="M4 12h15M13 6l6 6-6 6"/></svg>`;

function render() {
  const t = (k: string) => translate(language, k);
  const rtl = isRtl(language);
  document.documentElement.lang = language;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  document.title = `${t('demoTitle')} · Arrels`;
  root.replaceChildren();
  const page = document.createElement('main');
  page.className = 'dp';
  const langs = document.createElement('div');
  langs.className = 'dp-langs'; langs.setAttribute('role', 'group');
  for (const l of languages) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = NAMES[l]; b.lang = l; b.setAttribute('aria-pressed', String(l === language));
    b.onclick = () => { language = l; try { localStorage.setItem('language', l); } catch { /* storage may be disabled */ } render(); };
    langs.append(b);
  }
  const step = (key: 'food' | 'hygiene', label: string) =>
    `<li class="dp-step"><span class="dp-icon">${glyphTile(key, { size: 96, shape: 'squircle' })}</span><span class="dp-label">${label}</span></li>`;
  const qr = document.createElement('a');
  qr.className = 'dp-qrbox'; qr.href = link; qr.innerHTML = qrSvg(); qr.setAttribute('aria-label', t('demoScan'));
  const title = document.createElement('h1'); title.textContent = t('demoScan'); title.className = 'dp-scan';
  const sub = document.createElement('p'); sub.textContent = t('demoHint'); sub.className = 'dp-hint';
  const route = document.createElement('section');
  route.className = 'dp-route'; route.setAttribute('aria-label', t('demoTitle'));
  const h2 = document.createElement('h2'); h2.textContent = t('demoTitle');
  const list = document.createElement('ol'); list.className = 'dp-steps';
  list.innerHTML = step('food', t('demoEat')) + `<li class="dp-arrow" aria-hidden="true">${arrow(rtl)}</li>` + step('hygiene', t('demoShower'));
  route.append(h2, list);
  page.append(langs, title, sub, qr, route);
  root.append(page);
}
render();
