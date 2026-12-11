// Prüft auf GitHub, ob es eine neuere Version gibt, und installiert sie.
import { isNative, AppTools } from './native.js';
import { openModal, esc, toast } from './ui.js';

export const REPO = 'mtheile2004-crypto/aufmass-app';
export const DOWNLOAD_PAGE = `https://github.com/${REPO}/releases/latest`;

export async function getVersion() {
  if (!isNative) return { versionName: 'Browser-Vorschau', versionCode: 0 };
  return AppTools.getVersion();
}

// Liefert {code, name, url, notes} der neuesten Version oder null.
export async function fetchLatest() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!r.ok) throw new Error('GitHub antwortet nicht (' + r.status + ')');
  const rel = await r.json();
  const code = parseInt(String(rel.tag_name || '').replace(/\D/g, ''), 10);
  const asset = (rel.assets || []).find(a => a.name.endsWith('.apk'));
  if (!code || !asset) return null;
  return { code, name: rel.name || rel.tag_name, url: asset.browser_download_url, notes: rel.body || '' };
}

export async function checkForUpdate() {
  const [cur, latest] = await Promise.all([getVersion(), fetchLatest()]);
  if (latest && latest.code > Number(cur.versionCode)) return latest;
  return null;
}

export async function installUpdate(latest) {
  if (!isNative) { window.open(latest.url, '_blank'); return; }
  const { allowed } = await AppTools.canInstall();
  if (!allowed) {
    const go = await openModal((m, close) => {
      m.innerHTML = `<h2>Einmalige Freigabe nötig</h2>
        <p>Damit die App sich selbst aktualisieren darf, musst du einmal erlauben, dass sie Apps installieren darf.</p>
        <p>Gleich öffnet sich die Einstellung. Schalte dort <b>„Aus dieser Quelle zulassen“</b> ein und komm mit der Zurück-Taste wieder hierher. Tippe dann nochmal auf „Jetzt aktualisieren“.</p>
        <div class="row"><button class="btn secondary" data-a="no">Später</button><button class="btn" data-a="ok">Einstellung öffnen</button></div>`;
      m.querySelector('[data-a=ok]').onclick = () => close(true);
      m.querySelector('[data-a=no]').onclick = () => close(false);
    });
    if (go) await AppTools.openInstallSettings();
    return;
  }
  await openModal(async (m, close) => {
    m.innerHTML = `<h2>Update wird geladen</h2><p>${esc(latest.name)}</p>
      <div class="progress"><div></div></div><p class="pct">0 %</p>`;
    const bar = m.querySelector('.progress > div');
    const pct = m.querySelector('.pct');
    const sub = await AppTools.addListener('downloadProgress', e => { bar.style.width = e.percent + '%'; pct.textContent = e.percent + ' %'; });
    try {
      await AppTools.downloadAndInstall({ url: latest.url });
      pct.textContent = 'Fertig. Bitte im nächsten Fenster auf „Aktualisieren“ tippen.';
      setTimeout(() => close(), 2500);
    } catch (e) {
      toast(e.message || String(e), 5000);
      close();
    } finally { sub.remove(); }
  }, { dismissable: false });
}
