function spinMs() { return (S._spinBase || 0) + (S.playing ? performance.now() - (S._spinTime || performance.now()) : 0); }
function spinReset() { S._spinBase = 0; S._spinTime = performance.now(); S._spinGen = (S._spinGen || 0) + 1; }
function spinPlaying(p) {
  if (p === S.playing) return;
  if (!p) { S._spinBase = spinMs(); S.pos = livePos(); }
  S.playing = p;
  if (p) S._spinTime = performance.now();
  S._toggleAt = performance.now();
  if (p !== S._posPlaying) { S._posBase = S.pos; S._posTime = S._toggleAt; S._posPlaying = p; }
  saveSession();
}

function recordPlay(path) {
  S.recent = [path, ...S.recent.filter(p => p !== path)].slice(0, 200);
  S.counts[path] = (S.counts[path] || 0) + 1;
  savePersist();
}
const gaplessSt = { playSent: Date.now(), gseq: 0, gen: 0, pick: null, sig: '', uncounted: null };
function countPlay() {
  const p = gaplessSt.uncounted;
  if (!p) return;
  gaplessSt.uncounted = null;
  recordPlay(p);
  if (!S.mini && (S.view === 'recent' || S.view === 'mostplayed')) render();
}
function playIndex(i, goNow, viaGapless, paused) {
  if (i < 0 || i >= S.tracks.length) return;
  const targetPath = S.tracks[i].path;
  const inPlace = !!cur() && !S._pendingTrackOps?.length;
  flushPendingTrackOps(targetPath);
  const ri = idxOf(targetPath);
  if (ri < 0) return;
  i = ri;
  S.current = i; S._ending = false; S._restorePending = null; gaplessSt.gen++;
  const t = S.tracks[i];
  gaplessSt.uncounted = paused || viaGapless ? null : t.path;
  if (viaGapless && !paused) recordPlay(t.path);
  if (!viaGapless) {
    gaplessSt.playSent++; gaplessSt.gseq = 0;
    invoke('play', { path: t.path, dur: t.duration_ms, seq: gaplessSt.playSent, vol: S.volume / 100 });
  }
  if (!paused) { S.playing = true; spinReset(); }
  S.pos = 0; S.dur = t.duration_ms;
  S._posBase = 0; S._posTime = performance.now(); S._posPlaying = !paused && !!viaGapless; S._lyricActive = -1;
  syncNext();
  if (inPlace) patchState('track'); else render();
  if (S.view === 'now') renderPendingNow();
  if (S.view === 'now' || S.settings.deskLyric) loadLyrics(t.path);
}
function scopePaths() {
  if (S.view === 'playlist') return plPaths(curPlaylist(), S.plQuery);
  if (S.view === 'album') { const a = albumByKey(S.currentAlbum); return a ? a.tracks.map(trackOf).filter(Boolean).filter(t => match(t, S.albumQuery)).map(t => t.path) : []; }
  const smart = smartPaths(S.view);
  if (smart) return smart;
  if (S.view === 'search' || (S.view === 'shelf' && S.searchQuery)) return filterTracks(S.searchQuery).map(t => t.path);
  if (S.view === 'musiclib' && S.libTab === 'artists') return libArtists(S.libQuery).flatMap(g => g.tracks);
  if (S.view === 'musiclib') return libSongs(S.libQuery).map(t => t.path);
  return null;
}
function playScopeList() {
  const lx = libIndex();
  const sc = S.playScope;
  const sk = sc ? null : songSortKey();
  if (lx.scopeRes && lx.scopeRef === sc && lx.scopeSort === sk) return lx.scopeRes;
  const idx = lx.idx;
  const s = (sc || []).filter(p => idx.has(p));
  const res = s.length ? s : libSongs('').map(t => t.path);
  lx.scopeRef = sc; lx.scopeSort = sk; lx.scopeRes = res;
  return res;
}
function repeatTitle() { return S.repeat === 'one' ? '单曲循环' : S.repeat === 'all' ? '列表循环' : '循环关闭'; }
function scopePos() {
  const scope = playScopeList(), c = cur();
  return { scope, pos: c ? scope.indexOf(c.path) : -1 };
}
function queueUpNext() {
  if (S.queue.length) {
    const rows = [];
    S.queue.forEach((p, i) => { const t = trackOf(p); if (t) rows.push({ p, t, i }); });
    return { rows, seq: null };
  }
  if (S.shuffle) return { rows: null, seq: null };
  const { scope, pos } = scopePos();
  const seq = (pos >= 0 ? scope.slice(pos + 1).concat(S.repeat === 'all' ? scope.slice(0, pos) : []) : scope).slice(0, 6).map(trackOf).filter(Boolean);
  return { rows: null, seq };
}
function resolveNext(auto) {
  if (!S.tracks.length) return null;
  const c = cur();
  if (auto && S.repeat === 'one') return c ? { path: c.path } : null;
  const qi = S.queue.findIndex(p => idxOf(p) >= 0);
  if (qi >= 0) return { path: S.queue[qi], qi };
  const { scope, pos } = scopePos();
  let np;
  if (S.shuffle) np = shufflePick(scope);
  else if (pos >= 0 && pos + 1 < scope.length) np = scope[pos + 1];
  else if (pos < 0) np = scope[0];
  else if (S.repeat === 'all') np = scope[0];
  else if (auto) return { end: true };
  else np = scope[0];
  return np ? { path: np } : null;
}
function shufflePick(scope) {
  const p = gaplessSt.pick;
  if (p && p.gen === gaplessSt.gen && scope.includes(p.path)) return p.path;
  const np = scope[Math.floor(Math.random() * scope.length)];
  gaplessSt.pick = { gen: gaplessSt.gen, path: np };
  return np;
}
function peekNext() {
  if (S.current < 0) return null;
  const r = resolveNext(true);
  return r && r.path ? r.path : null;
}
function syncNext() {
  if (S._restorePending) return;
  gaplessSt.sig = nextSig();
  const p = peekNext();
  const t = p ? trackOf(p) : null;
  invoke('queue_next', { seq: gaplessSt.playSent, path: p, dur: t ? t.duration_ms : 0 }).catch(() => { });
}
function nextSig() {
  return [S.current, gaplessSt.gen, S.repeat, S.shuffle ? 1 : 0, S.queue.length, S.queue.length ? S.queue[0] : '', S.tracks.length, (S.playScope || []).length, songSortKey(), S.settings.artistSort, S.settings.artistDir].join('|');
}
function syncNextIfChanged() {
  if (S.current >= 0 && !S._restorePending && nextSig() !== gaplessSt.sig) syncNext();
}
function adoptGapless(path, playing) {
  const i = idxOf(path);
  if (i < 0) { S._ending = true; next(true); return; }
  if (S.repeat !== 'one') {
    const qi = S.queue.indexOf(path);
    if (qi >= 0 && S.queue.slice(0, qi).every(p => idxOf(p) < 0)) S.queue.splice(0, qi + 1);
  }
  playIndex(i, false, true, playing === false);
}
function next(auto) {
  if (!S.tracks.length) return;
  const r = resolveNext(auto);
  if (!r) return;
  if (r.end) { spinPlaying(false); patchState('play-state'); return; }
  if (r.qi !== undefined) S.queue.splice(0, r.qi + 1);
  const ni = idxOf(r.path); if (ni >= 0) playIndex(ni, false);
}
function prev() {
  if (!S.tracks.length) return;
  const { scope, pos } = scopePos();
  const pp = S.shuffle ? scope[Math.floor(Math.random() * scope.length)]
    : pos >= 0 ? scope[(pos - 1 + scope.length) % scope.length]
      : scope[0];
  const pi = idxOf(pp); if (pi >= 0) playIndex(pi, false);
}
