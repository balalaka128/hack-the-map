"""Offline data build: uv run python tools/build.py."""
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:sys.path.insert(0,str(ROOT))
import csv
import json
from collections import Counter
from tools.common import normalized, distance
from tools.opendata_bcn import read_source
from tools.arrels_guia import parse_page, SECTIONS
from tools.hours import parse_hours, clean_hours_text
from tools.geocode import geocode
from tools.districts import build_districts, read_barris, assign_barris, sheet_areas
from tools.sheet_data import prepare_services, enrich_place, gap_rows

def deduplicate(points):
 result=[];groups={};count=0
 for f in points:
  p=f['properties'];key=' '.join(normalized(p['name']).split());matches=groups.setdefault(key,[])
  target=next((g for g in matches if f['geometry'] and g['geometry'] and distance(f['geometry']['coordinates'],g['geometry']['coordinates'])<=50),None)
  if target is None:matches.append(f);result.append(f);continue
  count+=1;t=target['properties']
  t['categories']=list(dict.fromkeys(t.get('categories',[t['category']])+p.get('categories',[p['category']])))
  t['aliases']=list(dict.fromkeys(t.get('aliases',[])+[p['id']]))
  t['sources']=list(dict.fromkeys(t.get('sources',[t['source_url']])+[p['source_url']]))
  # Do not claim one service's hours cover the other service as well.
  conflict=bool((t['hours_text'] and p['hours_text'] and t['hours_text']!=p['hours_text']) or ('; ' in t['hours_text'] and not t['opening_hours']))
  for field in ('hours_text','notes','subcategory'):
   if p[field] and p[field]!=t[field]:t[field]='; '.join(filter(None,[t[field],p[field]]))
  if conflict:t['opening_hours']=''
  # Guide comes first: its explicit access instructions retain priority.
  for field,value in p.items():
   if field not in ('id','category','categories','aliases','sources','hours_text','notes','subcategory') and not (conflict and field=='opening_hours') and t.get(field) in (None,''):t[field]=value
 return result,count

def write_csv(path,rows,fields):
 with path.open('w',encoding='utf-8',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore');w.writeheader();w.writerows(rows)

def validate_points(points):
 valid=[];skipped=[]
 for f in points:
  p=f['properties']
  if not str(p.get('name') or '').strip() or not str(p.get('category') or '').strip():
   skipped.append(dict(p,reason='missing name or category'))
  else:valid.append(f)
 return valid,skipped

def build(online=False):
 raw=ROOT/'data/raw';out=ROOT/'data/out';public=ROOT/'public/data';out.mkdir(parents=True,exist_ok=True);public.mkdir(parents=True,exist_ok=True)
 points=[];sections={}
 for stem,category in SECTIONS.items():
  rows=parse_page(raw/'arrels'/f'{stem}.html',category);sections[stem]=len(rows);points.extend(rows)
 config=json.loads((ROOT/'tools/sources.yaml').read_text()) # JSON is a YAML 1.2 subset; no PyYAML dependency.
 for filename,options in config.items():points.extend(read_source(raw/filename,options))
 points,skipped=validate_points(points)
 write_csv(out/'skipped.csv',skipped,['id','name','category','address','source','reason'])
 points=geocode(points,ROOT/'data/cache/geocode.json',online=online)
 for f in points:
  p=f['properties'];p['hours_text']=clean_hours_text(p['hours_text']);p['opening_hours']=parse_hours(p['hours_text'])
 rules=json.loads((ROOT/'tools/need_rules.json').read_text())
 access_rules=json.loads((ROOT/'tools/access_rules.json').read_text())
 services=prepare_services(points,ROOT/'data/manual',rules,access_rules)
 points,duplicates=deduplicate(points)
 for f in points:
  enrich_place(f['properties'],services,rules)
 areas=read_barris(raw/'barris.csv')
 assign_barris(points,areas)
 gaps=list(gap_rows(points,services))
 write_csv(out/'arrels_gaps.csv',({**g,'problems':'|'.join(g['problems']),'audiences':'|'.join(g['audiences'])} for g in gaps),['id','name','address','problems','source_url','audiences','referral_limit'])
 for name,rows in [('gaps',gaps),('areas',sheet_areas(areas))]:
  (public/f'{name}.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
 missing=[f['properties'] for f in points if not f['geometry']]
 unparsed=[dict(f['properties'],reason='Unrecognized, conditional, seasonal, multi-service or HTML-table schedule; manual review required') for f in points if f['properties']['hours_text'] and not f['properties']['opening_hours']]
 write_csv(out/'needs_geocoding.csv',missing,['id','name','address','source','source_url','geo_quality'])
 write_csv(out/'hours_unparsed.csv',unparsed,['id','name','hours_text','source','source_url','reason'])
 for name,collection in [('points',{'type':'FeatureCollection','features':points}),('districts',build_districts(raw/'barris.csv',areas))]:
  (public/f'{name}.geojson').write_text(json.dumps(collection,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
 print('Arrels sections:',json.dumps(sections,ensure_ascii=False))
 print('Sources:',dict(Counter(f['properties']['source'] for f in points)))
 print('Categories:',dict(Counter(f['properties']['category'] for f in points)))
 print(f'Points: {len(points)}; missing coordinates: {len(missing)} (Arrels: {sum(p["source"]=="arrels-guia" for p in missing)}); no opening_hours: {sum(not f["properties"]["opening_hours"] for f in points)}; unparsed nonempty hours: {len(unparsed)}; merged duplicates: {duplicates}')
 print(f'Skipped invalid records: {len(skipped)}; unparsed share: {len(unparsed)/max(1,sum(bool(f["properties"]["hours_text"]) for f in points)):.1%}')
 print('Arrels hours:',dict(Counter(f['properties']['hours_status'] for f in points if f['properties']['source']=='arrels-guia')))
 print(f'Reports: {out}/needs_geocoding.csv, hours_unparsed.csv, arrels_gaps.csv')
 return points

if __name__=='__main__':build()
