import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { mapPins } from './map-pins';
import { weekTime, countGuide } from './week-time';
import { createSheetView } from './sheet-view';
import { createVolunteerView } from './volunteer';
import { createResourcesEntry } from './resources-entry';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import './style.css';
import './arrels.css'; // arrels-visual
import './place-card.css'; // lane-c
import './motion.css'; import './motion'; // motion layer
import { glyphTile } from './icons';
import { config, families, isRtl, familyFor, categoryFor, categoryForPlace, familyForPlace, type Language, type Category } from './config';
import { initialLanguage, languages, translate } from './i18n';
import { parseData, parseValues, partitionPlaces, sortPlaces, distance, type ParsedPlaces } from './data';
import { getHours, placeHours, type HoursState } from './hours';
import type { Place, Coordinate } from './types';
import { createSimpleMode, simpleEntryButton } from './simple-mode'; // lane-b
import { renderPlaceCard, accessBadge, saveButton, servicePills, hoursBlock, flagLines, uiIcon } from './place-card'; // lane-c
import './filters.css'; // lane-d
import { glyphSvg } from './icons'; // lane-d
import { ensureDistricts } from './district';
import { applyOverrides, loadOverrides, subscribeOverrides } from './shared/overrides';
import { DISTRICTS, FLAG_LIST, SUB_GROUPS, subLabelKey, activeCount, buildHash, decodeFilters, defaultFilters, hashParam, isWomenOnly, isMenOnly, loadFilters, sameFilters, saveFilters, type FilterState } from './filters'; // lane-d
import { askPrintSize, glyphForPlace, mountPrint, numberItems, printNow, type PrintOptions } from './print'; // lane-e
import { createRouteView } from './route-view'; // lane-e
import { mountDemo } from './demo/view'; // demo
import { combineLayers, selectLayer, loadShowMore, saveShowMore } from './layers'; // arrels-data
import './arrels2.css'; // arrels-visual-2: loaded last so it overrides
import './arrels3.css'; // arrels-visual-3: designer palette on every screen
import './arrels4.css'; // final-visual: home, tab bar, header and map polish, desktop layouts
import { createLayerToggles } from './layer-toggle';
import { createHome, languagePill } from './home'; // final-visual
import { themeButton } from './theme';
import './final-b.css'; // final-visual2: card, filters, print, dialogs after the designer
import './final-c.css'; // final-visual3: services list screen (App-Servicios), list|map switch, two panes
import './v2.css'; // v2: last
import { mountNearby } from './nearby';

