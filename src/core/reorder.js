const RORD = { st: null };
function rordActive() { return !!(RORD.st && RORD.st.started); }
(function () {
  const THRESH = 5;
  const rowsOf = (box, g) => Array.from(box.querySelectorAll('[data-rord="' + g + '"]'));
  const clearMarks = box => (box || document).querySelectorAll('.rord-b,.rord-a').forEach(x => x.classList.remove('rord-b', 'rord-a'));
  const watch = st => st.mo.observe(st.box, { childList: true, subtree: true });
  function cachedRows(st) {
    if (!st.box.isConnected) {
      const box = st.boxId && document.getElementById(st.boxId);
      if (!box) return [];
      st.mo.disconnect(); st.box = box; st.cache = null; watch(st);
    }
    if (!st.cache) {
      const base = st.box.getBoundingClientRect().top - st.box.scrollTop;
      st.cache = rowsOf(st.box, st.group).map(el => {
        const q = el.getBoundingClientRect();
        const left = st.box.getBoundingClientRect().left;
        return { el, top: q.top - base, bottom: q.bottom - base, left: q.left - left, right: q.right - left };
      });
    }
    return st.cache;
  }
  function mark(st) {
    st.to = null;
    const rows = cachedRows(st);
    const y = st.y - st.box.getBoundingClientRect().top + st.box.scrollTop;
    const grid = st.box.hasAttribute('data-rgrid'), x = st.x - st.box.getBoundingClientRect().left;
    let best = null, bd = Infinity;
    for (const q of rows) {
      const dy = y < q.top ? q.top - y : y > q.bottom ? y - q.bottom : 0;
      const d = grid ? Math.hypot(dy, Math.max(q.left - x, 0, x - q.right)) : dy;
      if (d < bd) { bd = d; best = q; }
    }
    let tr = null, cls = '';
    if (best && best.el.getAttribute('data-rid') !== st.fromId) {
      tr = best.el;
      st.to = tr.getAttribute('data-rid');
      st.after = grid ? x - best.left > (best.right - best.left) / 2 : y - best.top > (best.bottom - best.top) / 2;
      cls = st.after ? 'rord-a' : 'rord-b';
    }
    if (tr && tr.classList.contains(cls)) return;
    clearMarks(st.box);
    if (tr) tr.classList.add(cls);
  }
  function land(st) {
    const box = st.boxId ? document.getElementById(st.boxId) : st.box;
    const row = box && rowsOf(box, st.group).find(x => x.getAttribute('data-rid') === st.fromId);
    let to = null;
    if (row && !_renderLater && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (r.bottom > b.top && r.top < b.bottom) to = r;
    }
    let anim;
    if (to) {
      const from = st.ghost.getBoundingClientRect();
      const opt = { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' };
      anim = st.ghost.animate([{ transform: 'none' }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)`, opacity: 1 }], opt);
      row.animate({ opacity: [0, 0] }, opt.duration);
    } else anim = st.ghost.animate({ opacity: 0 }, { duration: 120, fill: 'forwards' });
    anim.onfinish = anim.oncancel = () => st.layer.remove();
  }
  function begin(st) {
    st.started = true;
    const rect = st.row.getBoundingClientRect();
    const g = st.row.cloneNode(true);
    g.removeAttribute('id'); g.removeAttribute('data-rord');
    g.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    g.classList.add('rord-ghost');
    Object.assign(g.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', margin: '0' });
    const layer = document.createElement('div');
    layer.className = app.className;
    layer.style.cssText = app.style.cssText + ';position:fixed;left:0;top:0;pointer-events:none;z-index:1000;overflow:visible;background:none;opacity:1';
    layer.appendChild(g);
    document.body.appendChild(layer);
    st.layer = layer; st.ghost = g; st.rect = rect;
    st.row.style.opacity = '.3';
    document.body.classList.add('rord-active');
    try { document.documentElement.setPointerCapture(st.pid); } catch (_) { }
    st.mo = new MutationObserver(() => { st.cache = null; });
    watch(st);
    const tick = () => {
      if (RORD.st !== st) return;
      const box = st.box;
      if (box.scrollHeight > box.clientHeight + 1) {
        const sr = box.getBoundingClientRect(), edge = 40;
        if (st.y < sr.top + edge) box.scrollTop -= Math.ceil((sr.top + edge - st.y) / 4);
        else if (st.y > sr.bottom - edge) box.scrollTop += Math.ceil((st.y - (sr.bottom - edge)) / 4);
      }
      mark(st);
      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  }
  function finish(e) {
    const st = RORD.st;
    if (!st || e.pointerId !== st.pid) return;
    if (!st.started) { RORD.st = null; return; }
    st.x = e.clientX; st.y = e.clientY;
    if (e.type === 'pointerup') mark(st);
    RORD.st = null;
    cancelAnimationFrame(st.raf);
    st.mo.disconnect();
    st.row.style.opacity = '';
    clearMarks(st.box);
    document.body.classList.remove('rord-active');
    try { document.documentElement.releasePointerCapture(st.pid); } catch (_) { }
    const swallow = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true), 80);
    if (e.type === 'pointerup' && st.to != null) A.reorder(st.group, st.fromId, st.to, st.after);
    renderPendingNow();
    requestAnimationFrame(() => land(st));
  }
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || RORD.st) return;
    const t = e.target;
    const row = t && t.closest ? t.closest('[data-rord]') : null;
    if (!row || t.closest('input,textarea,select,[data-rnodrag]')) return;
    const box = row.closest('[data-rbox]');
    if (!box) return;
    RORD.st = { pid: e.pointerId, row, box, boxId: box.id, cache: null, mo: null, group: row.getAttribute('data-rord'), fromId: row.getAttribute('data-rid'), x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, to: null, after: false, raf: 0, ghost: null, rect: null };
  }, true);
  window.addEventListener('pointermove', e => {
    const st = RORD.st;
    if (!st || e.pointerId !== st.pid) return;
    st.x = e.clientX; st.y = e.clientY;
    if (!st.started) {
      if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) < THRESH) return;
      if (e.buttons === 0) { RORD.st = null; return; }
      begin(st);
    }
    st.ghost.style.top = (st.rect.top + e.clientY - st.y0) + 'px';
    if (st.box.hasAttribute('data-rgrid')) st.ghost.style.left = (st.rect.left + e.clientX - st.x0) + 'px';
  }, true);
  window.addEventListener('pointerup', finish, true);
  window.addEventListener('pointercancel', finish, true);
  window.addEventListener('resize', () => { if (RORD.st) RORD.st.cache = null; });
  document.addEventListener('selectstart', e => { if (rordActive()) e.preventDefault(); }, true);
})();
