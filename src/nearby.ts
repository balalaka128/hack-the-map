import { glyphTile } from './icons';
import './nearby.css';
import dict from './i18n/nearby.json';
import { distance } from './data';
import { placeHours, type HoursState } from './hours';
import { categoryForPlace } from './config';
import type { Coordinate, Place } from './types';

export interface NearbyItem { place:Place; meters:number; state:HoursState }

/** Open places with coordinates, nearest first (ties by name). Unknown hours are never "open". */
export function nearbyOpen(places:Place[],origin:Coordinate,instant:Date,max=8,stateOf=(p:Place)=>placeHours(p,instant)):NearbyItem[] {
 const items:NearbyItem[]=[];
 for(const place of places){
  if(!place.geometry)continue;
  const state=stateOf(place);
  if(!state.known||!state.open)continue;
  items.push({place,meters:distance(origin,place.geometry.coordinates),state});
 }
 items.sort((a,b)=>a.meters-b.meters||a.place.properties.name.localeCompare(b.place.properties.name));
 return items.slice(0,max);
}

/** Mean position of mapped places per district, for people without geolocation. */
export function districtCentres(places:Place[]):Map<string,Coordinate> {
 const sums=new Map<string,[number,number,number]>();
 for(const p of places){
  const name=p.properties.district;if(!name||!p.geometry)continue;
  const s=sums.get(name)??[0,0,0];s[0]+=p.geometry.coordinates[0];s[1]+=p.geometry.coordinates[1];s[2]++;sums.set(name,s);
 }
 return new Map([...sums].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,s])=>[k,[s[0]/s[2],s[1]/s[2]] as Coordinate]));
}

export interface NearbyContext {
 places:()=>Place[]; language:()=>string; location:()=>Coordinate|null;
 located:(c:Coordinate)=>void; open:(p:Place)=>void; now?:()=>Date;
}
type Dict=Record<string,string>;
const words=(lang:string):Dict=>(dict as Record<string,Dict>)[lang]??dict.en;
const fill=(text:string,values:Record<string,string>)=>Object.entries(values).reduce((s,[k,v])=>s.split(`{${k}}`).join(v),text);
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
const SVG=`<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" focusable="false"><defs><linearGradient id="nbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfe9dc"/></linearGradient></defs><path d="M16 29S5.5 19.4 5.5 12.2A10.5 10.5 0 0 1 26.5 12.2C26.5 19.4 16 29 16 29Z" fill="url(#nbg)" stroke="#0e3d30" stroke-width="1.6"/><circle cx="16" cy="12.4" r="5.6" fill="#1f9d6b" stroke="#0e3d30" stroke-width="1.2"/><path d="M13.2 12.5l2.1 2.2 3.8-4.3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function mountNearby(ctx:NearbyContext):void {
 const host=document.querySelector('main')??document.body;
 const button=el('button','nearby-button');button.id='nearby';button.type='button';
 const icon=el('span','nearby-icon');icon.innerHTML=SVG;const label=el('span','nearby-label');button.append(icon,label);
 const backdrop=el('div','nearby-backdrop');backdrop.hidden=true;
 const sheet=el('section','nearby-sheet');sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.tabIndex=-1;
 const head=el('div','nearby-head');const title=el('h2','nearby-title');title.id='nearby-title';sheet.setAttribute('aria-labelledby','nearby-title');
 const close=el('button','nearby-close','×');close.type='button';head.append(title,close);
 const info=el('p','nearby-info');info.setAttribute('role','status');const picker=el('div','nearby-picker');const list=el('div','nearby-list');
 sheet.append(head,info,picker,list);backdrop.append(sheet);host.append(button);document.body.append(backdrop);
 let requestId=0;let from='';

 const sync=()=>{
  const lang=ctx.language(),w=words(lang),rtl=lang==='ar'||lang==='ur';
  label.textContent=w.button;title.textContent=w.title;close.setAttribute('aria-label',w.close);
  backdrop.dir=rtl?'rtl':'ltr';backdrop.lang=lang;
 };
 const meters=(m:number)=>new Intl.NumberFormat(ctx.language(),m<1000?{style:'unit',unit:'meter',maximumFractionDigits:0}:{style:'unit',unit:'kilometer',maximumFractionDigits:1}).format(m<1000?Math.round(m/10)*10:m/1000);
 const minutes=(m:number)=>new Intl.NumberFormat(ctx.language(),{style:'unit',unit:'minute',unitDisplay:'short'}).format(Math.max(1,Math.round(m/80)));
 const show=(origin:Coordinate)=>{
  const w=words(ctx.language()),now=(ctx.now??(()=>new Date()))();
  const items=nearbyOpen(ctx.places(),origin,now);
  list.replaceChildren();info.textContent=from?fill(w.from,{d:from}):'';
  if(!items.length){info.textContent=w.none;picker.hidden=false;return;}
  for(const {place,meters:m,state} of items){
   const row=el('button','nearby-row');row.type='button';const c=categoryForPlace(place);
   const time=state.next?new Intl.DateTimeFormat(ctx.language(),{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'}).format(state.next):'';
   row.append((()=>{const i=el('span','nearby-cat');i.innerHTML=glyphTile(c?.key??'info',{size:30,shape:'squircle'});return i;})(),el('strong','nearby-name',place.properties.name),el('span','nearby-dist',`${meters(m)} · ${minutes(m)}`),el('span','nearby-open',time?fill(w.until,{time}):w.now));
   row.onclick=()=>{close.click();ctx.open(place);};list.append(row);
  }
 };
 const buildPicker=()=>{
  const w=words(ctx.language());picker.replaceChildren();
  const centres=districtCentres(ctx.places());
  const select=el('select','nearby-select');select.setAttribute('aria-label',w.pick);
  const first=el('option','',w.pick+'…');first.value='';select.append(first);
  for(const name of centres.keys()){const o=el('option','',name);o.value=name;select.append(o);}
  select.onchange=()=>{const c=centres.get(select.value);if(c){from=select.value;show(c);}};
  const retry=el('button','nearby-retry',w.retry);retry.type='button';retry.onclick=()=>void start(true);
  picker.append(select,retry);
 };
 async function start(fresh=false){
  const id=++requestId,w=words(ctx.language());from='';
  list.replaceChildren();picker.hidden=true;buildPicker();
  const known=fresh?null:ctx.location();
  if(known){show(known);return;}
  info.textContent=w.locating;
  const got=await new Promise<Coordinate|null>(resolve=>{
   if(!navigator.geolocation){resolve(null);return;}
   navigator.geolocation.getCurrentPosition(p=>resolve([p.coords.longitude,p.coords.latitude]),()=>resolve(null),{enableHighAccuracy:false,timeout:12000,maximumAge:60000});
  });
  if(id!==requestId)return;
  if(!got){info.textContent=w.noGeo;picker.hidden=false;return;}
  ctx.located(got);show(got);
 }
 let focus:HTMLElement|null=null;
 button.onclick=()=>{focus=button;sync();backdrop.hidden=false;sheet.focus();void start();};
 close.onclick=()=>{requestId++;backdrop.hidden=true;focus?.focus();};
 backdrop.onclick=e=>{if(e.target===backdrop)close.click();};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!backdrop.hidden)close.click();});
 sync();
 // Keep the label in step with the language selector without touching main.ts logic.
 document.getElementById('language')?.addEventListener('change',()=>{sync();if(!backdrop.hidden)void start();});
}
