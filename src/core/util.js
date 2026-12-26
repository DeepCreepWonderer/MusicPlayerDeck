function fmt(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function norm(s) { return (s || '').trim().toLowerCase(); }
let _imeEl = null;
function imeActive() { return !!_imeEl && _imeEl.isConnected; }
function imeBusy(el) { return imeActive() && _imeEl === el; }
function imeEnd(e) { if (_imeEl === e.target) { _imeEl = null; setTimeout(renderFlush, 0); } }
document.addEventListener('compositionstart', e => { _imeEl = e.target; }, true);
function imeCommit(e) {
  const el = e.target;
  if (_imeEl === el) _imeEl = null;
  if (el && el.isConnected && el.hasAttribute && el.hasAttribute('data-sk')) el.dispatchEvent(new Event('input'));
  setTimeout(renderFlush, 0);
}
document.addEventListener('compositionend', imeCommit, true);
document.addEventListener('focusout', imeEnd, true);
document.addEventListener('input', e => { if (_imeEl === e.target && !e.isComposing) imeEnd(e); }, true);
function imeField(fn) { return `data-sk="${fn}" oninput="if(!imeBusy(this))${fn}(this.value)"`; }
function match(t, q) { const k = norm(q); return !k || (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().includes(k); }

function fitMenus(root) {
  const m = 8, vw = window.innerWidth, vh = window.innerHeight;
  (root || document).querySelectorAll('[data-fit]').forEach(el => {
    el.style.maxHeight = (vh - m * 2) + 'px';
    el.style.overflowY = 'auto';
    const ax = parseFloat(el.style.left) || 0, ay = parseFloat(el.style.top) || 0;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = ax, top = ay;
    if (left + w > vw - m) left = Math.max(m, vw - w - m);
    if (top + h > vh - m) {
      if (el.getAttribute('data-fit') === 'flip' && ay - h >= m) top = ay - h;
      else top = Math.max(m, vh - h - m);
    }
    el.style.left = left + 'px'; el.style.top = top + 'px';
  });
}

let _flashT = null;
function flashNote(text) {
  const el = Overlay.toast('flash', text, '');
  el.id = 'flash-note';
  el.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:200;pointer-events:none;background:rgba(20,19,24,.92);color:#EDEAE3;border:1px solid rgba(255,255,255,.16);border-radius:18px;padding:8px 18px;font-size:13px;font-weight:400;box-shadow:0 10px 30px -10px rgba(0,0,0,.6)';
  clearTimeout(_flashT);
  _flashT = setTimeout(() => Overlay.untoast('flash'), 2200);
}

function homeView() { return 'board'; }

function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function pj(s) { return (s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }
