"""Arrels database (Excel "BDD Recursos - Guia de carrer") -> public/data/arrels.geojson.

uv run python tools/arrels_bdd.py <path-to.xlsx>

One general converter, standard library only. The Excel stays outside the repository (it holds staff
contacts). Only an explicit whitelist of columns is read: contact person, e-mails, "who called",
internal notes, edit links and free-text observations are never opened. Unsure about a field -> not taken.
Output follows the Place schema of the app (see src/types.ts), so the whole app works on it unchanged.
"""
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from tools.common import normalized, valid_coords  # noqa: E402
from tools.hours import parse_hours  # noqa: E402
from tools.districts import read_barris, assign_barris  # noqa: E402

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
SOURCE = 'arrels-guia'  # the app treats this source as the Arrels layer
SOURCE_URL = 'https://www.arrelsfundacio.org/guia-practica/'

# ---- column whitelist (0-based index in sheet "Respostes Formulari") ----
C_DATE, C_NAME, C_NAME2, C_STREET, C_CITY, C_STATE, C_ZIP = 0, 2, 169, 3, 5, 6, 7
C_COORD2 = 112
C_MAPS = (162, 163)
# service key -> (flag column, hours column, appointment column, women column, animals column, kinds column)
SERVICES = {
    'sleep':    dict(flag=12, hours=13, appt=16, women=18, animal=20),
    'rest':     dict(flag=22, hours=23, appt=24, women=26, animal=28),
    'food':     dict(flag=30, hours=33, appt=36, women=None, animal=38, kinds=32),
    'hygiene':  dict(flag=40, hours=43, appt=44, women=46, animal=48, kinds=42),
    'work':     dict(flag=50, hours=55, appt=56, women=58, animal=60, kinds=52),
    'storage':  dict(flag=62, hours=65, appt=66, women=None, animal=68, kinds=64),
    'advice':   dict(flag=70, hours=73, appt=74, women=76, animal=78, kinds=72),
    'drug':     dict(flag=80, hours=82, appt=83, women=86, animal=88),
    'health':   dict(flag=109, hours=118, appt=161, women=None, animal=None),
}
ORDER = ['food', 'sleep', 'rest', 'hygiene', 'storage', 'health', 'drug', 'work', 'advice']
CATEGORY = {'sleep': 'sleep', 'rest': 'rest', 'food': 'food', 'hygiene': 'hygiene', 'storage': 'storage',
            'health': 'health', 'drug': 'health', 'work': 'info', 'advice': 'info'}
NEED = {'sleep': 'sleep', 'rest': 'rest', 'food': 'food', 'hygiene': 'hygiene', 'storage': 'storage',
        'health': 'health', 'drug': 'health', 'work': 'papers', 'advice': 'papers'}
CAT_ORDER = ['women', 'food', 'sleep', 'rest', 'hygiene', 'storage', 'health', 'info']

MEALS = {'esmorzar': 'Esmorzar', 'dinar': 'Dinar', 'berenar': 'Berenar/sopar', 'sopar': 'Berenar/sopar'}
HYGIENE = {'dutx': 'Dutxes', 'perruq': 'Tallar-se el cabell', 'bugader': 'Rentar la roba', 'rober': 'Armari de roba (rober)'}
ADVICE = {'jur': 'Assessorament jurídic', 'legal': 'Assessorament legal', 'orientaci': 'Orientació social (padró, ajuts)',
          'administrativa': 'Situació administrativa', 'sanit': 'Orientació de salut', 'viol': 'Violència de gènere',
          'agress': 'Agressions o discriminació (drets)'}
STORAGE = {'correspond': 'Rebre correspondència', 'dia': 'Consigna', 'nit': 'Consigna', 'temps': 'Consigna', 'documenta': 'Consigna'}
STATIC = {'sleep': 'Dormir', 'rest': 'On descansar durant el dia', 'work': 'Feina', 'drug': 'Drogodependència',
          'health': 'Atenció sanitària', 'advice': 'Orientació social (padró, ajuts)', 'food': 'Alimentació', 'storage': 'Consigna', 'hygiene': 'Higiene'}

# ---- Excel reader (stdlib only) ----
def _col(ref):
    n = 0
    for c in re.match(r'[A-Z]+', ref).group():
        n = n * 26 + ord(c) - 64
    return n - 1


def read_rows(path):
    z = zipfile.ZipFile(path)
    strings = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            strings.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    root = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    rows = []
    for r in root.find('m:sheetData', NS)[1:]:  # first row = headers
        d = {}
        for c in r:
            v = c.find('m:v', NS)
            if c.get('t') == 'inlineStr':
                val = ''.join(x.text or '' for x in c.iter('{%s}t' % NS['m']))
            elif v is None:
                continue
            else:
                val = strings[int(v.text)] if c.get('t') == 's' else v.text
            d[_col(c.get('r'))] = val
        if d:
            rows.append(d)
    return rows


