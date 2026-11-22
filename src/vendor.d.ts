declare module 'opening_hours' {
 export default class OpeningHours {
  constructor(value:string, location?:unknown, options?:unknown);
  getState(date?:Date):boolean;
  getUnknown(date?:Date):boolean;
  getNextChange(date?:Date,limit?:Date):Date|undefined;
 }
}
declare module 'leaflet.markercluster';
