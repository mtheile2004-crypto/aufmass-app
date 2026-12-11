// Kartenanzeige (Leaflet) mit Luftbild oder Straßenkarte.
import { settings } from './store.js';

const LAYERS = {
  luftbild: { name: 'Luftbild', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', opts: { maxNativeZoom: 19, attribution: 'Esri, Maxar' } },
  karte: { name: 'Straßenkarte', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', opts: { maxNativeZoom: 19, attribution: '© OpenStreetMap' } },
};

export function createMap(el) {
  const L = window.L;
  const map = L.map(el, { zoomControl: false, attributionControl: true, maxZoom: 23 }).setView([51.16, 10.45], 6);
  map.attributionControl.setPrefix('Leaflet');
  let layerKey = settings.get('kartentyp', 'luftbild');
  if (!LAYERS[layerKey]) layerKey = 'luftbild';
  let tile = null;
  function setLayer(k) {
    if (tile) map.removeLayer(tile);
    const def = LAYERS[k];
    tile = L.tileLayer(def.url, { ...def.opts, maxZoom: 23 }).addTo(map);
    layerKey = k;
    settings.set('kartentyp', k);
    return def.name;
  }
  setLayer(layerKey);

  let meMarker = null, meCircle = null, lastFix = null, first = true;
  const userMoveFns = [];
  map.on('dragstart', () => userMoveFns.forEach(f => f()));

  return {
    leaflet: map,
    toggleLayer() { return setLayer(layerKey === 'luftbild' ? 'karte' : 'luftbild'); },
    setMe(fix, follow) {
      lastFix = fix;
      const ll = [fix.lat, fix.lon];
      if (!meMarker) {
        meMarker = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me-marker"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
        meCircle = L.circle(ll, { radius: fix.acc, color: '#1976d2', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
      } else { meMarker.setLatLng(ll); meCircle.setLatLng(ll); meCircle.setRadius(fix.acc); }
      if (first && !this.hasContent) { map.setView(ll, 19); }
      else if (follow) map.panTo(ll, { animate: true });
      first = false;
    },
    hasContent: false,
    centerOnMe() { if (lastFix) map.setView([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 19)); },
    onUserMove(fn) { userMoveFns.push(fn); },
    destroy() { map.remove(); },
  };
}
