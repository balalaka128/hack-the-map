/** Record the real phone workflow against an already running Vite preview. */
import assert from 'node:assert/strict';
import {mkdir, writeFile, rename} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {launchPhoneWebKit} from './phone-webkit.mjs';

const [base, output] = process.argv.slice(2);
if (!base || !output) throw new Error('Usage: node scripts/semka-listok.mjs <url> <output-directory>');
const origin = new URL(base);
const folder = resolve(output);
await mkdir(folder, {recursive:true});
const summary = {url:origin.href, viewport:{width:390,height:844}, steps:[], pageErrors:[], consoleErrors:[]};
const pause = (ms=2000) => new Promise(done => setTimeout(done, ms));
let browser, context, page, video, copied;
const loadedTiles = new Map();
const shot = name => join(folder,name+'.png');
const expectText = async (selector, expected) => {
  await page.waitForFunction(([s,text]) => document.querySelector(s)?.textContent.includes(text),[selector,expected]);
};
async function step(id, work) {
  const record = {id,pass:false};
  summary.steps.push(record);
  try {
    record.detail = await work();
    record.scrollWidth = await page.evaluate(() => document.scrollingElement.scrollWidth);
    record.noOverflow = record.scrollWidth <= 390;
    assert(record.noOverflow, 'Horizontal overflow: '+record.scrollWidth);
    await pause();
    if (id !== '12-print-es') {
      await page.screenshot({path:shot(id),fullPage:id==='07-print',animations:'disabled'});
    }
    if (id === '07-print' || id === '12-print-es') {
      // Same A4 content width for both languages, after checking the phone width.
      await page.setViewportSize({width:703,height:1032});
      await page.screenshot({path:shot(id === '07-print' ? 'print' : id),fullPage:true,animations:'disabled'});
      await page.setViewportSize(summary.viewport);
    }
    record.pass = true;
    console.log('PASS',id,record.scrollWidth);
  } catch (err) {
    record.error = err.message;
    await page.screenshot({path:shot(id+'-failure')}).catch(()=>{});
    throw err;
  }
}
async function scrollBoth(selector) {
  return page.evaluate(async selector => {
    const target = selector ? document.querySelector(selector) : document.scrollingElement;
    const end = target.scrollHeight-target.clientHeight;
    if (end<=0) throw new Error('No scrollable results');
    for (const [start,stop] of [[0,end],[end,0]]) {
      // Read the sheet on the way down, then retrace it. The map list is a skim.
      const duration = selector ? (start ? 4500 : 6500) : end/(start ? 300 : 100)*1000;
      const since = performance.now();
      await new Promise(resolve => {
        function move(now) {
          const progress = Math.min(1,(now-since)/duration);
          target.scrollTop = Math.round(start+(stop-start)*progress);
          if (progress===1) resolve(); else requestAnimationFrame(move);
        }
        requestAnimationFrame(move);
      });
      await new Promise(r=>setTimeout(r,start ? 500 : 1700));
    }
    return end;
  }, selector);
}
const phoneOptions = {
  viewport:summary.viewport, deviceScaleFactor:2, isMobile:true, hasTouch:true,
  locale:'en', timezoneId:'Europe/Madrid'
};
async function routeTiles(ctx) {
  // Linux WebKit lacks a GIO TLS module. Replay the real basemap responses:
  // vector tiles, font glyphs, sprites and the style JSON from OpenFreeMap.
  await ctx.route(/^https:\/\/tiles\.openfreemap\.org\//, async route => {
    const url = route.request().url();
    if (!loadedTiles.has(url)) {
      const response = await route.fetch({headers:{'User-Agent':'Arrels help map / phone preview'},timeout:20000});
      assert(response.ok(), 'Basemap HTTP '+response.status());
      loadedTiles.set(url,{body:(await response.body()).toString('base64'),type:response.headers()['content-type']||'application/octet-stream'});
    }
    const cached = loadedTiles.get(url);
    await route.fulfill({contentType:cached.type,body:Buffer.from(cached.body,'base64')});
  });
}
async function waitTiles(p) {
  // The vector basemap renders into one canvas; the app reports readiness itself.
  await p.waitForFunction(()=>
    document.body.dataset.mapReady==='1' && document.body.dataset.pinsReady==='1'
  );
}
const weekActive = p => p.waitForFunction(()=>
  document.querySelector('#app').classList.contains('week-active') && document.body.dataset.pinsReady==='1'
);
async function visitMapViews() {
  // Worker fetches cannot be intercepted in WebKit. Visit the actual overview
  // and fitted guide viewport once to collect their tile responses for replay.
  const warm = await browser.newContext({...phoneOptions,serviceWorkers:'block'});
  try {
    await routeTiles(warm);
    const p = await warm.newPage();
    await p.goto(origin.href,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.body.dataset.pinsReady==='1');
    await waitTiles(p);
    // The recorded map is reopened from a freshly loaded sheet, which refetches
    // the basemap for the returned views before replay covers the reload.
    const sample = new URL(origin);
    sample.hash = 's=ar.1.food,rest,hygiene.2026-11-22';
    await p.goto(sample.href);
    await p.reload();
    await p.locator('#sheet-map').tap();
    await waitTiles(p);
    await p.locator('#week-button').tap();
    await weekActive(p);
    await waitTiles(p);
    await p.locator('#week-button').tap();
    await p.waitForFunction(()=>document.body.dataset.pinsReady==='1');
    await waitTiles(p);
  } finally {await warm.close();}
}
try {
  browser = await launchPhoneWebKit();
  await visitMapViews();
  context = await browser.newContext({...phoneOptions,recordVideo:{dir:folder,size:summary.viewport}});
  await routeTiles(context);
  await context.addInitScript(() => {
    localStorage.setItem('language','en');
    Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
    // Observe the application's successful copy, including WebKit's legacy
    // copy command. Reading the system clipboard would require a paste gesture.
    const clipboard = navigator.clipboard;
    if (clipboard) {
      const original = clipboard.writeText.bind(clipboard);
      clipboard.writeText = async value => { await original(value); window.copiedSheetUrl = value; };
    }
    document.addEventListener('copy', () => {
      const field = document.activeElement;
      if (field instanceof HTMLTextAreaElement) window.copiedSheetUrl = field.value;
    });
  });
  page = await context.newPage();
  video = page.video();
  page.setDefaultTimeout(12000);
  page.on('console', msg => {
    if (msg.type()==='error') summary.consoleErrors.push({
      step:summary.steps.at(-1)?.id, message:msg.text(), url:msg.location().url
    });
  });
  page.on('pageerror', err => summary.pageErrors.push(err.message));
  await step('01-map', async () => {
    await page.goto(origin.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.body.dataset.pinsReady==='1');
    await waitTiles(page);
    // Intercepted HTTPS responses bypass the worker on first load. Retain
    // the tiles of both visited views for the return trip after the offline reload.
    await page.evaluate(async entries => {
      const cache = await caches.open('help-map-tiles-v2');
      for (const [url, data] of entries) {
        const bytes = Uint8Array.from(atob(data), c=>c.charCodeAt(0));
        await cache.put(url,new Response(bytes,{headers:{'Content-Type':'image/png'}}));
      }
    }, [...loadedTiles]);
    return {places:await page.locator('#count').innerText(),visitedTiles:loadedTiles.size};
  });
  await step('02-make-sheet', async () => {
    await page.getByRole('button',{name:'Make a sheet'}).tap();
    await page.locator('#sheet-language-es').waitFor();
    assert.equal(await page.locator('#sheet-area option').count(),73);
    assert.equal(await page.locator('#sheet-area optgroup').count(),10);
  });
  await step('03-arabic', async () => {
    await page.locator('#sheet-language-ar').tap();
    assert.equal(await page.locator('#sheet-preview').getAttribute('dir'),'rtl');
    assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  });
  await step('04-el-raval', async () => {
    await page.locator('#sheet-area').tap();
    await pause(600);
    await page.locator('#sheet-area').selectOption({label:'el Raval'});
    assert.equal(await page.locator('#sheet-area').inputValue(),'1');
  });
  await step('05-needs', async () => {
    for (const need of ['food','rest']) assert.equal(await page.locator('#sheet-need-'+need).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#sheet-drug-use').isChecked(),false);
    await page.locator('#sheet-need-hygiene').tap();
    assert.equal(await page.locator('#sheet-need-hygiene').getAttribute('aria-pressed'),'true');
  });
  await step('06-preview-rtl', async () => {
    await page.locator('#sheet-preview').evaluate(e=>e.scrollIntoView({block:'start'}));
    assert.equal(await page.locator('.sheet-day').count(),3);
    assert(await page.locator('.daily-windows').count()>0);
    return (await page.locator('.daily-windows').allTextContents()).slice(0,6);
  });
  await step('07-print', async () => {
    await page.emulateMedia({media:'print'});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert(await page.locator('#sheet-share').isHidden());
    assert(await page.locator('#map').isHidden());
    assert(await page.locator('.sheet-papers').isVisible());
    // The first group is food for this fixed selection. Capture the printed
    // names and conditions alongside the screenshot, in the order shown.
    const foodDays = await page.locator('.sheet-day').evaluateAll(days => days.map(day => ({
      date:day.querySelector('time').dateTime,
      food:[...day.querySelector('.day-need').querySelectorAll('.sheet-place')].map(row => ({
        name:row.querySelector('strong').textContent, hours:row.querySelector('.daily-windows').textContent,
        access:[...row.querySelectorAll('.sheet-access')].map(line=>line.textContent)
      }))
    })));
    for (const {food} of foodDays) {
      for (const row of food) {
        assert(!/(?:CAS\s*[–-]?\s*Baluard|Àmbit Prevenció)/iu.test(row.name));
        if (row.name==='Menjador social del Paral·lel') assert(row.access.includes('بدون إحالة: 3 أيام في السنة كحد أقصى'));
      }
    }
    return foodDays;
  });
  await page.emulateMedia({media:'screen'});
  await step('08-shared-offline', async () => {
    await page.locator('#sheet-share').tap();
    await expectText('.sheet-toast','Link copied');
    copied = await page.evaluate(()=>window.copiedSheetUrl);
    assert.match(copied,/#s=ar\.1\.food,rest,hygiene\.\d{4}-\d{2}-\d{2}$/);
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.goto(copied,{waitUntil:'domcontentloaded'});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('body.sheet-readonly .daily-windows').first().waitFor();
    assert.equal(await page.locator('.sheet-controls').count(),0);
    assert.equal(await page.locator('#sheet-preview').getAttribute('lang'),'ar');
    return copied;
  });
  await step('09-read-sheet', async () => {
    const distance = await scrollBoth('');
    await context.setOffline(false);
    return {scrollDistance:distance};
  });
  await step('10-sunday', async () => {
    await page.locator('#sheet-map').tap();
    await page.locator('#week-button').tap();
    const range = page.locator('#week-range');
    await range.waitFor();
    await weekActive(page);
    await waitTiles(page);
    assert(await page.locator('#panel').isHidden());
    assert.notEqual(await page.evaluate(()=>document.body.dataset.weekFaded),undefined);
    const start = Number(await range.inputValue());
    const end = 318; // 6*48 + 15*2
    const box = await range.boundingBox();
    const x = slot => box.x+8+slot/335*(box.width-16);
    const y = box.y+box.height/2;
    let weekdayPreview;
    if (Math.abs(start-end) < 24) {
      // On a Sunday shoot the two endpoints can be minutes apart. Show a
      // working-day comparison first, then start the timed drag from real Now.
      await page.mouse.click(x(4*48+23),y);
      await expectText('#week-summary','Friday');
      weekdayPreview = await page.locator('#week-summary').innerText();
      await pause();
      await page.locator('#week-now').tap();
      await page.waitForFunction(()=>document.querySelector('#week-now').getAttribute('aria-pressed')==='true');
      await pause();
    }
    await page.mouse.move(x(start),y);
    await page.mouse.down();
    const dragStart = performance.now();
    const frames = 100;
    for (let i=1;i<=frames;i++) {
      await pause(Math.max(0,dragStart+8000*i/frames-performance.now()));
      await page.mouse.move(x(start+(end-start)*i/frames),y);
    }
    await page.mouse.up();
    // On a narrow track multiple half-hours can occupy the same CSS pixel.
    // Finish the last fractional pixel with native range keyboard events.
    let final = Number(await range.inputValue());
    if (Math.abs(final-end)>6) throw new Error('Range drag did not reach Sunday: '+final);
    for (let i=0;i<Math.abs(final-end);i++) await range.press(final>end?'ArrowLeft':'ArrowRight');
    await expectText('#week-label','Sunday 15:00');
    assert.equal(await page.locator('#time').inputValue(),'15:00');
    assert.equal(await page.locator('#day').inputValue(),'0');
    assert(await page.locator('#pick').isChecked());
    const faded = Number(await page.evaluate(()=>document.body.dataset.weekFaded||'0'));
    assert(faded>0,'no faded pins in week view');
    return {label:await page.locator('#week-label').innerText(), weekdayPreview, faded,
      dragSeconds:Math.round((performance.now()-dragStart)/100)/10};
  });
  await step('11-place-list', async () => {
    await page.locator('#week-button').tap();
    await page.locator('#panel').waitFor();
    await page.waitForFunction(()=>document.body.dataset.pinsReady==='1');
    const distance = await scrollBoth('#list');
    return {scrollDistance:distance, places:await page.locator('#count').innerText()};
  });
  await step('12-print-es', async () => {
    const spanish = new URL(copied);
    spanish.hash = spanish.hash.replace(/^#s=ar\./,'#s=es.');
    await page.goto(spanish.href,{waitUntil:'domcontentloaded'});
    await page.locator('#sheet-preview[lang="es"] .sheet-place').first().waitFor();
    await page.emulateMedia({media:'print'});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert(await page.locator('#map').isHidden());
  });
} catch (error) {
  summary.error = error.message;
  console.error(error);
} finally {
  await context?.close();
  if (video) await rename(await video.path(),join(folder,'video.webm'));
  await browser?.close();
  summary.ok = summary.steps.length===12 && summary.steps.every(step=>step.pass)
    && !summary.error && !summary.pageErrors.length && !summary.consoleErrors.length;
  await writeFile(join(folder,'results.json'),JSON.stringify(summary,null,2)+'\n');
  if (!summary.ok) process.exitCode=1;
}
