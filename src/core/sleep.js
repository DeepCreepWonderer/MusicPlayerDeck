let _tickAt = Date.now();
function sleepTick() {
  const now = Date.now();
  if (Math.abs(now - _tickAt) > 10000) bkDarkSync();
  _tickAt = now;
  if (!S.sleep.until) return;
  const rem = S.sleep.until - Date.now();
  const el = document.getElementById('sleep-remain');
  if (el) el.textContent = rem > 0 ? fmt(rem) : '';
  if (rem <= 0) S.sleep = { until: 0, min: 0 };
  bkBoardKeys();
  if (rem <= 0) sleepFire();
}
function sleepFire() {
  const startVol = S.volume;
  if (startVol <= 0) {
    invoke('pause').catch(() => { }); spinPlaying(false);
    render();
    return;
  }
  let v = startVol;
  const drop = Math.max(2, Math.round(startVol / 12));
  const step = () => {
    if (S.volume !== startVol) return;
    if (S.sleep.until) { invoke('set_volume', { v: startVol / 100 }).catch(() => { }); return; }
    v -= drop;
    if (v <= 0) {
      invoke('pause').catch(() => { }); spinPlaying(false);
      setTimeout(() => invoke('set_volume', { v: S.volume / 100 }).catch(() => { }), 400);
      render();
      return;
    }
    invoke('set_volume', { v: v / 100 }).catch(() => { });
    setTimeout(step, 450);
  };
  step();
}
