const _collator = new Intl.Collator();
const lcCmp = (a, b) => _collator.compare(a, b);
const _sortCol = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

let _libRev = 0;
let _lx = null;
function libChanged() { _libRev++; }
function libIndex() {
  const t = S.tracks;
  if (_lx && _lx.ref === t && _lx.len === t.length && _lx.rev === _libRev) return _lx;
  const idx = new Map();
  for (let i = 0; i < t.length; i++) { const p = t[i].path; if (!idx.has(p)) idx.set(p, i); }
  _lx = { ref: t, len: t.length, rev: _libRev, idx, hay: null, albums: null, albumMap: null, libQ: null, libAll: null, libRes: null, artistQ: null, artistRes: null, artistAll: null, matchQ: null, matchRes: null, albQ: null, albRes: null, albSort: null, albSortKey: null, artSrc: null, artKey: null, artSort: null, scopeRef: null, scopeRes: null, sorts: {}, ranks: {}, songQ: null, songKey: null, songRes: null };
  return _lx;
}
function libHay(lx) {
  if (lx.hay) return lx.hay;
  const t = S.tracks, h = new Array(t.length);
  for (let i = 0; i < t.length; i++) h[i] = (t[i].title + ' ' + t[i].artist + ' ' + t[i].album).toLowerCase();
  return (lx.hay = h);
}
function filterTracks(q) {
  const lx = libIndex();
  const k = norm(q);
  if (lx.matchRes && lx.matchQ === k) return lx.matchRes;
  let res;
  if (!k) res = S.tracks.slice();
  else {
    const h = libHay(lx), t = S.tracks;
    res = [];
    for (let i = 0; i < t.length; i++) if (h[i].includes(k)) res.push(t[i]);
  }
  lx.matchQ = k; lx.matchRes = res;
  return res;
}
const LIB_SORTS = {
  songs: { by: 'songSort', dir: 'songDir', keys: ['title', 'artist', 'album', 'duration'] },
  albums: { by: 'albumSort', dir: 'albumDir', keys: ['title', 'artist', 'count'] },
  artists: { by: 'artistSort', dir: 'artistDir', keys: ['name', 'count'] },
};
function libSortKey(tab) { const c = LIB_SORTS[tab]; return S.settings[c.by] + (S.settings[c.dir] === 'desc' ? '-' : '+'); }
function songSortKey() { return libSortKey('songs'); }
function sortCmp(x, y, desc) { return x && y ? (desc ? -1 : 1) * (typeof x === 'number' ? x - y : _sortCol.compare(x, y)) : (x ? -1 : (y ? 1 : 0)); }
const SONG_SORT_BY = { title: ['title', 'artist', 'album'], artist: ['artist', 'album', 'title'], album: ['album', 'artist', 'title'], duration: ['duration_ms', 'title', 'artist'] };
function sortedIdx(lx, by, desc) {
  const key = by + (desc ? '-' : '+');
  if (lx.sorts[key]) return lx.sorts[key];
  const t = S.tracks, n = t.length;
  const [a, b, c] = SONG_SORT_BY[by];
  const A = new Array(n), B = new Array(n), C = new Array(n);
  for (let i = 0; i < n; i++) {
    A[i] = t[i][a]; B[i] = t[i][b] || ''; C[i] = t[i][c] || '';
  }
  const idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((i, j) => {
    return sortCmp(A[i], A[j], desc) || _sortCol.compare(B[i], B[j]) || _sortCol.compare(C[i], C[j]) || i - j;
  });
  return (lx.sorts[key] = idx);
}
function sortRank(lx, by, desc) {
  const key = by + (desc ? '-' : '+');
  if (lx.ranks[key]) return lx.ranks[key];
  const idx = sortedIdx(lx, by, desc), r = new Array(idx.length);
  for (let i = 0; i < idx.length; i++) r[idx[i]] = i;
  return (lx.ranks[key] = r);
}
function libSongs(q) {
  const lx = libIndex();
  const k = norm(q), key = songSortKey();
  if (lx.songRes && lx.songQ === k && lx.songKey === key) return lx.songRes;
  const order = sortedIdx(lx, S.settings.songSort, S.settings.songDir === 'desc'), t = S.tracks;
  let res;
  if (!k) { res = new Array(order.length); for (let i = 0; i < order.length; i++) res[i] = t[order[i]]; }
  else { const h = libHay(lx); res = []; for (let i = 0; i < order.length; i++) { const o = order[i]; if (h[o].includes(k)) res.push(t[o]); } }
  lx.songQ = k; lx.songKey = key; lx.songRes = res;
  return res;
}
function albums() {
  const lx = libIndex();
  if (lx.albums) return lx.albums;
  const map = new Map();
  for (const t of S.tracks) {
    const key = (t.album || '未知专辑') + ' ' + (t.artist || '');
    if (!map.has(key)) map.set(key, { key, title: t.album || '未知专辑', artist: t.artist || '未知艺术家', tracks: [], cover: t.path });
    map.get(key).tracks.push(t.path);
  }
  const arr = [...map.values()];
  const lk = new Map(arr.map(a => [a, a.title.toLowerCase()]));
  arr.sort((a, b) => lcCmp(lk.get(a), lk.get(b)));
  lx.albums = arr;
  lx.albumMap = new Map(arr.map(a => [a.key, a]));
  return arr;
}
function albumByKey(k) { albums(); return _lx.albumMap.get(k); }
function sortedAlbums() {
  const all = albums(), lx = _lx, key = libSortKey('albums');
  if (lx.albSort && lx.albSortKey === key) return lx.albSort;
  const by = S.settings.albumSort, desc = S.settings.albumDir === 'desc';
  const val = a => by === 'count' ? a.tracks.length : a[by] === '未知专辑' || a[by] === '未知艺术家' ? '' : a[by];
  lx.albSortKey = key;
  return (lx.albSort = all.slice().sort((a, b) => sortCmp(val(a), val(b), desc) || _sortCol.compare(a.title, b.title)));
}
function libAlbums() {
  const lx = libIndex();
  const q = norm(S.libQuery), all = sortedAlbums();
  if (lx.libRes && lx.libQ === q && lx.libAll === all) return lx.libRes;
  const res = q ? all.filter(a => (a.title + ' ' + a.artist).toLowerCase().includes(q)) : all;
  lx.libQ = q; lx.libAll = all; lx.libRes = res;
  return res;
}
function searchAlbums(q) {
  const lx = libIndex();
  if (lx.albRes && lx.albQ === q) return lx.albRes;
  const res = albums().filter(a => (a.title + ' ' + a.artist).toLowerCase().includes(q));
  lx.albQ = q; lx.albRes = res;
  return res;
}
function artistGroups(q) {
  const lx = libIndex();
  const k = q ? norm(q) : '';
  if (!k && lx.artistAll) return lx.artistAll;
  if (k && lx.artistRes && lx.artistQ === k) return lx.artistRes;
  const map = new Map();
  const src = k ? filterTracks(k) : S.tracks;
  for (const t of src) {
    const a = t.artist || '未知艺术家';
    if (!map.has(a)) map.set(a, []);
    map.get(a).push(t.path);
  }
  const arr = [...map.entries()].map(([name, tracks]) => ({ name, tracks }));
  const lk = new Map(arr.map(g => [g, g.name.toLowerCase()]));
  arr.sort((a, b) => lcCmp(lk.get(a), lk.get(b)));
  if (!k) lx.artistAll = arr; else { lx.artistQ = k; lx.artistRes = arr; }
  return arr;
}
function libArtists(q) {
  const src = artistGroups(q), lx = _lx, key = libSortKey('artists');
  if (lx.artSort && lx.artSrc === src && lx.artKey === key) return lx.artSort;
  const desc = S.settings.artistDir === 'desc', count = S.settings.artistSort === 'count';
  const val = g => count ? g.tracks.length : g.name === '未知艺术家' ? '' : g.name;
  lx.artSrc = src; lx.artKey = key;
  return (lx.artSort = src.slice().sort((a, b) => sortCmp(val(a), val(b), desc) || _sortCol.compare(a.name, b.name)));
}
function folderBase(p) { return (p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p; }
function underFolder(path, dir) { const a = (path || '').toLowerCase(); const b = (dir || '').toLowerCase().replace(/[\\/]+$/, ''); return a.startsWith(b + '\\') || a.startsWith(b + '/'); }
function trackOf(path) { const i = libIndex().idx.get(path); return i === undefined ? undefined : S.tracks[i]; }
function idxOf(path) { const i = libIndex().idx.get(path); return i === undefined ? -1 : i; }
function cur() { return S.tracks[S.current]; }
function isFav(p) { return S.favorites.has(p); }
function curPlaylist() { return S.playlists.find(p => p.id === S.currentPlaylist); }
function plSort(p) { return p && LIB_SORTS.songs.keys.includes(p.sort) ? p.sort : ''; }
function plPaths(p, q) {
  if (!p) return [];
  const hit = norm(q) ? new Set(filterTracks(q)) : null;
  const res = p.tracks.filter(x => { const t = trackOf(x); return t && (!hit || hit.has(t)); }), by = plSort(p);
  if (!by) return res;
  const lx = libIndex(), r = sortRank(lx, by, p.dir === 'desc');
  return res.sort((x, y) => r[lx.idx.get(x)] - r[lx.idx.get(y)]);
}
function normPath(p) { return (p || '').toLowerCase().replace(/\//g, '\\'); }
function samePath(a, b) { return normPath(a) === normPath(b); }
function libPathSet() { return libIndex().idx; }
function plCount(p, set) { const s = set || libPathSet(); let n = 0; for (const x of p.tracks) if (s.has(x)) n++; return n; }
function recentCount() { const s = libPathSet(); return S.recent.filter(p => s.has(p)).length; }
function playedCount() { return S.tracks.filter(t => S.counts[t.path]).length; }
function hiddenList() { return S.hiddenTracks.filter(t => S.files.some(f => samePath(f, t.path)) || S.folders.some(f => underFolder(t.path, f))); }
function libraryPayload(tracks) { return { folders: S.folders, files: S.files, tracks }; }

function smartPaths(name) {
  if (name === 'favorites') return S.tracks.filter(t => isFav(t.path)).map(t => t.path);
  if (name === 'recent') return S.recent.map(trackOf).filter(Boolean).map(t => t.path);
  if (name === 'mostplayed') return S.tracks.filter(t => S.counts[t.path]).sort((a, b) => (S.counts[b.path] || 0) - (S.counts[a.path] || 0)).map(t => t.path);
  return null;
}
function contextPaths(ctx) {
  if (ctx === 'lib') return libSongs(S.libQuery).map(t => t.path);
  if (ctx === 'artist') return libArtists(S.libQuery).flatMap(g => g.tracks);
  if (ctx === 'search') return filterTracks(S.searchQuery).map(t => t.path);
  if (ctx === 'fav') return smartPaths('favorites');
  if (ctx === 'playlist') return plPaths(curPlaylist(), S.plQuery);
  if (ctx === 'removed') return hiddenList().map(t => t.path);
  if (ctx === 'albums') return libAlbums().map(a => a.key);
  return [];
}

function batchActions(ctx) {
  if (ctx === 'lib' || ctx === 'search' || ctx === 'artist') return [{ label: '加入收藏', fn: 'A.selFav()' }, { label: '加入播放列表', fn: 'A.selAddToPlaylist()' }, { label: '从音乐库移除', fn: 'A.selHide()', danger: true }];
  if (ctx === 'fav') return [{ label: '加入播放列表', fn: 'A.selAddToPlaylist()' }, { label: '取消收藏', fn: 'A.selUnfav()', danger: true }];
  if (ctx === 'playlist') return [{ label: '从歌单移除', fn: 'A.selPlRemove()', danger: true }];
  if (ctx === 'removed') return [{ label: '恢复到音乐库', fn: 'A.selRestore()' }];
  if (ctx === 'albums') return [{ label: '加入最爱专辑', fn: 'A.selFavAlbum()' }, { label: '移出最爱专辑', fn: 'A.selUnfavAlbum()', danger: true }];
  return [];
}

function clearSel() { S.select = { on: false, ctx: null, ids: new Set() }; }
function applyOverrides() {
  libChanged();
  for (const t of [...S.tracks, ...S.hiddenTracks]) {
    const o = S.overrides[t.path];
    if (o) {
      if (o.title != null) t.title = o.title;
      if (o.artist != null) t.artist = o.artist;
      if (o.album != null) t.album = o.album;
    }
  }
}
function afterBatch() { clearSel(); savePersist(); render(); }
function batchHide(paths) {
  const set = new Set(paths);
  const curPath = cur() ? cur().path : null;
  const moved = S.tracks.filter(t => set.has(t.path));
  S.hiddenTracks = [...S.hiddenTracks, ...moved];
  S.tracks = S.tracks.filter(t => !set.has(t.path));
  libChanged();
  S.queue = S.queue.filter(p => !set.has(p));
  if (curPath && set.has(curPath)) { invoke('pause').catch(() => { }); S.playing = false; S.current = -1; if (S.view === 'now') S.view = homeView(); }
  else if (curPath) S.current = idxOf(curPath);
}
function batchRestore(paths) {
  const set = new Set(paths);
  const curPath = cur() ? cur().path : null;
  const moved = S.hiddenTracks.filter(t => set.has(t.path));
  S.hiddenTracks = S.hiddenTracks.filter(t => !set.has(t.path));
  S.tracks = [...S.tracks, ...moved].sort(trackSort);
  libChanged();
  if (curPath) S.current = idxOf(curPath);
}

let _libSaveTimer = null;
function scheduleLibrarySave() {
  if (_libSaveTimer) clearTimeout(_libSaveTimer);
  _libSaveTimer = setTimeout(() => {
    _libSaveTimer = null;
    invoke('save_library', { data: libraryPayload(S.tracks) }).catch(() => { });
  }, 300);
}

const trackSort = (a, b) => lcCmp((a.album || '').toLowerCase(), (b.album || '').toLowerCase()) || lcCmp((a.title || '').toLowerCase(), (b.title || '').toLowerCase());

function purgePaths(paths) {
  if (!paths || !paths.length) return;
  const set = new Set(paths);
  S.tracks = S.tracks.filter(t => !set.has(t.path));
  S.queue = S.queue.filter(p => !set.has(p));
  libChanged();
}

function flushPendingTrackOps(exceptPath) {
  if (!S._pendingTrackOps || !S._pendingTrackOps.length) return;
  const keep = [];
  for (const op of S._pendingTrackOps) {
    if (op.type === 'remove') {
      if (op.path === exceptPath) { keep.push(op); continue; }
      purgePaths([op.path]);
    } else if (op.type === 'rename') {
      if (op.from === exceptPath) { keep.push(op); continue; }
      if (op.wasHidden) {
        S.hiddenTracks = S.hiddenTracks.map(t => t.path === op.from ? op.track : t);
      } else {
        S.tracks = S.tracks.filter(t => t.path !== op.from);
        if (!S.tracks.some(t => t.path === op.to)) S.tracks.push(op.track);
      }
    }
  }
  S._pendingTrackOps = keep;
  S.tracks.sort(trackSort);
  libChanged();
}

function removalMatcher(list) {
  const exact = new Set(list);
  const dirs = new Set(list.map(r => (r || '').toLowerCase().replace(/[\\/]+$/, '')));
  return path => {
    if (exact.has(path)) return true;
    const a = (path || '').toLowerCase();
    for (let i = a.length - 1; i >= 0; i--) {
      const c = a.charCodeAt(i);
      if ((c === 92 || c === 47) && dirs.has(a.slice(0, i))) return true;
    }
    return false;
  };
}
function keptTracks(unavailable) {
  if (!unavailable.length) return [];
  const isHit = removalMatcher(unavailable);
  return S.tracks.filter(t => isHit(t.path));
}
function applyDelta(payload, opts) {
  const removedList = (payload && payload.removed) || [];
  const addedList = (payload && payload.added) || [];
  if (!removedList.length && !addedList.length) return;
  const curPath = cur() ? cur().path : null;
  const prevKnown = new Set(S.tracks.map(t => t.path));

  const hiddenPaths = removedList.length ? new Set(S.hiddenTracks.map(t => t.path)) : null;
  const exactRemoved = removedList.filter(r => idxOf(r) >= 0 || hiddenPaths.has(r));
  const trackKey = t => {
    const o = S.overrides[t.path];
    const title = (o && o._orig && o._orig.title != null) ? o._orig.title : t.title;
    const artist = (o && o._orig && o._orig.artist != null) ? o._orig.artist : t.artist;
    const album = (o && o._orig && o._orig.album != null) ? o._orig.album : t.album;
    return [(album || ''), (title || ''), (artist || ''), t.duration_ms].join('\u0001');
  };
  const usedAdded = new Set();
  const renames = [];
  for (const oldPath of exactRemoved) {
    const oldTrack = trackOf(oldPath) || S.hiddenTracks.find(t => t.path === oldPath);
    if (!oldTrack) continue;
    const key = trackKey(oldTrack);
    const m = addedList.find(a => !usedAdded.has(a.path) && a.path !== oldPath && trackKey(a) === key);
    if (m) { usedAdded.add(m.path); renames.push({ from: oldPath, to: m.path, track: m, wasHidden: S.hiddenTracks.some(t => t.path === oldPath) }); }
  }
  const renamedFrom = new Set(renames.map(r => r.from));
  const renamedTo = new Set(renames.map(r => r.to));

  for (const r of renames) {
    if (S.favorites.has(r.from)) { S.favorites.delete(r.from); S.favorites.add(r.to); }
    if (S.counts[r.from] != null) { S.counts[r.to] = (S.counts[r.to] || 0) + S.counts[r.from]; delete S.counts[r.from]; }
    if (S.overrides[r.from]) { S.overrides[r.to] = S.overrides[r.from]; delete S.overrides[r.from]; }
    invoke('rename_user_lyrics', { from: r.from, to: r.to }).catch(() => { });
    S.recent = S.recent.map(p => p === r.from ? r.to : p);
    S.queue = S.queue.map(p => p === r.from ? r.to : p);
    for (const pl of S.playlists) { pl.tracks = pl.tracks.map(p => p === r.from ? r.to : p); if (pl.removed) pl.removed = pl.removed.map(p => p === r.from ? r.to : p); }
  }

  for (const r of renames) {
    if (r.from === curPath) {
      S._pendingTrackOps = [...(S._pendingTrackOps || []), { type: 'rename', from: r.from, to: r.to, track: r.track, wasHidden: r.wasHidden }];
      continue;
    }
    if (r.wasHidden) S.hiddenTracks = S.hiddenTracks.map(t => t.path === r.from ? r.track : t);
    else { S.tracks = S.tracks.filter(t => t.path !== r.from); S.tracks.push(r.track); }
  }

  const otherRemoved = removedList.filter(r => !renamedFrom.has(r));
  if (otherRemoved.length) {
    const affected = new Set();
    const isHit = removalMatcher(otherRemoved);
    for (const t of S.tracks) if (isHit(t.path)) affected.add(t.path);
    for (const t of S.hiddenTracks) if (isHit(t.path)) affected.add(t.path);
    let toPurgeNow = [...affected];
    if (curPath && affected.has(curPath)) {
      toPurgeNow = toPurgeNow.filter(p => p !== curPath);
      S._pendingTrackOps = [...(S._pendingTrackOps || []), { type: 'remove', path: curPath }];
    }
    purgePaths(toPurgeNow);
  }

  const remainingAdded = addedList.filter(t => !renamedTo.has(t.path));
  if (remainingAdded.length) {
    const hset = new Set(S.hiddenTracks.map(t => t.path));
    const map = new Map(S.tracks.map(t => [t.path, t]));
    for (const t of remainingAdded) if (!hset.has(t.path)) map.set(t.path, t);
    S.tracks = [...map.values()];
  }
  S.tracks.sort(trackSort);
  applyOverrides();
  followFolderPlaylists(remainingAdded, prevKnown, !!(opts && opts.sync));

  if (curPath) { const ci = idxOf(curPath); if (ci >= 0) S.current = ci; }

  savePersist();
  scheduleLibrarySave();

  if (S.view === 'musiclib') patchBody('lib');
  else if (S.view === 'album') patchBody('album');
  else if (S.view === 'search' || (S.view === 'shelf' && S.searchQuery)) patchBody('search');
  else { render(); return; }
  if (!rordActive()) patchBody('chrome');
}

function plRemovedSet(pl) { return new Set((pl && pl.removed || []).map(normPath)); }
function markPlRemoved(pl, paths) {
  if (!pl || !pl.src) return;
  const s = plRemovedSet(pl);
  const r = pl.removed || (pl.removed = []);
  for (const p of paths) if (!s.has(normPath(p))) { s.add(normPath(p)); r.push(p); }
}
function unmarkPlRemoved(pl, paths) {
  if (!pl || !pl.removed || !pl.removed.length) return;
  const ks = new Set(paths.map(normPath));
  pl.removed = pl.removed.filter(p => !ks.has(normPath(p)));
  if (!pl.removed.length) delete pl.removed;
}

function followInsert(pl, add) {
  const rm = plRemovedSet(pl);
  if (rm.size) add = add.filter(t => !rm.has(normPath(t.path)));
  const out = [];
  let k = 0;
  for (const p of pl.tracks) {
    const t = trackOf(p);
    if (t) while (k < add.length && trackSort(add[k], t) < 0) out.push(add[k++].path);
    out.push(p);
  }
  while (k < add.length) out.push(add[k++].path);
  pl.tracks = out;
}

function followFolderPlaylists(added, prevKnown, sync) {
  if (!added.length) return false;
  const srcs = S.playlists.filter(p => p.src);
  if (!srcs.length) return false;
  const hset = new Set(S.hiddenTracks.map(t => t.path));
  let changed = false;
  for (const pl of srcs) {
    const have = new Set(pl.tracks);
    const rm = plRemovedSet(pl);
    const add = [];
    for (const t of added) {
      if (have.has(t.path) || hset.has(t.path) || rm.has(normPath(t.path)) || !underFolder(t.path, pl.src)) continue;
      if (!sync && prevKnown.has(t.path)) continue;
      const tt = trackOf(t.path);
      if (!tt) continue;
      have.add(t.path); add.push(tt);
    }
    if (!add.length) continue;
    add.sort(trackSort);
    followInsert(pl, add);
    changed = true;
  }
  return changed;
}

let _revoking = Promise.resolve();
function revokeFolder(path) {
  _revoking = Promise.all([_revoking, invoke('revoke_folder', { path }).catch(() => { })]);
}
async function authorizeFolder(path) {
  await _revoking;
  return invoke('authorize_folder', { path }).catch(() => false);
}

function playlistFolderLive(pl) { return !!(pl && pl.src && S.folders.some(f => samePath(f, pl.src))); }

async function refreshPlaylistFolder(id) {
  const pl = S.playlists.find(p => p.id === id);
  if (!pl || !pl.src) return;
  if (S._plRefresh) { if (S._plRefresh !== id) flashNote(tr('正在更新其他歌单', 'Another playlist is updating')); return; }
  S._plRefresh = id; render();
  const done = msg => { S._plRefresh = null; render(); if (msg) flashNote(msg); };
  const exists = await invoke('path_exists', { path: pl.src }).catch(() => false);
  if (!exists) { done(tr('找不到文件夹', 'Folder not found')); return; }
  const covered = S.folders.some(f => samePath(f, pl.src) || underFolder(pl.src, f));
  const ok = covered ? true : await authorizeFolder(pl.src);
  if (!ok) { done(tr('找不到文件夹', 'Folder not found')); return; }
  const fail = msg => { if (!covered && !playlistFolderLive(pl)) revokeFolder(pl.src); done(msg); };
  let sc = null;
  try { sc = await invoke('scan_folder', { path: pl.src, full: true }); } catch (e) { sc = null; }
  if (!Array.isArray(sc)) { fail(tr('找不到文件夹', 'Folder not found')); return; }
  const pl2 = S.playlists.find(p => p.id === id);
  if (!pl2) { fail(); return; }
  if (!sc.length && pl2.tracks.some(p => underFolder(p, pl2.src))) { fail(tr('文件夹里没有歌曲', 'No songs in folder')); return; }
  let foldersChanged = false;
  if (!S.folders.some(f => samePath(f, pl2.src) || underFolder(pl2.src, f))) { S.folders.push(pl2.src); foldersChanged = true; }
  const hset = new Set(S.hiddenTracks.map(t => normPath(t.path)));
  const known = new Map(S.tracks.map(t => [normPath(t.path), t.path]));
  const prevKnown = new Set(S.tracks.map(t => t.path));
  const have = new Set(pl2.tracks.map(normPath));
  const rmSet = plRemovedSet(pl2);
  const newTracks = [], newPaths = [];
  for (const t of sc) {
    const k = normPath(t.path);
    if (hset.has(k)) continue;
    if (!known.has(k)) { known.set(k, t.path); newTracks.push(t); }
    if (!have.has(k) && !rmSet.has(k)) { have.add(k); newPaths.push(known.get(k)); }
  }
  if (newTracks.length) {
    const curPath = cur() ? cur().path : null;
    S.tracks = [...S.tracks, ...newTracks].sort(trackSort);
    applyOverrides();
    if (curPath) { const ci = idxOf(curPath); if (ci >= 0) S.current = ci; }
    scheduleLibrarySave();
  }
  if (newPaths.length) {
    const add = newPaths.map(trackOf).filter(Boolean).sort(trackSort);
    if (add.length) followInsert(pl2, add);
    const np = new Set(newPaths);
    followFolderPlaylists(S.tracks.filter(t => np.has(t.path)), prevKnown, false);
  }
  if (foldersChanged || newTracks.length || newPaths.length) savePersist();
  libChanged();
  const rejoin = foldersChanged ? tr('，已重新加入音乐库', ', folder re-added to library') : '';
  done(newPaths.length ? tr('已添加 ' + newPaths.length + ' 首', 'Added ' + newPaths.length) + rejoin : (foldersChanged ? tr('没有新歌曲，已重新加入音乐库', 'No new songs, folder re-added to library') : tr('没有新歌曲', 'No new songs')));
}

function applyScanned(scanned, silent) {
  const hset = new Set(S.hiddenTracks.map(t => t.path));
  if (S._migrateHidden) {
    for (const t of scanned) if (S._migrateHidden.has(t.path) && !hset.has(t.path)) { S.hiddenTracks.push(t); hset.add(t.path); }
    S._migrateHidden = null; savePersist();
  }
  const curPath = cur() ? cur().path : null;
  const fresh = new Map(scanned.filter(t => hset.has(t.path)).map(t => [t.path, t]));
  S.hiddenTracks = S.hiddenTracks.map(t => fresh.get(t.path) || t);
  S.tracks = scanned.filter(t => !hset.has(t.path));
  applyOverrides();
  if (curPath) {
    const ci = idxOf(curPath);
    if (ci >= 0) S.current = ci;
    else { invoke('pause').catch(() => { }); S.playing = false; S.current = -1; if (S.view === 'now') S.view = homeView(); }
  }
  if (!silent) {
    S.libQuery = ''; S.albumQuery = '';
    S.view = S.tracks.length ? homeView() : 'empty';
    S.libTab = 'songs';
    restoreSession();
  }
}

function scanPrevView() { return S._scanPrevView || (S.tracks.length ? homeView() : 'empty'); }

async function scanFolders(silent, full) {
  if (!S.folders.length && !S.files.length) {
    S.tracks = [];
    invoke('save_library', { data: libraryPayload([]) }).catch(() => { });
    S._session = null;
    if (!silent) { S.view = 'empty'; render(); }
    return;
  }
  S._scanCancel = false;
  S._scanToken = (S._scanToken || 0) + 1;
  const token = S._scanToken;
  const filesSnap = S.files.slice();
  if (!silent) { if (S.view !== 'scanning') S._scanPrevView = S.view; S.view = 'scanning'; S.scanFile = tr('正在准备扫描…', 'Preparing to scan…'); S.scanDone = 0; S.scanTotal = S.folders.length; S.scanCount = 0; }
  const scanId = newScanId();
  if (!silent) render();
  let merged = [], unavailable = [];
  if (S.folders.length) {
    try {
      const r = await invoke('scan_folders', { paths: S.folders, scanId, full });
      merged = r && r.tracks; if (r) unavailable = r.unavailable;
    } catch (e) { merged = null; }
  }
  let fileTracks = [];
  if (merged && filesSnap.length) {
    try {
      await invoke('authorize_files', { paths: filesSnap }).catch(() => []);
      const r = await invoke('scan_files', { paths: filesSnap, cancellable: true, scanId, scanBase: merged.length, full });
      fileTracks = r && r.tracks; if (r) unavailable = unavailable.concat(r.unavailable);
    } catch (e) { fileTracks = null; }
  }
  if (token !== S._scanToken) return;
  if (!S._scanCancel && (S.files.length !== filesSnap.length || S.files.some((f, i) => f !== filesSnap[i]))) return scanFolders(silent, full);
  const cancelled = S._scanCancel || !merged || !fileTracks;
  S._scanCancel = false;
  if (cancelled) { S._session = null; if (S.view === 'scanning') S.view = scanPrevView(); render(); return false; }
  const have = new Set(merged.map(t => normPath(t.path)));
  for (const t of fileTracks) { const k = normPath(t.path); if (!have.has(k)) { have.add(k); merged.push(t); } }
  const kept = keptTracks(unavailable);
  const keptKeys = new Set(kept.map(t => normPath(t.path)));
  merged = merged.filter(t => !keptKeys.has(normPath(t.path))).concat(kept);
  merged.sort(trackSort);
  invoke('save_library', { data: libraryPayload(merged) }).catch(() => { });
  const prevKnown = silent ? new Set(S.tracks.map(t => t.path)) : null;
  applyScanned(merged, silent);
  if (prevKnown && prevKnown.size && followFolderPlaylists(S.tracks, prevKnown, false)) savePersist();
  render();
}

async function addFolderByPath(dir) {
  if (!dir) return false;
  const ok = await authorizeFolder(dir);
  if (!ok) return false;
  const isNew = !S.folders.some(f => samePath(f, dir));
  if (isNew) S.folders.push(dir);
  savePersist();
  if ((await scanFolders(false, !isNew)) === false && isNew) {
    S.folders = S.folders.filter(f => f !== dir);
    revokeFolder(dir);
    savePersist(); render();
    return false;
  }
  return true;
}

async function addFilesByPaths(paths) {
  const seen = new Set();
  const picked = [];
  for (const p of paths || []) { if (typeof p !== 'string' || !p) continue; const k = normPath(p); if (!seen.has(k)) { seen.add(k); picked.push(p); } }
  const authorized = await invoke('authorize_files', { paths: picked }).catch(() => []);
  if (!authorized.length) return { paths: [], added: 0 };
  let scanned = [];
  try { scanned = ((await invoke('scan_files', { paths: authorized })) || {}).tracks || []; } catch (e) { scanned = []; }
  const curPath = cur() ? cur().path : null;
  const ordered = [];
  let added = 0;
  const have = new Map(S.tracks.map(x => [normPath(x.path), x])), files = new Set(S.files.map(normPath));
  for (const t of scanned) {
    const k = normPath(t.path);
    let ex = have.get(k);
    if (!ex) {
      const hi = S.hiddenTracks.findIndex(x => normPath(x.path) === k);
      if (hi >= 0) S.hiddenTracks.splice(hi, 1);
      S.tracks.push(t); have.set(k, t); ex = t; added++;
    }
    if (!S.folders.some(f => underFolder(t.path, f)) && !files.has(k)) { files.add(k); S.files.push(t.path); }
    ordered.push(ex.path);
  }
  S.tracks.sort(trackSort);
  applyOverrides();
  if (curPath) { const ci = idxOf(curPath); if (ci >= 0) S.current = ci; }
  savePersist();
  invoke('save_library', { data: libraryPayload(S.tracks) }).catch(() => { });
  if (S.view === 'empty' && S.tracks.length) { S.view = homeView(); S.libTab = 'songs'; S.libQuery = ''; }
  render();
  return { paths: ordered, added };
}

async function pickMusicFolder() {
  try { return await TAURI.dialog.open({ directory: true, title: tr('选择音乐文件夹', 'Choose music folder') }); } catch (e) { console.error(e); return null; }
}
async function pickAudioFiles() {
  let r;
  try { r = await TAURI.dialog.open({ directory: false, multiple: true, title: tr('选择音乐文件', 'Choose music files'), filters: [{ name: tr('音频', 'Audio'), extensions: AUDIO_EXTS }] }); } catch (e) { return []; }
  if (!r) return [];
  return Array.isArray(r) ? r : [r];
}

async function importFolderAsPlaylist(dir) {
  if (!dir) return false;
  const had = S.folders.some(f => samePath(f, dir));
  const ok = await authorizeFolder(dir);
  if (!ok) return false;
  S.menu = { open: false, path: null }; S.np = { open: false, name: '', forPath: null };
  S._scanCancel = false;
  if (S.view !== 'scanning') S._scanPrevView = S.view;
  S.view = 'scanning'; S.scanFile = tr('正在导入…', 'Importing…'); S.scanDone = 0; S.scanTotal = 1; S.scanCount = 0;
  const scanId = newScanId();
  render();
  let sc = [];
  try { sc = (await invoke('scan_folder', { path: dir, scanId })) || []; } catch (e) { }
  if (S._scanCancel) { S._scanCancel = false; if (!had) revokeFolder(dir); return false; }
  if (!S.folders.some(f => samePath(f, dir))) S.folders.push(dir);
  const hset = new Set(S.hiddenTracks.map(t => t.path));
  const existing = new Set(S.tracks.map(t => t.path));
  const add = sc.filter(t => !hset.has(t.path) && !existing.has(t.path));
  S.tracks = [...S.tracks, ...add].sort(trackSort);
  applyOverrides();
  invoke('save_library', { data: libraryPayload(S.tracks) }).catch(() => { });
  const paths = sc.map(t => trackOf(t.path)).filter(Boolean).sort(trackSort).map(t => t.path);
  const name = folderBase(dir) || ('导入歌单 ' + S.plSeq);
  const id = 'p' + S.plSeq++;
  S.playlists.push({ id, name, tracks: paths, src: dir });
  S.currentPlaylist = id; S.view = paths.length ? 'playlist' : homeView();
  savePersist(); render();
  return true;
}

async function importFilesAsPlaylist(files) {
  const r = await addFilesByPaths(files);
  if (!r.paths.length) return false;
  S.menu = { open: false, path: null };
  S.np = { open: true, name: '', forPath: null, forPaths: r.paths };
  renderNow();
  setTimeout(() => { const i = document.getElementById('npinput'); if (i) i.focus(); }, 30);
  return true;
}

TAURI.event.listen('scan_progress', e => {
  const p = e.payload || {};
  if (S.view !== 'scanning' || p.scanId !== S._scanUi) return;
  if (typeof p.found === 'number') S.scanCount = Math.max(S.scanCount, p.found);
  if (typeof p.total === 'number') S.scanTotal = p.total;
  if (typeof p.done === 'number') S.scanDone = Math.max(S.scanDone, p.done);
  if (p.folder) S.scanFile = folderBase(p.folder);
  const set = (sel, fn) => { const el = document.querySelector(sel); if (el) fn(el); };
  set('[data-scan-count]', el => { el.textContent = scanCountText(); });
  set('[data-scan-folders]', el => { el.textContent = scanFoldersText(); });
  set('[data-scan-fill]', el => { el.style.width = scanPct() + '%'; });
  if (p.folder) set('[data-scan-file]', el => { el.textContent = S.scanFile; });
}).catch(() => { });

function newScanId() {
  S._scanSeq += 1;
  if (S.view === 'scanning') { S._scanUi = S._scanSeq; S.scanCount = 0; S.scanDone = 0; }
  return S._scanSeq;
}
function scanCountText() { return tr(`已扫描 ${S.scanCount} 首`, `Scanned: ${S.scanCount}`); }
function scanFoldersText() { return S.scanTotal > 1 ? tr('已处理文件夹', 'Folders processed') + ` ${S.scanDone}/${S.scanTotal}` : ''; }
function scanPct() { return S.scanTotal > 0 ? Math.round(S.scanDone / S.scanTotal * 100) : 0; }

TAURI.event.listen('scan_delta', e => { applyDelta(e.payload); }).catch(() => { });
