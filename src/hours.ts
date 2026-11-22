import OpeningHours from 'opening_hours';
import { config } from './config';
import { CalendarDate, withCalendar } from './calendar';
import type { Place } from './types';
export interface HoursState { known:boolean; open:boolean; next?:Date }
const format=new Intl.DateTimeFormat('en-GB',{timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
// opening_hours evaluates Date's local calendar fields. Pass Madrid wall-clock
// fields explicitly instead of relying on the device's timezone.
export function madridWall(instant:Date):Date {
 const p=Object.fromEntries(format.formatToParts(instant).map(x=>[x.type,x.value]));
 return new CalendarDate(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
}
const cache=new Map<string,OpeningHours|null>();
// All library calls, including construction, run inside withCalendar.
function parsedHours(value:string):OpeningHours|null {
 if (!value || /\b(sunrise|sunset|dawn|dusk)\b/.test(value)) return null;
 if(!cache.has(value)) {
  try {cache.set(value,new OpeningHours(value,{lat:41.3851,lon:2.1734,address:{country_code:'es',state:'Cataluña'}},{mode:0}));}
  catch {cache.set(value,null);}
 }
 return cache.get(value)??null;
}
export function getHours(value:string,instant:Date):HoursState {
 if(!value)return {known:false,open:false};
 return withCalendar(()=>{
  const hours=parsedHours(value);if(!hours)return {known:false,open:false};
  try {
   const wall=madridWall(instant);const limit=new CalendarDate(wall.getTime());limit.setDate(limit.getDate()+8);
   if(hours.getUnknown(wall))return {known:false,open:false};
   return {known:true,open:hours.getState(wall),next:hours.getNextChange(wall,limit)};
  } catch {return {known:false,open:false};}
 });
}
/** A map pin represents one centre even when several guide services share its address. */
export function placeHours(place:Place,instant:Date,categories?:ReadonlySet<string>,lookup=(value:string)=>getHours(value,instant)):HoursState {
 const p=place.properties;
 const unknown={known:false,open:false};
 if(p.hours_status==='unknown')return unknown;
 if(!p.need_hours)return lookup(p.opening_hours);
 const active=new Set((p.categories??[p.category]).filter(c=>categories?.has(c)));
 const values=new Set<string>();
 for(const need of p.needs){
  const info=need==='papers'||need==='dog';
  if(categories?.size && !active.has(need) && !(info && active.has('info')))continue;
  const hours=p.need_hours[need];
  for(const value of [hours].flat())if(value)values.add(value);
 }
 const states=[...values].map(lookup).filter(state=>state.known);
 if(!states.length)return unknown;
 if(states.length===1)return states[0];
 // Overlapping services may keep the centre open past any single closing time.
 if(states.some(state=>state.open))return {known:true,open:true};
 const next=states.flatMap(state=>state.next?[state.next]:[]).sort((a,b)=>a.getTime()-b.getTime())[0];
 return {known:true,open:false,next};
}
function wallToInstant(wall:Date):Date {
 const target=wall.getTime();
 let result=target;
 for(let i=0;i<3;i++) {
  const correction=target-madridWall(new Date(result)).getTime();
  if(!correction)break;
  result+=correction;
 }
 return new Date(result);
}
function selectedDay(day:number,time:string,now:Date,currentWeek:boolean):Date {
 const wall=madridWall(now);
 const offset=currentWeek?(day+6)%7-(wall.getDay()+6)%7:(day-wall.getDay()+7)%7;
 wall.setDate(wall.getDate()+offset);
 const [h,m]=time.split(':').map(Number);
 wall.setHours(h,m,0,0);
 return wallToInstant(wall);
}
export function pickedDate(day:number,time:string,now=new Date()):Date {
 return selectedDay(day,time,now,false);
}
export function currentWeekDate(day:number,time:string,now=new Date()):Date {
 return selectedDay(day,time,now,true);
}

// On spring-forward Sunday, the missing local minutes cannot be an opening.
function missingMinutes(midnight:number):[number,number]|null {
 const start=wallToInstant(new CalendarDate(midnight)).getTime();
 const end=wallToInstant(new CalendarDate(midnight+86_400_000)).getTime();
 const skip=(86_400_000-(end-start))/60_000;
 if(skip<=0)return null;
 let low=0,high=(end-start)/60_000;
 while(high-low>1){
  const minute=Math.floor((low+high)/2);
  if(madridWall(new Date(start+minute*60_000)).getTime()>midnight+minute*60_000)high=minute;
  else low=minute;
 }
 return [high,high+skip];
}
const clock=(minutes:number)=>[Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');

/** Returns only proven open periods on the requested Madrid calendar date. */
export function dailyWindows(iso:string): (value:string)=>string[] {
 const start=new CalendarDate(Date.parse(iso+'T00:00:00Z'));
 const end=new CalendarDate(start.getTime()+86_400_000);
 const gap=missingMinutes(start.getTime());
 const windows=new Map<string,string[]>();
 return value=>{
  if(windows.has(value))return windows.get(value)!;
  const times=withCalendar(()=>{
   try{
    const intervals=parsedHours(value)?.getOpenIntervals(start,end)??[];
    const result:string[]=[];
    for(const [from,to,unknown] of intervals){
     if(unknown)continue;
     let first=(from.getTime()-start.getTime())/60_000;
     let last=(to.getTime()-start.getTime())/60_000;
     if(gap){
      if(first>=gap[0]&&first<gap[1])first=gap[1];
      if(last>gap[0]&&last<=gap[1])last=gap[0];
     }
     if(last>first)result.push(clock(first)+'–'+clock(last));
    }
    return result;
   } catch {return [];}
  });
  windows.set(value,times);
  return times;
 };
}
