import csv
from pathlib import Path
import pytest
from tools.hours import parse_hours
from tools.opendata_bcn import read_source
from tools.arrels_guia import parse_page
from tools.build import deduplicate
from tools.common import feature
from tools.districts import parse_wkt, build_districts

@pytest.mark.parametrize('text,expected', [
 ('Cada dia, de 12 h a 14 h', 'Mo-Su 12:00-14:00'),
 ('De dilluns a divendres, de 7 h a 21 h', 'Mo-Fr 07:00-21:00'),
 ('De dilluns a diumenge de 9 h a 12 h i de 15:30 h a 18:30 h', 'Mo-Su 09:00-12:00,15:30-18:30'),
 ('Dilluns, dimecres i divendres de 9 h a 12 h.', 'Mo,We,Fr 09:00-12:00'),
 ('De dimarts a dissabte de 09.00 h a 12.30 h', 'Tu-Sa 09:00-12:30'),
 ('Dijous de 9 h a 12 h', 'Th 09:00-12:00'),
 ('Diumenge de 9 h a 12 h', 'Su 09:00-12:00'),
 ('De dilluns a divendres de 9 h a 12 h, excepte festius', ''),
 ('Cal demanar cita', ''), ('Cada dia de 25 h a 26 h', ''),
 ('Cada dia de 9 h a 12 h (estiu)', ''),
])
def test_hours(text, expected):
 assert parse_hours(text) == expected

def test_utf16_long_format_and_bad_coordinates(tmp_path):
 p=tmp_path/'places.csv'
 fields=['register_id','name','values_attribute_name','values_value','geo_epgs_4326_lat','geo_epgs_4326_lon','modified']
 with p.open('w',encoding='utf-16',newline='') as f:
  w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
  for label, value in [('Fax','999'),('Tel.','123')]:
   w.writerow(dict(zip(fields,['\ufeff42','Centre',label,value,'41.38','2.17','2026-11-20T12:00:00'])))
  w.writerow(dict(zip(fields,['bad','Bad','Tel.','','0','2.17',''])))
 points=read_source(p,{'category':'info'})
 assert len(points)==2
 assert points[0]['properties']['phone']=='123'
 assert points[0]['properties']['updated_at']=='2026-11-20'
 assert points[0]['geometry']['coordinates']==[2.17,41.38]
 assert points[1]['geometry'] is None
 assert points[1]['properties']['geo_quality']=='missing'

def test_utf8_fountains(tmp_path):
 p=tmp_path/'f.csv';p.write_text('CODI,NOM,LATITUD,LONGITUD\n01,Font,41.38,2.17\n',encoding='utf-8-sig')
 assert read_source(p,{'category':'water'})[0]['properties']['name']=='Font'

def test_arrels_fixture():
 points=parse_page(Path('data/raw/arrels/alimentar-te.html'),'food')
 assert len(points)==32
 p=points[0]['properties']
 assert p['name']=='Menjador social del Paral·lel'
 assert p['address']=='Av. del Paral·lel, 97 bis'
 assert p['hours_text']=='Cada dia, de 12 h a 14 h.'
 assert p['updated_at']=='2026-08-12'
 assert p['direct_access'] is True
 assert all(f['properties']['source']=='arrels-guia' for f in points)

def test_arrels_empty_fails(tmp_path):
 p=tmp_path/'bad.html';p.write_text('<h1>No places</h1>')
 with pytest.raises(ValueError): parse_page(p,'food')

def test_deduplicate_distance_and_category():
 a=feature(id='a',name='Centre Àssís',category='food',lon=2.17,lat=41.38)
 b=feature(id='b',name='Centre Assis',category='food',lon=2.1701,lat=41.38,phone='123')
 c=feature(id='c',name='Centre Assis',category='food',lon=2.18,lat=41.38)
 d=feature(id='d',name='Centre Assis',category='water',lon=2.17,lat=41.38)
 points,count=deduplicate([a,b,c,d])
 assert count==2
 assert len(points)==2
 assert points[0]['properties']['phone']=='123'
 assert set(points[0]['properties']['categories'])=={'food','water'}

