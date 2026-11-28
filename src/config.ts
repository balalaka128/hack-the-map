export type Language = 'ca'|'es'|'en'|'fr'|'ar'|'ro'|'ur';
export type FamilyKey = 'basic'|'support'|'emergency'|'health'|'rights';
// Colour = family of services, icon = the specific service. Shape + colour together stay readable in black-and-white print.
export interface Family { key:FamilyKey; color:string; iconColor:string; border:string; shape:'circle'|'square'|'octagon'|'hexagon'|'shield'; path:string; labels:Record<Language,string> }
// Urdu names of families and categories, keyed by the Spanish name.
const UR:Record<string,string>={"Necesidades básicas": "بنیادی ضروریات", "Apoyo y trámites": "مدد اور کاغذی کام", "Emergencia y seguridad": "ایمرجنسی اور حفاظت", "Salud": "صحت", "Derechos": "آپ کے حقوق", "Comida": "کھانا", "Ducha e higiene": "نہانا اور صفائی", "Descansar de día": "دن میں آرام", "Dormir": "سونے کی جگہ", "Guardar cosas": "سامان رکھنے کی جگہ", "Recursos para mujeres": "خواتین کے لیے سہولتیں", "Orientación y derechos": "رہنمائی اور حقوق", "Agua potable": "پینے کا پانی", "Aseos": "واش روم", "Refugio climático": "گرمی سردی سے بچنے کی جگہ", "Wifi gratis": "مفت وائی فائی"};
export const isRtl=(lang:string):boolean=>lang==='ar'||lang==='ur';
const family = (key:FamilyKey,color:string,border:string,iconColor:string,shape:Family['shape'],path:string,names:[string,string,string,string,string,string]):Family => ({key,color,border,iconColor,shape,path,labels:{ca:names[0],es:names[1],en:names[2],fr:names[3],ar:names[4],ro:names[5],ur:UR[names[1]]??names[2]}});
// Outlines on a 32x32 grid, shared by map pins, filter chips and the legend.
export const families: Family[] = [
 family('basic','#F2B53A','#F2B53A','#FFFFFF','circle','M16 2a14 14 0 1 0 0 28a14 14 0 1 0 0-28z',['Necessitats bàsiques','Necesidades básicas','Basic needs','Besoins essentiels','الاحتياجات الأساسية','Nevoi de bază']),
 family('support','#2457A6','#2457A6','#FFFFFF','square','M7 3h18a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z',['Suport i tràmits','Apoyo y trámites','Support and paperwork','Soutien et démarches','الدعم والإجراءات','Sprijin și acte']),
 family('emergency','#C2361C','#C2361C','#FFFFFF','octagon','M10 2h12l8 8v12l-8 8H10l-8-8V10z',['Emergència i seguretat','Emergencia y seguridad','Emergency and safety','Urgence et sécurité','الطوارئ والأمان','Urgență și siguranță']),
 family('health','#4FB39A','#4FB39A','#FFFFFF','hexagon','M16 2l12 7v14l-12 7-12-7V9z',['Salut','Salud','Health','Santé','الصحة','Sănătate']),
 family('rights','#5B2C83','#5B2C83','#FFFFFF','shield','M16 2l12 4v9c0 8-5 13-12 16C9 28 4 23 4 15V6z',['Drets','Derechos','Rights','Droits','الحقوق','Drepturi'])
];
export const familyFor = (key:string):Family => families.find(f=>f.key===key) ?? families[4];
export const shapeSvg = (f:Family) => `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="${f.path}" fill="${f.color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`;

export interface Category { key:string; family:FamilyKey; labels:Record<Language,string> }
const category = (key:string,family:FamilyKey,names:[string,string,string,string,string,string]):Category => ({key,family,labels:{ca:names[0],es:names[1],en:names[2],fr:names[3],ar:names[4],ro:names[5],ur:UR[names[1]]??names[2]}});
export const config = {
 center: [41.392,2.165] as [number,number], zoom: 13, timezone: 'Europe/Madrid',
 sources: {'arrels-guia':'https://www.arrelsfundacio.org/guia-practica/','opendata-bcn':'https://opendata-ajuntament.barcelona.cat/'},
 tiles: {primary:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',fallback:'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',fallbackAttribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Tiles style by <a href="https://www.hotosm.org/">Humanitarian OpenStreetMap Team</a> hosted by <a href="https://www.openstreetmap.fr/">OpenStreetMap France</a>'},
 // The family of each category is defined here, and only here.
 categories: [
  category('food','basic',['Menjar','Comida','Food','Repas','الطعام','Mâncare']),
  category('hygiene','basic',['Dutxa i higiene','Ducha e higiene','Shower and hygiene','Douche et hygiène','الاستحمام والنظافة','Duș și igienă']),
  category('rest','basic',['Descansar de dia','Descansar de día','Rest during the day','Se reposer en journée','الراحة نهارًا','Odihnă în timpul zilei']),
  category('sleep','basic',['Dormir','Dormir','Sleep','Dormir','النوم','Dormit']),
  category('storage','basic',['Guardar coses','Guardar cosas','Store belongings','Garder ses affaires','حفظ الأغراض','Păstrarea bagajelor']),
  category('health','health',['Salut','Salud','Health','Santé','الصحة','Sănătate']),
  category('women','emergency',['Recursos per a dones','Recursos para mujeres','For women','Pour les femmes','موارد للنساء','Pentru femei']),
  category('info','rights',['Orientació i drets','Orientación y derechos','Advice and rights','Conseils et droits','الإرشاد والحقوق','Consiliere și drepturi']),
  category('water','basic',['Aigua potable','Agua potable','Drinking water','Eau potable','مياه الشرب','Apă potabilă']),
  category('toilet','basic',['Lavabos','Aseos','Toilets','Toilettes','دورات المياه','Toalete']),
  category('shelter','emergency',['Refugi climàtic','Refugio climático','Climate shelter','Refuge climatique','ملجأ مناخي','Adăpost climatic']),
  category('wifi','support',['Wifi gratis','Wifi gratis','Free wifi','Wifi gratuit','واي فاي مجاني','Wifi gratuit'])
 ]
};
export const categoryFor = (key:string) => config.categories.find(c=>c.key===key);

export const categoryForPlace = (place:import('./types').Place) => categoryFor(place.properties.categories?.[0]||place.properties.category);
export const familyForPlace = (place:import('./types').Place) => familyFor(categoryForPlace(place)?.family||'rights');
