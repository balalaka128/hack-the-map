import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

function tileRequest(url:string,cached?:Response){
 const handlers:Record<string,Function>={};
 const opened:string[]=[];
 const fetch=vi.fn().mockRejectedValue(new TypeError('Load failed'));
 const source=readFileSync(new URL('./sw.js',import.meta.url),'utf8').replace('__PRECACHE__','[]');
 runInNewContext(source,{self:{addEventListener:(name:string,fn:Function)=>{handlers[name]=fn;},location:{origin:'https://help-map.test'}},caches:{open:async(name:string)=>{opened.push(name);return{match:async()=>cached};}},URL,Response,fetch});
 let response!:Promise<Response>;let responded=false;
 handlers.fetch({request:new Request(url),respondWith:(value:Promise<Response>)=>{responded=true;response=value;},waitUntil:()=>{}});
 return {response,fetch,responded,opened};
}

const TILE='https://tiles.openfreemap.org/planet/14/8290/6119.pbf';
const FONT='https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf';
const STYLE='https://tiles.openfreemap.org/styles/positron.json';

it('routes OpenFreeMap tiles through the tile cache and returns 503 offline without a cached copy',async()=>{
 const result=tileRequest(TILE);
 expect(result.responded).toBe(true);
 await expect(result.response).resolves.toMatchObject({status:503});
 expect(result.opened).toEqual(['help-map-tiles-v3']);
});
it('routes OpenFreeMap font glyphs through the tile cache',async()=>{
 const result=tileRequest(FONT);
 expect(result.responded).toBe(true);
 await expect(result.response).resolves.toMatchObject({status:503});
});
it('routes the OpenFreeMap style JSON through the tile cache',async()=>{
 const result=tileRequest(STYLE);
 expect(result.responded).toBe(true);
 await expect(result.response).resolves.toMatchObject({status:503});
});
it('serves a cached basemap file offline without a network request',async()=>{
 const cached=new Response('cached tile');const result=tileRequest(TILE,cached);
 expect(result.responded).toBe(true);
 expect(await result.response).toBe(cached);expect(result.fetch).not.toHaveBeenCalled();
});
it('no longer special-cases the old raster tile hosts',()=>{
 const result=tileRequest('https://tile.openstreetmap.org/14/8290/6119.png');
 expect(result.responded).toBe(false);
});
