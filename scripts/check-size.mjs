import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
function walk(dir){return readdirSync(dir).flatMap(name=>statSync(`${dir}/${name}`).isDirectory()?walk(`${dir}/${name}`):[`${dir}/${name}`]);}
// Count the complete offline precache, including points, area centroids and the staff gaps report.
// Raised from 300 KiB when the basemap moved to the MapLibre GL renderer
// (OpenFreeMap positron): the renderer, its worker and CSS added ~380 KiB Brotli.
const limit=700*1024;
const files=walk('dist').filter(p=>!p.startsWith('dist/data/')||['points.geojson','areas.json','gaps.json'].includes(p.slice(10)));
let bytes=0;let gzipBytes=0;for(const file of files){const input=readFileSync(file);const size=brotliCompressSync(input,{params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length;bytes+=size;gzipBytes+=gzipSync(input).length;console.log(`${file}: ${(size/1024).toFixed(1)} KiB Brotli`);}
console.log(`First load excluding tiles: ${(bytes/1024).toFixed(1)} KiB Brotli / 700 KiB`);
console.log(`Gzip fallback: ${(gzipBytes/1024).toFixed(1)} KiB`);
if(bytes>limit){console.error('Initial payload exceeds 700 KiB Brotli.');process.exit(1);}
