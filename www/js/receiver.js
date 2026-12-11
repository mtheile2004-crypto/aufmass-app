// Verbindung zum externen Empfänger nach gespeicherten Einstellungen.
import { isNative, ExternalGnss } from './native.js';
import { settings } from './store.js';
import { hookExternal } from './gps.js';

export function receiverConfig() {
  return settings.get('empfaenger', { typ: '', address: '', name: '', deviceId: null, baud: 115200, auto: true,
    ntrip: { aktiv: false, host: '', port: 2101, mountpoint: '', user: '', password: '' } });
}
export function saveReceiverConfig(c) { settings.set('empfaenger', c); }

export async function connectReceiver(c = receiverConfig()) {
  if (!isNative) throw new Error('Nur in der Android-App möglich');
  await hookExternal();
  if (c.typ === 'bluetooth') await ExternalGnss.connectBluetooth({ address: c.address });
  else if (c.typ === 'usb') await ExternalGnss.connectUsb({ deviceId: c.deviceId, baud: Number(c.baud) || 115200 });
  else throw new Error('Kein Empfänger eingerichtet');
  if (c.ntrip && c.ntrip.aktiv) await startNtrip(c);
}

export async function startNtrip(c = receiverConfig()) {
  const n = c.ntrip;
  await ExternalGnss.startNtrip({ host: n.host.trim(), port: Number(n.port) || 2101, mountpoint: n.mountpoint.trim(), user: n.user, password: n.password });
}

export async function disconnectReceiver() { if (isNative) await ExternalGnss.disconnect(); }

// Beim App-Start automatisch verbinden (nur Bluetooth; USB braucht das eingesteckte Kabel).
export async function autoConnect() {
  const c = receiverConfig();
  if (!isNative || !c.auto || c.typ !== 'bluetooth' || !c.address) return;
  try { await connectReceiver(c); } catch (e) { console.warn('Automatisch verbinden fehlgeschlagen', e); }
}
