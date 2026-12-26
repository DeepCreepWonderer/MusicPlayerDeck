function ringFrac(dx, dy, a0, sw) {
  const mid = a0 + sw / 2;
  const d = ((Math.atan2(dx, -dy) * 180 / Math.PI - mid + 540) % 360 + 360) % 360 - 180;
  return Math.max(0, Math.min(1, d / sw + .5));
}
const ARM_AT = [-2.7, -54], ARM_ANG = { line: [37.4, 63], curve: [37.4, 63], note: [31.6, 72] }, ARM_PARK = 2;
const armDeg = (dx, dy) => Math.atan2(dy, dx) * 180 / Math.PI;
const armP = (deg, [a0, a1]) => (Math.max(ARM_PARK, Math.min(a1, deg)) - a0) / (a1 - a0);
const armDrop = (deg, ang) => (deg < ang[0] - 4 ? null : Math.max(0, armP(deg, ang)));
const RING_KEYS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -Infinity, End: Infinity };
function ringKey(e) {
  const d = RING_KEYS[e.key];
  if (!d || e.ctrlKey || e.altKey || e.metaKey) return;
  e.preventDefault(); e.stopPropagation();
  if (S.dur > 0) seekTo(Math.round(Math.max(0, Math.min(S.dur, posNow() + d * 5000))));
}
function attachDrags(root = app) {
  root.querySelectorAll('[data-hdrag]').forEach(el => {
    if (el._dragBound) return;
    el._dragBound = true;
    if (el.hasAttribute('data-ring')) el.addEventListener('keydown', ringKey);
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      const kind = el.getAttribute('data-hdrag');
      let rect = el.getBoundingClientRect();
      const run = ev => {
        if (el.isConnected) { const r = el.getBoundingClientRect(); if (r.width > 0) rect = r; }
        if (!(rect.width > 0)) return;
        const ring = el.getAttribute('data-ring');
        let p;
        if (ring) {
          const z = el.currentCSSZoom || 1, c = el.getAttribute('data-ring-c'), [cx, cy] = c ? c.split(',').map(v => v * z) : [rect.width / 2, rect.height / 2];
          p = ringFrac(ev.clientX - rect.left - cx, ev.clientY - rect.top - cy, ...ring.split(',').map(Number));
        } else p = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        hdrag(kind, p);
      };
      el.classList.add('dragging');
      Drawers.hold(el);
      run(e);
      const move = ev => { if (!ev.buttons) return up(); run(ev); };
      const up = () => { el.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up); Drawers.release(); if (kind === 'bal' || kind === 'cross') { savePersist(); renderNow(); } };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('blur', up);
    });
  });
  root.querySelectorAll('[data-vdrag]').forEach(el => {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const kind = el.getAttribute('data-vdrag');
      Drawers.hold(el);
      const run = ev => { if (!(rect.height > 0)) return; let p = 1 - (ev.clientY - rect.top) / rect.height; p = Math.max(0, Math.min(1, p)); vdrag(kind, p); };
      run(e);
      const move = ev => { if (!ev.buttons) return up(); run(ev); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up); Drawers.release(); savePersist(); renderNow(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('blur', up);
    });
  });
}
function hdrag(kind, p) {
  if (kind === 'vol') setVol(Math.round(p * 100), true);
  else if (kind === 'seek') { if (S.dur > 0) seekTo(Math.round(p * S.dur)); }
  else if (kind === 'bal') setBalance(Math.round(p * 100));
  else if (kind === 'cross') setCrossfade(Math.round(p * 12));
}
function vdrag(kind, p) {
  if (kind.startsWith('eq')) {
    const i = parseInt(kind.slice(2));
    let v = Math.round((p - 0.5) * 24 * 2) / 2; v = Math.max(-12, Math.min(12, v));
    setEqBand(i, v);
  }
}

let dragItem = null;
let _dndReady = false;
function clearDropMarks() { app.querySelectorAll('[data-drag]').forEach(el => (el.style.boxShadow = '')); }
function attachReorder(markColor) {
  if (_dndReady) return;
  _dndReady = true;
  const rowOf = e => (e.target && e.target.closest) ? e.target.closest('[data-drag]') : null;
  const endDrag = () => { if (dragItem) dragItem.el.style.opacity = ''; clearDropMarks(); dragItem = null; };
  app.addEventListener('dragstart', e => {
    const el = rowOf(e);
    if (!el) return;
    dragItem = { group: el.getAttribute('data-drag'), id: el.getAttribute('data-did'), el };
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragItem.id); } catch (_) { }
    el.addEventListener('dragend', endDrag, { once: true });
    setTimeout(() => { if (dragItem) dragItem.el.style.opacity = '.35'; }, 0);
  });
  app.addEventListener('dragover', e => {
    const el = rowOf(e);
    if (!el || !dragItem || el.getAttribute('data-drag') !== dragItem.group) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = el.getBoundingClientRect();
    const after = e.clientY - r.top > r.height / 2;
    clearDropMarks();
    if (el.getAttribute('data-did') !== dragItem.id) el.style.boxShadow = after ? `inset 0 -2px 0 0 ${markColor}` : `inset 0 2px 0 0 ${markColor}`;
  });
  app.addEventListener('drop', e => {
    const el = rowOf(e);
    if (!el || !dragItem || el.getAttribute('data-drag') !== dragItem.group) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const after = e.clientY - r.top > r.height / 2;
    const group = dragItem.group, fromId = dragItem.id, toId = el.getAttribute('data-did');
    clearDropMarks();
    if (fromId !== toId) A.reorder(group, fromId, toId, after);
  });
}
