# Map of Help Locations

A static app: Vite + TypeScript, MapLibre GL (OpenFreeMap positron vector basemap), PapaParse, opening_hours. No server or API keys required. Python 3.12; handlers use the standard library, tests use pytest.

## Your own table in 10 minutes

1. Install the dependencies once from your local cache: `npm install --offline`, `uv sync`. If there is no cache, installation requires separately approved access to the registries: `npm install`, `uv sync --offline=false`. After that, building the app and the data works offline.
2. Run `npm run dev`. In Filters → Import CSV / GeoJSON, choose a file or drag it into the window. Minimal CSV:

   ```csv
   name,lat,lon,category,address,opening_hours,direct_access
   Example,41.385,2.173,food,Example address,Mo-Su 12:00-14:00,true
   ```

3. The remaining columns follow the single schema from the assignment. `direct_access`: `true`, `false`, or empty. Empty coordinates keep the place in the list. `opening_hours` is OSM format; times are computed for Europe/Madrid.
4. For a permanent replacement, put a FeatureCollection in `public/data/points.geojson`. For an external file, use `?data=<URL-encoded URL>`; the external server must allow CORS. Imported files live in the tab's memory, are never sent to a server, and do not replace the permanent offline dataset.
5. Add new categories only in `src/config.ts`: key, icon, color, five labels. Categories missing from the config are displayed under their original key. A new locale: JSON in `src/i18n/`, registration in `src/i18n.ts`, type and category labels in `src/config.ts`.

## Data

`npm run data` or `uv run python tools/build.py` builds `public/data/points.geojson` and `districts.geojson` from `data/raw/`, manual edits in `data/manual/`, and the local geocoding cache. After building, `npm run data` checks every OSM hours string with the real opening_hours library via `scripts/check-hours.mjs`. The network is not used by default. `tools/sources.yaml` is a JSON subset of YAML 1.2: it can be edited without an extra Python library. It defines sources, categories, include and exclude filters.

Arrels: 11 section files; `index.html` is skipped. Section categories are defined in `tools/arrels_guia.py`. All Arrels places have `direct_access=true` per the assignment terms; restrictions from the section and the card are stored in `notes` (including the limit of three self-directed visits to municipal canteens). Name, address, and hours are not translated. The source date is preserved; a missing date stays empty.

Places without coordinates use standard GeoJSON `geometry: null` instead of a fake point `[0,0]`. Reports for manual work: `data/out/needs_geocoding.csv`, `data/out/hours_unparsed.csv`, `data/out/skipped.csv`. Empty fountain names are filled with «Font d'aigua» and the address; other city records get the dataset name and the address. An empty category excludes the record. Browser import skips bad rows and shows their count (`skipped_rows`, English draft). Make Arrels fixes in the source CSVs in `data/manual/`. The next build will update the map, sheets, and reports.

`uv run python tools/geocode.py` applies only `data/cache/geocode.json`. The only network mode is the explicit `uv run python tools/geocode.py --online`: Nominatim, a pause of at least one second, search limited to Barcelona, result caching. A network failure leaves the point without coordinates. This mode was not run during development.

Duplicates: normalized name and distance ≤50 m. Arrels takes priority; extra categories are kept in `categories`, old IDs in `aliases`, sources in `sources`. Coordinates are rounded to six decimal places. Weekly schedules and explicitly specified seasonal periods are recognized. Conditions, holiday exceptions, and unclear fragments remain unparsed. The astronomical expressions sunrise/sunset/dawn/dusk are treated as unknown in the UI; they cannot be safely evaluated by the current calendar adapter.

The boundaries of the 73 barris are assembled from WKT in `barris.csv`; no ZIP is used. The layer is off by default. For coloring, put `public/data/district_values.csv` with columns `neighbourhood_code,value,label`, or import it with a separate button. The neighbourhood code is compared without leading zeros.

## Checks and deployment

```sh
uv run pytest
npm test
npm run build
```

For an extra check in a foreign time zone: `TZ=America/New_York npm test`. The build checks TypeScript, creates a service worker with a version hash, and measures the compressed size of the offline copy, including `points.geojson`, `areas.json`, and `gaps.json`. Detailed polygons for the map and tiles are loaded separately. The limit is 700 KiB Brotli, raised from 300 KiB when the basemap moved to the MapLibre GL renderer, which added about 380 KiB; the gzip size is reported separately. The hosting must serve Brotli for this limit.

The service worker is enabled only in the production build, on HTTPS or localhost. To verify it: `npm run build`, then `python3 -m http.server 4173 --directory dist`. After the first load, wait for the service worker to activate, reload the page, go offline, and check the list/cards. The app and the permanent set of points are preloaded; the basemap is cached as you browse: vector tiles, font glyphs, sprites and the style JSON from tiles.openfreemap.org share one LRU cache of about 120 entries. Arbitrary external `?data` sets are not cached. When space runs out, the tile cache may be evicted by the browser.

On a phone, the panel expands via a button or a swipe on the handle; the list is served in portions of 60. Arabic mode enables RTL; the `fr` and `ar` translations are still English with `_todo: true`. Additional English labels are marked by the `_draftKeys` array in every dictionary. Printing is A4: the map and the table of filtered places; the table continues onto the following pages if needed.

