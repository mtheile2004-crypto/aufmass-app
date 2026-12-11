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

// Wandelt eine Liste von {lat, lon} in lokale Meter {x, y} (gleiche Zone für alle).
export function toLocal(points, zone) {
  if (!points.length) return [];
  const z = zone || utmZone(points[0].lon);
  return points.map(p => { const u = toUtm(p.lat, p.lon, z); return { x: u.e, y: u.n }; });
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
