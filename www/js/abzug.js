// Flächen abziehen: Gesamtfläche minus darin liegende Flächen (Überlappungen werden nur einmal abgezogen).
import { enu, metersPerDeg, area } from './geo.js';

function ringArea(ring) { return area(ring.map(([x, y]) => ({ x, y }))); }

function multiArea(mp) {
  let s = 0;
  for (const poly of mp) poly.forEach((ring, i) => { s += (i === 0 ? 1 : -1) * ringArea(ring); });
  return s;
}

export function subtractableFor(project, el) {
  return project.elemente.filter(e => e !== el && e.kind === 'flaeche' && e.points.length >= 3);
}

// Liefert null oder {brutto, abzug, netto, holes: [[[lat,lon],…],…], names}
export function subtractInfo(project, el) {
  if (el.kind !== 'flaeche' || !el.abzug || !el.abzug.length || el.points.length < 3) return null;
  const pc = window.polygonClipping;
  const o = el.points[0];
  const m = metersPerDeg(o.lat);
  const ring = pts => { const r = pts.map(p => { const q = enu(p, o); return [q.x, q.y]; }); r.push(r[0]); return r; };
  const outer = [ring(el.points)];
  const subs = project.elemente.filter(e => el.abzug.includes(e.id) && e.kind === 'flaeche' && e.points.length >= 3);
  if (!subs.length) return null;
  let cut = [];
  try {
    const parts = subs.map(s => pc.intersection(outer, [ring(s.points)])).filter(mp => mp.length);
    cut = parts.length ? pc.union(...parts) : [];
  } catch (e) { console.warn('Abzug nicht berechenbar', e); return null; }
  const brutto = ringArea(outer[0]);
  const abzug = multiArea(cut);
  const toLL = ([x, y]) => [o.lat + y / m.lat, o.lon + x / m.lon];
  const holes = cut.map(poly => poly[0].slice(0, -1).map(toLL));
  return { brutto, abzug, netto: Math.max(0, brutto - abzug), holes, names: subs.map(s => s.name) };
}

// Entfernt Verweise auf ein gelöschtes Element.
export function dropReferences(project, id) {
  project.elemente.forEach(e => { if (e.abzug) e.abzug = e.abzug.filter(x => x !== id); });
}
