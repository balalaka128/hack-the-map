import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

function tileRequest(cached?:Response){
 const handlers:Record<string,Function>={};
 const fetch=vi.fn().mockRejectedValue(new TypeError('Load failed'));
 const source=readFileSync(new URL('./sw.js',import.meta.url),'utf8').replace('__PRECACHE__','[]');
 runInNewContext(source,{self:{addEventListener:(name:string,fn:Function)=>{handlers[name]=fn;}},caches:{open:async()=>({match:async()=>cached})},URL,Response,fetch});
 let response!:Promise<Response>;
 handlers.fetch({request:new Request('https://tile.openstreetmap.org/14/8290/6119.png'),respondWith:(value:Promise<Response>)=>{response=value;},waitUntil:()=>{}});
 return {response,fetch};
}
it('handles a failed uncached tile without an unhandled worker rejection',async()=>{
 await expect(tileRequest().response).resolves.toMatchObject({status:503});
});
it('serves a cached tile offline without a network request',async()=>{
 const cached=new Response('cached tile');const result=tileRequest(cached);
 expect(await result.response).toBe(cached);expect(result.fetch).not.toHaveBeenCalled();
});
