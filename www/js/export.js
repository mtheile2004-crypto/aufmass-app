// Export: JSON (Format "gartenplaner-aufmass" v1), PNG und PDF. Exportiert werden nur sichtbare Elemente.
import { enu, area, length, fmtM, fmtM2 } from './geo.js';
import { typeInfo } from './types.js';
import { subtractInfo } from './abzug.js';
import { isNative, Filesystem, Share } from './native.js';

const r2 = v => Math.round(v * 100) / 100;

export function visibleElements(project) {
  return project.elemente.filter(e => e.visible && !e.offen && e.points.length &&
    (e.kind === 'punkt' || (e.kind === 'flaeche' ? e.points.length >= 3 : e.points.length >= 2)));
}

// Alle Punkte, die als Bezugspunkt in Frage kommen: [{key, label, lat, lon}]
export function referenceCandidates(project) {
  const out = [];
  for (const el of visibleElements(project)) {
    el.points.forEach((p, i) => out.push({
      key: `${el.id}:${i}`,
      label: el.kind === 'punkt' ? el.name : `${el.name}, Punkt ${i + 1}`,
      lat: p.lat, lon: p.lon,
    }));
  }
  return out;
}

// Rechnet alles in ein lokales System: x nach Osten, y nach Süden (wie im Gartenplaner, Bildschirm-Richtung).
// Nullpunkt: erster Bezugspunkt, sonst die linke obere Ecke aller Punkte.
export function buildLocal(project, refKeys = []) {
  const els = visibleElements(project);
  const all = els.flatMap(e => e.points);
  if (!all.length) return null;
  const cands = referenceCandidates(project);
  const refs = refKeys.map(k => cands.find(c => c.key === k)).filter(Boolean);
  const center = { lat: all.reduce((a, p) => a + p.lat, 0) / all.length, lon: all.reduce((a, p) => a + p.lon, 0) / all.length };
  const m = p => enu(p, center);
  let e0, n0;
  if (refs.length) { const u = m(refs[0]); e0 = u.x; n0 = u.y; }
  else {
    const us = all.map(m);
    e0 = Math.min(...us.map(u => u.x)); n0 = Math.max(...us.map(u => u.y));
  }
  const xy = p => { const u = m(p); return { x: r2(u.x - e0), y: r2(n0 - u.y) }; };
  return { els, xy, refs: refs.map(r => ({ name: r.label, ...xy(r) })) };
}

export function buildJson(project, refKeys = []) {
  const loc = buildLocal(project, refKeys);
  if (!loc) return null;
  const elemente = [];
  const hoehen = [];
  // Kurze, stabile Kennungen für Flächen (f1, f2, …) in der Reihenfolge des Projekts
  const flaechen = loc.els.filter(e => e.kind === 'flaeche');
  const idOf = e => 'f' + (flaechen.indexOf(e) + 1);
  for (const el of loc.els) {
    if (el.kind === 'punkt') {
      const p = loc.xy(el.points[0]);
      if (el.typ === 'hoehe') {
        if (el.points[0].h == null) continue; // Höhenpunkt ohne Höhe wird nicht exportiert
        elemente.push({ typ: 'hoehe', name: el.name, x: p.x, y: p.y, h: el.points[0].h });
      } else if (el.typ === 'baum') {
        const o = { typ: 'baum', name: el.name, x: p.x, y: p.y };
        if (el.durchmesser) o.durchmesser = el.durchmesser;
        elemente.push(o);
      } else {
        // gleiche Feldreihenfolge wie im Beispiel: typ, art, name, x, y
        elemente.push(el.art ? { typ: 'punkt', art: el.art, name: el.name, x: p.x, y: p.y } : { typ: 'punkt', name: el.name, x: p.x, y: p.y });
      }
      continue;
    }
    const o = { typ: el.typ, name: el.name, geschlossen: el.kind === 'flaeche', punkte: el.points.map(loc.xy) };
    if (el.typ === 'leitung' && el.art) o.art = el.art;
    if (el.kind === 'flaeche') {
      o.id = idOf(el);
      // Nur Abzugsflächen, die auch exportiert werden (eingeblendet)
      const sichtbar = (el.abzug || []).filter(id => loc.els.some(e => e.id === id));
      const ab = sichtbar.length ? subtractInfo(project, { ...el, abzug: sichtbar }) : null;
      if (ab) {
        // Erweiterung: Gesamtfläche mit herausgerechneten Flächen (siehe aufmass_format.md, Abschnitt Abzugsflächen)
        o.abzug = sichtbar.map(id => idOf(loc.els.find(e => e.id === id)));
        o.flaeche_brutto = r2(ab.brutto);
        o.flaeche_netto = r2(ab.netto);
      }
    }
    elemente.push(o);
    el.points.forEach((pt, i) => {
      if (pt.h != null) { const p = loc.xy(pt); hoehen.push({ typ: 'hoehe', name: `${el.name} P${i + 1}`, x: p.x, y: p.y, h: pt.h }); }
    });
  }
  const out = {
    format: 'gartenplaner-aufmass',
    version: 1,
    name: project.name,
    datum: new Date().toISOString().slice(0, 10),
    einheit: 'm',
  };
  if (loc.refs.length === 2) out.punkte_ref = loc.refs;
  out.elemente = [...elemente, ...hoehen];
  return out;
}

