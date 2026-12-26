const Bus = {
  _h: {},
  on(name, fn) { this._h[name] = fn; },
  off(name) { delete this._h[name]; },
  emit(name, ...args) { const fn = this._h[name]; if (fn) return fn(...args); },
};
let kbNav = false;
window.addEventListener('keydown', e => { if (e.key === 'Tab') kbNav = true; }, true);
window.addEventListener('pointerdown', () => { kbNav = false; }, true);
function keepFocus(fn) {
  const a = document.activeElement, k = kbNav && a && a.getAttribute && a.getAttribute('data-fk');
  const r = fn();
  if (k && (!document.activeElement || document.activeElement === document.body)) {
    const n = document.querySelector(`[data-fk="${k}"]`);
    if (n) n.focus({ preventScroll: true });
  }
  return r;
}
let _renderLater = false, _renderRaf = 0, _renderTimer = 0;
function render() {
  if (_renderRaf) return;
  _renderRaf = requestAnimationFrame(renderNow);
  _renderTimer = setTimeout(renderNow, 50);
}
function renderPendingNow() { if (_renderRaf) renderNow(); }
function renderNow() {
  cancelAnimationFrame(_renderRaf); clearTimeout(_renderTimer); _renderRaf = _renderTimer = 0;
  if (imeActive() || S.boardDrag) { _renderLater = true; return; }
  _renderLater = false;
  if (S.view !== 'playlist') S.plQuery = '';
  if (typeof lyGuard === 'function') lyGuard();
  const a = document.activeElement, sk = a && a.getAttribute && a.getAttribute('data-sk');
  const v = sk ? a.value : '', s0 = sk ? a.selectionStart : null, s1 = sk ? a.selectionEnd : null;
  const tops = {};
  document.querySelectorAll('[data-keep-scroll]').forEach(e => { tops[e.dataset.keepScroll] = e.scrollTop; });
  keepFocus(() => Bus.emit('render'));
  Overlay.sync();
  tickSync();
  if (sk) {
    const n = document.querySelector(`[data-sk="${sk}"]`);
    if (n && n !== a && n.value === v) { n.focus(); try { n.setSelectionRange(s0, s1); } catch (e) { } }
  }
  document.querySelectorAll('[data-keep-scroll]').forEach(e => { const t = tops[e.dataset.keepScroll]; if (t) e.scrollTop = t; });
  specSync(); sessionWatch();
  lyricSync(); marqueeSync();
}
function patchState(name) { if (_renderRaf) return; if (keepFocus(() => Bus.emit(name))) { tickSync(); Overlay.sync(); lyricSync(); marqueeSync(); } else render(); }
function renderFlush() { if (_renderLater && !imeActive()) renderNow(); }
function updateProgress() { if (!uiAsleep) Bus.emit('progress'); tickSync(); lyricSync(); }
function patchBody(key) { renderPendingNow(); keepFocus(() => Bus.emit('patch:' + key)); }
