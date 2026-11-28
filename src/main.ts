import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { mapPins } from './map-pins';
import { weekTime, countGuide } from './week-time';
import { createSheetView } from './sheet-view';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import './style.css';
import { glyphTile } from './icons';
import { config, families, familyFor, categoryFor, categoryForPlace, familyForPlace, type Language, type Category } from './config';
import { initialLanguage, languages, translate } from './i18n';
import { parseData, parseValues, filterPlaces, sortPlaces, distance, type ParsedPlaces } from './data';
import { getHours, placeHours, type HoursState } from './hours';
import type { Place, Coordinate } from './types';
import { createSimpleMode, simpleEntryButton } from './simple-mode'; // lane-b

let language=initialLanguage();
let points:Place[]=[];let shown:Place[]=[];let location:Coordinate|null=null;
let selected=new Set<string>();let limit=60;let userMarker:L.CircleMarker|undefined;
let currentPlace:Place|null=null;let lastFocus:HTMLElement|null=null;let loadingId=0;
let values=new Map<string,{value:number;label:string}>();let boundaries:L.GeoJSON|undefined;let boundaryData:GeoJSON.GeoJsonObject|undefined;
const t=(key:string,values:Record<string,string|number>={})=>translate(language,key,values);
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const node=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;e.className=className;return e;};
const app=$('app');
// Structure contains no source/user data. All visible UI text comes from dictionaries.
app.innerHTML=`
 <header><div class="search-row"><label class="search"><span aria-hidden="true">⌕</span><input id="search" type="search" data-label="search" data-placeholder="search" autocomplete="off"></label><button id="filters-button" data-title="filters" aria-expanded="false" aria-controls="filters">☷</button><button id="sheet-button" class="sheet-button" data-i18n="sheetButton"></button></div>
 <div class="quick-filters"><label><input id="open" type="checkbox"><span data-i18n="openNow"></span></label><label><input id="direct" type="checkbox"><span data-i18n="direct"></span></label><select id="language" data-label="language"></select></div>
 <section id="filters" hidden><div id="categories" class="categories"></div><div class="tools">
 <label><input id="pick" type="checkbox"><span data-i18n="pickTime"></span></label><div id="time-controls" hidden><select id="day" data-label="day"></select><input id="time" type="time" value="15:00" data-label="time"></div>
 <label><input id="districts" type="checkbox"><span data-i18n="districts"></span></label>
 <label class="file-button"><span data-i18n="import"></span><input id="file" type="file" accept=".csv,.geojson,.json"></label>
 <label class="file-button"><span data-i18n="districtValues"></span><input id="values-file" type="file" accept=".csv"></label>
 <button id="print" data-i18n="print"></button><button id="reset" data-i18n="reset"></button>
 </div></section></header>
 <main><button id="week-button" data-i18n="timeButton" aria-expanded="false" aria-controls="week-bar"></button><div id="map" data-label="map"></div><button id="locate" class="locate" data-title="locate"><span aria-hidden="true">◎</span><span data-i18n="locate"></span></button>
 <section id="panel" class="panel"><div class="panel-heading"><button id="expand" data-label="expand" aria-expanded="false"><span class="handle" aria-hidden="true"></span><strong id="count" aria-live="polite"></strong></button></div><div id="list" class="list"></div><button id="more" data-i18n="more" hidden></button></section>
 <div id="legend" hidden></div><div id="family-legend"></div></main><section id="week-bar" hidden></section>
 <div id="notice" role="status" hidden></div><div id="offline" role="status" hidden data-i18n="offline"></div>
 <div id="detail-backdrop" hidden><section id="detail" role="dialog" aria-modal="true" aria-labelledby="detail-title" tabindex="-1"><button id="detail-close" class="close" data-label="close">×</button><div id="detail-body"></div></section></div>
 <div id="drop" hidden data-i18n="drop"></div><section id="print-table"></section>`;