// ---------- Zeichnung (für PNG und PDF) ----------
export function drawPlan(project, refKeys, widthPx, heightPx, { title = true } = {}) {
  const loc = buildLocal(project, refKeys);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx; canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, widthPx, heightPx);
  if (!loc) return canvas;
  const u = Math.min(widthPx, heightPx) / 1000; // Grundeinheit für Strichstärken/Schrift
  const headH = title ? 70 * u : 0;
  const pad = 60 * u;
  const pts = loc.els.flatMap(e => e.points.map(loc.xy));
  const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x));
  const minY = Math.min(...pts.map(p => p.y)), maxY = Math.max(...pts.map(p => p.y));
  const w = Math.max(maxX - minX, 1), hgt = Math.max(maxY - minY, 1);
  const availW = widthPx - 2 * pad, availH = heightPx - 2 * pad - headH - 40 * u;
  const s = Math.min(availW / w, availH / hgt); // Pixel pro Meter
  const ox = pad + (availW - w * s) / 2 - minX * s;
  const oy = headH + pad + (availH - hgt * s) / 2 - minY * s;
  const P = p => [ox + p.x * s, oy + p.y * s];

  if (title) {
    ctx.fillStyle = '#1b5e20';
    ctx.font = `bold ${30 * u}px sans-serif`;
    ctx.fillText(project.name, pad, 45 * u);
    ctx.fillStyle = '#555';
    ctx.font = `${18 * u}px sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText('Aufmaß vom ' + new Date().toLocaleDateString('de-DE'), widthPx - pad, 45 * u);
    ctx.textAlign = 'left';
  }

  const labels = [];
  // Flächen zuerst, dann Linien, dann Punkte
  const order = { flaeche: 0, linie: 1, punkt: 2 };
  for (const el of [...loc.els].sort((a, b) => order[a.kind] - order[b.kind])) {
    const color = typeInfo(el).color;
    const xy = el.points.map(loc.xy);
    if (el.kind === 'punkt') {
      const [x, y] = P(xy[0]);
      if (el.typ === 'baum' && el.durchmesser) {
        ctx.beginPath(); ctx.arc(x, y, el.durchmesser / 2 * s, 0, Math.PI * 2);
        ctx.fillStyle = color + '33'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.5 * u; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x, y, 7 * u, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * u; ctx.stroke();
      let t = el.name;
      if (el.typ === 'hoehe' && el.points[0].h != null) t += ` (${fmtH(el.points[0].h)})`;
      labels.push({ x: x + 10 * u, y: y + 5 * u, t, align: 'left' });
      continue;
    }
    ctx.beginPath();
    xy.forEach((p, i) => { const [x, y] = P(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (el.kind === 'flaeche') { ctx.closePath(); ctx.fillStyle = color + '55'; ctx.fill(); }
    ctx.strokeStyle = color; ctx.lineWidth = (el.kind === 'linie' ? 4 : 2.5) * u; ctx.stroke();
    xy.forEach(p => { const [x, y] = P(p); ctx.beginPath(); ctx.arc(x, y, 3.5 * u, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); });
    // Höhen an den Punkten
    el.points.forEach((pt, i) => {
      if (pt.h == null) return;
      const [x, y] = P(xy[i]);
      labels.push({ x: x + 6 * u, y: y - 6 * u, t: fmtH(pt.h), align: 'left', small: true, color: '#e65100' });
    });
    // Beschriftung
    let cx, cy;
    if (el.kind === 'flaeche') { cx = xy.reduce((a, p) => a + p.x, 0) / xy.length; cy = xy.reduce((a, p) => a + p.y, 0) / xy.length; }
    else { const m = xy[Math.floor((xy.length - 1) / 2)], n = xy[Math.floor(xy.length / 2)]; cx = (m.x + n.x) / 2; cy = (m.y + n.y) / 2; }
    const [lx, ly] = P({ x: cx, y: cy });
    const ab = el.kind === 'flaeche' ? subtractInfo(project, el) : null;
    const sub = el.kind === 'flaeche' ? (ab ? 'netto ' + fmtM2(ab.netto) : fmtM2(area(xy))) : fmtM(length(xy));
    labels.push({ x: lx, y: ly, t: el.name, align: 'center' });
    labels.push({ x: lx, y: ly + 20 * u, t: sub, align: 'center', small: true });
  }
  // Bezugspunkte
  loc.refs.forEach((r, i) => {
    const [x, y] = P(r);
    ctx.strokeStyle = '#d50000'; ctx.lineWidth = 2.5 * u;
    ctx.beginPath(); ctx.moveTo(x - 10 * u, y); ctx.lineTo(x + 10 * u, y); ctx.moveTo(x, y - 10 * u); ctx.lineTo(x, y + 10 * u); ctx.stroke();
    labels.push({ x: x + 12 * u, y: y + 18 * u, t: `Bezug ${i + 1}`, align: 'left', small: true, color: '#d50000' });
  });
  for (const l of labels) {
    ctx.font = `${l.small ? '' : 'bold '}${(l.small ? 15 : 17) * u}px sans-serif`;
    ctx.textAlign = l.align;
    ctx.lineWidth = 4 * u; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(l.t, l.x, l.y);
    ctx.fillStyle = l.color || '#222'; ctx.fillText(l.t, l.x, l.y);
  }
  ctx.textAlign = 'left';

  // Maßstabsbalken
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500];
  const target = 180 * u / s;
  const len = nice.find(n => n >= target) || 500;
  const bx = pad, by = heightPx - 30 * u;
  ctx.fillStyle = '#222'; ctx.fillRect(bx, by, len * s, 6 * u);
  ctx.fillStyle = '#fff'; ctx.fillRect(bx + len * s / 2, by + 1.5 * u, len * s / 2 - 1.5 * u, 3 * u);
  ctx.fillStyle = '#222'; ctx.font = `${15 * u}px sans-serif`;
  ctx.fillText(`${len} m`, bx + len * s + 8 * u, by + 7 * u);
  // Nordpfeil (y zeigt nach Süden, Norden ist also oben)
  const nx = widthPx - pad, ny = heightPx - 40 * u;
  ctx.beginPath(); ctx.moveTo(nx, ny - 30 * u); ctx.lineTo(nx - 10 * u, ny); ctx.lineTo(nx + 10 * u, ny); ctx.closePath();
  ctx.fillStyle = '#222'; ctx.fill();
  ctx.font = `bold ${16 * u}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('N', nx, ny + 18 * u); ctx.textAlign = 'left';
  return canvas;
}

