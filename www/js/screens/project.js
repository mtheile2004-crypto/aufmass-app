import { loadProject, saveProject, newId, settings } from '../store.js';
import { h, esc, toast, openModal, confirmDialog, menu, prompt } from '../ui.js';
import { startGps, onFix, lastFix, accuracyClass, QUALITY, externalStatus } from '../gps.js';
import { createMap } from '../map.js';
import { AppTools, isNative, ArMeasure } from '../native.js';
import { ICON_EYE, ICON_EYE_OFF } from '../icons.js';
import { FLAECHEN, LINIEN, PUNKTE, LEITUNGSARTEN, typeInfo, kindLabel } from '../types.js';
import { toLocal, area, length, dist, fmtM, fmtM2, robustAverage, arcIntersection } from '../geo.js';
import { subtractInfo, subtractableFor, dropReferences } from '../abzug.js';
import { visibleElements, referenceCandidates, buildJson, drawPlan, buildPdf, saveFile, safeName } from '../export.js';

const L = window.L;

// Kennzahl eines Elements als Text (Fläche, Länge, Höhe …)
export function elementMeasure(el, project) {
  const pts = el.points || [];
  if (el.kind === 'punkt') {
    const p = pts[0];
    if (!p) return 'noch nicht gemessen';
    if (el.typ === 'hoehe') return p.h != null ? `Höhe ${fmtNum(p.h)} m` : 'ohne Höhe';
    if (el.typ === 'baum' && el.durchmesser) return `Krone ${fmtNum(el.durchmesser)} m`;
    return `± ${p.acc.toFixed(1)} m`;
  }
  if (!pts.length) return 'noch keine Punkte';
  const xy = toLocal(pts);
  if (el.kind === 'flaeche') {
    if (pts.length < 3) return `${pts.length} Punkte`;
    const sub = project && subtractInfo(project, el);
    if (sub) return `netto ${fmtM2(sub.netto)} (brutto ${fmtM2(sub.brutto)}, abzgl. ${fmtM2(sub.abzug)})`;
    return `${fmtM2(area(xy))} · Umfang ${fmtM(length(xy, true))}`;
  }
  return `${fmtM(length(xy))} · ${pts.length} Punkte`;
}

function fmtNum(v) { return Number(v).toLocaleString('de-DE', { maximumFractionDigits: 3 }); }
function parseNum(s) { if (s == null) return null; const t = String(s).trim().replace(',', '.'); if (t === '') return null; const v = Number(t); return Number.isFinite(v) ? v : NaN; }

