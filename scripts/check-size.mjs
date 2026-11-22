import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
function walk(dir){return readdirSync(dir).flatMap(name=>statSync(`${dir}/${name}`).isDirectory()?walk(`${dir}/${name}`):[`${dir}/${name}`]);}
// Sum every code asset plus the initial points dataset. Lazy district data and
// map tiles are the only exclusions. Keep this stricter than Vite chunk warnings.
const files=walk('dist').filter(p=>!p.startsWith('dist/data/')||p==='dist/data/points.geojson');
let bytes=0;let gzipBytes=0;for(const file of files){const input=readFileSync(file);const size=brotliCompressSync(input,{params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length;bytes+=size;gzipBytes+=gzipSync(input).length;console.log(`${file}: ${(size/1024).toFixed(1)} KiB Brotli`);}
console.log(`First load excluding tiles: ${(bytes/1024).toFixed(1)} KiB Brotli / 300 KiB`);
console.log(`Gzip fallback: ${(gzipBytes/1024).toFixed(1)} KiB`);
if(bytes>300*1024){console.error('Initial payload exceeds 300 KiB Brotli.');process.exit(1);}
