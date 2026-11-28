import L from 'leaflet';
import 'leaflet.markercluster';
import { categoryForPlace, familyForPlace } from './config';
import { glyphTile } from './icons';
import type { Place } from './types';

function span(text: string) {
  const element = document.createElement('span');
  element.textContent = text;
  return element;
}

export function mapPins(map: L.Map, openPlace: (place: Place) => void) {
  const clusters = L.markerClusterGroup({
    disableClusteringAtZoom:17, maxClusterRadius:55, removeOutsideVisibleBounds:true,
    showCoverageOnHover:false, animate:false,
    iconCreateFunction: cluster => {
      const n = cluster.getChildCount();
      const size = n >= 100 ? 56 : n >= 10 ? 48 : 44;
      return L.divIcon({
        html:span(String(n)), className:`place-cluster ${n >= 100 ? 'c-l' : n >= 10 ? 'c-m' : 'c-s'}`,
        iconSize:[size,size], iconAnchor:[size/2,size/2]
      });
    }
  }).addTo(map);
  const individual = L.layerGroup();
  const cache = new WeakMap<Place,L.Marker>();
  let displayed: Place[] | undefined;
  let previousView: {center:L.LatLng;zoom:number;snap:number|undefined} | undefined;
  let needsFit = false;

  function markerFor(p: Place) {
    const existing = cache.get(p);
    if (existing) return existing;
    const [lon, lat] = p.geometry!.coordinates;
    const category = categoryForPlace(p);
    const family = familyForPlace(p);
    const glyph = document.createElement('span');
    glyph.dataset.shape = family.shape;
    glyph.innerHTML = glyphTile(category?.key ?? 'info', {size:36, shape:'squircle'}); // static markup built from code constants only
    glyph.style.setProperty('--family', family.color);
    const marker = L.marker([lat,lon], {
      title:p.properties.name, alt:p.properties.name,
      icon:L.divIcon({html:glyph,className:'place-pin',iconSize:[36,36],iconAnchor:[18,18]})
    });
    marker.on('click', () => openPlace(p));
    marker.bindTooltip(span(p.properties.name));
    cache.set(p, marker);
    return marker;
  }

  return (points: Place[], isOpen?: (p: Place) => boolean) => {
    if (isOpen && !previousView) {
      previousView = {center:map.getCenter(),zoom:map.getZoom(),snap:map.options.zoomSnap};
      clusters.remove();
      clusters.clearLayers();
      individual.addTo(map);
      // Fit the full width on a phone without rounding down to a whole zoom level.
      map.options.zoomSnap = 0.1;
      needsFit = true;
      displayed = undefined;
    } else if (!isOpen && previousView) {
      individual.remove();
      individual.clearLayers();
      map.options.zoomSnap = previousView.snap;
      map.invalidateSize({pan:false});
      map.setView(previousView.center,previousView.zoom,{animate:false});
      clusters.addTo(map);
      previousView = undefined;
      displayed = undefined;
    }
    if (points !== displayed) {
      const pins = points.filter(p=>p.geometry).map(markerFor);
      if (isOpen) {
        individual.clearLayers();
        if (needsFit && pins.length) {
          map.invalidateSize({pan:false});
          map.fitBounds(L.latLngBounds(pins.map(m=>m.getLatLng())),{
            paddingTopLeft:[18,68],paddingBottomRight:[18,72],maxZoom:16,animate:false
          });
          needsFit = false;
        }
        for (const marker of pins) individual.addLayer(marker);
      } else {
        clusters.clearLayers();
        for (const pin of pins) {
          pin.setOpacity(1);
          pin.setZIndexOffset(0);
        }
        clusters.addLayers(pins);
      }
      displayed = points;
    }
    if (isOpen) {
      for (const place of points) {
        if (!place.geometry) continue;
        const pin = cache.get(place)!;
        const open = isOpen(place);
        const opacity = open ? 1 : 0.15;
        if (pin.options.opacity !== opacity) pin.setOpacity(opacity);
        const offset = open ? 1500 : 0;
        if (pin.options.zIndexOffset !== offset) pin.setZIndexOffset(offset);
        pin.getElement()?.classList.toggle('week-open', open);
      }
    }
  };
}