export function showProject(root, { id }, nav) {
  root.appendChild(h(`<div class="topbar"><button class="icon-btn" data-a="back">←</button><h1>…</h1>
    <button class="icon-btn" data-a="export" aria-label="Exportieren">⇪</button>
    <button class="icon-btn" data-a="list" aria-label="Elemente">☰</button></div>`));
  const wrap = h(`<div class="map-wrap"><div id="map"></div>
    <div class="map-btns">
      <button class="map-btn" data-a="center" aria-label="Auf meine Position">◎</button>
      <button class="map-btn" data-a="fit" aria-label="Alles zeigen">⤢</button>
      <button class="map-btn" data-a="layer" aria-label="Kartenart">🗺</button>
    </div></div>`);
  root.appendChild(wrap);
  const panel = h('<div class="panel"></div>');
  root.appendChild(panel);

  let project = null;
  let measuring = null; // Element, das gerade gemessen wird
  let averaging = false;
  const map = createMap(wrap.querySelector('#map'));
  const lmap = map.leaflet;
  const drawLayer = L.layerGroup().addTo(lmap);
  const bogenLayer = L.layerGroup().addTo(lmap);
  // Kartengröße nachführen, wenn sich das Bedienfeld unten in der Höhe ändert (sonst stimmt die Kartenmitte nicht).
  const ro = new ResizeObserver(() => lmap.invalidateSize({ pan: false }));
  ro.observe(wrap.querySelector('#map'));
  let follow = true;

  root.querySelector('[data-a=back]').onclick = () => nav.back();
  root.querySelector('[data-a=list]').onclick = () => openElementList();
  root.querySelector('[data-a=export]').onclick = () => openExport();
  wrap.querySelector('[data-a=center]').onclick = () => { follow = true; map.centerOnMe(); };
  wrap.querySelector('[data-a=fit]').onclick = () => fitAll();
  wrap.querySelector('[data-a=layer]').onclick = () => toast(map.toggleLayer());
  map.onUserMove(() => { follow = false; });

  async function save() { try { await saveProject(project); } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 5000); } }

  // ---------- Zeichnen ----------
  function redraw() {
    drawLayer.clearLayers();
    if (!project) return;
    for (const el of project.elemente) {
      if (!el.visible && el !== measuring) continue;
      const info = typeInfo(el);
      const color = info.color;
      const lls = el.points.map(p => [p.lat, p.lon]);
      const active = el === measuring;
      if (el.kind === 'punkt') {
        if (!lls.length) continue;
        const m = L.circleMarker(lls[0], { radius: 8, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(drawLayer);
        m.bindTooltip(esc(el.name), { permanent: true, direction: 'right', offset: [8, 0], className: 'lbl' });
        m.on('click', () => elementMenu(el));
        if (el.typ === 'baum' && el.durchmesser) L.circle(lls[0], { radius: el.durchmesser / 2, color, weight: 1, fillOpacity: 0.15, interactive: false }).addTo(drawLayer);
        continue;
      }
      if (lls.length >= 2) {
        const style = { color: active ? '#ffeb3b' : color, weight: active ? 4 : 3, fillColor: color, fillOpacity: 0.3 };
        const sub = el.kind === 'flaeche' && !active ? subtractInfo(project, el) : null;
        const shape = (el.kind === 'flaeche' && (lls.length >= 3) && !active) ? L.polygon(sub ? [lls, ...sub.holes] : lls, style) : L.polyline(lls, style);
        if (el.kind === 'flaeche' && active && lls.length >= 3) L.polyline([lls[lls.length - 1], lls[0]], { color: '#ffeb3b', weight: 2, dashArray: '6 6', interactive: false }).addTo(drawLayer);
        shape.addTo(drawLayer);
        if (!active) {
          shape.bindTooltip(esc(el.name), { permanent: true, direction: 'center', className: 'lbl' });
          shape.on('click', () => elementMenu(el));
        }
      }
      if (el === editing) {
        el.points.forEach((p, i) => {
          const mk = L.marker([p.lat, p.lon], { draggable: true, icon: L.divIcon({ className: '', html: '<div class="drag-handle"></div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(drawLayer);
          mk.on('dragend', () => { const ll = mk.getLatLng(); p.lat = ll.lat; p.lon = ll.lng; p.src = 'luftbild'; p.acc = 0.5; save(); redraw(); renderPanel(); });
        });
        continue;
      }
      el.points.forEach((p, i) => {
        const v = L.circleMarker([p.lat, p.lon], { radius: 6, color: '#fff', weight: 2, fillColor: active ? '#ffeb3b' : color, fillOpacity: 1 }).addTo(drawLayer);
        if (p.h != null) v.bindTooltip(`${fmtNum(p.h)}`, { permanent: true, direction: 'top', offset: [0, -6], className: 'lbl-h' });
        v.on('click', (e) => { L.DomEvent.stopPropagation(e); pointDialog(el, i); });
      });
    }
  }

  function fitAll() {
    const lls = [];
    project?.elemente.forEach(el => { if (el.visible) el.points.forEach(p => lls.push([p.lat, p.lon])); });
    if (lls.length) { follow = false; lmap.fitBounds(L.latLngBounds(lls).pad(0.2), { maxZoom: 21 }); }
    else toast('Noch nichts gemessen');
  }

  // ---------- Unteres Bedienfeld ----------
  function gpsHtml() {
    const fix = lastFix();
    const ext = externalStatus();
    const fmtAcc = a => a < 0.1 ? (a * 100).toFixed(0) + ' cm' : a < 10 ? a.toFixed(a < 1 ? 2 : 1) + ' m' : Math.round(a) + ' m';
    let sub = '';
    if (fix && fix.src === 'extern') sub = `${QUALITY[fix.quality] || ''} · ${fix.sats} Sat. · Empfänger`;
    else if (fix) sub = (fix.used != null ? `${fix.used} Sat.${fix.l5 ? ` · ${fix.l5} mit L5` : ''} · ` : '') + (fix.acc <= 3 ? 'gut' : fix.acc <= 8 ? 'mittel' : 'ungenau') + (ext.connected ? ' · Handy (Empfänger ohne Fix)' : '');
    return `<div class="gpsline"><div class="gps-dot ${fix ? accuracyClass(fix.acc) : ''} ${fix && fix.quality === 4 ? 'rtk' : ''}"></div>
      <div class="gps-text"><span class="gps-acc">${fix ? '± ' + fmtAcc(fix.acc) : 'GPS wird gesucht …'}</span>
      <span class="gps-sub">${sub}</span></div></div>`;
  }

  function toStartText() {
    const fix = lastFix(), el = measuring;
    if (!el || el.kind !== 'flaeche' || el.points.length < 2 || !fix) return '';
    const [a, b] = toLocal([el.points[0], fix]);
    return `Abstand zum Startpunkt: <b>${fmtM(dist(a, b))}</b>`;
  }

  // Aktualisiert nur GPS-Zeile und Abstand, ohne die Knöpfe neu zu bauen.
  function updateLive() {
    const g = panel.querySelector('.gpsline');
    if (g) g.outerHTML = gpsHtml();
    const t = panel.querySelector('.tostart');
    if (t) t.innerHTML = toStartText();
  }

  function renderPanel() {
    const gps = gpsHtml();
    if (editing) {
      panel.innerHTML = gps + `<div class="measure-head"><b>${esc(editing.name)}</b> <span>Punkte verschieben · ${esc(elementMeasure(editing, project))}</span></div>
        <button class="btn huge" data-a="done">✓ Fertig</button>
        <div class="hint">Punkt festhalten und ziehen. Am besten im amtlichen Luftbild (🗺) weit hineinzoomen.</div>`;
      panel.querySelector('[data-a=done]').onclick = endEdit;
      return;
    }
    if (measuring && crosshair && bogen) {
      panel.innerHTML = gps + `<div class="measure-head"><b>Neuer Festpunkt</b> <span>am Luftbild</span></div>
        <button class="btn huge" data-a="setfp">✛ Festpunkt hier setzen</button>
        <div class="btnrow"><button class="btn secondary" data-a="crossoff">Abbrechen</button></div>
        <div class="hint">Fadenkreuz auf eine gut erkennbare Ecke im Luftbild legen, z. B. eine Hausecke, von der aus du mit dem Maßband misst.</div>`;
      panel.querySelector('[data-a=setfp]').onclick = setFestpunkt;
      panel.querySelector('[data-a=crossoff]').onclick = endCrosshair;
      return;
    }
    if (measuring && bogen) { renderBogenPanel(gps); return; }
    if (measuring && crosshair) {
      panel.innerHTML = gps + `<div class="measure-head"><b>${esc(measuring.name)}</b> <span>Punkt am Luftbild setzen</span></div>
        <button class="btn huge" data-a="set">✛ Punkt hier setzen</button>
        <div class="btnrow"><button class="btn secondary" data-a="crossoff">Zurück zum GPS-Messen</button></div>
        <div class="hint">Karte so verschieben, dass das Fadenkreuz genau auf der Ecke im Luftbild liegt.</div>`;
      panel.querySelector('[data-a=set]').onclick = setCrosshairPoint;
      panel.querySelector("[data-a=crossoff]").onclick = endCrosshair;
      return;
    }
    if (!measuring) {
      panel.innerHTML = gps + `<div class="btnrow">
        <button class="btn big" data-k="flaeche">▱ Fläche</button>
        <button class="btn big" data-k="linie">〰 Linie</button>
        <button class="btn big" data-k="punkt">• Punkt</button></div>`;
      panel.querySelectorAll('[data-k]').forEach(b => b.onclick = () => startNew(b.dataset.k));
      return;
    }
    const el = measuring;
    const n = el.points.length;
    let info = `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;
    if (n >= 2) {
      const xy = toLocal(el.points);
      if (el.kind === 'flaeche' && n >= 3) info += ` · ${fmtM2(area(xy))}`;
      else info += ` · ${fmtM(length(xy))}`;
    }
    const toStart = el.kind === 'flaeche' ? `<div class="tostart">${toStartText()}</div>` : '';
    const canFinish = el.kind === 'flaeche' ? n >= 3 : el.kind === 'linie' ? n >= 2 : false;
    panel.innerHTML = gps + `<div class="measure-head"><b>${esc(el.name)}</b> <span>${esc(kindLabel(el.kind))} · ${info}</span></div>${toStart}
      <div class="btnrow shotrow"><button class="btn huge" data-a="shot" ${averaging ? 'disabled' : ''}>📍 Punkt messen</button>
        <button class="btn secondary" data-a="cross" title="Am Luftbild setzen">✛<small>Luftbild</small></button>
        <button class="btn secondary" data-a="bogen" title="Punkt per Maß">📏<small>Maß</small></button></div>
      <div class="btnrow">
        <button class="btn secondary" data-a="cancel">${el.kind === 'punkt' ? 'Abbrechen' : '✕ Abbrechen'}</button>
        ${el.kind !== 'punkt' ? `<button class="btn secondary" data-a="undo" ${n ? '' : 'disabled'}>↶ Zurück</button>
        <button class="btn" data-a="finish" ${canFinish ? '' : 'disabled'}>✓ Abschließen</button>` : ''}
      </div>
      <div class="hint">${el.kind === 'flaeche' ? 'Ecke für Ecke ablaufen. Den Startpunkt nicht nochmal messen, die Fläche schließt sich beim Abschließen.' : el.kind === 'linie' ? 'Punkte entlang der Linie messen, dann abschließen.' : 'Auf den Punkt stellen und messen.'}</div>`;
    panel.querySelector('[data-a=shot]').onclick = shoot;
    panel.querySelector('[data-a=cross]').onclick = startCrosshair;
    panel.querySelector('[data-a=bogen]').onclick = startBogen;
    panel.querySelector('[data-a=cancel]').onclick = cancelMeasure;
    panel.querySelector('[data-a=undo]')?.addEventListener('click', undoPoint);
    panel.querySelector('[data-a=finish]')?.addEventListener('click', finishMeasure);
  }

  // ---------- Messen ----------
  async function startNew(kind) {
    const res = await newElementDialog(kind);
    if (!res) return;
    const el = { id: newId('e'), kind, typ: res.typ, art: res.art || undefined, name: res.name, visible: true, offen: true, points: [], created: new Date().toISOString() };
    project.elemente.push(el);
    measuring = el;
    await save();
    redraw(); renderPanel();
  }

  // Live-Mittelung in einem Dialog: sammelt Positionen, filtert Ausreißer, zeigt Fortschritt.
  // Ergebnis: {lat, lon, acc, spread, used, total, src, q, alt} oder null bei Abbruch.
  function averageDialog() {
    const secs = settings.get('mittelzeit', 20);
    const maxAcc = settings.get('grenzwert', 0); // 0 = kein Grenzwert
    return openModal((m, close) => {
      const fixes = [];
      let skipped = 0;
      const t0 = Date.now();
      m.innerHTML = `<h2>Punkt wird gemessen</h2>
        <p style="color:var(--muted);margin-bottom:6px">Handy ruhig und flach über den Punkt halten, nicht bewegen.</p>
        <div class="progress"><div></div></div>
        <div class="avg-stats"><div><b data-v="time">0 s</b><span>von ${secs} s</span></div>
          <div><b data-v="n">0</b><span>Messungen</span></div>
          <div><b data-v="acc">–</b><span>Genauigkeit</span></div>
          <div><b data-v="spread">–</b><span>Streuung</span></div></div>
        <p data-v="msg" class="hint" style="min-height:1.4em"></p>
        <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button><button class="btn" data-a="ok" disabled>Jetzt übernehmen</button></div>`;
      const $ = q => m.querySelector(q);
      const fmt = v => v < 0.1 ? (v * 100).toFixed(0) + ' cm' : v.toFixed(1) + ' m';
      const finish = () => {
        cleanup();
        if (!fixes.length) { toast('Keine brauchbaren Messungen. Bitte erneut versuchen.'); close(null); return; }
        const r = robustAverage(fixes);
        const lastF = fixes[fixes.length - 1];
        close({ ...r, src: lastF.src, q: lastF.quality, alt: lastF.alt });
      };
      let first = true;
      const unsub = onFix(f => {
        // onFix liefert sofort den letzten Wert: nur nehmen, wenn er frisch ist
        if (first) { first = false; if (Date.now() - f.t > 2000) return; }
        if (maxAcc > 0 && f.acc > maxAcc) { skipped++; return; }
        fixes.push(f);
      });
      const timer = setInterval(() => {
        const el = (Date.now() - t0) / 1000;
        $('.progress > div').style.width = Math.min(100, el / secs * 100) + '%';
        $('[data-v=time]').textContent = Math.floor(el) + ' s';
        $('[data-v=n]').textContent = fixes.length;
        if (fixes.length) {
          const r = robustAverage(fixes);
          $('[data-v=acc]').textContent = '± ' + fmt(r.acc);
          $('[data-v=spread]').textContent = fmt(r.spread);
        }
        $('[data-v=msg]').textContent = skipped && !fixes.length ? `Warte auf bessere Genauigkeit (Grenzwert ${maxAcc} m) …` : skipped ? `${skipped} ungenaue Messungen verworfen` : '';
        $('[data-a=ok]').disabled = fixes.length < 3;
        if (el >= secs && (fixes.length >= 3 || (el >= secs + 5 && fixes.length >= 1))) finish();
        else if (el >= secs * 3 && !fixes.length) { cleanup(); toast('Kein ausreichend genaues Signal erhalten.', 5000); close(null); }
      }, 500);
      const cleanup = () => { clearInterval(timer); unsub(); };
      $('[data-a=ok]').onclick = finish;
      $('[data-a=no]').onclick = () => { cleanup(); close(null); };
    }, { dismissable: false });
  }

  function addPoint(pt) {
    if (navigator.vibrate) navigator.vibrate(80);
    const el = measuring;
    if (!el) return false;
    el.points.push(pt);
    return true;
  }

  async function shoot() {
    const fix = lastFix();
    if (!fix) { toast('Noch kein GPS-Signal. Bitte warten.'); return; }
    averaging = true;
    const r = await averageDialog();
    averaging = false;
    if (!r) { renderPanel(); return; }
    const pt = { lat: r.lat, lon: r.lon, acc: Math.round(r.acc * 1000) / 1000, spread: Math.round(r.spread * 100) / 100, n: r.used, h: null, t: new Date().toISOString() };
    if (r.src === 'extern') { pt.src = 'extern'; pt.q = r.q; if (r.alt != null) pt.alt = r.alt; }
    if (!addPoint(pt)) return;
    const el = measuring;
    if (el.kind === 'punkt') { await finishPointElement(el); return; }
    toast(`Punkt ${el.points.length} gemessen (± ${pt.acc < 0.1 ? (pt.acc * 100).toFixed(0) + ' cm' : pt.acc.toFixed(1) + ' m'}${pt.q ? ', ' + QUALITY[pt.q] : ''})`);
    await save();
    redraw(); renderPanel();
  }

  // Punkt am Luftbild setzen: Fadenkreuz in der Kartenmitte.
  let crosshair = false;
  function startCrosshair() {
    crosshair = true;
    follow = false;
    const fix = lastFix();
    if (fix) lmap.setView([fix.lat, fix.lon], Math.max(lmap.getZoom(), 20));
    wrap.appendChild(h('<div class="crosshair"><div></div></div>'));
    renderPanel();
  }
  function endCrosshair() {
    crosshair = false;
    wrap.querySelector('.crosshair')?.remove();
    renderPanel();
  }
  async function setCrosshairPoint() {
    lmap.invalidateSize({ pan: false });
    // Exakt die Mitte des sichtbaren Fadenkreuzes in Kartenkoordinaten umrechnen
    const ch = wrap.querySelector('.crosshair').getBoundingClientRect();
    const mp = lmap.getContainer().getBoundingClientRect();
    const c = lmap.containerPointToLatLng([ch.left + ch.width / 2 - mp.left, ch.top + ch.height / 2 - mp.top]);
    if (!addPoint({ lat: c.lat, lon: c.lng, acc: 0.5, src: 'luftbild', h: null, t: new Date().toISOString() })) return;
    const el = measuring;
    if (el.kind === 'punkt') { endCrosshair(); await finishPointElement(el); return; }
    toast(`Punkt ${el.points.length} am Luftbild gesetzt`);
    await save(); redraw(); renderPanel();
  }

  // ---------- Punkt per Maß (Bogenschnitt) ----------
  let bogen = null; // {a, b, ra, rb, sel}
  function pointCandidates() {
    const out = [];
    for (const el of project.elemente) {
      el.points.forEach((p, i) => out.push({ key: `${el.id}:${i}`, label: el.kind === 'punkt' ? el.name : `${el.name} P${i + 1}`, p }));
    }
    return out;
  }
  function findPoint(key) { return pointCandidates().find(c => c.key === key); }
  function startBogen() {
    const last = settings.get('bogenFest', {});
    const ok = k => k && findPoint(k);
    bogen = { a: ok(last.a) ? last.a : '', b: ok(last.b) ? last.b : '', ra: '', rb: '', sel: 0 };
    renderPanel(); drawBogen();
  }
  function endBogen() { bogen = null; bogenLayer.clearLayers(); renderPanel(); }
  function bogenResult() {
    if (!bogen || !bogen.a || !bogen.b) return null;
    const A = findPoint(bogen.a), B = findPoint(bogen.b);
    if (!A || !B) return null;
    const ra = parseNum(bogen.ra), rb = parseNum(bogen.rb);
    if (!(ra > 0) || !(rb > 0)) return { A, B };
    return { A, B, ...arcIntersection(A.p, B.p, ra, rb), ra, rb };
  }
  function drawBogen(fit = true) {
    bogenLayer.clearLayers();
    const r = bogenResult();
    if (!r) return;
    const mk = (pt, txt, cls) => L.marker([pt.lat, pt.lon], { interactive: false, icon: L.divIcon({ className: '', html: `<div class="bg-mark ${cls}">${txt}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(bogenLayer);
    mk(r.A.p, 'A', 'fp'); mk(r.B.p, 'B', 'fp');
    L.polyline([[r.A.p.lat, r.A.p.lon], [r.B.p.lat, r.B.p.lon]], { color: '#ff1744', weight: 1.5, dashArray: '4 4', interactive: false }).addTo(bogenLayer);
    if (r.ra) L.circle([r.A.p.lat, r.A.p.lon], { radius: r.ra, color: '#ff1744', weight: 1.5, fill: false, interactive: false }).addTo(bogenLayer);
    if (r.rb) L.circle([r.B.p.lat, r.B.p.lon], { radius: r.rb, color: '#ff1744', weight: 1.5, fill: false, interactive: false }).addTo(bogenLayer);
    const lls = [[r.A.p.lat, r.A.p.lon], [r.B.p.lat, r.B.p.lon]];
    (r.solutions || []).forEach((sol, i) => {
      const m = L.marker([sol.lat, sol.lon], { icon: L.divIcon({ className: '', html: `<div class="bg-mark sol ${bogen.sel === i ? 'on' : ''}">${i + 1}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(bogenLayer);
      m.on('click', () => { bogen.sel = i; drawBogen(false); updateBogenInfo(); });
      lls.push([sol.lat, sol.lon]);
    });
    if (fit && (r.ra || r.rb)) {
      const pad = Math.max(r.ra || 0, r.rb || 0);
      const bounds = L.latLngBounds(lls);
      [r.A.p, r.B.p].forEach(pt => bounds.extend(L.latLng(pt.lat, pt.lon).toBounds(2 * pad)));
      follow = false;
      lmap.fitBounds(bounds.pad(0.05), { maxZoom: 22 });
    }
  }
  function bogenInfoHtml() {
    const r = bogenResult();
    if (r && r.error) return { html: `<div class="bg-err">${esc(r.error)}</div>`, can: false };
    if (r && r.solutions) {
      const sol = r.solutions[Math.min(bogen.sel, r.solutions.length - 1)];
      let html = r.solutions.length > 1 ? `<div class="btnrow bg-sel">${r.solutions.map((x, i) => `<button class="btn ${bogen.sel === i ? '' : 'secondary'}" data-sol="${i}">Lösung ${i + 1}</button>`).join('')}</div><div class="hint">Die richtige Lösung antippen (auch auf der Karte).</div>` : '<div class="hint">Die Kreise berühren sich in genau einem Punkt.</div>';
      if (sol.angle < 30 || sol.angle > 150) html += `<div class="bg-warn">Schleifender Schnitt (${Math.round(sol.angle)}°): Der Punkt liegt fast auf der Linie A–B, kleine Messfehler verschieben ihn stark. Besser einen Festpunkt wählen, der seitlich liegt.</div>`;
      return { html, can: true };
    }
    if (r) return { html: `<div class="hint">Abstand A–B laut Karte: ${fmtM(dist(...toLocal([r.A.p, r.B.p])))}</div>`, can: false };
    return { html: '<div class="hint">Zwei Festpunkte wählen (z. B. Hausecken) und mit dem Maßband die Abstände zum neuen Punkt messen.</div>', can: false };
  }
  function updateBogenInfo() {
    const box = panel.querySelector('.bg-info');
    if (!box) return;
    const { html, can } = bogenInfoHtml();
    box.innerHTML = html;
    panel.querySelector('[data-a=bogenok]').disabled = !can;
    box.querySelectorAll('[data-sol]').forEach(b => b.onclick = () => { bogen.sel = +b.dataset.sol; updateBogenInfo(); drawBogen(false); });
  }
  function renderBogenPanel(gps) {
    const cands = pointCandidates();
    const opt = sel => `<option value="">(wählen)</option>` + cands.map(c => `<option value="${esc(c.key)}" ${c.key === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('') + `<option value="__neu">＋ Neuer Festpunkt am Luftbild …</option>`;
    panel.innerHTML = gps + `<div class="measure-head"><b>${esc(measuring.name)}</b> <span>Punkt per Maß</span></div>
      <div class="bg-grid">
        <label class="field"><span>Festpunkt A</span><select data-f="a">${opt(bogen.a)}</select></label>
        <div class="field"><span>Abstand zu A (m)</span><div class="inrow"><input data-f="ra" inputmode="decimal" value="${esc(bogen.ra)}" placeholder="4,35"><button class="cam-btn" data-cam="ra" aria-label="Mit Kamera messen">📷</button></div></div>
        <label class="field"><span>Festpunkt B</span><select data-f="b">${opt(bogen.b)}</select></label>
        <div class="field"><span>Abstand zu B (m)</span><div class="inrow"><input data-f="rb" inputmode="decimal" value="${esc(bogen.rb)}" placeholder="6,10"><button class="cam-btn" data-cam="rb" aria-label="Mit Kamera messen">📷</button></div></div>
      </div><div class="bg-info"></div>
      <div class="btnrow"><button class="btn secondary" data-a="bogenoff">Abbrechen</button><button class="btn" data-a="bogenok" disabled>✓ Punkt übernehmen</button></div>`;
    const sel = (f) => panel.querySelector(`[data-f=${f}]`);
    ['a', 'b'].forEach(k => sel(k).onchange = () => {
      if (sel(k).value === '__neu') { bogen.neuFuer = k; startCrosshair(); return; }
      bogen[k] = sel(k).value; bogen.sel = 0; settings.set('bogenFest', { a: bogen.a, b: bogen.b }); updateBogenInfo(); drawBogen();
    });
    ['ra', 'rb'].forEach(k => {
      sel(k).oninput = () => { bogen[k] = sel(k).value; bogen.sel = 0; updateBogenInfo(); drawBogen(false); };
      sel(k).onchange = () => drawBogen(true);
    });
    panel.querySelectorAll('[data-cam]').forEach(btn => btn.onclick = () => cameraMeasure(btn.dataset.cam));
    panel.querySelector('[data-a=bogenoff]').onclick = endBogen;
    panel.querySelector('[data-a=bogenok]').onclick = takeBogen;
    updateBogenInfo();
  }
  // Abstand mit der Kamera (AR) messen und ins Feld übernehmen.
  async function cameraMeasure(k) {
    if (!isNative) { toast('Nur in der Android-App möglich'); return; }
    const label = k === 'ra' ? 'A' : 'B';
    if (!settings.get('arHinweis', false)) {
      const ok = await confirmDialog('Strecke mit der Kamera messen', `Handy auf Festpunkt ${label} richten, „Punkt A setzen“, dann auf den neuen Punkt zielen und „Punkt B setzen“. Übernommen wird der waagerechte Abstand. Funktioniert bei Tageslicht auf Boden mit Struktur (Rasen, Pflaster, Kies), bis etwa 10 bis 15 m am genauesten.`, { ok: 'Kamera starten' });
      if (!ok) return;
      settings.set('arHinweis', true);
    }
    try {
      const r = await ArMeasure.measure({ title: `Abstand zu Festpunkt ${label} (${findPoint(bogen[k[1]])?.label || label})` });
      if (r.cancelled || !(r.horizontal > 0)) return;
      const v = (Math.round(r.horizontal * 100) / 100).toFixed(2).replace('.', ',');
      bogen[k] = v;
      const inp = panel.querySelector(`[data-f=${k}]`);
      if (inp) inp.value = v;
      updateBogenInfo(); drawBogen(true);
      toast(`Abstand zu ${label}: ${v} m (waagerecht)`);
    } catch (e) {
      toast(e.message || String(e), 6000);
    }
  }

  async function setFestpunkt() {
    lmap.invalidateSize({ pan: false });
    const ch = wrap.querySelector('.crosshair').getBoundingClientRect();
    const mp = lmap.getContainer().getBoundingClientRect();
    const c = lmap.containerPointToLatLng([ch.left + ch.width / 2 - mp.left, ch.top + ch.height / 2 - mp.top]);
    const n = project.elemente.filter(e => /^Festpunkt \d+$/.test(e.name)).length + 1;
    const el = { id: newId('e'), kind: 'punkt', typ: 'punkt', name: `Festpunkt ${n}`, visible: true, points: [{ lat: c.lat, lon: c.lng, acc: 0.5, src: 'luftbild', h: null, t: new Date().toISOString() }], created: new Date().toISOString() };
    // vor dem laufenden Element einfügen, damit die Messung offen bleibt
    project.elemente.splice(project.elemente.indexOf(measuring), 0, el);
    bogen[bogen.neuFuer || (bogen.a ? 'b' : 'a')] = `${el.id}:0`;
    settings.set('bogenFest', { a: bogen.a, b: bogen.b });
    await save();
    toast(`${el.name} gesetzt`);
    crosshair = false; wrap.querySelector('.crosshair')?.remove();
    redraw(); renderPanel(); drawBogen();
  }
  async function takeBogen() {
    const r = bogenResult();
    if (!r || !r.solutions) return;
    const sol = r.solutions[Math.min(bogen.sel, r.solutions.length - 1)];
    const acc = Math.max(r.A.p.acc || 0.5, r.B.p.acc || 0.5);
    if (!addPoint({ lat: sol.lat, lon: sol.lon, acc, src: 'mass', mass: { a: r.A.label, b: r.B.label, ra: r.ra, rb: r.rb }, h: null, t: new Date().toISOString() })) return;
    const el = measuring;
    bogen.ra = ''; bogen.rb = ''; bogen.sel = 0;
    bogenLayer.clearLayers();
    if (el.kind === 'punkt') { bogen = null; await finishPointElement(el); return; }
    toast(`Punkt ${el.points.length} per Maß gesetzt`);
    await save(); redraw(); renderPanel();
  }

  // Bearbeiten: Punkte eines Elements auf dem Luftbild verschieben.
  let editing = null;
  function startEdit(el) {
    editing = el; el.visible = true; zoomTo(el); redraw(); renderPanel();
    toast('Punkte antippen, festhalten und auf die richtige Stelle im Luftbild ziehen', 5000);
  }
  async function endEdit() { editing = null; await save(); redraw(); renderPanel(); }

  async function finishPointElement(el) {
    if (el.typ === 'hoehe') {
      const v = await prompt('Höhe eintragen', { label: 'Höhe in Metern (z. B. 0,00 oder -0,35). Leer lassen, wenn noch unbekannt.', type: 'text', ok: 'Speichern' });
      const num = parseNum(v);
      if (Number.isFinite(num)) el.points[0].h = num;
    } else if (el.typ === 'baum') {
      const v = await prompt('Kronendurchmesser', { label: 'Durchmesser der Krone in Metern (optional)', type: 'text', ok: 'Speichern' });
      const num = parseNum(v);
      if (Number.isFinite(num) && num > 0) el.durchmesser = num;
    }
    delete el.offen;
    measuring = null;
    if (crosshair) endCrosshair();
    await save();
    toast(`„${el.name}“ gespeichert`);
    redraw(); renderPanel();
  }

  async function undoPoint() {
    if (!measuring || !measuring.points.length) return;
    measuring.points.pop();
    await save();
    redraw(); renderPanel();
  }

  async function finishMeasure() {
    if (crosshair) endCrosshair();
    if (bogen) endBogen();
    const el = measuring;
    delete el.offen;
    measuring = null;
    await save();
    toast(`„${el.name}“ gespeichert: ${elementMeasure(el, project)}`, 4000);
    redraw(); renderPanel();
  }

  async function cancelMeasure() {
    if (crosshair) { endCrosshair(); }
    if (bogen) endBogen();
    const el = measuring;
    if (el.points.length && el.kind !== 'punkt') {
      const a = await menu('Messung beenden?', [
        { label: 'Bisherige Punkte behalten (später fortsetzen)', value: 'keep' },
        { label: 'Messung verwerfen', value: 'drop', danger: true },
        { label: 'Weiter messen', value: null },
      ]);
      if (!a) return;
      if (a === 'drop') project.elemente = project.elemente.filter(e => e !== el);
    } else {
      project.elemente = project.elemente.filter(e => e !== el);
    }
    measuring = null;
    await save();
    redraw(); renderPanel();
  }

  function continueMeasure(el) {
    el.offen = true;
    el.visible = true;
    measuring = el;
    redraw(); renderPanel();
  }

  // ---------- Dialoge ----------
  function newElementDialog(kind, existing) {
    const list = kind === 'flaeche' ? FLAECHEN : kind === 'linie' ? LINIEN : PUNKTE;
    return openModal((m, close) => {
      const opts = list.map((t, i) => `<option value="${i}">${esc(t.label)}</option>`).join('');
      m.innerHTML = `<h2>${existing ? 'Typ und Name' : 'Neue ' + (kind === 'punkt' ? 'Punktmessung' : kindLabel(kind))}</h2>
        <label class="field"><span>Was wird gemessen?</span><select data-f="typ">${opts}</select></label>
        <label class="field" data-f="artwrap" hidden><span>Art der Leitung</span><select data-f="art"><option value="">(keine Angabe)</option>${LEITUNGSARTEN.map(a => `<option value="${a.art}">${esc(a.label)}</option>`).join('')}</select></label>
        <label class="field"><span>Name</span><input data-f="name"></label>
        <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button><button class="btn" data-a="ok">${existing ? 'Speichern' : 'Los geht\'s'}</button></div>`;
      const sel = m.querySelector('[data-f=typ]'), name = m.querySelector('[data-f=name]');
      const artWrap = m.querySelector('[data-f=artwrap]'), art = m.querySelector('[data-f=art]');
      let nameTouched = !!existing;
      const defaultName = (t) => {
        const same = project.elemente.filter(e => e.kind === kind && e.typ === t.typ && (e.art || '') === (t.art || '')).length;
        return `${t.label.replace(/ \(.*\)/, '').replace(' / Pflanze', '')} ${same + 1}`;
      };
      const upd = () => {
        const t = list[+sel.value];
        artWrap.hidden = t.typ !== 'leitung';
        if (!nameTouched) name.value = defaultName(t);
      };
      if (existing) {
        const idx = list.findIndex(t => t.typ === existing.typ && (kind !== 'punkt' || existing.typ !== 'punkt' || (t.art || '') === (existing.art || '')));
        sel.value = String(Math.max(0, idx));
        name.value = existing.name;
        if (existing.typ === 'leitung') art.value = existing.art || '';
      } else {
        const last = settings.get('lastTyp:' + kind, 0);
        sel.value = String(last < list.length ? last : 0);
      }
      upd();
      sel.onchange = upd;
      name.oninput = () => { nameTouched = true; };
      m.querySelector('[data-a=no]').onclick = () => close(null);
      m.querySelector('[data-a=ok]').onclick = () => {
        const t = list[+sel.value];
        settings.set('lastTyp:' + kind, +sel.value);
        close({ typ: t.typ, art: t.typ === 'leitung' ? (art.value || undefined) : t.art || undefined, name: name.value.trim() || defaultName(t) });
      };
    });
  }

  function pointDialog(el, i) {
    const p = el.points[i];
    return openModal((m, close) => {
      m.innerHTML = `<h2>${esc(el.name)}: Punkt ${i + 1}</h2>
        <p style="color:var(--muted)">Genauigkeit bei der Messung: ± ${p.acc < 0.1 ? (p.acc * 100).toFixed(0) + ' cm' : p.acc.toFixed(2) + ' m'}${p.q ? ` (${QUALITY[p.q]})` : ''}${p.n ? `, ${p.n} Messungen gemittelt` : ''}${p.spread != null ? `, Streuung ${p.spread.toFixed(1)} m` : ''}${p.src === 'luftbild' ? ' · am Luftbild gesetzt' : ''}</p>
        <label class="field"><span>Höhe in Metern (leer = keine)</span><input data-f="h" inputmode="decimal" value="${p.h != null ? String(p.h).replace('.', ',') : ''}" placeholder="z. B. 0,00"></label>
        ${p.alt != null ? `<button class="btn secondary block" data-a="alt">Höhe vom Empfänger übernehmen (${fmtNum(Math.round(p.alt * 1000) / 1000)} m)</button>` : ''}
        <div class="row"><button class="btn danger" data-a="del">Punkt löschen</button><button class="btn" data-a="ok">Speichern</button></div>`;
      const inp = m.querySelector('[data-f=h]');
      m.querySelector('[data-a=alt]')?.addEventListener('click', () => { inp.value = String(Math.round(p.alt * 1000) / 1000).replace('.', ','); });
      m.querySelector('[data-a=ok]').onclick = async () => {
        const v = parseNum(inp.value);
        if (Number.isNaN(v)) { toast('Bitte eine Zahl eingeben, z. B. -0,35'); return; }
        p.h = v; await save(); redraw(); close(); renderPanel();
      };
      m.querySelector('[data-a=del]').onclick = async () => {
        close();
        if (!(await confirmDialog('Punkt löschen?', `Punkt ${i + 1} von „${el.name}“ wird entfernt.`, { ok: 'Löschen', danger: true }))) return;
        el.points.splice(i, 1);
        if (!el.points.length && el !== measuring) project.elemente = project.elemente.filter(e => e !== el);
        await save(); redraw(); renderPanel();
      };
    });
  }

  function heightsDialog(el) {
    return openModal((m, close) => {
      m.innerHTML = `<h2>Höhen: ${esc(el.name)}</h2>
        <p style="color:var(--muted)">Höhe in Metern je Punkt. Leere Felder werden nicht exportiert.</p>
        ${el.points.map((p, i) => `<label class="field"><span>Punkt ${i + 1}</span><input data-i="${i}" inputmode="decimal" value="${p.h != null ? String(p.h).replace('.', ',') : ''}" placeholder="z. B. 0,00"></label>`).join('')}
        <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button><button class="btn" data-a="ok">Speichern</button></div>`;
      m.querySelector('[data-a=no]').onclick = () => close();
      m.querySelector('[data-a=ok]').onclick = async () => {
        const vals = [...m.querySelectorAll('input')].map(inp => parseNum(inp.value));
        if (vals.some(v => Number.isNaN(v))) { toast('Bitte nur Zahlen eingeben, z. B. -0,35'); return; }
        vals.forEach((v, i) => { el.points[i].h = v; });
        await save(); redraw(); close();
      };
    });
  }

  function zoomTo(el) {
    const lls = el.points.map(p => [p.lat, p.lon]);
    if (!lls.length) return;
    follow = false;
    if (lls.length === 1) lmap.setView(lls[0], 21);
    else lmap.fitBounds(L.latLngBounds(lls).pad(0.3), { maxZoom: 22 });
  }

  async function elementMenu(el) {
    if (editing) return;
    if (measuring) { toast('Erst die laufende Messung abschließen'); return; }
    const items = [
      { label: '🔍 Auf Karte zeigen', value: 'zoom' },
      { label: el.visible ? 'Ausblenden' : 'Einblenden', icon: el.visible ? ICON_EYE_OFF : ICON_EYE, value: 'vis' },
      { label: '✏️ Typ und Name ändern', value: 'edit' },
    ];
    if (el.kind !== 'punkt' && el.points.length) items.push({ label: '📏 Höhen der Punkte', value: 'heights' });
    if (el.kind === 'punkt' && el.points.length) items.push({ label: el.typ === 'baum' ? '📏 Kronendurchmesser' : '📏 Höhe', value: el.typ === 'baum' ? 'diam' : 'pointh' });
    if (el.kind === 'flaeche' && el.points.length >= 3 && subtractableFor(project, el).length) items.push({ label: '➖ Flächen abziehen', value: 'abzug' });
    if (el.points.length) items.push({ label: '📌 Punkte am Luftbild verschieben', value: 'edit-pts' });
    if (el.kind !== 'punkt') items.push({ label: '➕ Weitere Punkte messen', value: 'cont' });
    items.push({ label: '🗑 Löschen', value: 'del', danger: true });
    const a = await menu(`${el.name} · ${elementMeasure(el, project)}`, items);
    if (a === 'zoom') zoomTo(el);
    else if (a === 'vis') { el.visible = !el.visible; await save(); redraw(); }
    else if (a === 'edit') {
      const res = await newElementDialog(el.kind, el);
      if (res) { el.typ = res.typ; el.art = res.art; el.name = res.name; await save(); redraw(); }
    } else if (a === 'heights') heightsDialog(el);
    else if (a === 'pointh') pointDialog(el, 0);
    else if (a === 'diam') {
      const v = await prompt('Kronendurchmesser', { value: el.durchmesser ? String(el.durchmesser).replace('.', ',') : '', label: 'Durchmesser in Metern', ok: 'Speichern' });
      const num = parseNum(v);
      if (v !== undefined) { el.durchmesser = Number.isFinite(num) && num > 0 ? num : undefined; await save(); redraw(); }
    } else if (a === 'abzug') abzugDialog(el);
    else if (a === 'edit-pts') startEdit(el);
    else if (a === 'cont') continueMeasure(el);
    else if (a === 'del') {
      if (await confirmDialog('Löschen?', `„${el.name}“ wird aus dem Projekt gelöscht.`, { ok: 'Löschen', danger: true })) {
        project.elemente = project.elemente.filter(e => e !== el); dropReferences(project, el.id); await save(); redraw(); renderPanel();
      }
    }
  }

  function abzugDialog(el) {
    const cands = subtractableFor(project, el);
    const cur = new Set(el.abzug || []);
    return openModal((m, close) => {
      m.innerHTML = `<h2>Von „${esc(el.name)}“ abziehen</h2>
        <p style="color:var(--muted)">Wähle die Flächen, die aus dieser Gesamtfläche herausgerechnet werden. Abgezogen wird nur der Teil, der wirklich innerhalb liegt. Beide Flächen bleiben mit allen Punkten erhalten und werden auch so exportiert.</p>
        ${cands.map(c => `<label class="check-row"><input type="checkbox" value="${c.id}" ${cur.has(c.id) ? 'checked' : ''}>
          <span class="swatch" style="background:${typeInfo(c).color}"></span><span>${esc(c.name)} <small style="color:var(--muted)">${esc(fmtM2(area(toLocal(c.points))))}</small></span></label>`).join('')}
        <p class="result" style="font-weight:600;margin-top:12px"></p>
        <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button><button class="btn" data-a="ok">Übernehmen</button></div>`;
      const boxes = [...m.querySelectorAll('input[type=checkbox]')];
      const res = m.querySelector('.result');
      const upd = () => {
        const tmp = { ...el, abzug: boxes.filter(b => b.checked).map(b => b.value) };
        const info = subtractInfo(project, tmp);
        res.textContent = info ? `Netto: ${fmtM2(info.netto)} (brutto ${fmtM2(info.brutto)} minus ${fmtM2(info.abzug)})` : `Fläche: ${fmtM2(area(toLocal(el.points)))}`;
      };
      boxes.forEach(b => b.onchange = upd); upd();
      m.querySelector('[data-a=no]').onclick = () => close();
      m.querySelector('[data-a=ok]').onclick = async () => {
        el.abzug = boxes.filter(b => b.checked).map(b => b.value);
        if (!el.abzug.length) delete el.abzug;
        await save(); redraw(); close();
        toast(`„${el.name}“: ${elementMeasure(el, project)}`, 5000);
      };
    });
  }

  function openElementList() {
    if (!project) return;
    openModal((m, close) => {
      const draw = () => {
        const els = project.elemente;
        m.innerHTML = `<h2>Elemente im Projekt</h2>` + (els.length ? `
          <div class="btnrow" style="margin-bottom:8px"><button class="btn secondary" data-a="all">Alle einblenden</button><button class="btn secondary" data-a="none">Alle ausblenden</button></div>
          ${els.map((el, i) => `<div class="el-row" data-i="${i}">
            <button class="eye ${el.visible ? 'on' : ''}" data-v="${i}" aria-label="Ein-/Ausblenden">${el.visible ? ICON_EYE : ICON_EYE_OFF}</button>
            <span class="swatch" style="background:${typeInfo(el).color}"></span>
            <div class="main"><div class="title">${esc(el.name)}${el.offen ? ' <span class="badge">offen</span>' : ''}</div>
            <div class="sub">${esc(typeInfo(el).label)} · ${esc(elementMeasure(el, project))}</div></div></div>`).join('')}`
          : '<p>Noch nichts gemessen. Tippe unten auf „Fläche“, „Linie“ oder „Punkt“.</p>')
          + `<div class="row"><button class="btn" data-a="close">Schließen</button></div>`;
        m.querySelector('[data-a=close]').onclick = () => close();
        m.querySelector('[data-a=all]')?.addEventListener('click', async () => { els.forEach(e => e.visible = true); await save(); redraw(); draw(); });
        m.querySelector('[data-a=none]')?.addEventListener('click', async () => { els.forEach(e => e.visible = false); await save(); redraw(); draw(); });
        m.querySelectorAll('[data-v]').forEach(b => b.onclick = async (e) => {
          e.stopPropagation(); const el = els[+b.dataset.v]; el.visible = !el.visible; await save(); redraw(); draw();
        });
        m.querySelectorAll('.el-row').forEach(r => r.onclick = () => { const el = els[+r.dataset.i]; close(); elementMenu(el); });
      };
      draw();
    });
  }

  // ---------- Export ----------
  function openExport() {
    if (!project) return;
    if (measuring) { toast('Erst die laufende Messung abschließen'); return; }
    const vis = visibleElements(project);
    const hidden = project.elemente.length - vis.length;
    if (!vis.length) { toast('Keine sichtbaren Elemente zum Exportieren'); return; }
    const cands = referenceCandidates(project);
    const saved = project.bezug || [];
    openModal((m, close) => {
      const opt = (sel) => '<option value="">(keiner)</option>' + cands.map(c => `<option value="${esc(c.key)}" ${c.key === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
      m.innerHTML = `<h2>Exportieren</h2>
        <p>${vis.length} sichtbare ${vis.length === 1 ? 'Element wird' : 'Elemente werden'} exportiert.${hidden ? ` ${hidden} ausgeblendete oder offene bleiben draußen.` : ''}</p>
        <label class="field"><span>Format</span><select data-f="fmt">
          <option value="json">JSON für den Gartenplaner</option><option value="pdf">PDF (Plan und Liste)</option><option value="png">PNG (Bild)</option></select></label>
        <details ${saved.length ? 'open' : ''}><summary style="padding:6px 0;color:var(--green-dark);font-weight:600">Bezugspunkte (optional)</summary>
          <p style="font-size:14px;color:var(--muted)">Zwei gut erkennbare Punkte, z. B. zwei Hausecken. Damit legst du das Aufmaß im Gartenplaner passgenau auf das Luftbild.</p>
          <label class="field"><span>Bezugspunkt 1 (Nullpunkt)</span><select data-f="r1">${opt(saved[0])}</select></label>
          <label class="field"><span>Bezugspunkt 2</span><select data-f="r2">${opt(saved[1])}</select></label>
        </details>
        <div class="row"><button class="btn secondary" data-a="save">Auf Handy speichern</button><button class="btn" data-a="share">Senden …</button></div>`;
      const go = async (share) => {
        const fmt = m.querySelector('[data-f=fmt]').value;
        const r1 = m.querySelector('[data-f=r1]').value, r2v = m.querySelector('[data-f=r2]').value;
        const refs = [r1, r2v].filter(Boolean);
        if (refs.length === 1) { toast('Bitte zwei Bezugspunkte wählen oder keinen'); return; }
        if (refs.length === 2 && r1 === r2v) { toast('Die Bezugspunkte müssen verschieden sein'); return; }
        project.bezug = refs; await save();
        const base = safeName(project.name) + '_' + new Date().toISOString().slice(0, 10);
        try {
          let res;
          if (fmt === 'json') {
            res = await saveFile(base + '.json', JSON.stringify(buildJson(project, refs), null, 2), 'application/json', { share });
          } else if (fmt === 'png') {
            const c = drawPlan(project, refs, 2400, 1700);
            res = await saveFile(base + '.png', c.toDataURL('image/png').split(',')[1], 'image/png', { binary: true, share });
          } else {
            const doc = buildPdf(project, refs);
            res = await saveFile(base + '.pdf', doc.output('datauristring').split(',')[1], 'application/pdf', { binary: true, share });
          }
          close();
          if (!share) toast('Gespeichert unter ' + res.where, 5000);
        } catch (e) {
          if (!/cancel/i.test(e.message || '')) toast('Export fehlgeschlagen: ' + (e.message || e), 6000);
        }
      };
      m.querySelector('[data-a=save]').onclick = () => go(false);
      m.querySelector('[data-a=share]').onclick = () => go(true);
    });
  }

  // ---------- Start ----------
  loadProject(id).then(p => {
    project = p;
    project.elemente = project.elemente || [];
    root.querySelector('.topbar h1').textContent = p.name;
    map.hasContent = project.elemente.some(e => e.points.length);
    redraw();
    if (map.hasContent) {
      const lls = []; project.elemente.forEach(el => el.visible && el.points.forEach(pt => lls.push([pt.lat, pt.lon])));
      if (lls.length) { lmap.fitBounds(L.latLngBounds(lls).pad(0.2), { maxZoom: 21 }); follow = false; }
    }
    renderPanel();
  }).catch(e => { toast('Projekt nicht gefunden'); console.error(e); nav.back(); });

  const unsub = onFix(fix => {
    map.setMe(fix, follow);
    updateLive();
  });

  renderPanel();
  startGps().then(ok => {
    if (!ok) panel.querySelector('.gps-acc').textContent = 'Kein GPS-Zugriff. Bitte in den Android-Einstellungen den genauen Standort für „Aufmaß“ erlauben.';
  });
  if (isNative) AppTools.keepScreenOn({ on: true });

  return () => {
    ro.disconnect();
    unsub();
    map.destroy();
    if (isNative) AppTools.keepScreenOn({ on: false });
  };
}
