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


@pytest.fixture(scope="module")
def sheet_points():
 from tools.build import build
 return build()


def test_guide_coordinate_overrides(sheet_points):
 from tools.sheet_data import address_key, read_coordinates
 coordinates=read_coordinates(Path('data/manual/coordinates.csv'))
 for address in ["C/ de Robador 15", "Carrer d'en Robador, 15.", "c/ Robador, 15"]:
  assert coordinates[address_key(address)]==([2.1706118,41.3798408],'address')
 for address in ["c/ Joaquin Costa, 54 baixos", "Carrer de Joaquim Costa 54"]:
  assert coordinates[address_key(address)]==([2.1651333,41.3832264],'address')
 for address in ["c/ davant del Portal Nou, 2.", "Davant del Portal Nou s/n."]:
  assert coordinates[address_key(address)]==([2.1807295,41.3886643],'approx_street')
 for p in (f['properties'] for f in sheet_points):
  if p['source']=='arrels-guia' and 'Carrilet' in p['address']:
   assert p['geo_quality']=='address'
   assert p['district']==p['neighbourhood']==''
 guide=[f for f in sheet_points if f['properties']['source']=='arrels-guia']
 assert all(f['geometry'] and f['geometry']['coordinates']!=[0,0] for f in guide)
 assert any(f['geometry']['coordinates']==[2.1783309,41.3828839] for f in guide)


def test_sheet_need_and_hours_provenance(sheet_points):
 guide={f['properties']['id']:f['properties'] for f in sheet_points if f['properties']['source']=='arrels-guia'}
 for f in sheet_points:
  p=f['properties']
  assert p['hours_status'] in {'parsed','manual','unknown'}
  assert (p['hours_status']!='unknown') == bool(p['opening_hours'])
  assert type(p['needs_appointment']) is bool
  assert isinstance(p['needs'],list)
  if 'charge' in p['needs']:
   assert p['source']=='opendata-bcn' and p['category']=='rest' and 'biblioteca' in p['name'].lower()
 assert any('charge' in f['properties']['needs'] for f in sheet_points)
 canteen=guide['arrels-a6a8c14ac9e503cfea8d']
 assert (canteen['district'],canteen['neighbourhood'])==('Ciutat Vella','el Raval')
 assert canteen['needs']==['food'] and canteen['hours_status']=='parsed'
 reception=guide['arrels-6abf4545205e5c6ae89e']
 assert reception['hours_status']=='manual'
 assert reception['need_hours']['hygiene']=='Mo-Fr 09:00-12:00,15:30-18:30'
 assert reception['need_hours']['rest']=='Mo-Su 10:00-13:00,15:00-18:00'
 assert reception['need_hours']['dog'].startswith('Mo-Fr ')
 shower=guide['arrels-90daa1706ce4dd11233c']
 assert set(shower['needs']) >= {'food','hygiene'}
 assert 'hygiene' not in shower['need_hours']   # Appointments have no end time.
 assert guide['arrels-7e941861d9eec936a200']['hours_status']=='unknown'
 assert guide['arrels-d87b8a2f4f02ce180deb']['needs_appointment']
 assert 'papers' in guide['arrels-4807e9bf798a07c29336']['needs']
 # One dinner service at Metzineres also opens Tuesdays. The primary lunch
 # service doesn't; both schedules must survive until the date is chosen.
 meals=guide['arrels-aed12b457fb2c2df6bc9']['need_hours']['food']
 assert isinstance(meals,list) and any('Tu 18:00-21:00' in h for h in meals)


def test_gaps_match_public_report(sheet_points):
 import json
 public=json.loads(Path('public/data/gaps.json').read_text())
 with Path('data/out/arrels_gaps.csv').open(encoding='utf-8',newline='') as f:
  rows=[dict(row,problems=row['problems'].split('|'),audiences=list(filter(None,row['audiences'].split('|')))) for row in csv.DictReader(f)]
 assert rows==public
 by_id={row['id']:row for row in rows}
 assert by_id['arrels-7e941861d9eec936a200']['problems']==['no_hours']
 shower=by_id['arrels-140a2cb8db880ae76bab']
 assert set(shower['problems'])=={'approx_location','manual_hours','needs_appointment'}
 assert shower['source_url'].endswith('/higiene-salut/')
 assert len(by_id)==len(rows)
 assert all(row['id'].startswith('arrels-') for row in rows)


def test_polygon_holes_and_multiplied_centroid():
 from tools.districts import centroid, assign_barris
 geometry=parse_wkt('MULTIPOLYGON (((0 0, 6 0, 6 6, 0 6, 0 0),(2 2,4 2,4 4,2 4,2 2)),((9 2,11 2,11 4,9 4,9 2)))')
 assert centroid(geometry)==[3.777778,3.0]
 points=[{'geometry':{'coordinates':xy}, 'properties':{'district':'Old','neighbourhood':'Old'}} for xy in [[1,1],[3,3],[10,3],[7,3]]]
 assign_barris(points,[{'geometry':geometry,'properties':{'district':'District','neighbourhood':'Barri'}}])
 assert [p['properties']['neighbourhood'] for p in points]==['Barri','','Barri','']


