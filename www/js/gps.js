// GPS-Empfang: Handy-GPS oder externer GNSS-/RTK-Empfänger. Abonnenten bekommen jede neue Position.
import { isNative, Geolocation, ExternalGnss, PhoneGnss } from './native.js';

let watchId = null;
let last = null;
const listeners = new Set();
const statusListeners = new Set();

// Externer Empfänger
let extStatus = { connected: false, ntrip: 'aus' };
let lastExt = 0;          // Zeit der letzten externen Position
let extHooked = false;
let gnssInfo = null;      // Satelliten-Infos vom Handy (genutzt, L5 …)
const gnssListeners = new Set();
export function phoneGnssInfo() { return gnssInfo; }
export function onPhoneGnss(fn) { gnssListeners.add(fn); if (gnssInfo) fn(gnssInfo); return () => gnssListeners.delete(fn); }

export const QUALITY = { 0: 'kein Fix', 1: 'GPS', 2: 'DGPS', 4: 'RTK fix', 5: 'RTK float', 6: 'geschätzt' };

export function accuracyClass(acc) {
  if (acc == null) return '';
  if (acc <= 3) return 'good';
  if (acc <= 8) return 'mid';
  return 'bad';
}

export function lastFix() { return last; }
export function externalStatus() { return extStatus; }

export function onFix(fn) { listeners.add(fn); if (last) fn(last); return () => listeners.delete(fn); }
export function onExternalStatus(fn) { statusListeners.add(fn); fn(extStatus); return () => statusListeners.delete(fn); }

function emit(fix) { last = fix; listeners.forEach(fn => { try { fn(fix); } catch (e) { console.error(e); } }); }

function toFix(pos) {
  const c = pos.coords;
  return { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy, t: pos.timestamp || Date.now(), src: 'handy' };
}

function onInternal(fix) {
  // Solange der externe Empfänger frische Positionen liefert, wird das Handy-GPS ignoriert.
  if (extStatus.connected && Date.now() - lastExt < 3000) return;
  emit(fix);
}

export async function hookExternal() {
  if (extHooked || !isNative) return;
  extHooked = true;
  await ExternalGnss.addListener('position', p => {
    if (!p.quality) { if (extStatus.connected) { extStatus = { ...extStatus, noFix: true }; statusListeners.forEach(f => f(extStatus)); } return; }
    lastExt = Date.now();
    if (extStatus.noFix) { extStatus = { ...extStatus, noFix: false }; statusListeners.forEach(f => f(extStatus)); }
    emit({ lat: p.lat, lon: p.lon, acc: p.acc, alt: p.alt ?? null, t: Date.now(), src: 'extern', quality: p.quality, sats: p.sats, hdop: p.hdop, ageDiff: p.ageDiff });
  });
  await ExternalGnss.addListener('status', s => {
    extStatus = { ...extStatus, ...s };
    statusListeners.forEach(f => { try { f(extStatus); } catch (e) { console.error(e); } });
  });
  try { extStatus = { ...extStatus, ...(await ExternalGnss.getStatus()) }; } catch (e) { /* ignore */ }
}

export async function startGps() {
  if (watchId !== null) return true;
  if (isNative) {
    await hookExternal();
    try {
      let perm = await Geolocation.checkPermissions();
      if (perm.location !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location'] });
      if (perm.location !== 'granted') return extStatus.connected;
    } catch (e) { console.warn(e); return extStatus.connected; }
    // Bevorzugt: reines GNSS vom Chip (ohne WLAN-/Funkzellen-Ortung) mit Satelliten-Infos.
    try {
      await PhoneGnss.addListener('position', p => onInternal({ lat: p.lat, lon: p.lon, acc: p.acc, alt: p.alt ?? null, altAcc: p.altAcc ?? null, t: p.t, src: 'handy', used: p.used, l5: p.l5 }));
      await PhoneGnss.addListener('gnss', g => { gnssInfo = g; gnssListeners.forEach(f => { try { f(g); } catch (e) { console.error(e); } }); });
      await PhoneGnss.start();
      watchId = 'gnss';
    } catch (e) {
      console.warn('Reines GNSS nicht verfügbar, nutze Standortdienst', e);
      watchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0, minimumUpdateInterval: 500, interval: 1000 },
        (pos, err) => { if (pos) onInternal(toFix(pos)); else if (err) console.warn('GPS', err); });
    }
    return true;
  }
  if (!navigator.geolocation) return false;
  watchId = navigator.geolocation.watchPosition(p => onInternal(toFix(p)), e => console.warn(e),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  return true;
}

export async function stopGps() {
  if (watchId === null) return;
  if (isNative) { if (watchId === 'gnss') await PhoneGnss.stop(); else await Geolocation.clearWatch({ id: watchId }); }
  else navigator.geolocation.clearWatch(watchId);
  watchId = null;
}
