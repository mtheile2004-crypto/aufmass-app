import { h, esc, toast } from '../ui.js';
import { settings } from '../store.js';
import { getVersion, checkForUpdate, installUpdate, DOWNLOAD_PAGE } from '../updater.js';

export function showInfo(root, _args, nav) {
  root.appendChild(h(`<div class="topbar"><button class="icon-btn" data-a="back">←</button><h1>Info und Updates</h1></div>`));
  const content = h('<div class="content"></div>');
  root.appendChild(content);
  root.querySelector('[data-a=back]').onclick = () => nav.back();

  content.innerHTML = `
    <div class="section-title">App</div>
    <div class="info-list">
      <div class="item"><span>Version</span><b class="ver">…</b></div>
    </div>
    <button class="btn block" data-a="check">Nach Updates suchen</button>
    <p class="upd-status" style="color:var(--muted);text-align:center"></p>
    <div class="section-title">Messen</div>
    <div class="info-list">
      <label class="item" style="align-items:center"><span>Mittelung pro Punkt</span>
        <select data-f="mittel" style="padding:8px;border-radius:8px;border:1px solid var(--border)">
          <option value="0">aus (sofort)</option><option value="3">3 Sekunden</option><option value="5">5 Sekunden</option><option value="10">10 Sekunden</option><option value="20">20 Sekunden</option>
        </select></label>
    </div>
    <p style="color:var(--muted);font-size:14px;margin:0 4px">Längeres Mitteln macht Punkte etwas genauer. Dabei das Handy ruhig auf dem Punkt halten.</p>
    <div class="section-title">Anleitung</div>
    <div class="info-list" style="padding:14px;line-height:1.5">
      Die ausführliche Anleitung folgt mit dem nächsten Update.<br><br>
      <b>Kurz:</b> Projekt anlegen, Projekt öffnen, Position abwarten (grüner Punkt unten), messen.
    </div>
    <div class="section-title">Download-Seite</div>
    <div class="info-list" style="padding:14px;word-break:break-all">${esc(DOWNLOAD_PAGE)}</div>`;

  const mittel = content.querySelector('[data-f=mittel]');
  mittel.value = String(settings.get('mittelung', 3));
  mittel.onchange = () => { settings.set('mittelung', Number(mittel.value)); toast('Gespeichert'); };

  getVersion().then(v => { content.querySelector('.ver').textContent = `${v.versionName} (${v.versionCode})`; });

  const status = content.querySelector('.upd-status');
  content.querySelector('[data-a=check]').onclick = async (e) => {
    e.target.disabled = true;
    status.textContent = 'Suche …';
    try {
      const u = await checkForUpdate();
      if (!u) { status.textContent = 'Du hast die neueste Version.'; }
      else {
        status.textContent = '';
        const b = h(`<button class="btn block">Auf ${esc(u.name)} aktualisieren</button>`);
        b.onclick = () => installUpdate(u);
        status.replaceWith(b);
      }
    } catch (err) { status.textContent = 'Keine Verbindung zu GitHub. Bist du online?'; toast(err.message); }
    e.target.disabled = false;
  };
}
