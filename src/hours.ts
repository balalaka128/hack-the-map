import OpeningHours from 'opening_hours';
import { config } from './config';
import { CalendarDate, withCalendar } from './calendar';
export interface HoursState { known:boolean; open:boolean; next?:Date }
const format=new Intl.DateTimeFormat('en-GB',{timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
// opening_hours evaluates Date's local calendar fields. Pass Madrid wall-clock
// fields explicitly instead of relying on the device's timezone.
export function madridWall(instant:Date):Date {
 const p=Object.fromEntries(format.formatToParts(instant).map(x=>[x.type,x.value]));
 return new CalendarDate(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
}
const cache=new Map<string,OpeningHours|null>();
export function getHours(value:string,instant:Date):HoursState {
 // Solar events need a separate geographic-time adapter. Preserve unknown rather
 // than falsely reporting access for an unsupported astronomical expression.
 if (!value || /\b(sunrise|sunset|dawn|dusk)\b/.test(value)) return {known:false,open:false};
 return withCalendar(()=>{
  if(!cache.has(value)) {
   try {cache.set(value,new OpeningHours(value,{lat:41.3851,lon:2.1734,address:{country_code:'es',state:'Catalunya'}},{mode:0}));}
   catch {cache.set(value,null);}
  }
  const hours=cache.get(value);if(!hours)return {known:false,open:false};
  try {
   const wall=madridWall(instant);const limit=new CalendarDate(wall.getTime());limit.setDate(limit.getDate()+8);
   if(hours.getUnknown(wall))return {known:false,open:false};
   return {known:true,open:hours.getState(wall),next:hours.getNextChange(wall,limit)};
  } catch {return {known:false,open:false};}
 });
}
export function pickedDate(day:number,time:string,now=new Date()):Date {
 const wall=madridWall(now);const [h,m]=time.split(':').map(Number);
 wall.setDate(wall.getDate()+(day-wall.getDay()+7)%7);wall.setHours(h,m,0,0);
 const target=Date.UTC(wall.getFullYear(),wall.getMonth(),wall.getDate(),h,m);
 let result=target;
 for(let i=0;i<3;i++) {
  const actual=madridWall(new Date(result));
  result+=target-Date.UTC(actual.getFullYear(),actual.getMonth(),actual.getDate(),actual.getHours(),actual.getMinutes());
 }
 return new Date(result);
}
