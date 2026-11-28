import {config} from './config';
import {expect,it} from 'vitest';

it('uses the hosted OpenFreeMap positron style as the only basemap',()=>{
 expect(config.tiles).toEqual({
  style:'https://tiles.openfreemap.org/styles/positron'
 });
});
it('does not duplicate source attribution the TileJSON already provides',()=>{
 expect(config.tiles).not.toHaveProperty('attribution');
});