$('sheet-button').onclick=()=>{ window.location.hash='sheet'; };
// lane-b: no-reading mode, entry button on the first screen
const simpleMode=createSimpleMode({getPlaces:()=>points,getLanguage:()=>language,getLocation:()=>location,setLanguage:l=>{const s=$<HTMLSelectElement>('language');s.value=l;s.dispatchEvent(new Event('change'));}});
document.querySelector('main')!.append(simpleEntryButton(translate(language,'sm_open_btn'),()=>simpleMode.open()));
const sheetView = createSheetView();
const week = weekTime(() => { limit = 60; render(true); if(currentPlace)fillDetail(currentPlace); });
for(const lang of languages){const o=node('option',lang.toUpperCase());o.value=lang;$('language').append(o);}
$('language').addEventListener('change',()=>{language=($('language') as HTMLSelectElement).value as Language;try{localStorage.setItem('language',language);}catch{}localize();resolveHash();if(currentPlace)fillDetail(currentPlace);if(boundaries)renderBoundaries();});
function localize(){
 document.documentElement.lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';document.title=t('search');
 for(const e of document.querySelectorAll<HTMLElement>('[data-i18n]'))e.textContent=t(e.dataset.i18n!);
 for(const e of document.querySelectorAll<HTMLElement>('[data-label]'))e.setAttribute('aria-label',t(e.dataset.label!));
 for(const e of document.querySelectorAll<HTMLElement>('[data-title]')){e.title=t(e.dataset.title!);e.setAttribute('aria-label',e.title);}
 for(const e of document.querySelectorAll<HTMLInputElement>('[data-placeholder]'))e.placeholder=t(e.dataset.placeholder!);
 ($('language') as HTMLSelectElement).value=language;
 const day=$<HTMLSelectElement>('day'),previous=day.value;day.replaceChildren();
 for(let i=1;i<=7;i++){const d=i%7;const o=node('option',new Intl.DateTimeFormat(language,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,22+d))));o.value=String(d);day.append(o);}
 day.value=previous||'0';renderCategories();renderFamilyLegend();
 if(typeof map!=='undefined'){
  const zoomIn=document.querySelector<HTMLElement>('.leaflet-control-zoom-in');const zoomOut=document.querySelector<HTMLElement>('.leaflet-control-zoom-out');
  if(zoomIn){zoomIn.title=t('zoomIn');zoomIn.setAttribute('aria-label',t('zoomIn'));}if(zoomOut){zoomOut.title=t('zoomOut');zoomOut.setAttribute('aria-label',t('zoomOut'));}
 }
}
// lane-a: family shape with the real Arrels glyph (chips, list rows, legend)
function shapeBadge(c:Category|undefined){const s=node('span','','chip-shape');s.innerHTML=glyphTile(c?.key||'info',{size:28});return s;}
function renderFamilyLegend(){
 const box=$('family-legend');box.replaceChildren();
 for(const f of families){const item=node('span');const icon=node('i');icon.innerHTML=glyphTile(config.categories.find(c=>c.family===f.key)?.key||'info',{size:22});item.append(icon,node('span',f.labels[language]));box.append(item);}
}
function renderCategories(){
 const holder=$('categories');holder.replaceChildren();
 for(const c of config.categories){const b=node('button','','chip');b.append(shapeBadge(c),node('span',c.labels[language]));b.style.setProperty('--family',familyFor(c.family).color);b.setAttribute('aria-pressed',String(selected.has(c.key)));b.onclick=()=>{selected.has(c.key)?selected.delete(c.key):selected.add(c.key);b.setAttribute('aria-pressed',String(selected.has(c.key)));limit=60;render();};holder.append(b);}
}
const map=L.map('map',{zoomControl:false,preferCanvas:true,fadeAnimation:false,maxZoom:19}).setView(config.center,config.zoom);
L.control.zoom({position:'bottomright',zoomInTitle:t('zoomIn'),zoomOutTitle:t('zoomOut')}).addTo(map);
const tileOptions={attribution:config.tiles.attribution,maxZoom:19,detectRetina:false};
const tiles=L.tileLayer(config.tiles.primary,tileOptions);let tileFailures=0,usingFallback=false;
tiles.on('tileerror',()=>{if(navigator.onLine&&!usingFallback&&++tileFailures>=3){usingFallback=true;map.attributionControl.removeAttribution(config.tiles.attribution);tiles.options.attribution=config.tiles.fallbackAttribution;map.attributionControl.addAttribution(config.tiles.fallbackAttribution);tiles.setUrl(config.tiles.fallback);}});
tiles.on('tileload',()=>{tileFailures=0;});
const drawPins=mapPins(map,openPlace);
localize();
new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('map'));
function notify(key:string,values:Record<string,string|number>={}){$('notice').textContent=t(key,values);$('notice').hidden=false;}
const at = week.instant;
function hoursBadge(p:Place,instant:Date,status=placeHours(p,instant,selected)){
 if(!status.known || (week.picked && status.open && !status.next))return null;
 const time=status.next?new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'}).format(status.next):'';
 const day=status.next?new Intl.DateTimeFormat(language,{weekday:'short',timeZone:'UTC'}).format(status.next):'';
 return node('span',status.open?(status.next?t('openUntil',{time}):t('openNow')):(status.next?t('closedUntil',{day,time}):t('closed')),`badge ${status.open?'is-open':'is-closed'}`);
}
function walk(p:Place){return location&&p.geometry?t('walk',{min:Math.max(1,Math.round(distance(location,p.geometry.coordinates)/80))}):'';}
function categoryName(p:Place){return (p.properties.categories||[p.properties.category]).map(k=>categoryFor(k)?.labels[language]||k).join(' · ');}
let matching:Place[]=[], matchingSource:Place[]|undefined;
let matchingWeek=false;
function render(timeOnly=false){
 if(document.body.classList.contains('sheet-active'))return;
 const instant=at();
 app.classList.toggle('week-active',week.active);
 $('panel').hidden=week.active;
 const states=new Map<string,HoursState>();
 const lookup=(value:string)=>{
  let status=states.get(value);
  if(!status){status=getHours(value,instant);states.set(value,status);}
  return status;
 };
 const placeStates=new Map<Place,HoursState>();
 const state=(p:Place)=>{
  let status=placeStates.get(p);
  if(!status){status=placeHours(p,instant,selected,lookup);placeStates.set(p,status);}
  return status;
 };
 if(!timeOnly || matchingSource!==points || matchingWeek!==week.active){
  const source=week.active?points.filter(p=>p.properties.source==='arrels-guia'):points;
  matching=sortPlaces(filterPlaces(source,{query:week.active?'':$<HTMLInputElement>('search').value,categories:selected,direct:!week.active&&$<HTMLInputElement>('direct').checked,open:false,at:instant}),location);
  matchingSource=points;matchingWeek=week.active;
 }
 const openOnly=week.active||week.picked||$<HTMLInputElement>('open').checked;
 shown=openOnly?matching.filter(p=>state(p).open):matching;
 if(week.active){
  week.update(instant,countGuide(points,selected,state),language,t);
  drawPins(matching,p=>state(p).open);
  return;
 }
 $('count').textContent=t('count',{n:shown.length});$('list').replaceChildren();
 if(!shown.length)$('list').append(node('p',t('empty'),'empty'));
 for(const p of shown.slice(0,limit)){
  const b=node('button','','place-row');const c=categoryForPlace(p);b.style.setProperty('--family',familyForPlace(p).color);
  const top=node('span','','row-category');top.append(shapeBadge(c),node('span',categoryName(p)));b.append(top,node('strong',p.properties.name),node('span',p.properties.address,'address'));
  const status=hoursBadge(p,instant,state(p));if(status)b.append(status);const estimate=walk(p);if(estimate)b.append(node('span',estimate,'walk'));
  if(!p.geometry)b.append(node('span',t('noCoordinates'),'muted'));
  b.onclick=()=>openPlace(p);$('list').append(b);
 }
 drawPins(shown);
 $('more').hidden=shown.length<=limit;
}
$('more').onclick=()=>{limit+=60;render();};
for(const id of ['search','open','direct'])$(id).addEventListener(id==='search'?'input':'change',()=>{limit=60;render();if(currentPlace)fillDetail(currentPlace);});
$('reset').onclick=()=>{selected.clear();$<HTMLInputElement>('search').value='';$<HTMLInputElement>('open').checked=false;$<HTMLInputElement>('direct').checked=false;$<HTMLInputElement>('pick').checked=false;$('time-controls').hidden=true;renderCategories();render();};
$('filters-button').onclick=()=>{const hidden=!$('filters').hidden;$('filters').hidden=hidden;$('filters-button').setAttribute('aria-expanded',String(!hidden));};
$('expand').onclick=()=>{const expanded=$('panel').classList.toggle('expanded');$('expand').setAttribute('aria-expanded',String(expanded));};
let touchStart:number|null=null;
$('expand').addEventListener('touchstart',e=>{touchStart=e.touches[0].clientY;},{passive:true});
$('expand').addEventListener('touchend',e=>{if(touchStart===null)return;const delta=e.changedTouches[0].clientY-touchStart;if(Math.abs(delta)>30){$('panel').classList.toggle('expanded',delta<0);$('expand').setAttribute('aria-expanded',String(delta<0));}touchStart=null;},{passive:true});
function safeLink(url:string){try{const parsed=new URL(url);return ['https:','http:'].includes(parsed.protocol)?parsed.href:'';}catch{return '';}}
function link(text:string,href:string){const a=node('a',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
function fillDetail(p:Place){
 const body=$('detail-body');body.replaceChildren();const prop=p.properties;const heading=node('h1',prop.name);heading.id='detail-title';
 body.append(node('div',categoryName(p),'eyebrow'),heading);const status=hoursBadge(p,at());if(status)body.append(status);
 body.append(node('p',prop.address));if(!p.geometry)body.append(node('p',t('noCoordinates'),'muted'));
 body.append(node('h2',t('hours')),node('p',prop.hours_text||t('noHours')));
 if(prop.direct_access===true)body.append(node('p',t('direct'),'badge is-open'));
 if(prop.phone){const phone=node('p');phone.append(link(prop.phone,`tel:${prop.phone.split(';')[0].replace(/[^+\d]/g,'')}`));body.append(phone);}
 if(prop.notes)body.append(node('h2',t('notes')),node('p',prop.notes));
 if(location&&p.geometry)body.append(node('p',walk(p),'walk'),node('p',t('straightLine'),'muted'));
 if(p.geometry){
  const [lon,lat]=p.geometry.coordinates;const routes=node('div','','routes');
  routes.append(node('h2',t('directions')),link(t('google'),`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`),link(t('osm'),`https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=;${lat},${lon}`));body.append(routes);
 }
 const footer=node('footer');const source=safeLink(prop.source_url);footer.append(node('span',t('source')+': '));footer.append(source?link(prop.source,source):node('span',prop.source));
 if(prop.updated_at)footer.append(node('p',t('updated')+': '+prop.updated_at));body.append(footer);
}
function openPlace(p:Place,fromHash=false){
 if(!currentPlace)lastFocus=document.activeElement as HTMLElement;currentPlace=p;fillDetail(p);$('detail-backdrop').hidden=false;
 if(p.geometry)map.panTo([p.geometry.coordinates[1],p.geometry.coordinates[0]],{animate:false});
 if(!fromHash)history.replaceState(null,'',`#place=${encodeURIComponent(p.properties.id)}`);
 $('detail-close').focus();
}
function closeDetail(){currentPlace=null;$('detail-backdrop').hidden=true;history.replaceState(null,'',window.location.pathname+window.location.search);lastFocus?.focus();}
$('detail-close').onclick=closeDetail;$('detail-backdrop').onclick=e=>{if(e.target===$('detail-backdrop'))closeDetail();};
document.addEventListener('keydown',e=>{
 if(!currentPlace)return;
 if(e.key==='Escape')closeDetail();
 if(e.key==='Tab'){
  const items=Array.from($('detail').querySelectorAll<HTMLElement>('button,a[href],input,select,[tabindex="0"]'));const first=items[0],last=items[items.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
 }
});
function resolveHash(){
 const hash=window.location.hash;
 if(sheetView.update(hash,guideData || [],language)){
  tiles.remove();
  if(currentPlace){currentPlace=null;$('detail-backdrop').hidden=true;}
  if(!guideData)void loadGuide().then(()=>{if(window.location.hash===hash)resolveHash();}).catch(()=>{if(window.location.hash===hash)sheetView.showGuideError();});
  return;
 }
 if(!map.hasLayer(tiles))tiles.addTo(map);
 map.invalidateSize({pan:false});
 render();
 const id=new URLSearchParams(window.location.hash.slice(1)).get('place');if(!id){if(currentPlace)closeDetail();return;}
 const p=points.find(f=>f.properties.id===id||f.properties.aliases?.includes(id));if(p)openPlace(p,true);else if(points.length)notify('unavailable');
}
window.addEventListener('hashchange',resolveHash);
$('locate').onclick=()=>{
 if(!navigator.geolocation){notify('geolocationError');return;}
 navigator.geolocation.getCurrentPosition(position=>{
  location=[position.coords.longitude,position.coords.latitude];userMarker?.remove();userMarker=L.circleMarker([location[1],location[0]],{radius:9,color:'#fff',weight:3,fillColor:'#164dcd',fillOpacity:1}).addTo(map);
  map.setView([location[1],location[0]],15,{animate:false});render();if(currentPlace)fillDetail(currentPlace);
 },()=>notify('geolocationError'),{enableHighAccuracy:false,timeout:15000,maximumAge:60000});
};
function adopt(data:ParsedPlaces,fitToData=false){
 $('notice').hidden=true;
 if(data.skipped)notify('skipped_rows',{n:data.skipped});
 points=data;limit=60;
 const hashId=new URLSearchParams(window.location.hash.slice(1)).get('place');
 if(currentPlace&&!points.some(p=>p.properties.id===hashId||p.properties.aliases?.includes(hashId||'')))closeDetail();
 resolveHash();
 const mapped=points.filter(p=>p.geometry);if(fitToData&&mapped.length&&!currentPlace)map.fitBounds(L.latLngBounds(mapped.map(p=>[p.geometry!.coordinates[1],p.geometry!.coordinates[0]] as [number,number])),{padding:[25,25],maxZoom:15,animate:false});
}
async function importFile(file:File,asValues=false){
 try{
  if(file.size>20_000_000)throw new Error('file too large');const text=await file.text();
  if(asValues||text.replace(/^\ufeff/,'').split('\n')[0].includes('neighbourhood_code')){
   values=parseValues(text);$<HTMLInputElement>('districts').checked=true;await loadBoundaries();
  }else{loadingId++;adopt(parseData(text,/\.csv$/i.test(file.name)?'csv':'geojson'),true);}
 }catch{notify('error');}
}
$('file').addEventListener('change',()=>{const f=$<HTMLInputElement>('file').files?.[0];if(f)void importFile(f);});
$('values-file').addEventListener('change',()=>{const f=$<HTMLInputElement>('values-file').files?.[0];if(f)void importFile(f,true);});
let dragDepth=0;
window.addEventListener('dragenter',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();dragDepth++;$('drop').hidden=false;}});
window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('dragleave',()=>{if(--dragDepth<=0)$('drop').hidden=true;});
window.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('drop').hidden=true;const file=e.dataTransfer?.files[0];if(file)void importFile(file);});
let guideData:ParsedPlaces|undefined;
let guideRequest:Promise<ParsedPlaces>|undefined;
async function readPlaces(url:URL){
 const response=await fetch(url);if(!response.ok)throw new Error('HTTP error');
 return parseData(await response.text(),url.pathname.toLowerCase().endsWith('.csv')?'csv':'geojson');
}
function loadGuide(){
 return guideRequest??=readPlaces(new URL('/data/points.geojson',window.location.href))
  .then(data=>guideData=data).catch(error=>{guideRequest=undefined;throw error;});
}
async function loadPoints(){
 const id=++loadingId;notify('loading');
 try{
  const override=new URLSearchParams(window.location.search).get('data');const url=new URL(override||'/data/points.geojson',window.location.href);
  if(!['https:','http:'].includes(url.protocol))throw new Error('unsupported URL');
  const data=override?await readPlaces(url):await loadGuide();if(id!==loadingId)return;
  adopt(data,Boolean(override));
 }catch{if(id===loadingId)notify('error');}
}
function renderBoundaries(){
 boundaries?.remove();if(!boundaryData||!$<HTMLInputElement>('districts').checked){$('legend').hidden=true;return;}
 const nums=[...values.values()].map(x=>x.value),min=Math.min(...nums),max=Math.max(...nums);
 const color=(value:number)=>{const ratio=max===min ? .5 : (value-min)/(max-min);return `hsl(161, 35%, ${90-ratio*60}%)`;};
 boundaries=L.geoJSON(boundaryData,{style:f=>{const value=values.get(String(Number(f?.properties.neighbourhood_code)));return {color:'#52655f',weight:1,fillOpacity:value?.value!==undefined ? .65 : 0,fillColor:value?color(value.value):'#ddd'};},onEachFeature:(f,l)=>{
  const value=values.get(String(Number(f.properties.neighbourhood_code)));l.bindTooltip(node('span',`${f.properties.neighbourhood}${value?`: ${value.value} ${value.label}`:''}`));
 }}).addTo(map);boundaries.bringToBack();
 const legend=$('legend');legend.replaceChildren();legend.hidden=!values.size;
 if(values.size){legend.append(node('strong',t('legend')));for(const value of [min,(min+max)/2,max]){const item=node('span',new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value));const swatch=node('i');swatch.style.background=color(value);item.prepend(swatch);legend.append(item);}legend.append(node('small',t('noValue')));}
}
async function loadBoundaries(){
 if(!$<HTMLInputElement>('districts').checked){renderBoundaries();return;}
 try{
  if(!boundaryData){const response=await fetch('/data/districts.geojson');if(!response.ok)throw new Error();boundaryData=await response.json();}
  if(!values.size){try{const response=await fetch('/data/district_values.csv');if(response.ok)values=parseValues(await response.text());}catch{/* Optional layer values; borders still useful. */}}
  renderBoundaries();
 }catch{notify('error');}
}
$('districts').addEventListener('change',()=>void loadBoundaries());
function preparePrint(){
 const table=node('table');const head=node('thead');const tr=node('tr');for(const key of ['name','address','hours'])tr.append(node('th',t(key)));head.append(tr);table.append(head);const body=node('tbody');
 for(const p of shown){const row=node('tr');for(const text of [p.properties.name,p.properties.address,p.properties.hours_text||t('noHours')])row.append(node('td',text));body.append(row);}table.append(body);$('print-table').replaceChildren(table);
}
$('print').onclick=()=>{preparePrint();window.print();};window.addEventListener('beforeprint',()=>{if(!document.body.classList.contains('sheet-active'))preparePrint();});
function connection(){ $('offline').hidden=navigator.onLine; }
window.addEventListener('offline',connection);window.addEventListener('online',connection);connection();
setInterval(()=>{if(!week.picked){render(true);if(currentPlace)fillDetail(currentPlace);}},60000);
resolveHash();
void loadPoints();
if('serviceWorker' in navigator&&import.meta.env.PROD){
 navigator.serviceWorker.register('/sw.js').catch(()=>notify('offlinePending'));
}
