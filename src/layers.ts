import type { Place } from './types';
import type { ParsedPlaces } from './data';

/** Arrels places (from the organisers' database) are the main layer; open city data is the optional "more places" layer. */
export const ARRELS_SOURCE='arrels-guia';
export const isArrels=(p:Place)=>p.properties.source===ARRELS_SOURCE;

/** Main layer + more places, in one list. The old web-guide rows inside the city file are replaced by the Arrels database. */
export function combineLayers(arrels:ParsedPlaces,city:ParsedPlaces):ParsedPlaces {
 const names=new Set(arrels.map(p=>p.properties.id));
 const extra=city.filter(p=>!isArrels(p)&&!names.has(p.properties.id));
 return Object.assign([...arrels,...extra],{skipped:arrels.skipped+city.skipped});
}
/** What the app works on: Arrels only, or Arrels + more places. */
export function selectLayer(all:ParsedPlaces,showMore:boolean):ParsedPlaces {
 return showMore?all:Object.assign(all.filter(isArrels),{skipped:all.skipped});
}
const KEY='htm-more-places';
export function loadShowMore():boolean {try{return localStorage.getItem(KEY)==='1';}catch{return false;}}
export function saveShowMore(on:boolean):void {try{localStorage.setItem(KEY,on?'1':'0');}catch{/* storage may be disabled */}}