let language=initialLanguage();
let points:Place[]=[];let shown:Place[]=[];let location:Coordinate|null=null;
const serviceKeys=config.categories.map(c=>c.key); // lane-d
const fx:FilterState=loadFilters(window.location.hash,serviceKeys); // lane-d: single source of truth for all filters
let selected=fx.services;let limit=60;let savedOnly=false;let userMarker:L.CircleMarker|undefined;
let currentPlace:Place|null=null;let lastFocus:HTMLElement|null=null;let loadingId=0;
let values=new Map<string,{value:number;label:string}>();let boundaries:L.GeoJSON|undefined;let boundaryData:GeoJSON.GeoJsonObject|undefined;
const t=(key:string,values:Record<string,string|number>={})=>translate(language,key,values);
// final-visual: the first screen is the home (family question); deep links (place, filters, sheet, ?data=) skip it
let homeView=!/^#(s=|sheet)|[#&](place|f)=/.test(window.location.hash)&&!new URLSearchParams(window.location.search).get('data');
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const node=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;e.className=className;return e;};
const app=$('app');
const savedIds=new Set<string>((()=>{try{return JSON.parse(localStorage.getItem('saved')||'[]') as string[];}catch{return [];}})());
const setSaved=(id:string,on:boolean)=>{on?savedIds.add(id):savedIds.delete(id);try{localStorage.setItem('saved',JSON.stringify([...savedIds]));}catch{/* storage may be disabled */}};
// Structure contains no source/user data. All visible UI text comes from dictionaries.
app.innerHTML=`
 <header><div class="top-row"><img class="brand" src="/arrels-logo.png" alt="Arrels Fundació" height="34"><select id="language" data-label="language"></select></div><div class="search-row"><label class="search"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="search" type="search" data-label="search" data-placeholder="search" autocomplete="off"></label><button id="sheet-button" class="sheet-button" data-i18n="sheetButton"></button></div>
 <div class="quick-filters"><button id="filters-button" class="filters-chip" type="button" data-title="filters" aria-expanded="false" aria-controls="filters"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4"/></svg><span data-i18n="filters"></span><span id="filters-count" class="filters-count" hidden></span></button><label><input id="open" type="checkbox"><span data-i18n="openNow"></span></label><label><input id="direct" type="checkbox"><span data-i18n="direct"></span></label><label><input id="more-places" type="checkbox"><span data-i18n="morePlaces"></span></label></div>
 <div class="result-row"><h2 id="count-m" class="count-m"></h2><div class="seg" role="group" data-label="viewAs"><button id="seg-list" type="button" aria-pressed="true" data-i18n="listView"></button><button id="seg-map" type="button" aria-pressed="false" data-i18n="mapView"></button></div></div>
 <section id="filters" hidden role="dialog" aria-modal="true" aria-labelledby="filters-title" tabindex="-1"><div class="f-head"><h1 id="filters-title" data-i18n="fTitle"></h1><button id="filters-close" class="f-close" data-label="fClose" type="button"><span aria-hidden="true">×</span></button></div><div class="f-body"><div id="categories" class="f-sections"></div><div class="tools">
 <label><input id="pick" type="checkbox"><span data-i18n="pickTime"></span></label><div id="time-controls" hidden><select id="day" data-label="day"></select><input id="time" type="time" value="15:00" data-label="time"></div>
 <label><input id="districts" type="checkbox"><span data-i18n="districts"></span></label>
 <label class="file-button"><span data-i18n="import"></span><input id="file" type="file" accept=".csv,.geojson,.json"></label>
 <label class="file-button"><span data-i18n="districtValues"></span><input id="values-file" type="file" accept=".csv"></label>
 <button id="print" data-i18n="print"></button>
 </div></div><div class="f-foot"><button id="reset" class="f-reset" type="button" data-i18n="fReset"></button><button id="f-apply" class="f-apply" type="button"></button></div></section></header>
 <main><button id="week-button" data-i18n="timeButton" aria-expanded="false" aria-controls="week-bar"></button><div id="map" data-label="map"></div><button id="locate" class="locate" data-title="locate"><span aria-hidden="true">◎</span><span data-i18n="locate"></span></button>
 <section id="panel" class="panel"><div id="fam-head" class="fam-head" hidden></div><div class="panel-heading"><button id="expand" data-label="expand" aria-expanded="false"><span class="handle" aria-hidden="true"></span><strong id="count" aria-live="polite"></strong></button><button id="fam-map" class="fam-map" type="button" hidden></button></div><p id="pinned-note" class="pinned-note" hidden></p><div id="list" class="list"></div><button id="more" data-i18n="more" hidden></button></section>
 <div id="legend" hidden></div><div id="family-legend"></div></main><section id="week-bar" hidden></section>
 <div id="notice" role="status" hidden></div><div id="offline" role="status" hidden data-i18n="offline"></div>
 <div id="detail-backdrop" hidden><section id="detail" role="dialog" aria-modal="true" aria-labelledby="detail-title" tabindex="-1"><button id="detail-close" class="close" data-label="close">×</button><div id="detail-body"></div></section></div>
 <div id="drop" hidden data-i18n="drop"></div><section id="print-table"></section>`;
$('sheet-button').onclick=()=>{ window.location.hash='sheet'; };
// lane-b: no-reading mode, entry button on the first screen
const simpleMode=createSimpleMode({getPlaces:()=>points,getLanguage:()=>language,getLocation:()=>location,setLanguage:l=>{const s=$<HTMLSelectElement>('language');s.value=l;s.dispatchEvent(new Event('change'));}});
document.querySelector('main')!.append(simpleEntryButton(translate(language,'sm_open_btn'),()=>simpleMode.open()));
const sheetView = createSheetView();
const volunteerView = createVolunteerView();
const resourcesEntry=createResourcesEntry({getLanguage:()=>language,t:key=>t(key),onTab:id=>{window.location.hash='';if(id==='home')showHome();else if(id==='map')showMap();else if(id==='saved')showMap(true);else window.location.hash='sheet';}});
const week = weekTime(() => { limit = 60; render(true); if(currentPlace)fillDetail(currentPlace); });
const LANG_NAMES:Record<Language,string>={ca:'Català',es:'Castellano',en:'English',fr:'Français',ar:'العربية',ro:'Română',ur:'اردو'};
for(const lang of languages){const o=node('option',LANG_NAMES[lang]);o.value=lang;$('language').append(o);}
// final-visual: language pill (globe + name, native select on top), home screen, tab bar
const langSelect=$<HTMLSelectElement>('language');
const mainPill=(()=>{const mark=document.createComment('');langSelect.before(mark);const pill=languagePill(langSelect,{languages,langNames:LANG_NAMES,getLanguage:()=>language,t});mark.replaceWith(pill,themeButton());return pill as HTMLElement&{sync:()=>void};})();
let showMore=loadShowMore();let layerCount=0;
function setShowMore(on:boolean){showMore=on;saveShowMore(on);const m=$<HTMLInputElement>('more-places');m.checked=on;syncChips();if(guideData&&!new URLSearchParams(window.location.search).get('data'))adopt(selectLayer(guideData,showMore));layerToggles.sync();}
const layerToggles=createLayerToggles({t,isOn:()=>showMore,count:()=>layerCount,onChange:setShowMore});
const homeBox=node('section','','home');homeBox.id='home';homeBox.hidden=!homeView;app.prepend(homeBox);
const home=createHome({host:homeBox,t,getLanguage:()=>language,languages,langNames:LANG_NAMES,variant:new URLSearchParams(window.location.search).get('home')==='list'?'list':'grid',extra:()=>layerToggles.make('home'),
 onPick:(key,flag)=>pickCategory(key,flag),onAll:()=>showMap(false,false),onLanguage:l=>{langSelect.value=l;langSelect.dispatchEvent(new Event('change'));homeBox.querySelector<HTMLElement>('.lang-select')?.focus();}});
