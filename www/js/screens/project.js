import { loadProject } from '../store.js';
import { h, esc, toast } from '../ui.js';
import { startGps, onFix, accuracyClass } from '../gps.js';
import { createMap } from '../map.js';
import { AppTools, isNative } from '../native.js';

export function showProject(root, { id }, nav) {
  root.appendChild(h(`<div class="topbar"><button class="icon-btn" data-a="back">←</button><h1>…</h1></div>`));
  const wrap = h(`<div class="map-wrap"><div id="map"></div>
    <div class="map-btns">
      <button class="map-btn" data-a="center" aria-label="Auf meine Position">◎</button>
      <button class="map-btn" data-a="layer" aria-label="Kartenart">🗺</button>
    </div></div>`);
  root.appendChild(wrap);
  const bar = h(`<div class="gpsbar"><div class="gps-dot"></div>
    <div class="gps-text"><div class="gps-acc">GPS wird gesucht …</div><div class="gps-sub">Bitte draußen unter freiem Himmel stehen</div></div></div>`);
  root.appendChild(bar);
  root.querySelector('[data-a=back]').onclick = () => nav.back();

  let project = null;
  const map = createMap(wrap.querySelector('#map'));
  let follow = true;
  wrap.querySelector('[data-a=center]').onclick = () => { follow = true; map.centerOnMe(); };
  wrap.querySelector('[data-a=layer]').onclick = () => { const name = map.toggleLayer(); toast(name); };
  map.onUserMove(() => { follow = false; });

  loadProject(id).then(p => { project = p; root.querySelector('.topbar h1').textContent = p.name; })
    .catch(e => { toast('Projekt nicht gefunden'); console.error(e); nav.back(); });

  const dot = bar.querySelector('.gps-dot');
  const accEl = bar.querySelector('.gps-acc');
  const subEl = bar.querySelector('.gps-sub');
  const unsub = onFix(fix => {
    dot.className = 'gps-dot ' + accClass(fix.acc);
    accEl.textContent = `± ${fix.acc < 10 ? fix.acc.toFixed(1) : Math.round(fix.acc)} m`;
    subEl.textContent = fix.acc <= 3 ? 'Gute Genauigkeit' : fix.acc <= 8 ? 'Mittlere Genauigkeit, kurz warten hilft oft' : 'Ungenau, freie Sicht zum Himmel suchen';
    map.setMe(fix, follow);
  });
  function accClass(a) { return accuracyClass(a); }

  startGps().then(ok => {
    if (!ok) { accEl.textContent = 'Kein GPS-Zugriff'; subEl.textContent = 'Bitte in den Android-Einstellungen den Standort für „Aufmaß“ erlauben (genauer Standort).'; }
  });
  if (isNative) AppTools.keepScreenOn({ on: true });

  return () => {
    unsub();
    map.destroy();
    if (isNative) AppTools.keepScreenOn({ on: false });
  };
}
