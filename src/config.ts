export type Language = 'ca'|'es'|'en'|'fr'|'ar';
export interface Category { key:string; icon:string; color:string; labels:Record<Language,string> }
const category = (key:string,icon:string,color:string,ca:string,es:string,en:string):Category => ({key,icon,color,labels:{ca,es,en,fr:en,ar:en}});
export const config = {
 center: [41.392,2.165] as [number,number], zoom: 13, timezone: 'Europe/Madrid',
 sources: {'arrels-guia':'https://www.arrelsfundacio.org/guia-practica/','opendata-bcn':'https://opendata-ajuntament.barcelona.cat/'},
 tiles: {primary:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',fallback:'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',fallbackAttribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Tiles style by <a href="https://www.hotosm.org/">Humanitarian OpenStreetMap Team</a> hosted by <a href="https://www.openstreetmap.fr/">OpenStreetMap France</a>'},
 categories: [
  category('food','●','#9b481b','Menjar','Comida','Food'),
  category('hygiene','◆','#1b6380','Dutxa i higiene','Ducha e higiene','Shower and hygiene'),
  category('rest','■','#655294','Descansar de dia','Descansar de día','Rest during the day'),
  category('sleep','☾','#3c477b','Dormir','Dormir','Sleep'),
  category('storage','▣','#685b37','Guardar coses','Guardar cosas','Store belongings'),
  category('health','✚','#a03346','Salut','Salud','Health'),
  category('women','♀','#8a3c79','Recursos per a dones','Recursos para mujeres','For women'),
  category('info','ⓘ','#425964','Orientació i drets','Orientación y derechos','Advice and rights'),
  category('water','◉','#126b89','Aigua potable','Agua potable','Drinking water'),
  category('toilet','▤','#695335','Lavabos','Aseos','Toilets'),
  category('shelter','◇','#36704c','Refugi climàtic','Refugio climático','Climate shelter'),
  category('wifi','≋','#4e5791','Wifi gratis','Wifi gratis','Free wifi')
 ]
};
export const categoryFor = (key:string) => config.categories.find(c=>c.key===key);

export const categoryForPlace = (place:import('./types').Place) => categoryFor(place.properties.categories?.[0]||place.properties.category);
