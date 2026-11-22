"""Minimal 2D Polygon/MultiPolygon WKT and Douglas–Peucker simplification."""
import csv
import json
import re

def parse_wkt(wkt):
 kind=wkt.split('(',1)[0].strip().upper()
 if kind not in ('POLYGON','MULTIPOLYGON'):raise ValueError(f'Unsupported WKT {kind}')
 tokens=re.findall(r'[()]|,|[-+]?\d+(?:\.\d*)?(?:[eE][-+]?\d+)?',wkt[wkt.index('('):]);pos=0
 def group():
  nonlocal pos
  if tokens[pos]!='(':raise ValueError('Invalid WKT')
  pos+=1;items=[]
  while tokens[pos]!=')':
   if tokens[pos]=='(':items.append(group())
   elif tokens[pos]==',':pos+=1
   else:
    pair=[float(tokens[pos]),float(tokens[pos+1])];pos+=2;items.append(pair)
  pos+=1;return items
 coords=group()
 return {'type':'Polygon' if kind=='POLYGON' else 'MultiPolygon','coordinates':coords}

def simplify_line(points,epsilon):
 if len(points)<3:return points
 a,b=points[0],points[-1];dx=b[0]-a[0];dy=b[1]-a[1];den=dx*dx+dy*dy
 def delta(p):
  t=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den)) if den else 0
  return ((p[0]-a[0]-t*dx)**2+(p[1]-a[1]-t*dy)**2)**0.5
 index=max(range(1,len(points)-1),key=lambda i:delta(points[i]))
 if delta(points[index])<=epsilon:return [a,b]
 return simplify_line(points[:index+1],epsilon)[:-1]+simplify_line(points[index:],epsilon)

def simplify_ring(ring,epsilon):
 simplified=simplify_line(ring,epsilon)
 if len(simplified)<4:simplified=ring
 return [[round(x,6),round(y,6)] for x,y in simplified]

def build_districts(path):
 csv.field_size_limit(20_000_000)
 rows=list(csv.DictReader(path.open(encoding='utf-8-sig',newline='')))
 original=[parse_wkt(r['geometria_wgs84']) for r in rows]
 epsilon=0.000015
 for _ in range(10):
  features=[]
  for r,g in zip(rows,original):
   polygons=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
   coords=[[simplify_ring(ring,epsilon) for ring in poly] for poly in polygons]
   features.append({'type':'Feature','properties':{'neighbourhood_code':str(int(r['codi_barri'])),'neighbourhood':r['nom_barri'],'district_code':str(int(r['codi_districte'])),'district':r['nom_districte']},'geometry':{'type':g['type'],'coordinates':coords[0] if g['type']=='Polygon' else coords}})
  collection={'type':'FeatureCollection','features':features}
  if len(json.dumps(collection,ensure_ascii=False,separators=(',',':')).encode())<150_000:return collection
  epsilon*=1.5
 raise ValueError('District geometry exceeds 150 KB after simplification')
