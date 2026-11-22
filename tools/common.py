"""Shared schema and conservative normalization. No network access."""
import hashlib
import html
import math
import re
import unicodedata
from html.parser import HTMLParser

FIELDS = ('id name category subcategory address district neighbourhood hours_text opening_hours phone notes source source_url updated_at').split()

def normalized(value):
 return ''.join(c for c in unicodedata.normalize('NFKD', value.casefold()) if not unicodedata.combining(c))

def stable_id(*parts):
 return hashlib.sha256('|'.join(parts).encode()).hexdigest()[:20]

def valid_coords(lon, lat):
 try:
  return 2.05 <= float(lon) <= 2.23 and 41.30 <= float(lat) <= 41.48
 except (TypeError,ValueError): return False

def feature(lon=None, lat=None, **props):
 p={k: '' for k in FIELDS};p.update(direct_access=None,geo_quality='missing');p.update(props)
 geometry=None
 if valid_coords(lon,lat):
  geometry={'type':'Point','coordinates':[round(float(lon),6),round(float(lat),6)]}
  if p['geo_quality']=='missing':p['geo_quality']='source'
 else:p['geo_quality']='missing'
 return {'type':'Feature','geometry':geometry,'properties':p}

def distance(a,b):
 lon1,lat1,lon2,lat2=map(math.radians, [*a,*b])
 h=math.sin((lat2-lat1)/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
 return 6371000*2*math.asin(min(1,math.sqrt(h)))

class Node:
 def __init__(self,tag='',attrs=None,parent=None):self.tag=tag;self.attrs=dict(attrs or []);self.children=[];self.parent=parent
 def text(self):
  return re.sub(r'\s+',' ', self.raw_text()).strip()
 def raw_text(self):
  blocks={'p','div','li','ul','ol','h1','h2','h3','h4','br','tr','td','th','section'}
  return ''.join((' '+c.raw_text()+' ' if c.tag in blocks else c.raw_text()) if isinstance(c,Node) else c for c in self.children)
 def walk(self):
  yield self
  for c in self.children:
   if isinstance(c,Node):yield from c.walk()

class Document(HTMLParser):
 def __init__(self,source):
  super().__init__(convert_charrefs=True);self.root=Node();self.current=self.root;self.feed(source)
 def handle_starttag(self,tag,attrs):
  n=Node(tag,attrs,self.current);self.current.children.append(n)
  if tag not in {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}:self.current=n
 def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs);self.handle_endtag(tag)
 def handle_endtag(self,tag):
  n=self.current
  while n.parent:
   if n.tag==tag:self.current=n.parent;return
   n=n.parent
 def handle_data(self,data):self.current.children.append(data)

def plain(value):return Document(value).root.text() if '<' in value else html.unescape(value).strip()
