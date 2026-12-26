const coverCache = {};
const COVER_BUDGET = 48 * 1048576;
const _coverLru = new Map();
const _coverWait = new Map();
const _coverQ = [];
let _coverChars = 0, _coverBusy = 0;
const COVER_TRIES = 3, COVER_COOLDOWN = 10000;
const _coverFail = new Map();
const _coverShown = new Set();
function coverFail(p) { const f = _coverFail.get(p); _coverFail.set(p, { n: f ? f.n + 1 : 1, t: Date.now() }); }
function coverFade(el) {
  if (!el || !el.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}
function coverTouch(p) { const n = _coverLru.get(p); if (n !== undefined) { _coverLru.delete(p); _coverLru.set(p, n); } }
function coverStore(p, d) {
  _coverLru.set(p, d.length); _coverChars += d.length;
  const keep = cur() ? cur().path : null;
  for (const [k, n] of _coverLru) {
    if (_coverChars <= COVER_BUDGET) break;
    if (k === p || k === keep) continue;
    _coverLru.delete(k); delete coverCache[k]; _coverChars -= n;
  }
}
function coverPump() {
  while (_coverBusy < 3 && _coverQ.length) {
    const p = _coverQ.pop();
    const ws = _coverWait.get(p);
    let alive = false;
    if (ws) for (const el of ws) if (el.isConnected) { alive = true; break; }
    if (!alive) { _coverWait.delete(p); delete coverCache[p]; continue; }
    _coverBusy++;
    invoke('get_cover', { path: p }).then(d => {
      coverCache[p] = d || null;
      const w = _coverWait.get(p); _coverWait.delete(p);
      if (!d) { coverFail(p); return; }
      _coverFail.delete(p);
      coverStore(p, d);
      const first = !_coverShown.has(p);
      if (w) for (const el of w) if (el.isConnected) {
        coverPaint(el, d);
        _coverShown.add(p);
        if (first && el.tagName === 'IMG') coverFade(el);
      }
    }).catch(() => { _coverWait.delete(p); coverFail(p); }).finally(() => { _coverBusy--; coverPump(); });
  }
}
function applyCover(el, p) {
  const c = coverCache[p];
  if (c) { coverTouch(p); _coverShown.add(p); coverPaint(el, c); return; }
  const w = _coverWait.get(p);
  if (w) { w.add(el); return; }
  const f = _coverFail.get(p);
  if (f && (f.n >= COVER_TRIES || Date.now() - f.t < COVER_COOLDOWN)) return;
  coverCache[p] = null;
  _coverWait.set(p, new Set([el]));
  _coverQ.push(p);
  coverPump();
}
let _coverObs = null;
function loadCovers() {
  if (_coverObs) _coverObs.disconnect();
  _coverObs = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target;
      _coverObs.unobserve(el);
      const p = el.getAttribute('data-cover');
      if (p) applyCover(el, p);
    }
  }, { rootMargin: '300px' });
  [app, Drawers.host].forEach(r => r.querySelectorAll('[data-cover]').forEach(el => _coverObs.observe(el)));
}
