// Element-Typen wie im Gartenplaner (Format "gartenplaner-aufmass").
export const FLAECHEN = [
  { typ: 'rasen', label: 'Rasen', color: '#7cb342' },
  { typ: 'beet', label: 'Beet', color: '#8d6e63' },
  { typ: 'terrasse', label: 'Terrasse', color: '#bcaaa4' },
  { typ: 'pflaster', label: 'Pflaster', color: '#9e9e9e' },
  { typ: 'kies', label: 'Kies', color: '#d7ccc8' },
  { typ: 'gebaeude', label: 'Gebäude', color: '#e53935' },
  { typ: 'ueberdachung', label: 'Überdachung', color: '#ff7043' },
  { typ: 'treppe', label: 'Treppe', color: '#757575' },
  { typ: 'wasser', label: 'Wasser (Pool/Teich)', color: '#1e88e5' },
  { typ: 'bodendecker', label: 'Bodendecker', color: '#43a047' },
  { typ: 'flaeche', label: 'Sonstige Fläche', color: '#fdd835' },
];
export const LINIEN = [
  { typ: 'leitung', label: 'Leitung', color: '#8e24aa' },
  { typ: 'zaun', label: 'Zaun', color: '#5d4037' },
  { typ: 'mauer', label: 'Mauer', color: '#616161' },
  { typ: 'hecke', label: 'Hecke', color: '#2e7d32' },
  { typ: 'einfassung', label: 'Einfassung', color: '#9e9d24' },
  { typ: 'rinne', label: 'Rinne', color: '#0288d1' },
  { typ: 'linie', label: 'Sonstige Linie', color: '#fdd835' },
];
export const LEITUNGSARTEN = [
  { art: 'wasser', label: 'Wasser' }, { art: 'strom', label: 'Strom' }, { art: 'schmutz', label: 'Schmutzwasser' },
  { art: 'regen', label: 'Regenwasser' }, { art: 'drainage', label: 'Drainage' }, { art: 'gas', label: 'Gas' },
];
export const PUNKTE = [
  { typ: 'hoehe', label: 'Höhenpunkt', color: '#ff6f00' },
  { typ: 'baum', label: 'Baum / Pflanze', color: '#1b5e20' },
  { typ: 'punkt', art: 'schacht', label: 'Schacht', color: '#37474f' },
  { typ: 'punkt', art: 'hofablauf', label: 'Hofablauf', color: '#0277bd' },
  { typ: 'punkt', art: 'hahn', label: 'Wasserhahn', color: '#00838f' },
  { typ: 'punkt', art: 'stromkasten', label: 'Stromkasten', color: '#f9a825' },
  { typ: 'punkt', art: '', label: 'Sonstiger Punkt', color: '#6a1b9a' },
];

export function typeInfo(el) {
  const list = el.kind === 'flaeche' ? FLAECHEN : el.kind === 'linie' ? LINIEN : PUNKTE;
  return list.find(t => t.typ === el.typ && (el.kind !== 'punkt' || el.typ !== 'punkt' || (t.art || '') === (el.art || '')))
    || list[list.length - 1];
}

export function kindLabel(kind) { return kind === 'flaeche' ? 'Fläche' : kind === 'linie' ? 'Linie' : 'Punkt'; }