def test_districts():
 assert parse_wkt('POLYGON ((2 41, 3 41, 3 42, 2 41))')['type']=='Polygon'
 assert parse_wkt('MULTIPOLYGON (((2 41,3 41,3 42,2 41)),((4 41,5 41,5 42,4 41)))')['type']=='MultiPolygon'
 data=build_districts(Path('data/raw/barris.csv'))
 assert len(data['features'])==73
 assert {p['properties']['neighbourhood_code'] for p in data['features']}=={str(i) for i in range(1,74)}

def test_heading_inline_markup_does_not_split_words(tmp_path):
 p=tmp_path/'food.html'
 p.write_text('<div class="content-text-style"><h3><b>C</b><b>entre</b> One</h3><ul><li><strong>Adreça:</strong> Street 1</li><li><strong>Horari:</strong> Cada dia, de 12 h a 14 h.</li></ul></div>')
 assert parse_page(p,'food')[0]['properties']['name']=='Centre One'

def test_geocode_offline_never_calls_network(tmp_path,monkeypatch):
 from tools.geocode import geocode
 monkeypatch.setattr('tools.geocode.urlopen',lambda *a,**k:pytest.fail('Unexpected network'))
 p=feature(id='a',name='A',address='Street 1')
 assert geocode([p],tmp_path/'missing.json')[0]['geometry'] is None
 cache=tmp_path/'cache.json';cache.write_text('{"Street 1, Barcelona": [2.17, 41.38]}')
 assert geocode([p],cache)[0]['properties']['geo_quality']=='geocoded'

def test_reject_conditional_hours():
 assert parse_hours('Cada dia de 12 h a 14 h, excepte diumenge')==''
 assert parse_hours('De dilluns a divendres de 9 h a 12 h; amb cita')==''

def test_arrels_ids_are_unique_across_service_sections():
 from tools.arrels_guia import SECTIONS
 places=[f for stem,category in SECTIONS.items() for f in parse_page(Path('data/raw/arrels')/(stem+'.html'),category)]
 assert len({f['properties']['id'] for f in places})==len(places)

def test_dedup_keeps_different_service_hours_and_notes():
 a=feature(id='a',name='Centre',category='food',subcategory='Breakfast',hours_text='Morning',opening_hours='Mo-Su 08:00-09:00',notes='Appointment',lon=2.17,lat=41.38)
 b=feature(id='b',name='Centre',category='food',subcategory='Dinner',hours_text='Evening',opening_hours='Mo-Su 18:00-19:00',notes='Limited places',lon=2.17,lat=41.38)
 merged,_=deduplicate([a,b]);p=merged[0]['properties']
 assert 'Morning' in p['hours_text'] and 'Evening' in p['hours_text']
 assert p['opening_hours']==''
 assert 'Limited places' in p['notes'] and 'Appointment' in p['notes']

@pytest.mark.parametrize('text,expected', [
 ('Tots els dies de 08:00 h a 22:00 h','Mo-Su 08:00-22:00'),
 ('Dilluns i dimecres de 08.30 h a 22.00 h','Mo,We 08:30-22:00'),
 ('dilluns, dimecres, dijous i dissabtes de 8h a 12h','Mo,We,Th,Sa 08:00-12:00'),
 ('de dilluns a divendres de 10 a 13 h','Mo-Fr 10:00-13:00'),
 ('Diumenges d’ 11 h a 13 h','Su 11:00-13:00'),
 ("Dissabtes d'11 h a 13 h",'Sa 11:00-13:00'),
 ('Dilluns y dimecres de 9h a 12h y de 15h a 18h','Mo,We 09:00-12:00,15:00-18:00'),
 ('De dilluns a divendres de 08.30 h a 21.00 h Dissabte de 09:00 h a 14:00 h','Mo-Fr 08:30-21:00; Sa 09:00-14:00'),
 ('de dilluns a diumenge de 20:00 h a 09:00 h','Mo-Su 20:00-09:00'),
 ('Esmorzar de dilluns a dissabte de 8h a 12h','Mo-Sa 08:00-12:00'),
 ("De l'1 setembre al 31 juliol De dilluns a divendres de 09:00 h a 21:00 h",'Sep 01-Jul 31 Mo-Fr 09:00-21:00'),
 ('Cada dia i festius de 12h a 14h',''),
 ('De dilluns a divendres de 8h a 12h, amb cita',''),
 ("De l'1 setembre al 31 juliol De dilluns a divendres de 9h a 21h estiu variable",''),
])
def test_real_hours(text,expected):
 assert parse_hours(text)==expected

