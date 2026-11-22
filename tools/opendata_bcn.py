"""Read BOM-marked municipal CSV files and merge long-format records."""
import csv
from collections import OrderedDict
from tools.common import feature, normalized, plain
from tools.hours import clean_hours_text

def read_source(path, config):
 data=path.read_bytes()
 encoding='utf-16' if data[:2] in (b'\xff\xfe',b'\xfe\xff') else 'utf-8-sig'
 import io
 rows=csv.DictReader(io.StringIO(data.decode(encoding)))
 groups=OrderedDict()
 for row in rows:
  row={k.lstrip('\ufeff'):v.strip().lstrip('\ufeff') for k,v in row.items() if k and v is not None}
  rid=row.get('register_id') or row.get('CODI')
  if not rid:raise ValueError(f'{path}: missing stable record id')
  groups.setdefault(rid,[]).append(row)
 result=[]
 for rid,group in groups.items():
  r={}
  for row in group:
   for k,v in row.items():
    if v.casefold() in {'-','–','—','n/a',''}:v=''
    if v and not r.get(k):r[k]=v
  name=r.get('name',r.get('NOM',''))
  subcategories=sorted({x.get('secondary_filters_name','') for x in group}-{''})
  sub='; '.join(subcategories)
  filters=config.get('category_filter',[]);words=config.get('name_filter',[])+[word for rule in config.get('category_rules',[]) for word in rule.get('name_filter',[])]
  matches=any(normalized(v) in normalized(sub) for v in filters) or any(normalized(v) in normalized(name) for v in words)
  if (filters or words) and not matches:continue
  if any(normalized(v) in normalized(name) for v in config.get('exclude_name',[])):continue
  phone='; '.join(dict.fromkeys(x.get('values_value','') for x in group if x.get('values_attribute_name')=='Tel.'))
  address=' '.join(filter(None,[r.get('addresses_road_name',r.get('CARRER','')),r.get('addresses_start_street_number',r.get('NUMERO_CARRER',''))]))
  hours=clean_hours_text(plain(r.get('timetable','')))
  if not name:name=' '.join(filter(None,["Font d'aigua" if config.get('category')=='water' else config.get('name',path.stem),address]))
  category='food' if 'Menjadors socials' in subcategories else config.get('category','')
  for rule in config.get('category_rules',[]):
   if any(normalized(word).replace('’',"'") in normalized(name).replace('’',"'") for word in rule.get('name_filter',[])):
    category=rule['category'];break
  result.append(feature(id=f'bcn-{path.stem}-{rid}',name=name,category=category,subcategory=sub,address=address,
   district=r.get('addresses_district_name',r.get('NOM_DISTRICTE','')),neighbourhood=r.get('addresses_neighborhood_name',r.get('NOM_BARRI','')),
   hours_text=hours,phone=phone,source='opendata-bcn',source_url=config.get('source_url','https://opendata-ajuntament.barcelona.cat/'),
   updated_at=r.get('modified','')[:10],lat=r.get('geo_epgs_4326_lat',r.get('LATITUD')),lon=r.get('geo_epgs_4326_lon',r.get('LONGITUD')),
   direct_access=False if 'derivacio' in normalized(hours) else None))
 return result
