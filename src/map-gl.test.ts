import {boundsOf, districtScale, webglAvailable} from './map-gl';
import {expect,it} from 'vitest';

const at=(lon:number,lat:number)=>({geometry:{coordinates:[lon,lat] as [number,number]}});

it('builds MapLibre-ordered bounds from place geometries, skipping missing ones',()=>{
 expect(boundsOf([at(2.0,41.4),at(2.2,41.3),{geometry:null} as never])).toEqual([[2.0,41.3],[2.2,41.4]]);
});
it('returns null when no place has coordinates',()=>{
 expect(boundsOf([{geometry:null},null as never])).toBeNull();
 expect(boundsOf([])).toBeNull();
});
it('scales district values into the hsl ramp used by the boundaries layer',()=>{
 const scale=districtScale(new Map([['a',{value:10}],['b',{value:20}],['c',{value:30}]]));
 expect(scale.min).toBe(10);expect(scale.mid).toBe(20);expect(scale.max).toBe(30);
 expect(scale.color(10)).toBe('hsl(161, 35%, 90%)');
 expect(scale.color(30)).toBe('hsl(161, 35%, 30%)');
});
it('keeps a flat value list at the middle of the ramp',()=>{
 const scale=districtScale(new Map([['only',{value:5}]]));
 expect(scale.color(5)).toBe('hsl(161, 35%, 60%)');
});
it('detects WebGL through the injected context factory',()=>{
 expect(webglAvailable(()=>({}))).toBe(true);
 expect(webglAvailable(()=>{throw new Error('no gpu');})).toBe(false);
});
