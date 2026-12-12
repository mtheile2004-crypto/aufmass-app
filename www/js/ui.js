// Einfache Dialoge ohne Browser-Popups.
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

let toastTimer;
export function toast(msg, ms = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// Öffnet einen Dialog. build(modalEl, close) füllt den Inhalt. Ergebnis kommt über close(wert).
export function openModal(build, { dismissable = true } = {}) {
  return new Promise(resolve => {
    const root = document.getElementById('modal-root');
    const bg = h('<div class="modal-bg"><div class="modal"></div></div>');
    const modal = bg.firstElementChild;
    let done = false;
    const close = (val) => { if (done) return; done = true; bg.remove(); resolve(val); };
    if (dismissable) bg.addEventListener('click', e => { if (e.target === bg) close(undefined); });
    modal._close = close;
    root.appendChild(bg);
    build(modal, close);
  });
}

export function closeTopModal() {
  const root = document.getElementById('modal-root');
  const last = root.lastElementChild;
  if (!last) return false;
  last.firstElementChild._close?.(undefined);
  return true;
}

export function prompt(title, { value = '', label = '', placeholder = '', ok = 'OK', type = 'text' } = {}) {
  return openModal((m, close) => {
    m.innerHTML = `<h2>${esc(title)}</h2>
      <label class="field">${label ? `<span>${esc(label)}</span>` : ''}
        <input type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''}></label>
      <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button><button class="btn" data-a="ok">${esc(ok)}</button></div>`;
    const input = m.querySelector('input');
    const submit = () => close(input.value);
    m.querySelector('[data-a=ok]').onclick = submit;
    m.querySelector('[data-a=no]').onclick = () => close(undefined);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    setTimeout(() => { input.focus(); input.select(); }, 50);
  });
}

export function confirmDialog(title, text, { ok = 'OK', danger = false } = {}) {
  return openModal((m, close) => {
    m.innerHTML = `<h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="row"><button class="btn secondary" data-a="no">Abbrechen</button>
      <button class="btn ${danger ? 'danger' : ''}" data-a="ok">${esc(ok)}</button></div>`;
    m.querySelector('[data-a=ok]').onclick = () => close(true);
    m.querySelector('[data-a=no]').onclick = () => close(false);
  }).then(v => !!v);
}

// Auswahlmenü: items = [{label, value, danger}]
export function menu(title, items) {
  return openModal((m, close) => {
    m.innerHTML = (title ? `<h2>${esc(title)}</h2>` : '') +
      items.map((it, i) => `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? `<span class="mi-icon">${it.icon}</span>` : ''}${esc(it.label)}</button>`).join('');
    m.querySelectorAll('.menu-item').forEach(b => b.onclick = () => close(items[+b.dataset.i].value));
  });
}
