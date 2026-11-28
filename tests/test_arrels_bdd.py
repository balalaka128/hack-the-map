from tools.arrels_bdd import safe_text, osm, street_key, maps_url, address_of, coords_of


def test_free_text_with_contacts_is_dropped():
 assert safe_text('Dilluns de 9 a 14. Truca a maria@ext.bcn.cat') == ''
 assert safe_text('Dilluns de 9 a 14. Telèfon 93 412 34 56') == ''
 assert safe_text('Mes info a www.exemple.cat') == ''
 assert safe_text('De dilluns a divendres de 9 a 14') == 'De dilluns a divendres de 9 a 14'


def test_hours_variants():
 assert osm('de lunes a viernes de 10:00 a 12:30') == 'Mo-Fr 10:00-12:30'
 assert osm('Dilluns a divendres de 8am a 2pm') == 'Mo-Fr 08:00-14:00'
 assert osm('24H') == '24/7'
 assert osm('Cal trucar abans') == ''


def test_street_key_ignores_prefix_and_case():
 assert street_key('Carrer de Marie Curie, 16') == street_key('C/ Marie Curie 16') or street_key('Carrer de Marie Curie, 16') == street_key('marie curie 16')


def test_maps_url_only_google():
 assert maps_url({162: 'https://evil.example/maps/x'}) == ''
 assert maps_url({162: 'https://www.google.es/maps/place/X/@41.1,2.1,17z/data=!4m6?entry=ttu'}) == 'https://www.google.com/maps/place/X'


def test_coordinates_are_never_invented():
 assert coords_of({6: 'Barcelona'}) is None
 assert coords_of({6: '41.39432620896933, 2.1904551140038824'}) == (2.1904551140038824, 41.39432620896933)
 assert coords_of({6: '40.123456, 3.500000'}) == 'outside'


def test_zip_padding():
 assert address_of({3: 'Passeig Pujades 29', 5: 'BARCELONA', 7: '8018'})[1] == 'Passeig Pujades 29, 08018 Barcelona'
