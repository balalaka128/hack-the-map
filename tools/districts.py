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

def read_barris(path):
 csv.field_size_limit(20_000_000)
 with path.open(encoding='utf-8-sig', newline='') as handle:
  return [{"type": "Feature", "properties": {
      "neighbourhood_code": str(int(r["codi_barri"])), "neighbourhood": r["nom_barri"],
      "district_code": str(int(r["codi_districte"])), "district": r["nom_districte"],
  }, "geometry": parse_wkt(r["geometria_wgs84"])} for r in csv.DictReader(handle)]


def polygons(geometry):
 return [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]


def build_districts(path, originals=None):
 if originals is None:
  originals = read_barris(path)
 epsilon=0.000015
 for _ in range(10):
  features=[]
  for feature in originals:
   geometry=feature["geometry"]
   coords=[[simplify_ring(ring,epsilon) for ring in poly] for poly in polygons(geometry)]
   features.append({**feature, 'geometry':{'type':geometry['type'],'coordinates':coords[0] if geometry['type']=='Polygon' else coords}})
  collection={'type':'FeatureCollection','features':features}
  if len(json.dumps(collection,ensure_ascii=False,separators=(',',':')).encode())<150_000:return collection
  epsilon*=1.5
 raise ValueError('District geometry exceeds 150 KB after simplification')


def in_ring(point, ring):
    """Even–odd ray crossing. Boundary points belong to the first matching barri."""
    x, y = point
    inside = False
    a, b = ring[-1]
    for c, d in ring:
        if (b > y) != (d > y):
            intersection = a + (c - a) * ((y - b) / (d - b))
            if abs(x - intersection) < 1e-12:
                return True
            if x < intersection:
                inside = not inside
        elif b == d == y and min(a, c) <= x <= max(a, c):
            return True
        a, b = c, d
    return inside


def assign_barris(points, originals):
    regions = []
    for f in originals:
        for rings in polygons(f["geometry"]):
            xs, ys = zip(*rings[0])
            regions.append((min(xs), min(ys), max(xs), max(ys), rings, f["properties"]))
    for point in points:
        if point["geometry"] is None:
            continue
        props = point["properties"]
        props["district"] = props["neighbourhood"] = ""
        x, y = point["geometry"]["coordinates"]
        for left, bottom, right, top, rings, area in regions:
            if left <= x <= right and bottom <= y <= top and in_ring((x, y), rings[0]):
                if not any(in_ring((x, y), hole) for hole in rings[1:]):
                    props["district"], props["neighbourhood"] = area["district"], area["neighbourhood"]
                    break


def centroid(geometry):
    """Area-weighted centroid; subtract interior rings irrespective of winding."""
    total = moment_x = moment_y = 0
    for poly in polygons(geometry):
        for index, ring in enumerate(poly):
            x0, y0 = ring[0]
            area2 = cx = cy = 0
            for (ax, ay), (bx, by) in zip(ring, ring[1:]):
                ax, ay, bx, by = ax - x0, ay - y0, bx - x0, by - y0
                cross = ax * by - bx * ay
                area2 += cross
                cx += (ax + bx) * cross
                cy += (ay + by) * cross
            if area2:
                weight = abs(area2) * (1 if index == 0 else -1)
                total += weight
                moment_x += weight * (x0 + cx / (3 * area2))
                moment_y += weight * (y0 + cy / (3 * area2))
    if total <= 0:
        raise ValueError("Barri has no positive polygon area")
    return [round(moment_x / total, 6), round(moment_y / total, 6)]


def sheet_areas(originals):
    return [{"code": f["properties"]["neighbourhood_code"], "name": f["properties"]["neighbourhood"],
             "district": f["properties"]["district"], "centroid": centroid(f["geometry"])}
            for f in originals]
