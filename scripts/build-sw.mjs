import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
function walk(dir){return readdirSync(dir).flatMap(name=>statSync(`${dir}/${name}`).isDirectory()?walk(`${dir}/${name}`):[`${dir}/${name}`]);}
// The demo admin panel (admin.html, assets/admin-*) is not precached: it is a separate staff page, not part of the phone's offline download.
const adminAsset=p=>p==='dist/admin.html'||p.startsWith('dist/assets/admin-')||p==='dist/demo.html'||p==='dist/organizers.html'||p.startsWith('dist/assets/demo-'); // demo.html is the projector page for the room (QR to /?demo=...), not for phones
const files=walk('dist').filter(p=>p!=='dist/sw.js'&&!adminAsset(p));
const shell=files.filter(p=>!p.startsWith('dist/data/')).map(p=>p.slice(4));
const version=createHash('sha256');for(const p of files)version.update(readFileSync(p));
const worker=readFileSync('src/sw.js','utf8').replace('__VERSION__',version.digest('hex').slice(0,12)).replace('__PRECACHE__',JSON.stringify(['/',...shell,'/data/arrels.geojson','/data/more.geojson','/data/areas.json','/data/gaps.json']));
writeFileSync('dist/sw.js',worker);
