/**
 * Proves the demo link between panel and app: two pages in one browser context, an edit published in the panel
 * shows live in the open app page (storage event), and a private note never does.
 * Usage: node scripts/demo-admin-live.mjs <base-url> <output-dir>   (set CHROMIUM_PATH if the browser build differs)
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';

const [base, output] = process.argv.slice(2);
if (!base || !output) throw new Error('Usage: node scripts/demo-admin-live.mjs <url> <output-directory>');
const pw = process.env.PW_PATH || '/home/claude/Projects/my-route-hackathon/node_modules/playwright-core';
const {chromium} = createRequire(join(resolve(pw), 'package.json'))(pw);
await mkdir(resolve(output), {recursive: true});
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
const context = await browser.newContext({viewport: {width: 1280, height: 900}, locale: 'es-ES'});
const app = await context.newPage(), panel = await context.newPage();
const errors = [];
for (const p of [app, panel]) p.on('pageerror', e => errors.push(String(e)));
const url = path => new URL(path, base).href;
// textContent, not innerText: the note sits in a collapsed <details> in the card.
const text = () => app.evaluate(() => document.querySelector('#detail-body').textContent);
const shot = (page, name) => page.screenshot({path: join(resolve(output), `final-admin-demo-${name}.png`), animations: 'disabled'});

await panel.goto(url('/admin.html'));
await panel.evaluate(() => { localStorage.setItem('htm-admin-role', 'equipo'); localStorage.removeItem('htm-overrides-v1'); });
const placeId = await panel.evaluate(async () => (await (await fetch('/data/arrels.geojson')).json()).features.find(f => f.properties.name === 'Arrels Fundació' && f.properties.need_hours).properties.id);

// 1. The app shows the place card with the guide data.
await app.goto(url('/#place=' + encodeURIComponent(placeId)));
await app.waitForSelector('#detail-body .pc-notes', {state: 'attached', timeout: 1500}).catch(() => {});
await app.waitForSelector('#detail-body .pc', {timeout: 15000});
const before = await text();
assert(!before.includes('Cierra el domingo por obras'), 'note must not exist yet');

// 2. In the panel: close Sunday, add a PUBLIC note, publish.
await panel.goto(url('/admin.html#/editar/' + encodeURIComponent(placeId)));
await panel.waitForSelector('[data-act="day-toggle"][data-d="6"]');
await panel.click('[data-act="day-toggle"][data-d="6"]');
await panel.fill('#f-note', 'Cierra el domingo por obras');
await panel.click('[data-act="note-public"]');
await panel.click('[data-act="publish"]');
await panel.waitForSelector('#ap-toast.is-on');
await shot(panel, '1-panel-published');

// 3. The app tab (still open, never reloaded) updates by itself.
await app.waitForFunction(() => document.querySelector('#detail-body')?.textContent.includes('Cierra el domingo por obras'), null, {timeout: 8000});
const after = await text();
assert.notEqual(after.replace('Cierra el domingo por obras', ''), before, 'hours should change too');
await app.evaluate(() => document.querySelector('#detail-body details.pc-notes')?.setAttribute('open', ''));
await shot(app, '2-app-updated-public-note');

// 4. A PRIVATE note never appears in the app.
await panel.fill('#f-note', 'Llamar a Marta, tel. interno 000');
await panel.click('[data-act="note-public"]'); // back to private
await panel.click('[data-act="publish"]');
await panel.waitForTimeout(800);
const afterPrivate = await text();
assert(!afterPrivate.includes('Llamar a Marta'), 'private note leaked into the app');
assert(!afterPrivate.includes('Cierra el domingo por obras'), 'old public note should be gone');
await shot(app, '3-app-private-note-hidden');

// 5. Entity role: sending to review does not change the app until the team approves.
await panel.evaluate(() => localStorage.setItem('htm-admin-role', 'entidad'));
await panel.evaluate(id => localStorage.setItem('htm-admin-entity', id), placeId);
await panel.goto(url('/admin.html'));
await panel.reload(); // the role is read at load
await panel.evaluate(h => { location.hash = h; }, '#/editar/' + encodeURIComponent(placeId));
await panel.waitForSelector('#f-note');
await panel.fill('#f-note', 'Ropero solo los martes');
await panel.click('[data-act="send"]');
await panel.waitForTimeout(800);
assert(!(await text()).includes('Ropero solo los martes'), 'pending change must not be shown');
await panel.evaluate(() => localStorage.setItem('htm-admin-role', 'equipo'));
await panel.reload();
await panel.evaluate(() => { location.hash = '#/revision'; });
await panel.waitForSelector('[data-act="rev-approve"]');
await panel.click('[data-act="rev-approve"]');
await app.waitForFunction(() => document.querySelector('#detail-body')?.textContent.includes('Ropero solo los martes'), null, {timeout: 8000});
await shot(app, '4-app-after-approval');
assert.deepEqual(errors, []);
await browser.close();
console.log('demo ok: panel edit -> live app update, private note hidden, review flow');