function fmtH(h) { return (h > 0 ? '+' : '') + Number(h).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + ' m'; }

// ---------- PDF ----------
export function buildPdf(project, refKeys) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const canvas = drawPlan(project, refKeys, 2970, 2100);
  doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
  // Seite 2: Liste
  const loc = buildLocal(project, refKeys);
  doc.addPage('a4', 'portrait');
  let y = 18;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text(`${project.name}: Elemente`, 15, y); y += 9;
  doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  doc.text('Koordinaten in Metern, x nach Osten, y nach Süden. Nullpunkt: ' + (loc.refs.length ? loc.refs[0].name : 'linke obere Ecke'), 15, y); y += 8;
  const line = (cols, bold) => {
    if (y > 282) { doc.addPage('a4', 'portrait'); y = 18; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    const xs = [15, 75, 115, 150];
    cols.forEach((c, i) => doc.text(String(c), xs[i], y));
    y += 6;
  };
  line(['Name', 'Typ', 'Größe', 'Punkte'], true);
  for (const el of loc.els) {
    const xy = el.points.map(loc.xy);
    const ab = el.kind === 'flaeche' ? subtractInfo(project, el) : null;
    const size = el.kind === 'flaeche' ? (ab ? `${fmtM2(ab.netto)} netto` : fmtM2(area(xy))) : el.kind === 'linie' ? fmtM(length(xy)) :
      el.typ === 'hoehe' && el.points[0].h != null ? 'h = ' + fmtH(el.points[0].h) : el.typ === 'baum' && el.durchmesser ? 'Ø ' + fmtM(el.durchmesser) : '';
    line([el.name.slice(0, 32), typeInfo(el).label.slice(0, 22), size, el.points.length]);
    if (ab) { doc.setTextColor(100); line([`   brutto ${fmtM2(ab.brutto)}, abzgl. ${fmtM2(ab.abzug)} (${ab.names.join(', ')})`.slice(0, 95), '', '', '']); doc.setTextColor(0); }
  }
  y += 6;
  line(['Punkte', 'x', 'y', 'Höhe'], true);
  for (const el of loc.els) {
    el.points.forEach((pt, i) => {
      const p = loc.xy(pt);
      line([el.kind === 'punkt' ? el.name.slice(0, 32) : `${el.name.slice(0, 26)} P${i + 1}`, p.x.toFixed(2), p.y.toFixed(2), pt.h != null ? fmtH(pt.h) : '']);
    });
  }
  y += 4;
  doc.setFontSize(8); doc.setTextColor(120);
  doc.text('Gemessen mit Handy-GPS, Genauigkeit je nach Empfang etwa 1 bis 5 m. Kein amtliches Aufmaß.', 15, Math.min(y + 4, 290));
  return doc;
}

// ---------- Speichern / Teilen ----------
export function safeName(s) { return String(s).replace(/[^\wäöüÄÖÜß\- ]+/g, '').trim().replace(/\s+/g, '_') || 'aufmass'; }

// data: string (utf8) oder base64 (ohne Präfix) mit binary=true
export async function saveFile(fileName, data, mime, { binary = false, share = true } = {}) {
  if (!isNative) {
    const blob = binary ? new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: mime }) : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; a.click();
    return { where: 'Download' };
  }
  if (share) {
    const res = await Filesystem.writeFile({ path: `export/${fileName}`, directory: 'CACHE', data, recursive: true, ...(binary ? {} : { encoding: 'utf8' }) });
    await Share.share({ title: fileName, files: [res.uri], dialogTitle: 'Aufmaß senden oder speichern' });
    return { where: 'geteilt' };
  }
  await Filesystem.writeFile({ path: `Aufmass/${fileName}`, directory: 'DOCUMENTS', data, recursive: true, ...(binary ? {} : { encoding: 'utf8' }) });
  return { where: `Dokumente/Aufmass/${fileName}` };
}
