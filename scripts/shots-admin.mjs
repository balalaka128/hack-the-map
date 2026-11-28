/** Screenshots of the five admin panel screens at 1280 and 390 (Chromium). Usage: node scripts/shots-admin.mjs <base-url> <output-dir> */
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';

const [base, output] = process.argv.slice(2);
if (!base || !output) throw new Error('Usage: node scripts/shots-admin.mjs <url> <output-directory>');
const pw = process.env.PW_PATH || '/home/claude/Projects/my-route-hackathon/node_modules/playwright-core';
const {chromium} = createRequire(join(resolve(pw), 'package.json'))(pw);
const folder = resolve(output);
await mkdir(folder, {recursive: true});
const executablePath = process.env.CHROMIUM_PATH || undefined; // set when the installed browser build differs from playwright-core's
const browser = await chromium.launch({executablePath});
const errors = [];
const sizes = [[1280, 900], [390, 844]];
const screens = [
  ['entidades', '#/entidades', 'equipo'],
  ['editar', '#/editar/', 'equipo'],
  ['revision', '#/revision', 'equipo'],
  ['entidad', '#/entidad', 'entidad'],
  ['usuarios', '#/usuarios', 'admin']
];
for (const [width, height] of sizes) {
  const context = await browser.newContext({viewport: {width, height}, locale: 'es-ES'});
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(new URL('/admin.html', base).href);
  await page.waitForSelector('.ap-table tbody tr');
  const id = await page.evaluate(async () => (await (await fetch('/data/arrels.geojson')).json()).features.find(f => /Hospital de Campanya de Santa Anna/.test(f.properties.name)).properties.id);
  for (const [name, hash, role] of screens) {
    await page.evaluate(r => { localStorage.setItem('htm-admin-role', r); }, role);
    if (name === 'revision') await page.evaluate(() => localStorage.setItem('htm-admin-role', 'equipo'));
    await page.goto(new URL('/admin.html', base).href + (name === 'editar' ? hash + encodeURIComponent(id) : hash));
    await page.reload();
    await page.waitForSelector('.ap-page h1');
    if (name === 'revision' && await page.$('[data-act="seed-review"]')) { await page.click('[data-act="seed-review"]'); await page.waitForSelector('.ap-queue-item'); }
    if (name === 'entidad') { await page.waitForSelector('.ap-svc-row'); }
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) errors.push(`${name}@${width}: horizontal overflow ${overflow}px`);
    await page.screenshot({path: join(folder, `final-admin-${name}-${width}.png`), fullPage: name !== 'entidades', animations: 'disabled'});
  }
  await context.close();
}
await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; } else console.log('ok');