def test_build_schema_guard():
 from tools.build import validate_points
 points,skipped=validate_points([feature(id='1',name='A',category='food'),feature(id='2',name='',category='food'),feature(id='3',name='B',category='')])
 assert len(points)==1 and len(skipped)==2
 assert all(p['properties']['name'] and p['properties']['category'] for p in points)

def test_fountain_name_and_table_headers(tmp_path):
 p=tmp_path/'fonts.csv';p.write_text('CODI,NOM,CARRER,NUMERO_CARRER,LATITUD,LONGITUD\n01,,C Example,2,41.38,2.17\n',encoding='utf-8-sig')
 assert read_source(p,{'category':'water'})[0]['properties']['name']=="Font d'aigua C Example 2"
 from tools.hours import clean_hours_text
 assert clean_hours_text('Període Dies Hores Observacions Tots els dies de 8 h a 22 h')=='Tots els dies de 8 h a 22 h'

@pytest.mark.parametrize('text,expected', [
 ('Dimarts de 9 h a 11:30 h i dimecres de 15:30 h a 17 h','Tu 09:00-11:30; We 15:30-17:00'),
 ('De setembre a juliol Cada dia de 16 h a 20 h Agost Tots els dies Tancat','Sep-Jul Mo-Su 16:00-20:00; Aug Mo-Su off'),
 ('de dilluns a divendres de 10 a 13 de 17 a 20 h','Mo-Fr 10:00-13:00,17:00-20:00'),
 ("De dilluns a divendres de 09:00 h a 14:00 h Horaris d'obertura del centre",'Mo-Fr 09:00-14:00'),
 ('Obert les 24 hores.','24/7'),
 ('Cada dia de 8 h a 19 h Hora de tancament aproximada',''),
 ('Cada dia de 8 h a 19 h Accés només amb cita',''),
])
def test_additional_real_hours(text,expected):
 assert parse_hours(text)==expected

def test_sleep_rules_from_config(tmp_path):
 import json
 config=json.loads(Path('tools/sources.yaml').read_text())['serveis_socials.csv']
 p=tmp_path/'serveis_socials.csv';p.write_text('register_id,name\n1,Centre Residencial Example\n2,Alberg Example\n3,Menjador Example\n',encoding='utf-16')
 places=read_source(p,config)
 assert [x['properties']['category'] for x in places]==['sleep','sleep','info']

@pytest.mark.parametrize('text', ["Horari d'estiu: de dilluns a divendres de 9 h a 12 h", "Horari d'hivern de dilluns a divendres de 9 h a 12 h"])
def test_season_label_requires_dates(text):
 assert parse_hours(text)==''

def test_repeated_day_is_additional_interval():
 assert parse_hours('Dilluns de 9 h a 12 h i dilluns de 15 h a 18 h')=='Mo 09:00-12:00,15:00-18:00'
 assert parse_hours('Dilluns i dimarts de 9 h a 12 h Dimarts de 15 h a 18 h')==''

@pytest.mark.parametrize('missing',['-','–','—','n/a',' N/A ',''])
def test_placeholder_fountain_names(tmp_path,missing):
 p=tmp_path/'fonts.csv'
 with p.open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.writer(f);w.writerow(['CODI','NOM','CARRER','NUMERO_CARRER','LATITUD','LONGITUD'])
  w.writerow(['01',missing,'C Example','2','41.38','2.17'])
 assert read_source(p,{'category':'water'})[0]['properties']['name']=="Font d'aigua C Example 2"
