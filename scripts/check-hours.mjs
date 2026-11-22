import {readFileSync} from 'node:fs';
import OpeningHours from 'opening_hours';
const path=process.argv[2]||'public/data/points.geojson';
const data=JSON.parse(readFileSync(path,'utf8'));
let checked=0,failed=0;
for(const {properties:p} of data.features){
 if(!p.opening_hours)continue;
 try{new OpeningHours(p.opening_hours,{lat:41.3851,lon:2.1734,address:{country_code:'es',state:'Catalunya'}},{mode:0});checked++;}
 catch(error){failed++;console.error(`FAIL ${p.id}: ${p.opening_hours}\n${String(error)}`);}
}
console.log(`opening_hours: ${checked} parsed, ${failed} failed`);
if(failed)process.exitCode=1;
