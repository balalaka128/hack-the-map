"""Explicit opt-in geocoding; default is cache-only, including in build.py."""
import argparse
import json
import time
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import URLError
from tools.common import valid_coords

def geocode(points,cache_path=Path('data/cache/geocode.json'),online=False):
 cache=json.loads(cache_path.read_text()) if cache_path.exists() else {}
 last=0.0
 for f in points:
  p=f['properties']
  if f['geometry'] or not p['address']:continue
  query=p['address']+', Barcelona'
  if query not in cache and online:
   time.sleep(max(0,1.05-(time.monotonic()-last)))
   url='https://nominatim.openstreetmap.org/search?'+urlencode({'q':query,'format':'jsonv2','countrycodes':'es','limit':1,'viewbox':'2.05,41.48,2.23,41.30','bounded':1})
   try:
    last=time.monotonic()
    with urlopen(Request(url,headers={'User-Agent':'hack-the-map-myroute'}),timeout=15) as response:rows=json.load(response)
    cache[query]=[float(rows[0]['lon']),float(rows[0]['lat'])] if rows else None
    cache_path.parent.mkdir(parents=True,exist_ok=True)
    tmp=cache_path.with_suffix('.tmp');tmp.write_text(json.dumps(cache,ensure_ascii=False));tmp.replace(cache_path)
   except (URLError,TimeoutError,ValueError,KeyError):continue
  coords=cache.get(query)
  if isinstance(coords,list) and len(coords)==2 and valid_coords(*coords):
   f['geometry']={'type':'Point','coordinates':coords};p['geo_quality']='geocoded'
 return points

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--online',action='store_true');args=parser.parse_args()
 from tools.build import build
 build(online=args.online)