def test_appointment_matches_selected_service_and_window(sheet_points):
 guide={f['properties']['id']:f['properties'] for f in sheet_points if f['properties']['source']=='arrels-guia'}
 breakfast=guide['arrels-90daa1706ce4dd11233c']
 assert breakfast['needs_appointment'] is True  # Breakfast has its own booking instruction in Altres.
 meridiana=guide['arrels-42e20f3f9dd6e9e9ed3b']
 assert meridiana['needs_appointment'] is True
 assert 'Mo-Su 09:00-19:00' not in meridiana['appointment_hours'].get('rest',[])
 assert 'Mo-Sa 09:00-11:00' in meridiana['appointment_hours']['hygiene']
 clothes=guide['arrels-5c1ef4bac4dd239d1eb4']
 assert 'Mo-Fr 07:30-10:30,14:30-17:30; Sa,Su 09:30-13:00,17:00-19:30' in clothes['need_hours']['hygiene']


def test_identical_windows_resolve_booking_conservatively():
 from tools.sheet_data import enrich_place
 point=feature(id='a',source='arrels-guia',aliases=['b'],category='rest')['properties']
 service={'access':{'audiences':[],'referral_limit':''},'needs':['rest'],'scoped':['rest'],'hours':'Su 10:00-11:00','status':'parsed','category':'rest'}
 services={'a':dict(service,appointment=False),'b':dict(service,category='women',appointment=True)}
 enrich_place(point,services,{'rest':{}})
 assert point['appointment_hours']=={'rest':['Su 10:00-11:00']}


def test_appointment_does_not_leak_from_nearby_service(tmp_path):
 html=tmp_path/'guide.html'
 html.write_text('<div class="content-text-style"><h2>Recursos</h2><h3>Primer lloc</h3><ul><li>Adreça: Via 1</li></ul><p>Demanar cita.</p><h3>Segon lloc</h3><ul><li>Adreça: Via 2</li><li>Horari: Cada dia de 10 h a 11 h.</li></ul></div>')
 first,second=parse_page(html,'rest')
 assert second['properties']['needs_appointment'] is False


@pytest.mark.parametrize('text,audiences',[
 ('Servei per a persones consumidores.', ['drug_use']),
 ('Servei adreçat a persones que consumeixen drogues.', ['drug_use']),
 ('Servei específic per a dones amb consums actius.', ['drug_use','women']),
 ('Servei específic per a dones, de dilluns a divendres de 8 h a 12 h.', ['women']),
 ('Hi ha un espai específic per a dones.', []),
 ('Tenen servei de rober. Servei separat per a dones.', []),
 ('Espai específic per a dones els divendres de 16 a 19 h.', []),
 ('Els divendres a la tarda el servei és específic per a dones.', []),
 ('Reserven les últimes hores per a dones.', []),
 ('Orientació al matí.', []),
])
def test_audience_from_this_card_only(text,audiences):
 import json
 from tools.sheet_data import classify_access
 rules=json.loads(Path('tools/access_rules.json').read_text())
 # Neither the centre name nor the guide section makes the service restricted.
 props=feature(name='CAS',source_url='https://example.test/drogues/',notes=text)['properties']
 assert classify_access(props,rules)['audiences']==audiences


@pytest.mark.parametrize('phrase,limit',[
 ("Un màxim de tres dies a l’any. Si necessites anar més, demana una derivació.",'3_days_year'),
 ("Un màxim de 3 dies a l'any.",'3_days_year'),
 ("Hem organitzat tres dies a l’any de portes obertes.",''),
])
def test_referral_limit_evidence(phrase,limit):
 import json
 from tools.sheet_data import classify_access
 rules=json.loads(Path('tools/access_rules.json').read_text())
 assert classify_access(feature(notes=phrase)['properties'],rules)['referral_limit']==limit


def test_actual_meals_access_including_duplicate_sections(sheet_points):
 from tools.common import normalized
 def conditions(p,need,time):
  return p.get('service_access',{}).get(need,{}).get(time,{'audiences':[p['audience']] if p['audience'] else [],'referral_limit':p['referral_limit']})
 guide=[f['properties'] for f in sheet_points if f['properties']['source']=='arrels-guia']
 limits=[p for p in guide if p['referral_limit']=='3_days_year']
 assert {p['name'] for p in limits}=={'Menjador social del Paral·lel','Menjador social de Navas','La Terrasseta','Centre de Primera Acollida Nou Barris'}
 found=set()
 for p in guide:
  if 'food' not in p['needs']:continue
  name=normalized(p['name'])
  expected=next((prefix for prefix in ('cas','ambit','redan','ard','metzineres') if name.startswith(prefix)),None)
  if not expected:continue
  found.add(expected)
  hours=p.get('need_hours',{}).get('food',p['opening_hours'])
  for schedule in hours if isinstance(hours,list) else [hours]:
   assert 'drug_use' in conditions(p,'food',schedule)['audiences'], (name,schedule)
   if expected=='metzineres':
    assert 'women' in conditions(p,'food',schedule)['audiences']
 assert found=={'cas','ambit','redan','ard','metzineres'}
 meridiana=next(p for p in guide if p['id']=='arrels-42e20f3f9dd6e9e9ed3b')
 for need in ('hygiene','rest'):
  assert conditions(meridiana,need,meridiana['need_hours'][need])['audiences']==[]
 terrasseta=next(p for p in limits if p['name']=='La Terrasseta')
 assert conditions(terrasseta,'papers',terrasseta['opening_hours'])['referral_limit']==''
