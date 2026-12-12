// Umrechnung WGS84 (GPS) -> UTM in Metern, Flächen- und Längenberechnung.
const a = 6378137.0, f = 1 / 298.257223563, k0 = 0.9996;
const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
const D = Math.PI / 180;

export function utmZone(lon) { return Math.floor((lon + 180) / 6) + 1; }

// Liefert {e, n} in Metern für die angegebene Zone.
export function toUtm(lat, lon, zone = utmZone(lon)) {
  const lon0 = ((zone - 1) * 6 - 180 + 3) * D;
  const phi = lat * D, lam = lon * D;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2, C = ep2 * Math.cos(phi) ** 2, A = Math.cos(phi) * (lam - lon0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
  const e = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  let n = k0 * (M + N * Math.tan(phi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24
    + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  if (lat < 0) n += 10000000;
  return { e, n };
}

// Meter pro Grad an der Breite lat (genau genug für Baustellen bis einige km).
export function metersPerDeg(lat) {
  const p = lat * D;
  return {
    lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p),
    lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p),
  };
}

// Lokale ebene Koordinaten in Metern: x nach Osten, y nach Norden, bezogen auf origin {lat, lon}.
// Nordrichtung bleibt exakt erhalten (anders als bei UTM, wo das Gitter leicht gedreht ist).
export function enu(p, origin) {
  const m = metersPerDeg(origin.lat);
  return { x: (p.lon - origin.lon) * m.lon, y: (p.lat - origin.lat) * m.lat };
}

// Wandelt eine Liste von {lat, lon} in lokale Meter {x, y}.
export function toLocal(points) {
  if (!points.length) return [];
  const o = points[0];
  return points.map(p => enu(p, o));
}

export function dist(p, q) { return Math.hypot(q.x - p.x, q.y - p.y); }

export function length(xy, closed = false) {
  let s = 0;
  for (let i = 1; i < xy.length; i++) s += dist(xy[i - 1], xy[i]);
  if (closed && xy.length > 2) s += dist(xy[xy.length - 1], xy[0]);
  return s;
}

export function area(xy) {
  let s = 0;
  for (let i = 0; i < xy.length; i++) { const p = xy[i], q = xy[(i + 1) % xy.length]; s += p.x * q.y - q.x * p.y; }
  return Math.abs(s) / 2;
}

export function fmtM(v) { return v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m'; }
export function fmtM2(v) { return v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m²'; }

// Mittelt mehrere GPS-Messungen, gewichtet nach Genauigkeit.
export function averageFixes(fixes) {
  let sw = 0, lat = 0, lon = 0, acc = 0;
  for (const f of fixes) { const w = 1 / Math.max(f.acc, 0.5) ** 2; sw += w; lat += f.lat * w; lon += f.lon * w; }
  lat /= sw; lon /= sw;
  acc = fixes.reduce((s, f) => s + f.acc, 0) / fixes.length;
  return { lat, lon, acc };
}

function median(arr) { const a = [...arr].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }

// Robuste Mittelung: verwirft ungenaue Messungen und Ausreißer, mittelt den Rest gewichtet.
// Liefert {lat, lon, acc, spread, used, total}. acc = typische Genauigkeitsangabe des Chips, spread = Streuung der Messungen in m.
export function robustAverage(fixes) {
  if (!fixes.length) return null;
  const accMed = median(fixes.map(f => f.acc));
  let good = fixes.filter(f => f.acc <= Math.max(accMed * 1.5, accMed + 2));
  if (!good.length) good = fixes;
  const o = { lat: median(good.map(f => f.lat)), lon: median(good.map(f => f.lon)) };
  const d = good.map(f => { const q = enu(f, o); return Math.hypot(q.x, q.y); });
  const dMed = median(d);
  const lim = Math.max(dMed * 2.5, 1);
  let kept = good.filter((f, i) => d[i] <= lim);
  if (kept.length < Math.min(3, good.length)) kept = good;
  const avg = averageFixes(kept);
  const spread = Math.sqrt(kept.reduce((s, f) => { const q = enu(f, avg); return s + q.x * q.x + q.y * q.y; }, 0) / kept.length);
  return { lat: avg.lat, lon: avg.lon, acc: median(kept.map(f => f.acc)), spread, used: kept.length, total: fixes.length };
}

// Bogenschnitt: Punkt aus Abständen rA zu A und rB zu B (alle {lat, lon}, Abstände in m).
// Liefert {solutions: [{lat, lon, angle}], error} – angle = Schnittwinkel in Grad (gut: 30–150°).
export function arcIntersection(A, B, rA, rB) {
  const b = enu(B, A);
  const d = Math.hypot(b.x, b.y);
  if (d < 0.05) return { error: 'Die beiden Festpunkte liegen (fast) aufeinander. Bitte zwei verschiedene Punkte wählen.' };
  if (!(rA > 0) || !(rB > 0)) return { error: 'Bitte beide Abstände eingeben.' };
  const a = (rA * rA - rB * rB + d * d) / (2 * d);
  let h2 = rA * rA - a * a;
  if (h2 < 0) {
    // Kleine Messungenauigkeiten erlauben (bis 2 % bzw. 5 cm)
    const tol = Math.max(0.05, 0.02 * Math.max(rA, rB));
    if (rA + rB < d - tol) return { error: `Die Kreise berühren sich nicht: Die Abstände zusammen (${(rA + rB).toFixed(2).replace('.', ',')} m) sind kürzer als der Abstand A–B (${d.toFixed(2).replace('.', ',')} m).` };
    if (Math.abs(rA - rB) > d + tol) return { error: `Die Kreise schneiden sich nicht: Ein Abstand ist um mehr als A–B (${d.toFixed(2).replace('.', ',')} m) größer als der andere.` };
    h2 = 0;
  }
  const h = Math.sqrt(h2);
  const ux = b.x / d, uy = b.y / d;
  const mx = a * ux, my = a * uy;
  const m = metersPerDeg(A.lat);
  const pts = [[mx - h * uy, my + h * ux], [mx + h * uy, my - h * ux]];
  const solutions = (h === 0 ? [pts[0]] : pts).map(([x, y]) => {
    const v1 = { x: -x, y: -y }, v2 = { x: b.x - x, y: b.y - y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
    const angle = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
    return { lat: A.lat + y / m.lat, lon: A.lon + x / m.lon, angle };
  });
  return { solutions, dAB: d };
}
