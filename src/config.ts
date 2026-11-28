export type Language = 'ca'|'es'|'en'|'fr'|'ar'|'ro';
export type FamilyKey = 'basic'|'support'|'emergency'|'health'|'rights';
// Colour = family of services, icon = the specific service. Shape + colour together stay readable in black-and-white print.
export interface Family { key:FamilyKey; color:string; iconColor:string; shape:'circle'|'square'|'octagon'|'hexagon'|'shield'; path:string; labels:Record<Language,string> }
const family = (key:FamilyKey,color:string,iconColor:string,shape:Family['shape'],path:string,ca:string,es:string,en:string):Family => ({key,color,iconColor,shape,path,labels:{ca,es,en,fr:en,ar:en,ro:en}});
// Outlines on a 32x32 grid, shared by map pins, filter chips and the legend.
export const families: Family[] = [
 family('basic','#F2B53A','#1F1D1A','circle','M16 2a14 14 0 1 0 0 28a14 14 0 1 0 0-28z','Necessitats bàsiques','Necesidades básicas','Basic needs'),
 family('support','#2457A6','#FFFFFF','square','M7 3h18a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z','Suport i tràmits','Apoyo y trámites','Support and paperwork'),
 family('emergency','#C2361C','#FFFFFF','octagon','M10 2h12l8 8v12l-8 8H10l-8-8V10z','Emergència i seguretat','Emergencia y seguridad','Emergency and safety'),
 family('health','#4FB39A','#1F1D1A','hexagon','M16 2l12 7v14l-12 7-12-7V9z','Salut','Salud','Health'),
 family('rights','#5B2C83','#FFFFFF','shield','M16 2l12 4v9c0 8-5 13-12 16C9 28 4 23 4 15V6z','Drets','Derechos','Rights')
];
export const familyFor = (key:string):Family => families.find(f=>f.key===key) ?? families[4];
export const shapeSvg = (f:Family) => `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="${f.path}" fill="${f.color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`;

export interface Category { key:string; icon:string; family:FamilyKey; labels:Record<Language,string> }
const category = (key:string,icon:string,family:FamilyKey,ca:string,es:string,en:string):Category => ({key,icon,family,labels:{ca,es,en,fr:en,ar:en,ro:en}});
export const config = {
 center: [41.392,2.165] as [number,number], zoom: 13, timezone: 'Europe/Madrid',
 sources: {'arrels-guia':'https://www.arrelsfundacio.org/guia-practica/','opendata-bcn':'https://opendata-ajuntament.barcelona.cat/'},
 tiles: {primary:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',fallback:'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',fallbackAttribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Tiles style by <a href="https://www.hotosm.org/">Humanitarian OpenStreetMap Team</a> hosted by <a href="https://www.openstreetmap.fr/">OpenStreetMap France</a>'},
 // The family of each category is defined here, and only here.
 categories: [
  category('food','●','basic','Menjar','Comida','Food'),
  category('hygiene','◆','basic','Dutxa i higiene','Ducha e higiene','Shower and hygiene'),
  category('rest','■','basic','Descansar de dia','Descansar de día','Rest during the day'),
  category('sleep','☾','basic','Dormir','Dormir','Sleep'),
  category('storage','▣','basic','Guardar coses','Guardar cosas','Store belongings'),
  category('health','✚','health','Salut','Salud','Health'),
  category('women','♀','emergency','Recursos per a dones','Recursos para mujeres','For women'),
  category('info','ⓘ','rights','Orientació i drets','Orientación y derechos','Advice and rights'),
  category('water','◉','basic','Aigua potable','Agua potable','Drinking water'),
  category('toilet','▤','basic','Lavabos','Aseos','Toilets'),
  category('shelter','◇','emergency','Refugi climàtic','Refugio climático','Climate shelter'),
  category('wifi','≋','support','Wifi gratis','Wifi gratis','Free wifi')
 ]
};
export const categoryFor = (key:string) => config.categories.find(c=>c.key===key);

export const categoryForPlace = (place:import('./types').Place) => categoryFor(place.properties.categories?.[0]||place.properties.category);
export const familyForPlace = (place:import('./types').Place) => familyFor(categoryForPlace(place)?.family||'rights');
