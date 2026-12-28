const SESSION_VIEWS = ['musiclib', 'album', 'favorites', 'recent', 'mostplayed', 'playlist', 'playlists', 'settings', 'removed', 'board', 'shelf'];
const SESSION_TABS = ['songs', 'albums', 'artists'];

function posNow() {
  if (!S._posPlaying || S._posTime == null) return S.pos;
  const p = S._posBase + Math.max(0, performance.now() - S._posTime);
  return S.dur > 0 ? Math.min(S.dur, p) : p;
}
function livePos() { return S.playing ? posNow() : S.pos; }

function scopeRefForView() {
  if (S.view === 'playlist') return S.currentPlaylist ? (S.plQuery ? { t: 'pl', id: S.currentPlaylist, q: S.plQuery } : { t: 'pl', id: S.currentPlaylist }) : null;
  if (S.view === 'album') return S.currentAlbum ? { t: 'album', key: S.currentAlbum } : null;
  if (S.view === 'favorites' || S.view === 'recent' || S.view === 'mostplayed') return { t: S.view };
  if (S.view === 'search' || (S.view === 'shelf' && S.searchQuery)) return S.searchQuery ? { t: 'search', q: S.searchQuery } : null;
  if (S.view === 'musiclib') return S.libTab === 'artists' ? { t: 'lib', tab: 'artists', q: S.libQuery } : (S.libQuery ? { t: 'lib', q: S.libQuery } : null);
  return null;
}
function scopeFromRef(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.t === 'pl') { const p = S.playlists.find(x => x.id === r.id); return p ? plPaths(p, typeof r.q === 'string' ? r.q : '') : null; }
  if (r.t === 'album') { const a = albumByKey(r.key); return a ? a.tracks.slice() : null; }
  const smart = smartPaths(r.t);
  if (smart) return smart;
  if (r.t === 'search') return typeof r.q === 'string' ? filterTracks(r.q).map(t => t.path) : null;
  if (r.t === 'lib') return r.tab === 'artists' ? libArtists(typeof r.q === 'string' ? r.q : '').flatMap(g => g.tracks) : (typeof r.q === 'string' ? libSongs(r.q).map(t => t.path) : null);
  return null;
}

async function captureWinSize() {
  if (S.mini || S.side.on) return false;
  try {
    if (await win.isMaximized() || await win.isMinimized() || await win.isFullscreen()) return false;
    const sz = await win.innerSize(), sf = await win.scaleFactor();
    const w = Math.round(sz.width / sf), h = Math.round(sz.height / sf);
    if (S.mini || S.side.on || w < MIN_WIN_W || h < MIN_WIN_H) return false;
    S._normSize = { w, h };
    return true;
  } catch (e) { return false; }
}

function sessionSnapshot() {
  if (S._session) return { ...S._session, ...(S._normSize && { win: S._normSize }), ...(S._miniPos && { mini: S._miniPos }), side: S.side };
  const c = cur();
  const inVs = v => v === 'now' || SESSION_VIEWS.includes(v);
  return {
    v: 1,
    view: inVs(S.view) ? S.view : homeView(),
    prev: SESSION_VIEWS.includes(S.prev) ? S.prev : homeView(),
    libTab: S.libTab, pl: S.currentPlaylist || null, album: S.currentAlbum || null, albumFrom: S.albumFrom || null,
    path: c ? c.path : null, pos: c ? Math.max(0, Math.round(livePos())) : 0,
    scope: S.scopeRef || null, shuffle: !!S.shuffle, queue: S.queue.slice(0, 500),
    win: S._normSize, mini: S._miniPos, side: S.side,
  };
}

let _sessSig = null;
function sessionWatch() {
  if (S._session) return;
  const sig = [S.view, S.prev, S.libTab, S.currentPlaylist, S.currentAlbum, S.shuffle ? 1 : 0, S.queue.length, S.queue.length ? S.queue[0] : '', S._queueVer || 0, S.current].join('|');
  if (sig === _sessSig) return;
  const first = _sessSig === null;
  _sessSig = sig;
  if (!first) saveSession();
}

