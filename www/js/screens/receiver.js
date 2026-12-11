import { h, esc, toast, menu } from '../ui.js';
import { isNative, ExternalGnss } from '../native.js';
import { receiverConfig, saveReceiverConfig, connectReceiver, disconnectReceiver, startNtrip } from '../receiver.js';
import { onExternalStatus, onFix, QUALITY } from '../gps.js';

export function showReceiver(root, _args, nav) {
  root.appendChild(h(`<div class="topbar"><button class="icon-btn" data-a="back">←</button><h1>Externer Empfänger</h1></div>`));
  const content = h('<div class="content"></div>');
  root.appendChild(content);
  root.querySelector('[data-a=back]').onclick = () => nav.back();
  const c = receiverConfig();

  content.innerHTML = `
    <p style="color:var(--muted);line-height:1.45;margin:4px">Ein GNSS- oder RTK-Empfänger (z. B. Roverstab-Antenne) wird per Bluetooth oder USB-Kabel verbunden. Er muss NMEA-Daten ausgeben (GGA, am besten auch GST). Solange er Positionen liefert, misst die App damit statt mit dem Handy-GPS.</p>
    <div class="section-title">Status</div>
    <div class="info-list">
      <div class="item"><span>Verbindung</span><b data-s="conn">…</b></div>
      <div class="item"><span>Position</span><b data-s="fix">…</b></div>
      <div class="item"><span>Korrekturdaten (NTRIP)</span><b data-s="ntrip">…</b></div>
    </div>
    <p data-s="err" style="color:var(--red);margin:4px" hidden></p>
    <div class="section-title">Empfänger</div>
    <div class="info-list" style="padding:12px 14px">
      <label class="field"><span>Verbindungsart</span><select data-f="typ">
        <option value="">(keiner)</option><option value="bluetooth">Bluetooth</option><option value="usb">USB-Kabel</option></select></label>
      <div data-f="devwrap"><label class="field"><span>Gerät</span><button class="btn secondary block" data-a="pick">${esc(c.name || 'Gerät auswählen …')}</button></label></div>
      <label class="field" data-f="baudwrap"><span>Baudrate (USB)</span><select data-f="baud">
        ${[9600, 19200, 38400, 57600, 115200, 230400, 460800].map(b => `<option ${b == c.baud ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label class="check-row" style="border:0"><input type="checkbox" data-f="auto" ${c.auto ? 'checked' : ''}><span>Beim Start automatisch verbinden (Bluetooth)</span></label>
    </div>
    <div class="section-title">RTK-Korrekturdaten (NTRIP)</div>
    <div class="info-list" style="padding:12px 14px">
      <p style="color:var(--muted);font-size:14px;margin:0 0 10px">Für Zentimeter-Genauigkeit braucht ein RTK-Empfänger Korrekturdaten, z. B. von SAPOS HEPS (in NRW kostenlos, Registrierung unter registrierung.saposnrw.de) oder einer eigenen Basis. Die Zugangsdaten bekommst du vom Anbieter.</p>
      <label class="check-row" style="border:0"><input type="checkbox" data-f="naktiv" ${c.ntrip.aktiv ? 'checked' : ''}><span>NTRIP verwenden</span></label>
      <label class="field"><span>Server</span><input data-f="host" value="${esc(c.ntrip.host)}" placeholder="Adresse vom Anbieter" autocapitalize="off"></label>
      <label class="field"><span>Port</span><input data-f="port" inputmode="numeric" value="${esc(c.ntrip.port)}"></label>
      <label class="field"><span>Mountpoint</span><input data-f="mount" value="${esc(c.ntrip.mountpoint)}" autocapitalize="off"></label>
      <label class="field"><span>Benutzer</span><input data-f="user" value="${esc(c.ntrip.user)}" autocapitalize="off"></label>
      <label class="field"><span>Passwort</span><input data-f="pass" type="password" value="${esc(c.ntrip.password)}"></label>
    </div>
    <div class="btnrow" style="margin-top:12px"><button class="btn secondary" data-a="off">Trennen</button><button class="btn" data-a="on">Speichern und verbinden</button></div>`;

  const $ = sel => content.querySelector(sel);
  const typ = $('[data-f=typ]');
  typ.value = c.typ || '';
  const updVis = () => {
    $('[data-f=devwrap]').hidden = !typ.value;
    $('[data-f=baudwrap]').hidden = typ.value !== 'usb';
  };
  typ.onchange = () => { if (typ.value !== c.typ) { c.address = ''; c.deviceId = null; c.name = ''; $('[data-a=pick]').textContent = 'Gerät auswählen …'; } c.typ = typ.value; updVis(); };
  updVis();

  $('[data-a=pick]').onclick = async () => {
    if (!isNative) { toast('Nur in der Android-App möglich'); return; }
    try {
      if (typ.value === 'bluetooth') {
        const { devices } = await ExternalGnss.listBluetooth();
        if (!devices.length) { toast('Keine gekoppelten Geräte. Den Empfänger zuerst in den Android-Bluetooth-Einstellungen koppeln.', 6000); return; }
        const d = await menu('Gekoppeltes Gerät wählen', devices.map(d => ({ label: `${d.name}`, value: d })));
        if (d) { c.address = d.address; c.name = d.name; $('[data-a=pick]').textContent = d.name; }
      } else {
        const { devices } = await ExternalGnss.listUsb();
        if (!devices.length) { toast('Kein USB-Empfänger gefunden. Kabel (USB-C/OTG) prüfen.', 6000); return; }
        const d = await menu('USB-Gerät wählen', devices.map(d => ({ label: d.name, value: d })));
        if (d) { c.deviceId = d.deviceId; c.name = d.name; $('[data-a=pick]').textContent = d.name; }
      }
    } catch (e) { toast(e.message || String(e), 5000); }
  };

  const collect = () => {
    c.typ = typ.value; c.baud = Number($('[data-f=baud]').value); c.auto = $('[data-f=auto]').checked;
    c.ntrip = { aktiv: $('[data-f=naktiv]').checked, host: $('[data-f=host]').value.trim(), port: Number($('[data-f=port]').value) || 2101,
      mountpoint: $('[data-f=mount]').value.trim(), user: $('[data-f=user]').value.trim(), password: $('[data-f=pass]').value };
    saveReceiverConfig(c);
  };
  $('[data-a=on]').onclick = async (e) => {
    collect();
    if (!c.typ || (c.typ === 'bluetooth' && !c.address) || (c.typ === 'usb' && c.deviceId == null)) { toast('Bitte Verbindungsart und Gerät wählen'); return; }
    if (c.ntrip.aktiv && (!c.ntrip.host || !c.ntrip.mountpoint)) { toast('Für NTRIP bitte Server und Mountpoint eintragen'); return; }
    e.target.disabled = true; e.target.textContent = 'Verbinde …';
    try { await connectReceiver(c); toast('Empfänger verbunden'); }
    catch (err) { toast(err.message || String(err), 6000); }
    e.target.disabled = false; e.target.textContent = 'Speichern und verbinden';
  };
  $('[data-a=off]').onclick = async () => { collect(); await disconnectReceiver(); toast('Getrennt'); };

  const unsubS = onExternalStatus(s => {
    $('[data-s=conn]').textContent = s.connected ? `verbunden (${s.device || s.source})` : 'nicht verbunden';
    const ntripTxt = { aus: 'aus', verbinde: 'verbinde …', verbunden: `verbunden, ${Math.round((s.ntripBytes || 0) / 1024)} kB empfangen`, getrennt: 'getrennt, neuer Versuch …', fehler: 'Fehler' };
    $('[data-s=ntrip]').textContent = ntripTxt[s.ntrip] || s.ntrip || 'aus';
    const err = $('[data-s=err]');
    if (s.error) { err.hidden = false; err.textContent = s.error; } else if (s.connected && !s.noFix) err.hidden = true;
    if (s.connected && s.noFix) $('[data-s=fix]').textContent = 'kein Fix (Empfänger sucht Satelliten)';
    if (!s.connected) $('[data-s=fix]').textContent = '–';
  });
  const unsubF = onFix(f => {
    if (f.src !== 'extern') return;
    $('[data-s=fix]').textContent = `${QUALITY[f.quality] || 'Fix'} · ± ${f.acc < 0.1 ? (f.acc * 100).toFixed(0) + ' cm' : f.acc.toFixed(2) + ' m'} · ${f.sats} Sat.`;
  });
  return () => { unsubS(); unsubF(); };
}
