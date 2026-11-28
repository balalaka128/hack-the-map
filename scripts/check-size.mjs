import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
function walk(dir){return readdirSync(dir).flatMap(name=>statSync(`${dir}/${name}`).isDirectory()?walk(`${dir}/${name}`):[`${dir}/${name}`]);}
// Count the complete offline precache, including points, area centroids and the staff gaps report.
// The demo admin panel (admin.html and the `admin-*` assets) is a separate page for staff on a desktop browser.
// It is never part of the phone's offline download (scripts/build-sw.mjs leaves it out too), so it is not counted.
const adminAsset=p=>p==='dist/admin.html'||p.startsWith('dist/assets/admin-')||p==='dist/demo.html'||p==='dist/organizers.html'||p.startsWith('dist/assets/demo-'); // demo.html is the projector page for the room (QR to /?demo=...), not for phones
const files=walk('dist').filter(p=>!adminAsset(p)).filter(p=>!p.startsWith('dist/data/')||['more.geojson','arrels.geojson','areas.json','gaps.json'].includes(p.slice(10)));
let bytes=0;let gzipBytes=0;for(const file of files){const input=readFileSync(file);const size=brotliCompressSync(input,{params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length;bytes+=size;gzipBytes+=gzipSync(input).length;console.log(`${file}: ${(size/1024).toFixed(1)} KiB Brotli`);}
console.log(`First load excluding tiles: ${(bytes/1024).toFixed(1)} KiB Brotli / 425 KiB`);
console.log(`Gzip fallback: ${(gzipBytes/1024).toFixed(1)} KiB`);
// Budget raised 380 -> 420 -> 425 KiB on 2026-11-28 (425: night mode): seven languages (incl. Urdu), designer home/list screens and the motion module. The admin panel (admin-*) is excluded.
if(bytes>425*1024){console.error('Initial payload exceeds 425 KiB Brotli.');process.exit(1);}
