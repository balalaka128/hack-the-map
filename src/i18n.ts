import ca from './i18n/ca.json';
import es from './i18n/es.json';
import en from './i18n/en.json';
import fr from './i18n/fr.json';
import ar from './i18n/ar.json';
import ro from './i18n/ro.json';
import ur from './i18n/ur.json';
import type { Language } from './config';
export const languages:Language[]=['ca','es','en','fr','ar','ro','ur'];
type Dict=Record<string,unknown>;
const base:Record<Language,Dict>={ca,es,en,fr,ar,ro,ur};
// x-admin.json belongs to the separate admin page (src/admin) and stays out of the app bundle.
// Feature files `i18n/x-*.json` add keys without touching the base dictionaries: {"ca":{...},"es":{...},"en":{...},...}
const extras=import.meta.glob<Record<string,Dict>>(['./i18n/x-*.json','!./i18n/x-admin.json'],{eager:true,import:'default'});
export const dictionaries:Record<Language,Dict>=Object.fromEntries(languages.map(l=>[l,Object.assign({},base[l],...Object.values(extras).map(x=>x[l]||{}))])) as Record<Language,Dict>;
export function initialLanguage():Language {
 let saved:string|null=null;try {saved=localStorage.getItem('language');}catch{/* storage may be disabled */}
 const preferred=saved||navigator.language.split('-')[0];
 // Spanish is the default (the Arrels guide language); only an explicit choice or a ca/fr/ar/ro browser changes it.
 return languages.includes(preferred as Language)&&(saved||preferred!=='en')?preferred as Language:'es';
}
export function translate(lang:Language,key:string,values:Record<string,string|number>={}):string {
 const pick=(l:Language)=>dictionaries[l][key];
 const found=typeof pick(lang)==='string'?pick(lang):pick('en');
 let text=typeof found==='string'?found:key;
 for (const [k,v] of Object.entries(values)) text=text.split(`{${k}}`).join(String(v));
 return text;
}