const TABS:[string,string,string][]=[['home','navHome','M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5'],['map','navMap','M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'],['saved','navSaved','M6 3h12v18l-6-4-6 4Z'],['sheet','navSheet','M6 3h9l4 4v14H6ZM15 3v4h4M9 12h7M9 16h7']];
const tabbar=node('nav','','tabbar');tabbar.id='tabbar';
for(const [id,label,d] of TABS){const b=node('button','','tab');b.type='button';b.dataset.tab=id;b.innerHTML=`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;const sp=node('span');sp.dataset.i18n=label;b.append(sp);
 b.onclick=()=>{if(id==='home')showHome();else if(id==='map')showMap();else if(id==='saved')showMap(true);else window.location.hash='sheet';};tabbar.append(b);}
app.append(tabbar);
function renderTabbar(){
 tabbar.setAttribute('aria-label',t('navMain'));
 const active=homeView?'home':savedOnly?'saved':'map';
 for(const b of tabbar.querySelectorAll<HTMLElement>('.tab')){const on=b.dataset.tab===active;if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');b.querySelector('span')!.textContent=t(TABS.find(x=>x[0]===b.dataset.tab)![1]);}
}
function showHome(){homeView=true;savedOnly=false;render();window.scrollTo(0,0);}
// final-visual3: phone Lista|Mapa switch (designer App-Servicios); desktop always shows both panes
let mapMode=false;
function setMapMode(on:boolean){mapMode=on;applyViewMode();map.invalidateSize({pan:false});}
function applyViewMode(){app.classList.toggle('view-map',mapMode);app.classList.toggle('view-list',!mapMode);$('seg-list').setAttribute('aria-pressed',String(!mapMode));$('seg-map').setAttribute('aria-pressed',String(mapMode));}
function showMap(saved=false,asMap=!saved){homeView=false;savedOnly=saved;famView=false;limit=60;mapMode=asMap;applyViewMode();render();map.invalidateSize({pan:false});}
let chipFlag=false;
function pickCategory(key:string,flag?:string){selected.clear();fx.subs.clear();if(chipFlag){fx.flags.delete('addictions');chipFlag=false;}if(flag==='addictions'){fx.flags.add(flag);chipFlag=true;}selected.add(key);homeView=false;savedOnly=false;famView=true;filtersChanged();$('panel').scrollTop=0;}
$('language').addEventListener('change',()=>{language=($('language') as HTMLSelectElement).value as Language;try{localStorage.setItem('language',language);}catch{}localize();resolveHash();if(currentPlace)fillDetail(currentPlace);if(boundaries)renderBoundaries();});
function localize(){
 document.documentElement.lang=language;document.documentElement.dir=isRtl(language)?'rtl':'ltr';document.title=t('search');
 for(const e of document.querySelectorAll<HTMLElement>('[data-i18n]'))e.textContent=t(e.dataset.i18n!);
 for(const e of document.querySelectorAll<HTMLElement>('[data-label]'))e.setAttribute('aria-label',t(e.dataset.label!));
 for(const e of document.querySelectorAll<HTMLElement>('[data-title]')){e.title=t(e.dataset.title!);e.setAttribute('aria-label',e.title);}
 for(const e of document.querySelectorAll<HTMLInputElement>('[data-placeholder]'))e.placeholder=t(e.dataset.placeholder!);
 ($('language') as HTMLSelectElement).value=language;
 const day=$<HTMLSelectElement>('day'),previous=day.value;day.replaceChildren();
 for(let i=1;i<=7;i++){const d=i%7;const o=node('option',new Intl.DateTimeFormat(language,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,22+d))));o.value=String(d);day.append(o);}
 day.value=previous||'0';renderCategories();renderFamilyLegend();home.render();mainPill.sync();renderTabbar();
 if(typeof map!=='undefined'){
  const zoomIn=document.querySelector<HTMLElement>('.leaflet-control-zoom-in');const zoomOut=document.querySelector<HTMLElement>('.leaflet-control-zoom-out');
  if(zoomIn){zoomIn.title=t('zoomIn');zoomIn.setAttribute('aria-label',t('zoomIn'));}if(zoomOut){zoomOut.title=t('zoomOut');zoomOut.setAttribute('aria-label',t('zoomOut'));}
 }
}
// lane-a: family shape with the real Arrels glyph (chips, list rows, legend)
function shapeBadge(c:Category|undefined){const s=node('span','','chip-shape');s.innerHTML=glyphTile(c?.key||'info',{size:28,shape:'squircle'});return s;}
function renderFamilyLegend(){
 const box=$('family-legend');box.replaceChildren();
 for(const f of families){const item=node('span');const icon=node('i');icon.innerHTML=glyphTile(config.categories.find(c=>c.family===f.key)?.key||'info',{size:22,shape:'squircle'});item.append(icon,node('span',f.labels[language]));box.append(item);}
}
// lane-d: filter panel (Arrels App-Filtros: sections of pill chips, "clear all" + "show N places")
const CHECK='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
function fchip(key:string,label:string,on:boolean,toggle:()=>void,lead?:Node){
 const b=node('button','','fchip');b.type='button';b.dataset.k=key;b.setAttribute('aria-pressed',String(on));
 if(on){const c=node('span','','fcheck');c.innerHTML=CHECK;b.append(c);}
 if(lead)b.append(lead);b.append(node('span',label));b.onclick=()=>{toggle();filtersChanged(key);};return b;
}
function fsection(title:string,hint?:string){
 const f=node('fieldset','','fsection');f.append(node('legend',title));if(hint)f.append(node('p',hint,'fhint'));
 const row=node('div','','frow');f.append(row);return {f,row};
}
function toggleIn<T>(set:Set<T>,v:T){set.has(v)?set.delete(v):set.add(v);}
function renderCategories(focusKey?:string){
 const holder=$('categories');holder.replaceChildren();
 const quick=fsection(t('fAccess'));
 quick.row.append(
  fchip('open',t('openNow'),fx.open,()=>{fx.open=!fx.open;}),
  fchip('direct',t('direct'),fx.direct,()=>{fx.direct=!fx.direct;}),
  fchip('near',t('fNear'),fx.near,()=>{fx.near=!fx.near;if(fx.near&&!location){notify('fNeedLocation');$('locate').click();}}));
 quick.f.append(node('p',t('fDirectHelp'),'fhint'));
 holder.append(quick.f);
 for(const fam of families){
  const cats=config.categories.filter(c=>c.family===fam.key);if(!cats.length)continue;
  const sec=fsection(fam.labels[language]);sec.f.style.setProperty('--family',fam.color);
  for(const c of cats)sec.row.append(fchip('c:'+c.key,c.labels[language],selected.has(c.key),()=>{if(selected.has(c.key)){selected.delete(c.key);for(const s of SUB_GROUPS[c.key]??[])fx.subs.delete(s);}else selected.add(c.key);},shapeBadge(c)));
  for(const c of cats){
   const subs=SUB_GROUPS[c.key];if(!subs||!selected.has(c.key))continue;
   const depth=node('div','','fdepth');depth.append(node('p',t('fDepth_'+c.key),'fhint'));const row=node('div','','frow');
   for(const s of subs)row.append(fchip('s:'+s,t(subLabelKey(s)),fx.subs.has(s),()=>toggleIn(fx.subs,s)));
   depth.append(row);sec.f.append(depth);
  }
  holder.append(sec.f);
 }
 const dist=fsection(t('fDistricts'));
 dist.row.append(fchip('d:all',t('fAllDistricts'),!fx.districts.size,()=>fx.districts.clear()));
 for(const d of DISTRICTS)dist.row.append(fchip('d:'+d,d,fx.districts.has(d),()=>toggleIn(fx.districts,d)));
 holder.append(dist.f);
 const flags=fsection(t('fConditions'));
 for(const f of FLAG_LIST){const g=node('span','','fglyph');g.innerHTML=glyphSvg(f,{size:20});flags.row.append(fchip('f:'+f,t('flag_'+f),fx.flags.has(f),()=>toggleIn(fx.flags,f),g));}
 holder.append(flags.f,node('p',t('fPinnedNote'),'fnote'));
 updateFilterUi();
 if(focusKey)holder.querySelector<HTMLElement>(`[data-k="${CSS.escape(focusKey)}"]`)?.focus();
}
// arrels-visual-2: category screen (back, big family tile + title, choice tiles, access switch) like Arrels App-Datos-Alimentacion
let famView=true,prevSel=false,famHelp=false;
function renderFam(){
 const has=selected.size>0;if(has&&!prevSel)famView=true;if(!has)famView=false;prevSel=has;
 const on=has&&famView&&$('filters').hidden&&!week.active;
 app.classList.toggle('fam-screen',on);app.classList.toggle('fam-selected',has);
 const box=$('fam-head');box.hidden=!on;$('fam-map').hidden=!on;
 if(!on){box.replaceChildren();return;}
 const keys=config.categories.map(c=>c.key).filter(k=>selected.has(k));const main=categoryFor(keys[0])!;const fam=familyFor(main.family);
 app.style.setProperty('--fam',fam.color);app.style.setProperty('--fam-ink',fam.iconColor);
 const single=keys.length===1;const title=single?main.labels[language]:fam.labels[language];
 box.replaceChildren();
 const back=node('button','','fam-back');back.type='button';back.setAttribute('aria-label',t('famBack'));back.innerHTML=uiIcon('back',22,'#1F1D1A','ui-i');
 back.onclick=()=>{selected.clear();fx.subs.clear();if(chipFlag){fx.flags.delete('addictions');chipFlag=false;}homeView=true;filtersChanged();};
 const hd=node('div','','fam-title');const tile=node('span','','fam-tile');tile.innerHTML=glyphTile(main.key,{size:52,shape:'squircle'});
 const tx=node('div');tx.append(node('h1',title),node('p',t('famSub_'+main.key),'fam-sub'));hd.append(tile,tx);
 const fs=node('fieldset','','fam-choose');
 const subs=single?SUB_GROUPS[main.key]:undefined;
 fs.append(node('legend',subs?t('fDepth_'+main.key):t('famQuestion')));
 const grid=node('div','','fam-grid');
 const tileBtn=(label:string,pressed:boolean,fn:()=>void)=>{const b=node('button','','fam-choice');b.type='button';b.setAttribute('aria-pressed',String(pressed));if(pressed){const c=node('span','','fam-check');c.innerHTML=CHECK;b.append(c);}b.append(label);b.onclick=()=>{fn();filtersChanged();};return b;};
 if(subs)for(const sub of subs)grid.append(tileBtn(t(subLabelKey(sub)),fx.subs.has(sub),()=>toggleIn(fx.subs,sub)));
 else for(const c of config.categories.filter(c=>c.family===main.family))grid.append(tileBtn(c.labels[language],selected.has(c.key),()=>{if(selected.has(c.key)){selected.delete(c.key);for(const x of SUB_GROUPS[c.key]??[])fx.subs.delete(x);}else selected.add(c.key);}));
 fs.append(grid);
 const sw=node('button','','fam-switch');sw.type='button';sw.setAttribute('role','switch');sw.setAttribute('aria-checked',String(fx.direct));
 sw.append(node('span',t('famDirectOnly')),node('span','','fam-knob'));sw.onclick=()=>{fx.direct=!fx.direct;filtersChanged();};
 const help=node('div','','fam-help');const hb=node('button','','fam-help-btn');hb.type='button';hb.setAttribute('aria-expanded',String(famHelp));
 hb.innerHTML=uiIcon('info',20,'#1F1D1A','ui-i');hb.append(node('span',t('famHelpTitle')));
 const chev=node('span','','fam-chev');chev.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';hb.append(chev);
 hb.onclick=()=>{famHelp=!famHelp;renderFam();};help.append(hb);if(famHelp)help.append(node('p',t('famHelpBody')));
 box.append(back,hd,fs,sw,help);
 $('fam-map').textContent=t('famMap');
}
$('fam-map').onclick=()=>{famView=false;mapMode=true;applyViewMode();render();map.invalidateSize({pan:false});};
$('seg-list').onclick=()=>setMapMode(false);$('seg-map').onclick=()=>setMapMode(true);applyViewMode();
function updateFilterUi(){
 const n=activeCount(fx);const badge=$('filters-count');badge.textContent=String(n);badge.hidden=!n;
 $('filters-button').setAttribute('aria-label',t('filters')+(n?` (${t('fActive',{n})})`:''));
 $('f-apply').textContent=t('fApply',{n:shown.length});$<HTMLButtonElement>('reset').disabled=!n;
}
function persistFilters(){
 saveFilters(fx);const h=window.location.hash;if(h.startsWith('#s=')||h==='#sheet')return;
 history.replaceState(null,'',buildHash(fx,hashParam(h,'place'))||window.location.pathname+window.location.search);
}
function syncChips(){for(const id of ['open','direct','more-places'])$(id).closest('label')?.classList.toggle('on',$<HTMLInputElement>(id).checked);} // class fallback for engines without :has
function syncControls(){$<HTMLInputElement>('open').checked=fx.open;$<HTMLInputElement>('direct').checked=fx.direct;syncChips();}
for(const id of ['open','direct','more-places'])$(id).addEventListener('change',syncChips);
function filtersChanged(focusKey?:string){limit=60;syncControls();persistFilters();renderCategories(focusKey);render();}
function applyFilters(next:FilterState){
 selected.clear();for(const v of next.services)selected.add(v);
 for(const k of ['subs','districts','flags'] as const){fx[k].clear();for(const v of next[k] as Set<never>)(fx[k] as Set<never>).add(v);}
 fx.direct=next.direct;fx.open=next.open;fx.near=next.near;syncControls();
}
syncControls();
function setFiltersOpen(open:boolean){
 $('filters').hidden=!open;$('filters-button').setAttribute('aria-expanded',String(open));document.body.classList.toggle('filters-open',open);
 if(open)$('filters').focus();else{$('filters-button').focus();render();}
}
const map=L.map('map',{zoomControl:false,attributionControl:false,preferCanvas:true,fadeAnimation:false,maxZoom:19}).setView(config.center,config.zoom);
L.control.attribution({prefix:false}).addTo(map);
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
let pinnedSet=new Set<Place>(); // lane-d: social services kept despite the filters
let matchingWeek=false,matchingSaved=false;
function render(timeOnly=false){
 if(document.body.classList.contains('sheet-active'))return;
 app.classList.toggle('home-on',homeView);app.classList.toggle('saved-on',savedOnly);homeBox.hidden=!homeView;renderTabbar();
 if(homeView)return;
 const instant=at();
 app.classList.toggle('week-active',week.active);
 $('panel').hidden=week.active;
 renderFam();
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
 if(!timeOnly || matchingSource!==points || matchingWeek!==week.active || matchingSaved!==savedOnly){
  const source=week.active?points.filter(p=>p.properties.source==='arrels-guia'):points;
  const part=partitionPlaces(source,{query:week.active?'':$<HTMLInputElement>('search').value,categories:savedOnly?new Set<string>():selected,direct:!week.active&&!savedOnly&&fx.direct,open:false,at:instant,extra:{subs:fx.subs,districts:fx.districts,flags:fx.flags,near:fx.near?{location}:null}}); // lane-d
  matching=savedOnly?sortPlaces(part.matches,location).filter(p=>savedIds.has(p.properties.id)):[...sortPlaces(part.matches,location),...sortPlaces(part.pinned,location)];pinnedSet=new Set(savedOnly?[]:part.pinned); // social services last
  matchingSource=points;matchingWeek=week.active;matchingSaved=savedOnly;
 }
 const openOnly=week.active||week.picked||fx.open;
 shown=openOnly?matching.filter(p=>state(p).open||pinnedSet.has(p)):matching; // lane-d
 if(week.active){
  week.update(instant,countGuide(points,selected,state),language,t);
  drawPins(matching,p=>state(p).open);
  return;
 }
 {const c=t('count',{n:shown.length});$('count').textContent=c;$('count-m').textContent=c;const note=$('pinned-note');note.hidden=!pinnedSet.size;note.textContent=pinnedSet.size?t('fPinnedNote'):'';updateFilterUi();}$('list').replaceChildren();
 if(!shown.length||shown.every(p=>pinnedSet.has(p)))$('list').append(node('p',t(savedOnly?'savedEmpty':'empty'),'empty')); // lane-d: pinned social services still follow
 for(const p of shown.slice(0,limit)){
  const b=node('article','','place-row');const fam=familyForPlace(p);b.style.setProperty('--family',fam.color);
  const badge=accessBadge(p.properties,t);const save=saveButton(p.properties.name,t,savedIds.has(p.properties.id),on=>setSaved(p.properties.id,on));
  const nameBtn=node('button',p.properties.name,'place-name');nameBtn.type='button';nameBtn.onclick=e=>{e.stopPropagation();openPlace(p);};
  const h=node('h3');h.append(nameBtn);const top=node('div','',badge?'pc-top':'pc-top pc-top-name');if(badge)top.append(badge,save);else top.append(h,save);const addr=node('p','','address');addr.innerHTML=uiIcon('pin',17,'#5E5850','ui-i ui-pin');addr.append(p.properties.address);
  b.append(top,...(badge?[h]:[]),addr,servicePills(p.properties,t));
  const hb=hoursBlock(p,{language,t,instant},3);if(hb)b.append(hb);
  const fl=flagLines(p,t);if(fl)b.append(fl);
  if(isWomenOnly(p)){const wl=node('span','','women-label');wl.innerHTML=glyphSvg('venus',{size:15,color:'#6a2159'});wl.append(t('womenOnlyMark'));b.append(wl);}else if(isMenOnly(p)){const ml=node('span','','men-label women-label');ml.innerHTML=glyphSvg('mars',{size:15,color:'#1f4f6b'});ml.append(t('menOnlyMark'));b.append(ml);}if(pinnedSet.has(p))b.append(node('span',t('alwaysShown'),'pinned-label')); // lane-d
  const estimate=walk(p);if(estimate)b.append(node('span',estimate,'walk'));
  if(!p.geometry)b.append(node('span',t('noCoordinates'),'muted'));
  b.onclick=()=>openPlace(p);$('list').append(b);
 }
 drawPins(shown,undefined,p=>{const h=state(p);return h.known&&h.open;});
 $('more').hidden=shown.length<=limit;
}
$('more').onclick=()=>{limit+=60;render();};
for(const id of ['search','open','direct'])$(id).addEventListener(id==='search'?'input':'change',()=>{limit=60;if(id!=='search'){fx[id as 'open'|'direct']=$<HTMLInputElement>(id).checked;persistFilters();if(!$('filters').hidden)renderCategories();else updateFilterUi();}render();if(currentPlace)fillDetail(currentPlace);}); // lane-d
$('reset').onclick=()=>{applyFilters(defaultFilters());$<HTMLInputElement>('search').value='';$<HTMLInputElement>('pick').checked=false;$('time-controls').hidden=true;limit=60;persistFilters();renderCategories();render();}; // lane-d
$('filters-button').onclick=()=>setFiltersOpen($('filters').hidden);
$('filters-close').onclick=$('f-apply').onclick=()=>setFiltersOpen(false);
$('filters').addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.stopPropagation();setFiltersOpen(false);return;}
 if(e.key!=='Tab')return;
 const items=Array.from($('filters').querySelectorAll<HTMLElement>('button:not(:disabled),input,select,a[href]')).filter(x=>x.offsetParent!==null);const first=items[0],last=items[items.length-1];
 if(e.shiftKey&&(document.activeElement===first||document.activeElement===$('filters'))){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
});
$('expand').onclick=()=>{const expanded=$('panel').classList.toggle('expanded');$('expand').setAttribute('aria-expanded',String(expanded));};
let touchStart:number|null=null;
$('expand').addEventListener('touchstart',e=>{touchStart=e.touches[0].clientY;},{passive:true});
$('expand').addEventListener('touchend',e=>{if(touchStart===null)return;const delta=e.changedTouches[0].clientY-touchStart;if(Math.abs(delta)>30){$('panel').classList.toggle('expanded',delta<0);$('expand').setAttribute('aria-expanded',String(delta<0));}touchStart=null;},{passive:true});
function safeLink(url:string){try{const parsed=new URL(url);return ['https:','http:'].includes(parsed.protocol)?parsed.href:'';}catch{return '';}}
function link(text:string,href:string){const a=node('a',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
// lane-c: place card lives in place-card.ts
function fillDetail(p:Place){
 renderPlaceCard($('detail-body'),{place:p,points,language,t,instant:at(),location,open:q=>openPlace(q),pageUrl:window.location.origin+window.location.pathname+window.location.search,isSaved:id=>savedIds.has(id),onSave:setSaved});
}
function openPlace(p:Place,fromHash=false){
 if(!currentPlace)lastFocus=document.activeElement as HTMLElement;currentPlace=p;fillDetail(p);$('detail-backdrop').hidden=false;
 if(fromHash&&p.geometry)map.panTo([p.geometry.coordinates[1],p.geometry.coordinates[0]],{animate:false}); // tap on a pin: card covers the map, keep the pin where it is
 if(!fromHash)history.replaceState(null,'',buildHash(fx,p.properties.id)); // lane-d
 $('detail').focus({preventScroll:true});
}
function closeDetail(){currentPlace=null;$('detail-backdrop').hidden=true;history.replaceState(null,'',buildHash(fx)||window.location.pathname+window.location.search);lastFocus?.focus();}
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
 if(resourcesEntry.update(hash)){tiles.remove();if(currentPlace){currentPlace=null;$('detail-backdrop').hidden=true;}return;}
 if(volunteerView.update(hash)){tiles.remove();if(currentPlace){currentPlace=null;$('detail-backdrop').hidden=true;}return;}
 if(sheetView.update(hash,guideData || [],language)){
  tiles.remove();
  if(currentPlace){currentPlace=null;$('detail-backdrop').hidden=true;}
  if(!guideData)void loadGuide().then(()=>{if(window.location.hash===hash)resolveHash();}).catch(()=>{if(window.location.hash===hash)sheetView.showGuideError();});
  return;
 }
 if(!map.hasLayer(tiles))tiles.addTo(map);
 map.invalidateSize({pan:false});
 {const f=decodeFilters(hashParam(hash,'f'),serviceKeys);if(f&&!sameFilters(f,fx)){applyFilters(f);saveFilters(fx);renderCategories();}} // lane-d: shared link #f=...
 if(hashParam(hash,'place')||hashParam(hash,'f'))homeView=false;
 render();
 const id=hashParam(hash,'place');if(!id){if(currentPlace)closeDetail();return;}
 const p=points.find(f=>f.properties.id===id||f.properties.aliases?.includes(id));if(p)openPlace(p,true);else if(points.length)notify('unavailable');
}
window.addEventListener('hashchange',resolveHash);
$('locate').onclick=()=>{
 if(!navigator.geolocation){notify('geolocationError');return;}
 navigator.geolocation.getCurrentPosition(position=>{
  location=[position.coords.longitude,position.coords.latitude];userMarker?.remove();userMarker=L.circleMarker([location[1],location[0]],{radius:9,color:'#fff',weight:3,fillColor:'#2F6FDB',fillOpacity:1,className:'you-here'}).addTo(map);
  map.setView([location[1],location[0]],15,{animate:false});render();if(currentPlace)fillDetail(currentPlace);
 },()=>notify('geolocationError'),{enableHighAccuracy:false,timeout:15000,maximumAge:60000});
};
let rawData:ParsedPlaces|undefined;
subscribeOverrides(()=>{if(rawData)adopt(rawData);}); // admin demo: another tab saved an edit
mountNearby({places:()=>points,language:()=>language,location:()=>location,open:p=>openPlace(p),located:c=>{location=c;userMarker?.remove();userMarker=L.circleMarker([c[1],c[0]],{radius:9,color:'#fff',weight:3,fillColor:'#164dcd',fillOpacity:1}).addTo(map);render();}});
function adopt(data:ParsedPlaces,fitToData=false){
 $('notice').hidden=true;
 if(data.skipped)notify('skipped_rows',{n:data.skipped});
 rawData=data;points=applyOverrides(data,loadOverrides());layerCount=points.length;layerToggles.sync();limit=60; // admin demo: public edits from the panel (src/shared/overrides.ts)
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
 // arrels-data: Arrels database is the main layer; the city open data comes as the optional "more places" layer.
 return guideRequest??=Promise.all([readPlaces(new URL('/data/arrels.geojson',window.location.href)),readPlaces(new URL('/data/more.geojson',window.location.href))])
  .then(async([arrels,city])=>{/* district filter: fill missing districts by point-in-polygon */const all=combineLayers(arrels,city);await ensureDistricts(all);return guideData=all;}) .catch(error=>{guideRequest=undefined;throw error;});
}
async function loadPoints(){
 const id=++loadingId;notify('loading');
 try{
  const override=new URLSearchParams(window.location.search).get('data');const url=new URL(override||'/data/points.geojson',window.location.href);
  if(!['https:','http:'].includes(url.protocol))throw new Error('unsupported URL');
  const data=override?await readPlaces(url):selectLayer(await loadGuide(),showMore);if(id!==loadingId)return;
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
// arrels-data: switch between the Arrels layer and Arrels + more places
$<HTMLInputElement>('more-places').checked=showMore;
$('more-places').addEventListener('change',()=>setShowMore($<HTMLInputElement>('more-places').checked));
// lane-e: print layout (src/print.ts) replaces the plain table; "My day" panel (src/route-view.ts)
function printOptions(size:'A4'|'A6'):PrintOptions{
 const url=new URL(window.location.href);url.search='';url.hash='';
 return {items:numberItems(shown,glyphForPlace),size,lang:language,t,url:url.href,title:t('printListTitle'),total:shown.length};
}
$('print').onclick=async()=>{const size=await askPrintSize(t);if(size)await printNow(printOptions(size));};
window.addEventListener('beforeprint',()=>{if(!document.body.classList.contains('sheet-active')&&!document.body.classList.contains('print-mode'))mountPrint(printOptions('A4'));});
createRouteView({map,host:$('map').parentElement!,getPoints:()=>points,getLocation:()=>location,setLocation:c=>{location=c;render();},getLanguage:()=>language,t});
mountDemo({map,host:$('map').parentElement!,getPoints:()=>points,getLanguage:()=>language,t,showMap:()=>showMap(false,true)}); // demo: /?demo=eat-shower
// end lane-e
function connection(){ $('offline').hidden=navigator.onLine; }
window.addEventListener('offline',connection);window.addEventListener('online',connection);connection();
setInterval(()=>{if(!week.picked){render(true);if(currentPlace)fillDetail(currentPlace);}},60000);
// arrels-visual: sheet button joins the chip row; map buttons share one scrolling pill row
$('sheet-button').hidden=true; // the Hoja tab replaces it
document.querySelector('.tools')?.prepend($('more-places').closest('label')!); // data layer toggle lives in the filter panel
const chips=node('div','','map-chips');const mainEl=document.querySelector('main')!;
for(const sel of ['.sm-entry','#week-button','.route-entry','#locate']){const b=mainEl.querySelector(sel);if(b)chips.append(b);}
mainEl.append(chips);mainEl.append(layerToggles.make('map'));
resolveHash();
void loadPoints();
if('serviceWorker' in navigator&&import.meta.env.PROD){
 navigator.serviceWorker.register('/sw.js').catch(()=>notify('offlinePending'));
}
if(new URLSearchParams(window.location.search).has('voids'))void import('./voids-view').then(m=>m.openVoids());
