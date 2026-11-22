/** Standalone phone acceptance check. Does not install anything or enter builds.
 * CHECK_PHONE_LOCAL_ONLY=1 prevents external requests (including worker fetches).
 * In this mode step a cannot pass its live-tile assertion unless already cached.
 */
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import assert from 'node:assert/strict';
const [url,output='data/out/phone-check']=process.argv.slice(2);
if(!url){console.error('Usage: node scripts/check-phone.mjs <url> [output-directory]');process.exit(1);}
const directory=resolve(output);await mkdir(directory,{recursive:true});
const root=new URL(url);const localOnly=process.env.CHECK_PHONE_LOCAL_ONLY==='1';
const results=[];let browser,context,page;const errors=[];const runtimeErrors=[];
const steps=['a','b','c','d','e','f','g','h','i','j','k'];
async function step(id,fn){
 let detail='';let passed=false;
 try{detail=await fn()||'';passed=true;}catch(error){detail=error.message||String(error);}
 if(page)try{await page.screenshot({path:join(directory,`${id}.png`),fullPage:id!=='k',timeout:10000});}catch(error){passed=false;detail+=` Screenshot: ${error.message}`;}
 results.push({step:id,status:passed?'PASS':'FAIL',detail});console.log(`${passed?'PASS':'FAIL'} ${id} ${detail}`);
}
const count=async()=>Number((await page.locator('#count').innerText()).replace(/[^0-9]/g,''));
const waitCount=async predicate=>{await page.waitForFunction(predicate,undefined,{timeout:15000});return count();};
async function filters(open){const hidden=await page.locator('#filters').isHidden();if(hidden===open)await page.locator('#filters-button').tap();}
async function closeDetail(){if(await page.locator('#detail-backdrop').isVisible())await page.locator('#detail-close').tap();}
async function chooseFile(path,expected){
 await filters(true);await page.locator('#file').setInputFiles(path);await page.waitForFunction(n=>Number(document.querySelector('#count').textContent.replace(/[^0-9]/g,''))===n,expected);
 await filters(false);assert.equal(await count(),expected);
}
let initialCount=0;
try{
 const path=process.env.PW_PATH||'/home/claude/Projects/my-route-hackathon/node_modules/playwright-core';
 const libraries=join(homedir(),'tools/webkit-libs');
 try {
  process.env.LD_LIBRARY_PATH=[process.env.LD_LIBRARY_PATH,(await readFile(join(libraries,'ld-path.txt'),'utf8')).trim()].filter(Boolean).join(':');
  Object.assign(process.env,{__EGL_VENDOR_LIBRARY_DIRS:join(libraries,'root/usr/share/glvnd/egl_vendor.d'),LIBGL_ALWAYS_SOFTWARE:'1',EGL_PLATFORM:'surfaceless'});
 } catch(error){if(error.code!=='ENOENT')throw error;}
 process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS='1';
 const require=createRequire(join(resolve(path),'package.json'));
 const {webkit}=require(path);
 const launch={headless:true,...(localOnly?{proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'}}:{})};
 if(process.env.LIBGL_ALWAYS_SOFTWARE==='1'){
  const base=resolve(dirname(webkit.executablePath()),'minibrowser-wpe');
  launch.executablePath=resolve(base,'bin/MiniBrowser');
  launch.env={...process.env,LD_LIBRARY_PATH:[resolve(base,'lib'),resolve(base,'sys/lib'),process.env.LD_LIBRARY_PATH].join(':'),WEBKIT_EXEC_PATH:resolve(base,'bin'),WEBKIT_INJECTED_BUNDLE_PATH:resolve(base,'lib'),WEBKIT_INSPECTOR_RESOURCES_PATH:resolve(base,'share'),WEBKIT_FORCE_COMPLEX_TEXT:'1'};
 }
 browser=await webkit.launch(launch);
 context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,locale:'en',timezoneId:'Europe/Madrid',geolocation:{latitude:41.3870,longitude:2.1700},permissions:['geolocation'],recordVideo:{dir:directory,size:{width:390,height:844}}});
 if(localOnly)await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===root.origin||u.protocol==='data:'?route.continue():route.abort('blockedbyclient');});
 await context.addInitScript(()=>localStorage.setItem('language','en'));
 page=await context.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',error=>{errors.push(error.message);runtimeErrors.push(error.message);});page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 await step('a',async()=>{
  await page.goto(root.href,{waitUntil:'domcontentloaded'});
  await waitCount(()=>Number(document.querySelector('#count')?.textContent.replace(/[^0-9]/g,''))>1000);
  initialCount=await count();
  await page.waitForFunction(()=>[...document.querySelectorAll('.leaflet-marker-pane .place-cluster, .leaflet-marker-pane .place-pin')].some(marker=>{const bounds=marker.getBoundingClientRect();return bounds.width>0&&bounds.height>0;}));
  await page.waitForFunction(()=>[...document.querySelectorAll('img.leaflet-tile-loaded')].filter(i=>i.complete&&i.naturalWidth>=128).length>=4,undefined,{timeout:localOnly?3000:20000});
  assert.equal(errors.length,0,errors.join('\n'));return `${initialCount} places; ≥4 tiles; no page errors`;
 });
 await step('b',async()=>{
  await filters(true);await page.locator('#open').check();const n=await count();assert(n>0&&n<initialCount,`count ${n}, initial ${initialCount}`);await filters(false);return `${n} open`;
 });
 await step('c',async()=>{
  await page.locator('#open').uncheck();await page.locator('#search').fill('Paral·lel');await page.locator('.place-row').first().tap();
  assert(await page.locator('#detail-backdrop').isVisible());assert(new URL(page.url()).hash.startsWith('#place='));
  assert.equal(await page.locator('#detail .routes h2').innerText(),'Directions');
  assert(await page.locator('#detail a[href*="google.com/maps/dir"]').count());assert(await page.locator('#detail a[href*="openstreetmap.org/directions"]').count());
 });
 await step('d',async()=>{await closeDetail();await filters(false);await page.locator('#locate').tap();await page.getByText(/min walk/).first().waitFor();});
 await step('e',async()=>{
  await page.locator('#search').fill('');await page.locator('#open').uncheck();const before=await count();await filters(true);
  await page.locator('#pick').check();await page.locator('#day').selectOption('0');await page.locator('#time').fill('15:00');await page.locator('#time').dispatchEvent('change');
  const after=await count();assert(after>0&&after!==before,`count before ${before}, after ${after}`);await filters(false);return `${before} → ${after}`;
 });
 await step('f',async()=>{await page.locator('#language').selectOption('ar');assert.equal(await page.locator('html').getAttribute('dir'),'rtl');});
 await step('g',async()=>{
  await page.locator('#language').selectOption('en');await filters(true);await page.locator('#reset').tap();
  const base='/home/claude/Projects/events/hackathons/hack-the-map-2026/proverka';
  await chooseFile(join(base,'test-points.csv'),4);await page.screenshot({path:join(directory,'g-csv.png'),fullPage:true});
  await chooseFile(join(base,'test-points.geojson'),2);return 'CSV: 4; GeoJSON: 2';
 });
 await step('h',async()=>{
  const target=new URL(root);target.search='';target.hash='';target.searchParams.set('data','/data/points.geojson');await page.goto(target.href,{waitUntil:'domcontentloaded'});
  await waitCount(()=>Number(document.querySelector('#count')?.textContent.replace(/[^0-9]/g,''))>1000);
  await page.waitForFunction(()=>!!navigator.serviceWorker?.controller,undefined,{timeout:20000});return `${await count()} places`;
 });
 await step('i',async()=>{
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});await page.locator('.place-row').first().waitFor();
  assert(await count()>1000);assert(await page.locator('#offline').isVisible());assert((await page.locator('#offline').innerText()).includes('Offline'));
 });
 await step('j',async()=>{await page.setViewportSize({width:360,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'horizontal overflow');});
 await step('k',async()=>{
  await page.setViewportSize({width:794,height:1123});await page.emulateMedia({media:'print'});await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  assert(await page.locator('#print-table').isVisible());assert(await page.locator('#print-table tbody tr').count()>0);
 });
}catch(error){
 console.error(`FAIL setup ${error.message}`);
 for(const id of steps)if(!results.some(r=>r.step===id)){results.push({step:id,status:'FAIL',detail:`Not run: ${error.message}`});console.log(`FAIL ${id} not run (setup failed)`);}
}finally{
 if(context)await context.close();if(browser)await browser.close();
 await writeFile(join(directory,'results.json'),JSON.stringify({url:root.href,localOnly,results,consoleErrors:errors,runtimeErrors},null,2));
 if(runtimeErrors.length)console.error(`FAIL runtime ${runtimeErrors.join('; ')}`);
 if(results.some(r=>r.status==='FAIL')||results.length!==steps.length||runtimeErrors.length)process.exitCode=1;
}
