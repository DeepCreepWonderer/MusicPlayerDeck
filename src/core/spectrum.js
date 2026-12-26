const SPEC_N = 48;
const SPEC_GAP = 28;
const Spec = { tgt: new Float32Array(SPEC_N), cur: new Float32Array(SPEC_N), on: null, run: false, last: 0, drawn: 0, draw: null, want: null, sel: '.np-spec' };

function specWant() {
  if (uiAsleep) return false;
  if (Spec.want) return Spec.want();
  return !!(S.view === 'now' && !S.mini && S.current >= 0 && document.visibilityState === 'visible');
}
let specCv = null;
const specRO = new ResizeObserver(() => { if (specCv) specCv.__dirty = true; });
function specWatch(cv) {
  if (cv === specCv) return;
  specRO.disconnect();
  specCv = cv;
  if (cv) { cv.__dirty = true; specRO.observe(cv); }
}
function specSync() {
  const w = specWant();
  if (specCv && (!w || !specCv.isConnected)) specWatch(null);
  if (w === Spec.on) return;
  Spec.on = w;
  invoke('set_spectrum', { on: w }).catch(() => { });
  if (!w) { Spec.tgt.fill(0); Spec.cur.fill(0); }
  else specKick();
}
function specKick() {
  if (Spec.run) return;
  Spec.run = true;
  requestAnimationFrame(specFrame);
}
function specSize(cv) {
  specWatch(cv);
  if (cv.__dirty) {
    cv.__dirty = false;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
  }
  return window.devicePixelRatio || 1;
}
function specFrame(t) {
  const cv = document.querySelector(Spec.sel);
  if (!Spec.on || !cv || !Spec.draw) { Spec.run = false; return; }
  const wait = (powerSave ? SPEC_GAP * 2 : SPEC_GAP) - (t - Spec.drawn);
  if (wait > 0) {
    if (powerSave) setTimeout(() => requestAnimationFrame(specFrame), wait);
    else requestAnimationFrame(specFrame);
    return;
  }
  Spec.drawn = t;
  if (performance.now() - Spec.last > 220) Spec.tgt.fill(0);
  let alive = false;
  for (let i = 0; i < SPEC_N; i++) {
    const g = Spec.tgt[i];
    let v = Spec.cur[i];
    v += (g - v) * (g > v ? 0.7 : 0.3);
    if (v < 0.004 && g === 0) v = 0;
    Spec.cur[i] = v;
    if (v > 0 || g > 0) alive = true;
  }
  const dpr = specSize(cv);
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  let more = alive;
  if (Spec.want) more = Spec.draw(ctx, cv.width, cv.height, Spec.cur, dpr, cv) || alive;
  else if (alive) Spec.draw(ctx, cv.width, cv.height, Spec.cur, dpr, cv);
  if (more) requestAnimationFrame(specFrame);
  else Spec.run = false;
}
TAURI.event.listen('spectrum', e => {
  if (!Spec.on) return;
  const p = e.payload;
  for (let i = 0; i < SPEC_N; i++) Spec.tgt[i] = (p[i] || 0) / 255;
  Spec.last = performance.now();
  specKick();
}).catch(() => { });
document.addEventListener('visibilitychange', specSync);
