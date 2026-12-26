let uiAsleep = false, _winMin = false, _minSeq = 0;
let powerSave = false, _battery = null;
function powerSync() {
  const m = S.settings.powerSave, z = m === 'always' || (m === 'battery' && _battery?.charging === false);
  if (z === powerSave) return;
  powerSave = z;
  document.documentElement.classList.toggle('lowpower', z);
  Bus.emit('power');
}
function powerWatch(b) { _battery = b; b.addEventListener('chargingchange', powerSync); powerSync(); }
function uiSleepSync() {
  const z = _winMin || !!S._miniHidden;
  if (z === uiAsleep) return;
  uiAsleep = z;
  document.documentElement.classList.toggle('asleep', z);
  Bus.emit('sleep');
  updateProgress(); marqueeSync(); specSync();
}
async function winMinSync() {
  const n = ++_minSeq;
  const m = await win.isMinimized().catch(() => _winMin);
  if (n !== _minSeq) return;
  _winMin = m; uiSleepSync();
}
function progressFrac() { return cur() && S.dur > 0 ? Math.max(0, Math.min(1, posNow() / S.dur)) : 0; }
function tickSync() {
  if (uiAsleep) return;
  const live = !!cur();
  const hand = S._armP ?? null;
  const f = hand ?? progressFrac(), arc = Math.round(f * 2000) / 2000, pos = fmt(hand !== null ? f * S.dur : live ? posNow() : 0), dur = fmt(live ? S.dur : 0);
  document.querySelectorAll('[data-prog]').forEach(e => {
    const k = e.dataset.prog;
    if (k === 'fill') e.style.transform = `scaleX(${f})`;
    else if (k === 'knob') e.style.transform = `translateX(${f * 100}%)`;
    else if (k === 'clip') e.style.clipPath = `inset(0 ${(1 - f) * 100}% 0 0)`;
    else if (k === 'arc') {
      if (e._p !== arc && !e.classList.contains('dragging')) e.style.setProperty('--p', e._p = arc);
      if (e.getAttribute('role') === 'slider') {
        const v = String(Math.round(f * 100));
        if (e.getAttribute('aria-valuenow') !== v) e.setAttribute('aria-valuenow', v);
      }
    }
    else { const t = k === 'pos' ? pos : dur; if (e.textContent !== t) e.textContent = t; }
  });
}
document.addEventListener('visibilitychange', tickSync);
