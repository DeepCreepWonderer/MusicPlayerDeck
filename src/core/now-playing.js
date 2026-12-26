const NP_MS = 380;
const NP_EASE = 'cubic-bezier(.2,.8,.2,1)';

function npReduced() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}
function npAnim(el, frames, ms) {
  if (!el || !el.animate) return null;
  const a = el.animate(frames, { duration: ms || NP_MS, easing: NP_EASE });
  a.id = 'np';
  return a;
}
