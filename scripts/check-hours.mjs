import {readFileSync} from 'node:fs';
import OpeningHours from 'opening_hours';
import Papa from 'papaparse';

const path=process.argv[2] || 'public/data/points.geojson';
const data=JSON.parse(readFileSync(path,'utf8'));
let checked=0, failed=0;
function check(id, value) {
 if (!value) return;
 try {
  new OpeningHours(value,{lat:41.3851,lon:2.1734,address:{country_code:'es',state:'Cataluña'}},{mode:0});
  checked++;
 } catch(error) {
  failed++;
  console.error(`FAIL ${id}: ${value}\n${String(error)}`);
 }
}
for (const {properties:p} of data.features) {
 const schedules = [p.opening_hours, ...Object.values(p.need_hours ?? {}).flat()];
 for (const value of new Set(schedules)) check(p.id,value);
}
if (!process.argv[2]) {
 // Dedupe can remove an alias from the map: still check its editorial decision.
 const csv=readFileSync('data/manual/arrels_hours.csv','utf8');
 const manual=Papa.parse(csv,{header:true,skipEmptyLines:true});
 if (manual.errors.length) throw new Error('Invalid arrels_hours.csv');
 for (const row of manual.data) check(row.id,row.opening_hours);
 console.log(`Manual review: ${manual.data.filter(row=>row.opening_hours).length} nonempty OSM strings`);
}
console.log(`opening_hours: ${checked} parsed, ${failed} failed`);
if(failed)process.exitCode=1;
