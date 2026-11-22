/** A local-calendar Date implemented with UTC fields, avoiding device DST gaps.
 * opening_hours creates intermediate Dates internally, so its synchronous calls
 * also need this constructor. It is restored in finally before any other task.
 * Epoch milliseconds here encode calendar fields, not a geographic instant.
 */
const NativeDate=Date;
export class CalendarDate extends NativeDate {
 constructor(...args:any[]) {
  if(args.length>=2)super(NativeDate.UTC(args[0],args[1],args[2]??1,args[3]??0,args[4]??0,args[5]??0,args[6]??0));
  else if(args.length===1)super(args[0]);else super();
 }
 getFullYear(){return this.getUTCFullYear();} getMonth(){return this.getUTCMonth();}
 getDate(){return this.getUTCDate();} getDay(){return this.getUTCDay();}
 getHours(){return this.getUTCHours();} getMinutes(){return this.getUTCMinutes();}
 getSeconds(){return this.getUTCSeconds();} getMilliseconds(){return this.getUTCMilliseconds();}
 getTimezoneOffset(){return 0;}
 setFullYear(year:number,month=this.getMonth(),day=this.getDate()){return this.setUTCFullYear(year,month,day);}
 setMonth(month:number,day=this.getDate()){return this.setUTCMonth(month,day);}
 setDate(day:number){return this.setUTCDate(day);}
 setHours(hour:number,min=this.getMinutes(),sec=this.getSeconds(),ms=this.getMilliseconds()){return this.setUTCHours(hour,min,sec,ms);}
 setMinutes(min:number,sec=this.getSeconds(),ms=this.getMilliseconds()){return this.setUTCMinutes(min,sec,ms);}
 setSeconds(sec:number,ms=this.getMilliseconds()){return this.setUTCSeconds(sec,ms);}
 setMilliseconds(ms:number){return this.setUTCMilliseconds(ms);}
}
export function withCalendar<T>(fn:()=>T):T {
 const previous=globalThis.Date;
 try{globalThis.Date=CalendarDate as DateConstructor;return fn();}
 finally{globalThis.Date=previous;}
}
