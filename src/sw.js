/* Generated version and asset manifest are injected after the Vite build. */
const VERSION='__VERSION__';
const SHELL='help-map-shell-'+VERSION;
const DATA='help-map-data-'+VERSION;
const TILES='help-map-tiles-v3';
const PRECACHE=__PRECACHE__;
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{const cache=await caches.open(SHELL);await cache.addAll(PRECACHE);await self.skipWaiting();})());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('help-map-')&&![SHELL,DATA,TILES].includes(name))await caches.delete(name);await self.clients.claim();})());
});
async function store(cache,request,response,max){
 if(!(response.ok||response.type==='opaque'))return;
 try{await cache.put(request,response);const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-max)))await cache.delete(key);}catch{/* Storage quota must never prevent viewing a place. */}
}
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET')return;
 const url=new URL(request.url);
 // OpenFreeMap basemap: vector tiles, font glyphs, sprites and the style
 // JSON all live on one host and share one LRU cache. The v3 cache name
 // drops the old raster cache on activation.
 const tile=url.hostname==='tiles.openfreemap.org';
 if(tile){event.respondWith((async()=>{const cache=await caches.open(TILES);const saved=await cache.match(request);if(saved)return saved;try{const response=await fetch(request);event.waitUntil(store(cache,request,response.clone(),120));return response;}catch{return new Response(null,{status:503,statusText:'Tile unavailable',headers:{'Cache-Control':'no-store'}});}})());return;}
 if(request.mode==='navigate'&&url.origin===self.location.origin){event.respondWith((async()=>{try{return await fetch(request);}catch{return await caches.match('/')||Response.error();}})());return;}
 if(url.origin===self.location.origin&&url.pathname.startsWith('/assets/')){event.respondWith((async()=>await caches.match(request)||fetch(request))());return;}
 // Same-origin data only; arbitrary ?data URLs remain browser requests and
 // are not silently retained. Uploaded files and geolocation stay in memory.
 if(url.origin===self.location.origin&&/\.(geojson|csv|json)$/.test(url.pathname)){
  event.respondWith((async()=>{const cache=await caches.open(DATA);try{const response=await fetch(request);if(!response.ok)throw new Error('HTTP');event.waitUntil(store(cache,request,response.clone(),8));return response;}catch{return await cache.match(request)||await caches.match(request)||Response.error();}})());
 }
});
