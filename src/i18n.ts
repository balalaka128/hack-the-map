import ca from './i18n/ca.json';
import es from './i18n/es.json';
import en from './i18n/en.json';
import fr from './i18n/fr.json';
import ar from './i18n/ar.json';
import type { Language } from './config';
export const languages:Language[]=['ca','es','en','fr','ar'];
export const dictionaries={ca,es,en,fr,ar};
export function initialLanguage():Language {
 let saved:string|null=null;try {saved=localStorage.getItem('language');}catch{/* storage may be disabled */}
 const preferred=saved||navigator.language.split('-')[0];
 return languages.includes(preferred as Language)?preferred as Language:'es';
}
export function translate(lang:Language,key:string,values:Record<string,string|number>={}):string {
 const dictionary=dictionaries[lang] as Record<string,unknown>;
 let text=typeof dictionary[key]==='string'?dictionary[key] as string:key;
 for (const [k,v] of Object.entries(values)) text=text.split(`{${k}}`).join(String(v));
 return text;
}
