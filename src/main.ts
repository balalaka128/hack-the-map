import { Map as MlMap, Marker as MlMarker } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
setWorkerUrl(workerUrl);
import { mapPins } from './map-pins';
import { boundsOf, districtScale, webglAvailable } from './map-gl';
import { weekTime, countGuide } from './week-time';
import { createSheetView } from './sheet-view';
import './style.css';
import { config, categoryFor, categoryForPlace, type Language } from './config';
import { initialLanguage, languages, translate } from './i18n';
import { parseData, parseValues, filterPlaces, sortPlaces, distance, type ParsedPlaces } from './data';
import { getHours, placeHours, type HoursState } from './hours';
import type { Place, Coordinate } from './types';

let language=initialLanguage();
let points:Place[]=[];let shown:Place[]=[];let location:Coordinate|null=null;
let selected=new Set<string>();let limit=60;let userMarker:MlMarker|undefined;
let currentPlace:Place|null=null;let lastFocus:HTMLElement|null=null;let loadingId=0;
let values=new Map<string,{value:number;label:string}>();let boundaryData:GeoJSON.GeoJsonObject|undefined;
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
 <div id="legend" hidden></div></main><section id="week-bar" hidden></section>
 <div id="notice" role="status" hidden></div><div id="offline" role="status" hidden data-i18n="offline"></div>
 <div id="detail-backdrop" hidden><section id="detail" role="dialog" aria-modal="true" aria-labelledby="detail-title" tabindex="-1"><button id="detail-close" class="close" data-label="close">×</button><div id="detail-body"></div></section></div>
 <div id="drop" hidden data-i18n="drop"></div><section id="print-table"></section>`;
$('sheet-button').onclick=()=>{ window.location.hash='sheet'; };
const sheetView = createSheetView();
const week = weekTime(() => { limit = 60; render(true); if(currentPlace)fillDetail(currentPlace); });
for(const lang of languages){const o=node('option',lang.toUpperCase());o.value=lang;$('language').append(o);}
$('language').addEventListener('change',()=>{language=($('language') as HTMLSelectElement).value as Language;try{localStorage.setItem('language',language);}catch{}localize();resolveHash();if(currentPlace)fillDetail(currentPlace);if($<HTMLInputElement>('districts').checked)renderBoundaries();});
function localize(){
 document.documentElement.lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';document.title=t('search');
 for(const e of document.querySelectorAll<HTMLElement>('[data-i18n]'))e.textContent=t(e.dataset.i18n!);
 for(const e of document.querySelectorAll<HTMLElement>('[data-label]'))e.setAttribute('aria-label',t(e.dataset.label!));
 for(const e of document.querySelectorAll<HTMLElement>('[data-title]')){e.title=t(e.dataset.title!);e.setAttribute('aria-label',e.title);}
 for(const e of document.querySelectorAll<HTMLInputElement>('[data-placeholder]'))e.placeholder=t(e.dataset.placeholder!);
 ($('language') as HTMLSelectElement).value=language;
 const day=$<HTMLSelectElement>('day'),previous=day.value;day.replaceChildren();
 for(let i=1;i<=7;i++){const d=i%7;const o=node('option',new Intl.DateTimeFormat(language,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,22+d))));o.value=String(d);day.append(o);}
 day.value=previous||'0';renderCategories();
}
function renderCategories(){
 const holder=$('categories');holder.replaceChildren();
 for(const c of config.categories){const b=node('button',`${c.icon} ${c.labels[language]}`,'chip');b.style.setProperty('--category',c.color);b.setAttribute('aria-pressed',String(selected.has(c.key)));b.onclick=()=>{selected.has(c.key)?selected.delete(c.key):selected.add(c.key);b.setAttribute('aria-pressed',String(selected.has(c.key)));limit=60;render();};holder.append(b);}
}
// The basemap needs WebGL; without a GPU context the app degrades to the list,
// which stays fully usable — the map must never block viewing a place.
let map:MlMap|null=null;
let basemapLayers: string[]=[];
if(webglAvailable(()=>{
 const probe=document.createElement('canvas');
 return probe.getContext('webgl2')||probe.getContext('webgl');
})){
  // preserveDrawingBuffer is a v6 canvas context attribute, kept so A4 printing
  // does not receive a blank buffer.
 map=new MlMap({
  container:'map',style:config.tiles.style,
  center:[config.center[1],config.center[0]],zoom:config.zoom,maxZoom:19,
  attributionControl:{compact:false},
  canvasContextAttributes:{preserveDrawingBuffer:true},fadeDuration:0,
 });
 map.on('error',()=>{}); // Offline tile misses stay silent, as with the old raster layer.
 map.on('load',()=>{
  if(!map)return;
  // Snapshot before any overlay is added: everything in the style itself is basemap.
  basemapLayers=map.getStyle().layers.map(layer=>layer.id);
  document.body.dataset.mapReady='1';
 });
}else{
 const note=node('div',t('mapUnavailable'),'map-unavailable');
 note.dataset.i18n='mapUnavailable';
 $('map').append(note);
}
if(map){
 const zoomer=node('div','','zoomer');
 for(const [label,delta] of [['zoomIn',1],['zoomOut',-1]] as const){
  const button=node('button',delta===1?'+':'−');
  button.dataset.title=label;
  button.onclick=()=>{if(delta===1)map!.zoomIn();else map!.zoomOut();};
  zoomer.append(button);
 }
 $('map').append(zoomer);
}
function setBasemapVisible(visible:boolean){
 if(!map)return;
 for(const id of basemapLayers)map.setLayoutProperty(id,'visibility',visible?'visible':'none');
}
const drawPins=mapPins(map,openPlace);
localize();
new ResizeObserver(()=>map?.resize()).observe($('map'));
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
  const b=node('button','','place-row');const c=categoryForPlace(p);b.style.setProperty('--category',c?.color||'#425964');
  const top=node('span','','row-category');top.append(node('span',c?.icon||'●','category-icon'),node('span',categoryName(p)));b.append(top,node('strong',p.properties.name),node('span',p.properties.address,'address'));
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
 if(p.geometry)map?.panTo(p.geometry.coordinates,{duration:0});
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
  setBasemapVisible(false);
  if(currentPlace){currentPlace=null;$('detail-backdrop').hidden=true;}
  if(!guideData)void loadGuide().then(()=>{if(window.location.hash===hash)resolveHash();}).catch(()=>{if(window.location.hash===hash)sheetView.showGuideError();});
  return;
 }
 setBasemapVisible(true);
 map?.resize();
 render();
 const id=new URLSearchParams(window.location.hash.slice(1)).get('place');if(!id){if(currentPlace)closeDetail();return;}
 const p=points.find(f=>f.properties.id===id||f.properties.aliases?.includes(id));if(p)openPlace(p,true);else if(points.length)notify('unavailable');
}
window.addEventListener('hashchange',resolveHash);
$('locate').onclick=()=>{
 if(!navigator.geolocation){notify('geolocationError');return;}
 navigator.geolocation.getCurrentPosition(position=>{
  location=[position.coords.longitude,position.coords.latitude];userMarker?.remove();
  if(map){
   const dot=node('div','','user-dot');
   userMarker=new MlMarker({element:dot}).setLngLat(location).addTo(map);
   map.jumpTo({center:location,zoom:15});
  }
  render();if(currentPlace)fillDetail(currentPlace);
 },()=>notify('geolocationError'),{enableHighAccuracy:false,timeout:15000,maximumAge:60000});
};
function adopt(data:ParsedPlaces,fitToData=false){
 $('notice').hidden=true;
 if(data.skipped)notify('skipped_rows',{n:data.skipped});
 points=data;limit=60;
 const hashId=new URLSearchParams(window.location.hash.slice(1)).get('place');
 if(currentPlace&&!points.some(p=>p.properties.id===hashId||p.properties.aliases?.includes(hashId||'')))closeDetail();
 resolveHash();
 const mapped=points.filter(p=>p.geometry);const bounds=mapped.length?boundsOf(mapped):null;if(fitToData&&bounds&&!currentPlace)map?.fitBounds(bounds,{padding:25,maxZoom:15,duration:0});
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
let districtTip:HTMLElement|undefined;
function renderBoundaries(){
 const on=$<HTMLInputElement>('districts').checked&&Boolean(boundaryData);
 const showLayers=()=>{for(const id of ['districts-fill','districts-line'])try{map!.setLayoutProperty(id,'visibility',on?'visible':'none');}catch{/* layers not added yet */}};
 if(map&&boundaryData&&on){
  const scale=districtScale(values);
  const collection={type:'FeatureCollection',features:(boundaryData as GeoJSON.FeatureCollection).features.map(f=>({...f,properties:{...f.properties!,value:values.get(String(Number(f.properties!.neighbourhood_code)))?.value}}))} as GeoJSON.FeatureCollection;
  const source=map.getSource('districts') as import('maplibre-gl').GeoJSONSource|undefined;
  if(source){source.setData(collection);showLayers();}
  else{
   map.addSource('districts',{type:'geojson',data:collection});
   const ramp=['interpolate',['linear'],['get','value'],scale.min,scale.color(scale.min),scale.mid,scale.color(scale.mid),scale.max,scale.color(scale.max)] as unknown as import('maplibre-gl').ColorSpecification;
   // Below the pin/cluster layers (and under the week veil) so boundaries never cover places.
   map.addLayer({id:'districts-fill',type:'fill',source:'districts',paint:{
    'fill-color':['case',['has',['get','value']],ramp,'#ddd'],
    'fill-opacity':['case',['has',['get','value']],0.65,0]}},'clusters-bg');
   map.addLayer({id:'districts-line',type:'line',source:'districts',paint:{'line-color':'#52655f','line-width':1}},'clusters-bg');
  }
  const legend=$('legend');legend.replaceChildren();legend.hidden=!values.size;
  if(values.size){legend.append(node('strong',t('legend')));for(const value of [scale.min,scale.mid,scale.max]){const item=node('span',new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value));const swatch=node('i');swatch.style.background=scale.color(value);item.prepend(swatch);legend.append(item);}legend.append(node('small',t('noValue')));}
 }else{
  if(map)showLayers();
  $('legend').hidden=true;
 }
 if(map&&boundaryData&&on&&!districtTip){
  districtTip=node('div','','map-tip');
  districtTip.hidden=true;
  map.getContainer().append(districtTip);
  map.on('mousemove','districts-fill',event=>{
   const feature=event.features?.[0];
   if(!feature){districtTip!.hidden=true;return;}
   const value=values.get(String(Number(feature.properties?.neighbourhood_code)));
   districtTip!.textContent=`${feature.properties?.neighbourhood}${value?`: ${value.value} ${value.label}`:''}`;
   districtTip!.hidden=false;
   districtTip!.style.left=`${event.point.x+12}px`;
   districtTip!.style.top=`${event.point.y-34}px`;
  });
  map.on('mouseleave','districts-fill',()=>{if(districtTip)districtTip.hidden=true;});
 }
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
