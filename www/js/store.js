// Speicherung der Projekte als JSON-Dateien im App-Speicher (bleibt bei Updates erhalten).
import { isNative, Filesystem } from './native.js';

const DIR = 'projekte';
const FS_DIR = 'DATA';

export function newId(prefix = 'p') {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

async function ensureDir() {
  if (!isNative) return;
  try { await Filesystem.mkdir({ path: DIR, directory: FS_DIR, recursive: true }); } catch (e) { /* existiert schon */ }
}

export async function listProjects() {
  if (!isNative) {
    return Object.keys(localStorage).filter(k => k.startsWith('projekt:'))
      .map(k => JSON.parse(localStorage.getItem(k)))
      .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  }
  await ensureDir();
  const res = await Filesystem.readdir({ path: DIR, directory: FS_DIR });
  const out = [];
  for (const f of res.files || []) {
    const name = typeof f === 'string' ? f : f.name;
    if (!name.endsWith('.json')) continue;
    try {
      const r = await Filesystem.readFile({ path: DIR + '/' + name, directory: FS_DIR, encoding: 'utf8' });
      out.push(JSON.parse(r.data));
    } catch (e) { console.warn('Projekt nicht lesbar', name, e); }
  }
  return out.sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
}

export async function loadProject(id) {
  if (!isNative) return JSON.parse(localStorage.getItem('projekt:' + id));
  const r = await Filesystem.readFile({ path: `${DIR}/${id}.json`, directory: FS_DIR, encoding: 'utf8' });
  return JSON.parse(r.data);
}

export async function saveProject(p) {
  p.updated = new Date().toISOString();
  const data = JSON.stringify(p);
  if (!isNative) { localStorage.setItem('projekt:' + p.id, data); return; }
  await ensureDir();
  await Filesystem.writeFile({ path: `${DIR}/${p.id}.json`, directory: FS_DIR, encoding: 'utf8', data });
}

export async function deleteProject(id) {
  if (!isNative) { localStorage.removeItem('projekt:' + id); return; }
  await Filesystem.deleteFile({ path: `${DIR}/${id}.json`, directory: FS_DIR });
}

export function createProject(name) {
  const now = new Date().toISOString();
  return { id: newId('p'), name, created: now, updated: now, elemente: [], bezug: [] };
}

// Kleine Einstellungen (Kartentyp usw.)
export const settings = {
  get(key, def) { const v = localStorage.getItem('set:' + key); return v === null ? def : JSON.parse(v); },
  set(key, val) { localStorage.setItem('set:' + key, JSON.stringify(val)); },
};
