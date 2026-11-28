import './dark.css';
const KEY = 'theme';
type Mode = 'light' | 'dark';
const root = document.documentElement;
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>';
const MOON = '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>';
function stored(): Mode | null { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch { return null; } }
export function currentMode(): Mode { return root.dataset.theme === 'dark' ? 'dark' : 'light'; }
function apply(m: Mode) {
  if (m === 'dark') root.dataset.theme = 'dark'; else delete root.dataset.theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', m === 'dark' ? '#15130F' : '#1F1D1A');
  document.querySelectorAll('.theme-btn').forEach(b => paint(b as HTMLButtonElement));
}
function paint(b: HTMLButtonElement) {
  const dark = currentMode() === 'dark';
  b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${dark ? SUN : MOON}</svg>`;
  b.setAttribute('aria-pressed', String(dark));
}
apply(stored() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
/** Round day/night switch; text is icon-only, label is read by screen readers. */
const LBL: Record<string, [string, string]> = { en: ['Night mode', 'Day mode'], es: ['Modo noche', 'Modo día'], ca: ['Mode nit', 'Mode dia'], fr: ['Mode nuit', 'Mode jour'], ar: ['الوضع الليلي', 'الوضع النهاري'], ro: ['Mod noapte', 'Mod zi'], ur: ['رات کا موڈ', 'دن کا موڈ'] };
const label = (dark: boolean) => (LBL[document.documentElement.lang] ?? LBL.en)[dark ? 1 : 0];
export function themeButton(): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'theme-btn';
  paint(b);
  const name = () => label(currentMode() === 'dark');
  b.setAttribute('aria-label', name());
  b.addEventListener('click', () => {
    const m: Mode = currentMode() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, m); } catch { /* storage may be disabled */ }
    apply(m);
    document.querySelectorAll('.theme-btn').forEach(x => x.setAttribute('aria-label', label(m === 'dark')));
  });
  return b;
}
