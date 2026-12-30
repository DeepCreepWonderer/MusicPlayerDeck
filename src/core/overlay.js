const Drawers = (() => {
  const host = document.createElement('div');
  host.className = 'drw-host';
  document.body.appendChild(host);
  const shells = {};
  let held = null, stale = false;

  function hold(el) {
    held = el.closest('.drw-host > .c-sidep');
    if (held) held.classList.add('drw-held');
  }
  function release() {
    if (!held) return;
    held.classList.remove('drw-held');
    held = null;
    if (stale) { stale = false; render(); }
  }
  window.addEventListener('pointerdown', () => { release(); renderPendingNow(); }, true);

  function sync() {
    host.style.display = S.mini ? 'none' : '';
    if (S.mini) {
      held = null; stale = false;
      Object.values(shells).forEach(d => { d.panel.classList.remove('drw-held'); d.panel.replaceChildren(); });
      return;
    }
    for (const name of ['eq', 'queue']) {
      let d = shells[name];
      if (!S[name + 'Open']) {
        if (!d || d.panel.inert) continue;
        if (held === d.panel) { stale = false; release(); }
        d.mask.classList.remove('open');
        d.panel.classList.remove('open');
        d.panel.inert = true;
        d.panel.querySelectorAll('[data-keep-scroll]').forEach(e => e.removeAttribute('data-keep-scroll'));
        d.panel.querySelectorAll('[id]').forEach(e => delete VL.key[e.id]);
        continue;
      }
      if (d && d.panel === held) { stale = true; continue; }
      const t = document.createElement('template');
      t.innerHTML = Bus.emit('drawer', name).trim();
      const [mask, panel] = t.content.children;
      if (!d) {
        d = shells[name] = { mask, panel };
        panel.inert = true;
        host.append(mask, panel);
      } else d.panel.replaceChildren(...panel.childNodes);
      translateDom(d.panel);
      if (d.panel.inert) {
        void d.panel.offsetWidth;
        d.mask.classList.add('open');
        d.panel.classList.add('open');
        d.panel.inert = false;
      }
      attachDrags(d.panel);
      Bus.emit('drawer-mounted', name);
    }
  }

  return { host, sync, hold, release };
})();

const Overlay = (() => {
  const CLOSERS = { menu: 'closeMenu', plMenu: 'closePlMenu', albMenu: 'closeAlbMenu', addMenu: 'closeAddMenu' };
  const DIALOGS = [
    ['np', () => S.np.open && (S.np.eq ? 'eq' : S.np.renameId || 'new')],
    ['plPick', () => S.plPick.open && 'pick'],
    ['edit', () => S.edit.open && S.edit.path],
    ['folder', () => S.folderConfirm && S.folderConfirm.dir],
    ['plDel', () => S.plDelConfirm],
    ['clear', () => S.confirmClear && 'clear'],
    ['reset', () => S._bkResetConfirm && 'reset'],
    ['look', () => S.lookImport && 'look'],
    ['diag', () => S._bkDiagOpen && 'diag'],
    ['sidePick', () => S.sidePick && 'sidePick'],
    ['share', () => S.share && 'share'],
  ];
  const host = document.createElement('div');
  host.className = 'ov-host';
  document.body.appendChild(host);
  let live = null, dlg = null;

  const swallow = e => { if (e.target.closest('.closing')) { e.preventDefault(); e.stopPropagation(); } };
  host.addEventListener('click', swallow, true);
  host.addEventListener('contextmenu', swallow, true);

  function close() {
    const { layer, back, opener } = live;
    live = null;
    back.remove();
    layer.classList.add('closing');
    setTimeout(() => layer.remove(), 80);
    const a = document.activeElement;
    if (!dlg && !_renderRaf && (a === document.body || layer.contains(a)) && opener !== document.body && opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function parse(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  function closeDialog(instant) {
    const { layer } = dlg;
    dlg = null;
    layer.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    if (layer.contains(document.activeElement)) document.activeElement.blur();
    if (instant) { layer.remove(); return; }
    layer.classList.add('closing');
    setTimeout(() => layer.remove(), 120);
  }

  function syncDialog() {
    const d = S.mini ? null : DIALOGS.find(([, id]) => id());
    const html = (d && Bus.emit('dialog', d[0])) || '';
    const key = html ? d[0] + '|' + d[1]() : '';
    let swap = false;
    if (dlg && dlg.key !== key) { swap = !!key; closeDialog(swap || S.mini); }
    if (!key) return;
    const sig = S.settings.lang + html.replace(/ value="[^"]*"/g, '');
    if (dlg && dlg.sig === sig) return;
    const el = parse(html);
    if (!dlg) {
      const layer = document.createElement('div');
      layer.className = 'ov-layer ov-dlg';
      if (swap) el.classList.add('ov-swap');
      layer.append(el);
      host.append(layer);
      dlg = { key, layer };
    } else {
      el.classList.add('ov-still');
      const old = dlg.layer.firstElementChild;
      const fk = old.contains(document.activeElement) && document.activeElement.getAttribute('data-fk');
      const top = old.querySelector('[data-dlg-scroll]')?.scrollTop;
      old.replaceWith(el);
      if (top) el.querySelector('[data-dlg-scroll]').scrollTop = top;
      if (fk) el.querySelector(`[data-fk="${fk}"]`)?.focus({ preventScroll: true });
    }
    dlg.sig = sig;
    translateDom(dlg.layer);
  }

  const toasts = {};
  function toast(kind, text, cls, raw) {
    let t = toasts[kind];
    if (!t) {
      t = toasts[kind] = { el: document.createElement('div') };
      t.el.className = 'toast ' + cls;
      host.append(t.el);
    }
    if (t.text !== text) {
      t.el.textContent = t.text = text;
      t.el.translate = !raw;
      if (kind === 'mini') translateDom(t.el);
    }
    return t.el;
  }
  function untoast(kind, instant) {
    const t = toasts[kind];
    if (!t) return;
    delete toasts[kind];
    if (instant) { t.el.remove(); return; }
    t.el.classList.add('closing');
    setTimeout(() => t.el.remove(), 120);
  }

  function sync() {
    if (S.mini && S._miniToast) toast('mini', S._miniToast, 'mn-toast', S._miniToastRaw);
    else untoast('mini', !S.mini);
    syncDialog();
    const kind = S.mini ? undefined : Object.keys(CLOSERS).find(k => S[k].open);
    const html = (kind && Bus.emit('menu', kind)) || '';
    const s = S[kind];
    const key = html ? [kind, s.path || s.id || s.key || s.kind, s.x, s.y].join('|') : '';
    if (live && live.key !== key) close();
    if (!key) return;
    const sig = S.settings.lang + html;
    if (live && live.sig === sig) return;
    if (!live) {
      const layer = document.createElement('div'), back = document.createElement('div');
      layer.className = 'ov-layer';
      back.className = 'ov-back';
      back.onclick = () => A[CLOSERS[kind]]();
      layer.append(back);
      host.append(layer);
      live = { key, layer, back, opener: document.activeElement };
    }
    live.sig = sig;
    const el = parse(html);
    const old = live.back.nextElementSibling;
    const top = old ? old.scrollTop : 0;
    if (old) { el.classList.add('ov-still'); old.replaceWith(el); }
    else live.layer.append(el);
    translateDom(live.layer);
    fitMenus(live.layer);
    el.scrollTop = top;
  }

  return { host, sync, toast, untoast };
})();
