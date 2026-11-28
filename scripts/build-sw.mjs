import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
function walk(dir){return readdirSync(dir).flatMap(name=>statSync(`${dir}/${name}`).isDirectory()?walk(`${dir}/${name}`):[`${dir}/${name}`]);}
const files=walk('dist').filter(p=>p!=='dist/sw.js');
const shell=files.filter(p=>!p.startsWith('dist/data/')).map(p=>p.slice(4));
const version=createHash('sha256');for(const p of files)version.update(readFileSync(p));
const worker=readFileSync('src/sw.js','utf8').replace('__VERSION__',version.digest('hex').slice(0,12)).replace('__PRECACHE__',JSON.stringify(['/',...shell,'/data/arrels.geojson','/data/more.geojson','/data/areas.json','/data/gaps.json']));
writeFileSync('dist/sw.js',worker);