`npm run deploy` / `npm run deploy:prod` use the installed Vercel CLI. These commands were not run here. Deploy does not trigger a data update; the GeoJSON must be built beforehand.

## Phone check

```sh
npm run build
./node_modules/.bin/vite preview --host 127.0.0.1 --port 4318 --strictPort
node scripts/check-phone.mjs http://127.0.0.1:4318 data/out/phone-check
```

The script uses WebKit from `PW_PATH` (default `/home/claude/Projects/my-route-hackathon/node_modules/playwright-core`), writes a video, frames a–k, and `results.json`, and returns 1 on any error. Playwright is not added as a project dependency. Import files are taken from the neighboring folder `../proverka/`, as specified in the assignment. `CHECK_PHONE_LOCAL_ONLY=1` blocks external traffic, including worker requests; in this mode, checking real basemap downloads will expectedly fail without a cache.

Basemap: the OpenFreeMap positron vector style, rendered natively by MapLibre GL; attribution comes from the vector source and credits OpenFreeMap, OpenMapTiles and OpenStreetMap. The positron palette is muted by design, so categories keep their color and icon; the week view dims only the basemap through a translucent GL layer beneath the pins. Devices without WebGL fall back to a notice while the list and cards stay fully usable. Pins, clusters and the boundaries layer draw as GPU symbol layers with native clustering; hover tooltips and the location dot remain DOM elements.

## Sheet for the first days

Open **Make a sheet** on the map or go to `#sheet`. Choose the recipient's language, one of the 73 barris, the needs, and the first day. For each need and each day, the sheet shows up to three open places within 45 minutes on foot of the barri centroid. If there is nothing nearby, the single nearest open place is shown. The threshold is applied before rounding the minutes. Among matching records, the service with the earliest confirmed opening on that day is selected. The toggle below the needs adds services for people who use drugs. It is off by default. Services for women appear when the need «For women» is selected. If a service has both conditions, both selections are required. The same rules apply to the list without verified hours. Municipal canteens show the limit on self-directed visits. Charging and Wi-Fi come from the city library data. Travel time is estimated from the center of the selected barri with a ×1.3 adjustment for indirect routes, at a speed of 4.5 km/h.

**Print** prints the sheet on A4. **Send link** invokes the system share menu or copies the link. The fragment format is `#s=<language>.<barri code>.<needs, comma-separated>.<YYYY-MM-DD>`, for example `#s=ar.1.food,rest.2026-11-28`. If services for people who use drugs are enabled, `.d` is appended to the end of the link, for example `#s=es.1.food.2026-11-22.d`. Older links open with the toggle off. The date is pinned to the Europe/Madrid time zone. On the recipient's device, the first opening requires a connection. After the app is loaded and the service worker is activated, the sheet can be opened and reloaded offline. The link uses the standard Arrels data even if another map is imported.

- In [coordinates.csv](data/manual/coordinates.csv), provide the address from the guide, latitude, longitude, accuracy, and a comment. `address` means a specific address, `approx_street` a landmark on a street or square. Street spelling variants are matched at build time.
- In [arrels_hours.csv](data/manual/arrels_hours.csv), provide the card ID, title, source text, OSM interval, record flag, and rationale. The record flag refers to a specific service and interval. The value from the manual table takes priority for that row. When several services are merged, keep the source text and check which service the interval belongs to. Leave the field empty if the end of the interval, the day, or the service is unknown.
- The rules for the nine needs are in [need_rules.json](tools/need_rules.json). The expressions for the service audience and the visit limit are edited in [access_rules.json](tools/access_rules.json). The build checks the text of every source card before merging places. The `service_access` field stores conditions that differ for a specific need and schedule. Restrictions are listed in the report as separate reference columns. For multi-service centers, the `need_hours` field stores confirmed schedules per service. After edits, run `npm run data`. The summary report for staff is [arrels_gaps.csv](data/out/arrels_gaps.csv); its copy for the UI is `public/data/gaps.json`.
- In [sheet.json](src/i18n/sheet.json), the Spanish, Catalan, and English texts were provided by the team. French, Arabic, and Romanian are marked `_review` and await review by native speakers. In the staff interface, the new French and Arabic labels are still English.
- **Time of the week** collapses the list and fits the zoom once for the Arrels points in the selected categories. Every place gets its own marker. Open places are highlighted; closed places and places without hours are shown pale. Closing the scale returns the regular map with the list and marker clustering. The denominator counts places with known hours in the selected categories. The slider and manual day selection use one week from Monday to Sunday in Barcelona time.

For a video check, after building run the preview and, in another terminal, run:

```sh
./node_modules/.bin/vite preview --host 127.0.0.1 --port 4319 --strictPort
node scripts/semka-listok.mjs http://127.0.0.1:4319 ../kontsept-a/semka
```

The script saves a WebM, phone frames 390×844, Arabic and Spanish print frames, and `results.json`. It checks link copying, its offline reload, and the time on the map. In the Linux WebKit build without a system TLS module, the real OpenFreeMap basemap requests needed for recording are fetched via Playwright's HTTPS transport.