function restoreSession() {
  const ss = S._session; S._session = null;
  if (!ss || typeof ss !== 'object' || !S.tracks.length) return;
  S.shuffle = !!ss.shuffle;
  S.queue = Array.isArray(ss.queue) ? ss.queue.filter(p => typeof p === 'string' && idxOf(p) >= 0) : [];
  const sc = scopeFromRef(ss.scope);
  if (sc) { S.playScope = sc; S.scopeRef = ss.scope; } else { S.playScope = null; S.scopeRef = null; }
  if (SESSION_TABS.includes(ss.libTab)) S.libTab = ss.libTab;
  if (ss.pl && S.playlists.some(p => p.id === ss.pl)) S.currentPlaylist = ss.pl;
  if (ss.album && albumByKey(ss.album)) { S.currentAlbum = ss.album; S.albumFrom = SESSION_VIEWS.includes(ss.albumFrom) ? ss.albumFrom : null; }
  const viewOk = v => SESSION_VIEWS.includes(v) && !(v === 'playlist' && !curPlaylist()) && !(v === 'album' && !(S.currentAlbum && albumByKey(S.currentAlbum)));
  const ti = (typeof ss.path === 'string' && ss.path) ? idxOf(ss.path) : -1;
  const prev = viewOk(ss.prev) ? ss.prev : homeView();
  let view = ss.view;
  if (view === 'now') { if (ti < 0) view = prev; }
  else if (!viewOk(view)) view = homeView();
  S.prev = prev; S.view = view;
  if (ti >= 0) restoreTrack(ti, Number(ss.pos) || 0);
}

async function restoreTrack(i, posMs) {
  const t = S.tracks[i]; if (!t) return;
  const dur = t.duration_ms || 0;
  if (dur > 0 && posMs >= dur - 1500) posMs = 0;
  const gen = ++gaplessSt.gen;
  S.current = i; S._ending = false; S.playing = false; spinReset();
  S._restorePending = { path: t.path, dur, pos: posMs };
  S.pos = posMs; S.dur = dur; S._posBase = posMs; S._posTime = performance.now(); S._posPlaying = false; S._lyricActive = -1;
  render();
  let st = null;
  try { st = await invoke('status'); } catch (e) { st = null; }
  if (gaplessSt.gen !== gen || S.current < 0 || !S.tracks[S.current] || S.tracks[S.current].path !== t.path) return;
  if (st && st.path && samePath(st.path, t.path)) {
    gaplessSt.playSent = st.play_seq; gaplessSt.gseq = st.gapless_seq;
    S.pos = st.pos_ms; if (st.dur_ms > 0) S.dur = st.dur_ms;
    S._posBase = st.pos_ms; S._posTime = performance.now(); S._posPlaying = st.playing;
    S.playing = !!st.playing; S._spinTime = performance.now();
    S._restorePending = null;
    syncNext();
  }
  renderNow();
  if (S.view === 'now' || S.settings.deskLyric) loadLyrics(t.path);
}

function startRestored() {
  const rp = S._restorePending;
  if (!rp) return false;
  S._restorePending = null;
  const t = cur();
  if (!t || t.path !== rp.path) {
    const i = idxOf(rp.path);
    if (i >= 0) playIndex(i, true);
    return true;
  }
  gaplessSt.gen++; gaplessSt.playSent++; gaplessSt.gseq = 0; S._ending = false;
  invoke('play', { path: t.path, dur: rp.dur, seq: gaplessSt.playSent, vol: S.volume / 100, start: Math.round(rp.pos) });
  spinPlaying(true);
  S.pos = rp.pos; S._posBase = rp.pos; S._posTime = performance.now(); S._posPlaying = false;
  syncNext();
  patchState('play-state');
  return true;
}