# ---- cleaning ----
PHONE = re.compile(r'(?:\+?\d[\s.\-]?){9,}')
BAD = re.compile(r'@|https?://|www\.', re.I)


def one_line(v):
    return re.sub(r'\s+', ' ', (v or '').replace('\n', '. ')).strip(' .;')


def safe_text(v, limit=350):
    """Free text is taken only if it holds nothing personal-looking; else ''."""
    t = one_line(v)
    if not t or len(t) > limit or BAD.search(t) or PHONE.search(t):
        return ''
    return t


def ask(r, i):
    return (r.get(i) or '').strip() if i is not None else ''


def parts(v):
    return [x.strip() for x in (v or '').split('\n') if x.strip()]


def coords_of(r):
    for i in (C_STATE, C_COORD2):
        m = re.search(r'(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})', r.get(i, ''))
        if m:
            lat, lon = float(m[1]), float(m[2])
            return (lon, lat) if valid_coords(lon, lat) else 'outside'
    return None


def maps_url(r):
    for i in C_MAPS:
        u = (r.get(i) or '').strip()
        m = re.match(r'https://(?:www\.google\.(?:com|es)|maps\.app\.goo\.gl|goo\.gl)(/[^?#\s]*)?', u)
        if not m:
            continue
        host_ok = u.startswith(('https://www.google.com/maps/', 'https://www.google.es/maps/', 'https://maps.app.goo.gl/', 'https://goo.gl/maps/'))
        if not host_ok:
            continue
        u = u.replace('https://www.google.es/', 'https://www.google.com/')
        return re.sub(r'/@.*$', '', u.split('?')[0])  # no "@" in the published data
    return ''


def street_key(s):
    s = normalized(s)
    s = re.sub(r'\b(carrer|calle|c|av|avda|avinguda|avenida|passeig|paseo|pg|de|del|la|el|dels|les|d|l)\b', ' ', s)
    return re.sub(r'[^a-z0-9]', '', s)


def address_of(r):
    street = one_line(r.get(C_STREET))
    zip_ = ''.join(ch for ch in (r.get(C_ZIP) or r.get(C_CITY) or '') if ch.isdigit())
    zip_ = zip_.zfill(5) if 3 <= len(zip_) <= 5 else ''
    city = one_line(r.get(C_CITY))
    city = '' if (not city or any(ch.isdigit() for ch in city) or normalized(city).startswith('prova')) else city.title()
    zm = re.search(r'\b(0\d{4})\b', street)
    if zm and not zip_:
        zip_ = zm[1]
    street = re.sub(r',?\s*\b0\d{4}\b', '', street).strip(' ,')
    tail = ' '.join(x for x in (zip_, city or ('Barcelona' if zip_.startswith('08') else '')) if x)
    return street, ', '.join(x for x in (street, tail) if x)


def same_site(g, street, c):
    """Same name and same place: points within 100 m, or the same street number, or one of the two has no street."""
    from tools.common import distance
    if g['coords'] and c and distance(g['coords'], c) <= 100:
        return True
    a, b = set(re.findall(r'\d+', g['street'])), set(re.findall(r'\d+', street))
    if a and b:  # the same number, unless the two points are clearly in different parts of the city
        return bool(a & b) and not (g['coords'] and c and distance(g['coords'], c) > 1500)
    return not (g['street'] and street) or street_key(g['street']) == street_key(street)


# ---- per-row service extraction ----
def service_of(key, r, cfg):
    flag = ask(r, cfg['flag'])
    low = normalized(flag)
    if key == 'rest':
        if low != 'si':
            return None
        access = None
    elif low.startswith('si, d'):
        access = 'direct'
    elif low.startswith('si, per') or 'derivaci' in low:
        access = 'referral'
    else:
        return None
    hours = safe_text(r.get(cfg['hours'])) if cfg.get('hours') else ''
    appt_raw = normalized(ask(r, cfg.get('appt')))
    appt = True if appt_raw.startswith('si') else False if appt_raw.startswith('no') else None
    w = normalized(ask(r, cfg.get('women')))
    women = 'entity' if 'entitat d' in w and 'dones' in w else 'separate' if w.startswith('si') else 'separate' if 'separat' in w else ''
    a = normalized(ask(r, cfg.get('animal')))
    animals = a.startswith('si') or 'es pot anar amb el gos' in a
    kinds = normalized(ask(r, cfg.get('kinds')))
    return dict(access=access, hours=hours, appt=appt, women=women, animals=animals, kinds=kinds)


