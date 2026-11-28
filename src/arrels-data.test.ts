import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseData } from './data';
import { config } from './config';
import { combineLayers, selectLayer } from './layers';

const text=readFileSync(new URL('../public/data/arrels.geojson',import.meta.url),'utf8');
const places=parseData(text,'geojson');
const FORBIDDEN_KEYS=/contact|correu|email|e-mail|mail|phone|tel[eè]fon|qui_?truca|who|caller|persona|edit|submission|interna|internal/i;

describe('Arrels database layer',()=>{
 it('has no contact fields and no "@" anywhere in the published JSON',()=>{
  expect(text).not.toContain('@');
  const keys=new Set<string>();
  const walk=(v:unknown)=>{if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){keys.add(k);walk(x);}};
  walk(JSON.parse(text));
  expect([...keys].filter(k=>FORBIDDEN_KEYS.test(k))).toEqual([]);
  // No phone-like numbers or links to staff pages in any text value.
  for(const f of places){for(const v of Object.values(f.properties)){if(typeof v==='string')expect(v).not.toMatch(/(?:\d[\s.\-]?){9,}|https?:\/\/(?!(?:www\.google\.com\/maps\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/|www\.arrelsfundacio\.org\/))/);}}
 });
 it('is the main layer: every place comes from the Arrels database with known categories',()=>{
  expect(places.skipped).toBe(0);
  expect(places.length).toBeGreaterThan(120);
  const known=new Set(config.categories.map(c=>c.key));
  for(const p of places){
   expect(p.properties.source).toBe('arrels-guia');
   expect(known.has(p.properties.category)).toBe(true);
   for(const c of p.properties.categories??[])expect(known.has(c)).toBe(true);
   expect(p.properties.phone).toBe('');
  }
 });
 it('keeps places without a point in the list and never invents coordinates',()=>{
  const without=places.filter(p=>!p.geometry);const withPoint=places.filter(p=>p.geometry);
  expect(without.length).toBeGreaterThan(0);expect(withPoint.length).toBeGreaterThan(without.length);
  for(const p of without)expect(p.properties.geo_quality).toBe('missing');
  for(const p of withPoint){const [lon,lat]=p.geometry!.coordinates;expect(lon).toBeGreaterThan(2.05);expect(lon).toBeLessThan(2.23);expect(lat).toBeGreaterThan(41.3);expect(lat).toBeLessThan(41.48);}
 });
 it('has unique ids and no duplicated name + address',()=>{
  expect(new Set(places.map(p=>p.properties.id)).size).toBe(places.length);
  const keys=places.map(p=>(p.properties.name+'|'+p.properties.address).toLowerCase());
  expect(new Set(keys).size).toBe(keys.length);
 });
 it('only accepts Google Maps links',()=>{
  for(const p of places)if(p.properties.google_maps_url)expect(p.properties.google_maps_url).toMatch(/^https:\/\/(?:www\.google\.com\/maps\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/);
 });
 it('layers: Arrels alone by default, city open data only on request, old web-guide rows replaced',()=>{
  const city=parseData(readFileSync(new URL('../public/data/more.geojson',import.meta.url),'utf8'),'geojson');
  const all=combineLayers(places,city);
  expect(all.filter(p=>p.properties.source==='arrels-guia').length).toBe(places.length);
  expect(city.every(p=>p.properties.source!=='arrels-guia')).toBe(true);
  expect(all.length).toBeGreaterThan(places.length+1000);
  expect(selectLayer(all,false).length).toBe(places.length);
  expect(selectLayer(all,true).length).toBe(all.length);
 });
});
