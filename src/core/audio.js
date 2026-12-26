function setVol(v, live) { S.volume = Math.max(0, Math.min(100, v)); if (S.volume > 0) S.lastVol = S.volume; invoke('set_volume', { v: S.volume / 100 }).catch(() => { }); savePersist(); if (live) Bus.emit('volume'); else render(); }
function applyEq() { invoke('set_eq', { gains: S.eqBands.map(Number) }).catch(() => { }); invoke('set_balance', { b: S.balance }).catch(() => { }); }
function eqBandGeom(v) {
  const topPct = (12 - v) / 24 * 100;
  return v >= 0 ? { topPct, fillTop: topPct, fillH: 50 - topPct } : { topPct, fillTop: 50, fillH: topPct - 50 };
}
function balanceLabel() {
  const d = S.balance - 50;
  return Math.abs(d) < 2 ? '居中' : (d < 0 ? tr('左 ', 'L ') + Math.round(-d * 2) : tr('右 ', 'R ') + Math.round(d * 2));
}
function crossfadeLabel() { return S.settings.crossfade === 0 ? '关闭' : S.settings.crossfade + ' 秒'; }
function eqCompSub(prof) { return S._eqMsg ? S._eqMsg : (prof ? `${prof.name ? `<span translate="no">${esc(prof.name)}</span>` : '<span>补偿曲线</span>'} · ${prof.filters.length} 段` : '导入 AutoEQ 参数文件'); }
function seekTo(ms) {
  if (!S.playing && S.dur > 1500) ms = Math.min(ms, S.dur - 1500);
  ms = Math.max(0, Math.round(ms));
  S.pos = ms; S._posBase = S.pos; S._posTime = S._seekAt = performance.now();
  if (S._restorePending) S._restorePending.pos = ms;
  else invoke('seek', { ms: S.pos });
  saveSession();
  updateProgress();
  if (S.view === 'now') Bus.emit('lyrics-force');
}
function setBalance(v) { S.balance = v; applyEq(); Bus.emit('balance'); }
function setCrossfade(sec) { S.settings.crossfade = sec; invoke('set_fade', { ms: sec * 1000 }).catch(() => { }); Bus.emit('crossfade'); }
function setEqBand(i, v) { S.eqBands = S.eqBands.slice(); S.eqBands[i] = v; S.eqPreset = '自定义'; applyEq(); Bus.emit('eq', i); }
function parseEqSaved(d) {
  const seen = new Set();
  return (Array.isArray(d) ? d : []).filter(e => e && typeof e.name === 'string' && e.name.trim() && !seen.has(e.name) && seen.add(e.name)
    && Array.isArray(e.bands) && e.bands.length === FREQS.length && e.bands.every(Number.isFinite))
    .map(e => ({ name: e.name, bands: e.bands.map(v => Math.max(-12, Math.min(12, v))) }));
}
function eqSave(name) {
  name = (name || '').trim();
  for (let n = 1; !name; n++) { const t = tr('我的曲线 ', 'My curve ') + n; if (!S.eqSaved.some(e => e.name === t)) name = t; }
  const e = { name, bands: S.eqBands.slice() }, i = S.eqSaved.findIndex(x => x.name === name);
  if (i < 0) S.eqSaved.push(e); else S.eqSaved[i] = e;
  S.eqPreset = 'u:' + name;
}
