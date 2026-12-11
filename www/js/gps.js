// GPS-Empfang: laufende Position mit Genauigkeit, Abonnenten werden benachrichtigt.
import { isNative, Geolocation } from './native.js';

let watchId = null;
let last = null;
const listeners = new Set();

export function accuracyClass(acc) {
  if (acc == null) return '';
  if (acc <= 3) return 'good';
  if (acc <= 8) return 'mid';
  return 'bad';
}

export function lastFix() { return last; }

export function onFix(fn) { listeners.add(fn); if (last) fn(last); return () => listeners.delete(fn); }

function emit(fix) { last = fix; listeners.forEach(fn => { try { fn(fix); } catch (e) { console.error(e); } }); }

function toFix(pos) {
  const c = pos.coords;
  return { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, t: pos.timestamp || Date.now() };
}

export async function startGps() {
  if (watchId !== null) return true;
  if (isNative) {
    try {
      let perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location'] });
      if (perm.location !== 'granted') return false;
    } catch (e) { console.warn(e); return false; }
    watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0, minimumUpdateInterval: 500, interval: 1000 },
      (pos, err) => { if (pos) emit(toFix(pos)); else if (err) console.warn('GPS', err); });
    return true;
  }
  if (!navigator.geolocation) return false;
  watchId = navigator.geolocation.watchPosition(p => emit(toFix(p)), e => console.warn(e),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  return true;
}

export async function stopGps() {
  if (watchId === null) return;
  if (isNative) await Geolocation.clearWatch({ id: watchId });
  else navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
