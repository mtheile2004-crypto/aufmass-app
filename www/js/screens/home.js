import { listProjects, createProject, saveProject, deleteProject, loadProject } from '../store.js';
import { h, esc, prompt, confirmDialog, menu, toast } from '../ui.js';
import { checkForUpdate, installUpdate } from '../updater.js';

let updateChecked = false;
let pendingUpdate = null;

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('de-DE') + ', ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function showHome(root, _args, nav) {
  root.appendChild(h(`<div class="topbar"><h1>Aufmaß</h1>
    <button class="icon-btn" data-a="info" aria-label="Info und Anleitung">☰</button></div>`));
  const bannerSlot = h('<div></div>');
  root.appendChild(bannerSlot);
  const content = h('<div class="content"></div>');
  root.appendChild(content);
  const fab = h('<button class="fab">＋ Neues Projekt</button>');
  root.appendChild(fab);

  root.querySelector('[data-a=info]').onclick = () => nav.go('info');

  const showBanner = (u) => {
    bannerSlot.innerHTML = '';
    const b = h(`<div class="banner"><div class="grow">Neue Version verfügbar: <b>${esc(u.name)}</b></div>
      <button class="btn">Jetzt aktualisieren</button></div>`);
    b.querySelector('button').onclick = () => installUpdate(u);
    bannerSlot.appendChild(b);
  };
  if (pendingUpdate) showBanner(pendingUpdate);
  if (!updateChecked) {
    updateChecked = true;
    checkForUpdate().then(u => { if (u) { pendingUpdate = u; showBanner(u); } }).catch(e => console.warn('Update-Prüfung', e));
  }

  async function refresh() {
    let projects = [];
    try { projects = await listProjects(); } catch (e) { toast('Projekte konnten nicht geladen werden'); console.error(e); }
    content.innerHTML = '';
    if (!projects.length) {
      content.appendChild(h(`<div class="empty"><div class="big">📐</div>
        <p><b>Noch keine Projekte.</b></p><p>Tippe unten auf „Neues Projekt“ und gib der Baustelle einen Namen. Danach kannst du direkt messen.</p>
        <p><button class="btn secondary" data-a="manual">📖 Anleitung lesen</button></p></div>`));
      content.querySelector('[data-a=manual]').onclick = () => nav.go('manual');
      return;
    }
    for (const p of projects) {
      const n = (p.elemente || []).length;
      const card = h(`<div class="card"><div class="main"><div class="title">${esc(p.name)}</div>
        <div class="sub">${n} ${n === 1 ? 'Element' : 'Elemente'} · ${esc(fmtDate(p.updated))}</div></div>
        <button class="icon-btn" style="color:var(--muted)" aria-label="Mehr">⋮</button></div>`);
      card.onclick = () => nav.go('project', { id: p.id });
      card.querySelector('button').onclick = async (e) => {
        e.stopPropagation();
        const a = await menu(p.name, [
          { label: 'Umbenennen', value: 'rename' },
          { label: 'Löschen', value: 'delete', danger: true },
        ]);
        if (a === 'rename') {
          const name = await prompt('Projekt umbenennen', { value: p.name, ok: 'Speichern' });
          if (name && name.trim()) { const full = await loadProject(p.id); full.name = name.trim(); await saveProject(full); refresh(); }
        } else if (a === 'delete') {
          if (await confirmDialog('Projekt löschen?', `„${p.name}“ und alle Messungen darin werden gelöscht. Das lässt sich nicht rückgängig machen.`, { ok: 'Löschen', danger: true })) {
            await deleteProject(p.id); toast('Projekt gelöscht'); refresh();
          }
        }
      };
      content.appendChild(card);
    }
  }

  fab.onclick = async () => {
    const name = await prompt('Neues Projekt', { label: 'Name der Baustelle', placeholder: 'z. B. Garten Müller', ok: 'Anlegen' });
    if (!name || !name.trim()) return;
    const p = createProject(name.trim());
    await saveProject(p);
    nav.go('project', { id: p.id });
  };

  refresh();
}