def labels(key, s):
    k = s['kinds']
    out = []
    table = {'food': MEALS, 'hygiene': HYGIENE, 'advice': ADVICE, 'storage': STORAGE}.get(key, {})
    for frag, label in table.items():
        if frag in k and label not in out:
            out.append(label)
    if key == 'storage' and not out:
        out.append(STATIC['storage'])
    return out or [STATIC[key]]


def osm(text):
    t = normalized(text).replace('\u2019', "'")
    if re.fullmatch(r'(?:de dilluns a diumenge,? )?(?:les |obert )?24 ?h(?:ores)?(?: del dia)?\.?', t.strip()):
        return '24/7'
    t = re.sub(r'(\d),(\d{2})\b', r'\1:\2', t)                      # 7,30 -> 7:30
    t = re.sub(r'(\d)\s*:\s+(\d{2})', r'\1:\2', t)                  # 16: 30 -> 16:30
    t = re.sub(r'\b(\d{1,2}):(\d{2})\s*h\b\.?', r'\1:\2', t)
    t = re.sub(r'\b(\d{1,2})\s*h\b\.?', r'\1', t)
    t = re.sub(r'\bde\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*a\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)', _ampm, t)
    for es, ca in (('lunes', 'dilluns'), ('martes', 'dimarts'), ('miercoles', 'dimecres'), ('jueves', 'dijous'),
                   ('viernes', 'divendres'), ('sabados', 'dissabte'), ('sabado', 'dissabte'), ('domingos', 'diumenge'),
                   ('domingo', 'diumenge'), (' y ', ' i ')):
        t = t.replace(es, ca)
    t = re.sub(r'\b(dilluns|dimarts|dimecres|dijous|divendres|dissabtes?|diumenges?)\s*-\s*(dilluns|dimarts|dimecres|dijous|divendres|dissabtes?|diumenges?)', r'\1 a \2', t)
    t = re.sub(r'^(?:horaris?\s*:?\s*)', '', t.strip())
    if re.fullmatch(r'(?:de dilluns a diumenge,? )?(?:les |obert )?24 ?h(?:ores)?(?: del dia)?\.?', t.strip()):
        return '24/7'
    return parse_hours(t)


def _ampm(m):
    h1, m1, p1, h2, m2, p2 = m.groups()
    f = lambda h, p: (int(h) % 12) + (12 if p == 'pm' else 0)
    return f'de {f(h1, p1)}:{m1 or "00"} a {f(h2, p2)}:{m2 or "00"}'


# ---- output size: the app fills in every missing field with its default, so empty ones are not shipped ----
def prune(props):
    return {k: v for k, v in props.items() if not (v in ('', None) or v == [] or (k == 'needs_appointment' and v is False))}


def write_more(points_json, out_json):
    """Optional layer "more places": open city data from points.geojson, without the old web-guide rows the Arrels database replaces."""
    data = json.loads(points_json.read_text(encoding='utf-8'))
    feats = [{**f, 'properties': prune(f['properties'])} for f in data['features'] if f['properties'].get('source') != SOURCE]
    for f in feats:  # 5 decimals = about 1 m, plenty for a map pin and smaller on the wire
        if f['geometry']:
            f['geometry'] = {'type': 'Point', 'coordinates': [round(c, 5) for c in f['geometry']['coordinates']]}
    out_json.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    return len(feats)


