import dictionary from '../i18n/x-admin.json';

/** Panel languages. Spanish is the default; the others fall back to English, then Spanish, until they are translated. */
export const LANGS = [['es', 'Español'], ['ca', 'Català'], ['en', 'English'], ['fr', 'Français'], ['ar', 'العربية'], ['ro', 'Română'], ['ur', 'اردو']] as const;
export type Lang = typeof LANGS[number][0];
const RTL: Lang[] = ['ar', 'ur'];
type Dict = Record<string, string>;
const dicts = dictionary as Record<string, Dict | undefined>;
const KEY = 'language'; // same preference as the user app

let lang: Lang = 'es';
export const isLang = (v: unknown): v is Lang => LANGS.some(l => l[0] === v);
export function initLang(): Lang {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage may be disabled */ }
  lang = isLang(saved) ? saved : 'es';
  applyLang();
  return lang;
}
export const getLang = () => lang;
export function setLang(next: Lang) {
  lang = next;
  try { localStorage.setItem(KEY, next); } catch { /* storage may be disabled */ }
  applyLang();
}
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.includes(lang) ? 'rtl' : 'ltr';
}
export function t(key: string, vars: Record<string, string | number> = {}): string {
  let text = dicts[lang]?.[key] ?? dicts.en?.[key] ?? dicts.es?.[key] ?? key;
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}
/** Localized weekday name; 0 = Monday. */
export function dayName(i: number, width: 'long' | 'short' | 'narrow' = 'long'): string {
  const monday = new Date(Date.UTC(2024, 0, 1 + i));
  return new Intl.DateTimeFormat(lang, { weekday: width, timeZone: 'UTC' }).format(monday);
}
export const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
};