# ---- build ----
def build(xlsx, out_json, barris_csv, report_path=None):
    rows = read_rows(xlsx)
    stats = dict(rows=len(rows), no_name=0, test=0, no_service=0, hours_dropped=0)
    groups = {}
    for r in sorted(rows, key=lambda r: float(r.get(C_DATE) or 0)):
        name = one_line(r.get(C_NAME) or r.get(C_NAME2))
        if not name:
            stats['no_name'] += 1
            continue
        if normalized(name).startswith('prova') or normalized(name) == 'test':
            stats['test'] += 1
            continue
        svc = {}
        for key in ORDER:
            s = service_of(key, r, SERVICES[key])
            if s:
                svc[key] = s
        if not svc:
            stats['no_service'] += 1
            continue
        street, address = address_of(r)
        c = coords_of(r)
        g = next((x for x in groups.setdefault(normalized(name), []) if same_site(x, street, c if c != 'outside' else None)), None)
        if g is None:
            g = dict(name=name, rows=0, svc={}, street=street, address=address, coords=None, maps='', outside=False)
            groups[normalized(name)].append(g)
        g['rows'] += 1
        g['name'], g['address'] = name, address or g['address']
        if c == 'outside':
            g['outside'] = True
        elif c:
            g['coords'], g['outside'] = c, False
        g['maps'] = maps_url(r) or g['maps']
        for key, s in svc.items():  # later submission wins field by field, nothing is dropped
            old = g['svc'].get(key)
            if old:
                s = {**old, **{k: v for k, v in s.items() if v not in ('', None)}}
                s['animals'] = s['animals'] or old['animals']
            g['svc'][key] = s
        stats['_hours_raw'] = stats.get('_hours_raw', 0)

    features, nopoint = [], 0
    for g in [x for lst in groups.values() for x in lst]:
        svc = g['svc']
        cats = [c for c in CAT_ORDER if c in {CATEGORY[k] for k in svc} | ({'women'} if any(s['women'] == 'entity' for s in svc.values()) else set())]
        needs, need_hours, sub = [], {}, []
        for key in ORDER:
            if key not in svc:
                continue
            s = svc[key]
            need = NEED[key]
            if need not in needs:
                needs.append(need)
            sub += [x for x in labels(key, s) if x not in sub]
            if s['hours']:
                o = osm(s['hours'])
                if o:
                    cur = need_hours.setdefault(need, [])
                    if o not in cur:
                        cur.append(o)
        if any(s['women'] for s in svc.values()) and 'women' not in needs:
            needs.append('women')
        if 'women' in cats and 'women' not in needs:
            needs.append('women')
        if any(s['animals'] for s in svc.values()):
            needs.append('dog')
        texts = list(dict.fromkeys(s['hours'] for k in ORDER if k in svc for s in [svc[k]] if s['hours']))
        hours_text = '; '.join(texts)
        flat = [h for v in need_hours.values() for h in v]
        opening = flat[0] if flat else ''
        stats['hours_dropped'] += 0
        access = [s['access'] for s in svc.values() if s['access']]
        p = dict(id='arrels-bdd-' + re.sub(r'[^a-z0-9]', '', normalized(g['name']))[:24] + '-' + (g['street'] and street_key(g['street'])[:10] or 'x'),
                 name=g['name'], category=cats[0], subcategory='; '.join(sub), address=g['address'], district='', neighbourhood='',
                 hours_text=hours_text, opening_hours=opening, notes='', source=SOURCE, source_url=SOURCE_URL, updated_at='',
                 direct_access=(True if 'direct' in access else False if access else None),
                 geo_quality='source' if g['coords'] else 'missing', needs_appointment=any(s['appt'] for s in svc.values()),
                 hours_status='parsed' if opening else 'unknown', needs=needs, categories=cats,
                 audience='women' if any(s['women'] == 'entity' for s in svc.values()) else '', referral_limit='')
        if need_hours:
            p['need_hours'] = {k: v[0] if len(v) == 1 else v for k, v in need_hours.items()}
        if 'drug' in svc:
            p['service_access'] = {'health': {h: {'audiences': ['drug_use'], 'referral_limit': ''} for h in
                                              (need_hours.get('health') or [''])[:3]} or {'': {'audiences': ['drug_use'], 'referral_limit': ''}}}
        # Size budget (380 KiB first load): a long place link is kept only where it is the only locator (no point);
        # the app builds a name + coordinates link by itself for places that have a point.
        if g['maps'] and (len(g['maps']) <= 60 or not g['coords']):
            p['google_maps_url'] = g['maps']
        geom = None
        if g['coords']:
            geom = {'type': 'Point', 'coordinates': [round(g['coords'][0], 6), round(g['coords'][1], 6)]}
        else:
            nopoint += 1
        features.append({'type': 'Feature', 'geometry': geom, 'properties': p})

    ids = {}
    for f in features:  # ids must be unique and stable
        i = f['properties']['id']
        ids[i] = ids.get(i, 0) + 1
        if ids[i] > 1:
            f['properties']['id'] = f'{i}-{ids[i]}'
    assign_barris(features, read_barris(barris_csv))
    for f in features:
        f['properties'] = prune(f['properties'])
    features.sort(key=lambda f: f['properties']['name'].lower())
    out_json.write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    summary = dict(rows=stats['rows'], skipped_no_name=stats['no_name'], skipped_test=stats['test'], skipped_no_service=stats['no_service'],
                   records=len(features), with_point=len(features) - nopoint, without_point=nopoint,
                   outside_area=sum(1 for lst in groups.values() for g in lst if g['outside'] and not g['coords']),
                   hours_parsed=sum(1 for f in features if f['properties'].get('opening_hours')),
                   hours_text_only=sum(1 for f in features if f['properties'].get('hours_text') and not f['properties'].get('opening_hours')),
                   no_hours=sum(1 for f in features if not f['properties'].get('hours_text')))
    return summary


if __name__ == '__main__':
    src = Path(sys.argv[1]).expanduser()
    result = build(src, ROOT / 'public/data/arrels.geojson', ROOT / 'data/raw/barris.csv')
    result['more_places'] = write_more(ROOT / 'public/data/points.geojson', ROOT / 'public/data/more.geojson')
    print(json.dumps(result, ensure_ascii=False, indent=1))
