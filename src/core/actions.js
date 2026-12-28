const CoreActions = {
  albMenu(k, e) { const x = e.clientX; const y = e.clientY; S.menu = { open: false, path: null }; S.plMenu = { open: false, id: null }; S.albMenu = { open: true, key: k, x, y }; Overlay.sync(); },
  closeAlbMenu() { S.albMenu = { open: false, key: null, x: 0, y: 0 }; Overlay.sync(); },
  plMenuOpen(id, e) { const x = e.clientX; const y = e.clientY; S.menu = { open: false, path: null }; S.albMenu = { open: false, key: null, x: 0, y: 0 }; S.plMenu = { open: true, id, x, y }; Overlay.sync(); },
  closePlMenu() { S.plMenu = { open: false, id: null }; Overlay.sync(); },
  menu(path, e) { const x = e.clientX; const y = e.clientY; S.plMenu = { open: false, id: null }; S.albMenu = { open: false, key: null, x: 0, y: 0 }; S.menu = { open: true, path, x, y }; Overlay.sync(); },
  closeMenu() { S.menu = { open: false, path: null }; Overlay.sync(); },
  winMin: () => win.minimize(), winMax: () => win.toggleMaximize(), winClose: () => win.close(),
  openMini, _miniTopCheck, exitMini, openSide, exitSide, sideSet,
  sideNext(k) {
    const list = k === 'ratio' ? Object.keys(BOARD_SHARE) : ['s', 'm', 'l'];
    return sideSet(k === 'top' ? { top: !S.side.top } : { [k]: list[(list.indexOf(S.side[k]) + 1) % list.length] });
  },
  sidePickClose() { S.sidePick = null; render(); },
  go(v) { S.view = v; clearSel(); render(); },
  editInfo(path) { const t = trackOf(path); if (!t) return; S.menu = { open: false, path: null }; S.edit = { open: true, path, title: t.title || '', artist: t.artist || '', album: t.album || '' }; renderNow(); setTimeout(() => { const i = document.getElementById('editTitle'); if (i) i.focus(); }, 30); },
  editField(f, v) { S.edit[f] = v; },
  editCancel() { S.edit = { open: false, path: null, title: '', artist: '', album: '' }; render(); },
  editSave() {
    const path = S.edit.path; const t = trackOf(path); if (!t) { A.editCancel(); return; }
    if (!S.overrides[path]) S.overrides[path] = { _orig: { title: t.title, artist: t.artist, album: t.album } };
    const o = S.overrides[path];
    o.title = (S.edit.title || '').trim() || o._orig.title || '';
    o.artist = (S.edit.artist || '').trim();
    o.album = (S.edit.album || '').trim();
    t.title = o.title; t.artist = o.artist; t.album = o.album;
    libChanged();
    S.edit = { open: false, path: null, title: '', artist: '', album: '' };
    savePersist(); render();
  },
  editReset() {
    const path = S.edit.path; const o = S.overrides[path]; const t = trackOf(path);
    if (o && o._orig && t) { t.title = o._orig.title; t.artist = o._orig.artist; t.album = o._orig.album; libChanged(); }
    delete S.overrides[path];
    S.edit = { open: false, path: null, title: '', artist: '', album: '' };
    savePersist(); render();
  },
  clearHistory() { S.recent = []; S.counts = {}; savePersist(); render(); },
  askClearRemoved() { S.confirmClear = true; render(); },
  cancelClear() { S.confirmClear = false; render(); },
  clearRemoved() { const shown = new Set(hiddenList().map(t => t.path)); S.hiddenTracks = S.hiddenTracks.filter(t => !shown.has(t.path)); S.confirmClear = false; clearSel(); savePersist(); render(); },
  setLibSort(k) {
    const c = LIB_SORTS[S.libTab], st = S.settings, r = S.scopeRef || { t: 'lib', q: '' };
    if (st[c.by] === k) st[c.dir] = st[c.dir] === 'desc' ? 'asc' : 'desc';
    else { st[c.by] = k; st[c.dir] = k === 'count' ? 'desc' : 'asc'; }
    if (S.playScope && r.t === 'lib' && (r.tab || 'songs') === S.libTab) S.playScope = scopeFromRef(r) || S.playScope;
    VL.mem.lib = 0;
    for (const id in VL.inst) { const inst = VL.inst[id]; if (inst.cfg.key === 'lib') { inst.top = 0; VL.top[id] = 0; const el = document.getElementById(id); if (el) el.scrollTop = 0; } }
    savePersist(); syncNextIfChanged(); render();
  },
  setPlSort(k) {
    const p = curPlaylist(); if (!p) return;
    if (!k) { delete p.sort; delete p.dir; }
    else if (plSort(p) === k) p.dir = p.dir === 'desc' ? 'asc' : 'desc';
    else { p.sort = k; p.dir = 'asc'; }
    const r = S.scopeRef;
    if (S.playScope && r && r.t === 'pl' && r.id === p.id) { S.playScope = scopeFromRef(r); if (S.current >= 0) syncNext(); }
    savePersist(); render();
  },
  setAlbumView(v) { S.settings.albumView = ['list', 'spine'].includes(v) ? v : 'grid'; savePersist(); render(); },
  setShelfView(v) { S.settings.shelfView = v === 'crate' ? v : 'grid'; savePersist(); render(); },
  tab(t) { S.libTab = t; if (S.view !== 'musiclib') S.view = 'musiclib'; clearSel(); render(); },
  openAlbum(k) { S.albumFrom = (S.view === 'album') ? (S.albumFrom || homeView()) : S.view; S.currentAlbum = k; S.albumQuery = ''; S.view = 'album'; clearSel(); render(); },
  albumBack() { S.view = S.albumFrom || homeView(); S.albumFrom = null; clearSel(); render(); },
  toggleFavAlbum(k) { if (S.favAlbums.has(k)) S.favAlbums.delete(k); else S.favAlbums.add(k); if (S.albMenu.open) S.albMenu = { open: false, key: null, x: 0, y: 0 }; savePersist(); patchState('fav-album'); },
  playAlbum(k) { const a = albumByKey(k); if (!a) return; const paths = a.tracks.map(trackOf).filter(Boolean).map(t => t.path); if (!paths.length) return; S.playScope = paths; S.scopeRef = { t: 'album', key: k }; playIndex(idxOf(paths[0]), true); },
  navPlaylist(id) { S.currentPlaylist = id; S.view = 'playlist'; S.plQuery = ''; clearSel(); render(); },
  deletePlaylist(id) { S.playlists = S.playlists.filter(p => p.id !== id); if (S.currentPlaylist === id) S.currentPlaylist = null; savePersist(); if (!['playlists', 'board', 'shelf'].includes(S.view)) S.view = S.view === 'playlist' ? 'shelf' : homeView(); render(); },
  askDeletePlaylist(id) { S.plDelConfirm = id; render(); },
  cancelDeletePlaylist() { S.plDelConfirm = null; render(); },
  confirmDeletePlaylist() { const id = S.plDelConfirm; S.plDelConfirm = null; if (id) A.deletePlaylist(id); else render(); },
  refreshPlaylist(id) { refreshPlaylistFolder(id); },
  reorder(group, fromId, toId, after) {
    let arr, idOf;
    if (group === 'pl') { arr = S.playlists; idOf = p => p.id; }
    else { const pl = curPlaylist(); if (!pl || plSort(pl)) return; arr = pl.tracks; idOf = x => x; }
    const from = arr.findIndex(x => idOf(x) === fromId);
    if (from < 0) return;
    const [item] = arr.splice(from, 1);
    let to = arr.findIndex(x => idOf(x) === toId);
    if (to < 0) { arr.splice(from, 0, item); return; }
    arr.splice(after ? to + 1 : to, 0, item);
    savePersist(); render();
  },
  renamePlaylist(id) { const p = S.playlists.find(x => x.id === id); if (!p) return; S.plMenu = { open: false, id: null }; S.np = { open: true, name: p.name, renameId: id }; renderNow(); setTimeout(() => { const i = document.getElementById('npinput'); if (i) { i.focus(); i.select(); } }, 30); },
  setPlaylistName(id, name) { const p = S.playlists.find(x => x.id === id); if (p) { const nm = (name || '').trim(); if (nm) p.name = nm; } savePersist(); render(); },
  libSearch(v) { if ((v || '') === S.libQuery) return; S.libQuery = v || ''; patchBody('lib'); },
  albumSearch(v) { if ((v || '') === S.albumQuery) return; S.albumQuery = v || ''; patchBody('album'); },
  search(v) { if ((v || '') === S.searchQuery) return; S.searchQuery = v || ''; patchBody('search'); },
  plSearch(v) { if ((v || '') === S.plQuery || S.view !== 'playlist') return; S.plQuery = v || ''; if (S.select.on) { const vis = new Set(contextPaths('playlist')); [...S.select.ids].forEach(p => { if (!vis.has(p)) S.select.ids.delete(p); }); } patchBody('pl'); },
  plPlayAll() { const sp = scopePaths(); if (sp && sp.length) CoreActions.play(sp[0]); },
  async pick() {
    const dir = await pickMusicFolder();
    if (dir) await addFolderByPath(dir);
  },
  async pickFiles() {
    const paths = await pickAudioFiles();
    if (paths.length) await addFilesByPaths(paths);
  },
  openAddMenu(kind, e) {
    const r = e && e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : { left: 0, right: 0, bottom: 0 };
    const w = 216;
    const x = kind === 'lib' ? Math.max(8, r.right - w) : Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const y = Math.min(r.bottom + 6, window.innerHeight - 150);
    S.addMenu = { open: true, kind, x, y };
    Overlay.sync();
  },
  closeAddMenu() { S.addMenu = { open: false, kind: null, x: 0, y: 0 }; Overlay.sync(); },
  askRemoveFolder(dir) { S.folderConfirm = { dir }; render(); },
  cancelRemoveFolder() { S.folderConfirm = null; render(); },
  doRemoveFolder() {
    const dir = S.folderConfirm && S.folderConfirm.dir; S.folderConfirm = null;
    if (!dir) { render(); return; }
    const hit = p => underFolder(p, dir) && !S.files.some(f => samePath(f, p));
    const cp = cur() ? cur().path : null;
    if (cp && hit(cp)) {
      invoke('pause').catch(() => { }); S.playing = false; S.current = -1;
      if (S.view === 'now' || S.view === 'playlist') S.view = homeView();
    }
    revokeFolder(dir);
    S.folders = S.folders.filter(f => f !== dir);
    S.queue = S.queue.filter(p => !hit(p));
    savePersist(); scanFolders(false);
  },
  async importPlaylistFolder() {
    const dir = await pickMusicFolder();
    if (dir) await importFolderAsPlaylist(dir);
  },
  async importPlaylistFiles() {
    const paths = await pickAudioFiles();
    if (paths.length) await importFilesAsPlaylist(paths);
  },
  play(path) { const i = idxOf(path); if (i < 0) return; const sp = scopePaths(); if (sp) { S.playScope = sp; S.scopeRef = scopeRefForView(); } playIndex(i, true); },
  openNow() { if (S.view !== 'now') S.prev = S.view; S.view = 'now'; render(); if (cur()) loadLyrics(cur().path); },
  back() { S.view = S.prev || homeView(); render(); },
  togglePlay() {
    if (S.current < 0) { if (S.tracks.length) playIndex(0, false); return; }
    if (S.playing) { invoke('pause').catch(() => { }); spinPlaying(false); } else {
      if (S._ending && cur()) { S._restorePending = { path: cur().path, dur: S.dur, pos: S.pos < S.dur - 1000 ? S.pos : 0 }; gaplessSt.uncounted = cur().path; }
      if (startRestored()) return; invoke('resume').catch(() => { }); spinPlaying(true);
    }
    patchState('play-state');
  },
  next() { next(false); }, prev() { prev(); },
  shuffle() { S.shuffle = !S.shuffle; patchState('mode'); sessionWatch(); },
  repeat() { S.repeat = S.repeat === 'off' ? 'all' : S.repeat === 'all' ? 'one' : 'off'; savePersist(); syncNextIfChanged(); patchState('mode'); },
  toggleFav(p) { if (S.favorites.has(p)) S.favorites.delete(p); else S.favorites.add(p); if (S.menu.open) S.menu = { open: false, path: null }; savePersist(); patchState('fav'); },
  mute() { setVol(S.volume > 0 ? 0 : (S.lastVol || 70)); },
  openEq() { S.eqOpen = true; render(); }, closeEq() { S.eqOpen = false; render(); },
  openQueue() { S.queueOpen = true; render(); }, closeQueue() { S.queueOpen = false; render(); },
  preset(n) { S.eqPreset = n; S.eqBands = PRESETS[n].slice(); applyEq(); savePersist(); render(); },
  eqUse(name) { const e = S.eqSaved.find(x => x.name === name); if (!e) return; S.eqPreset = 'u:' + name; S.eqBands = e.bands.slice(); applyEq(); savePersist(); render(); },
  eqSaveAs() { S.np = { open: true, name: '', eq: true }; renderNow(); setTimeout(() => document.getElementById('npinput')?.focus(), 30); },
  eqDrop() { S.eqSaved = S.eqSaved.filter(x => 'u:' + x.name !== S.eqPreset); S.eqPreset = '自定义'; savePersist(); render(); },
  resetEq() { S.eqPreset = '平直'; S.eqBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; applyEq(); savePersist(); render(); },
  async importEq() {
    let path;
    try { path = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('导入 AutoEQ 参数文件', 'Import AutoEQ file'), filters: [{ name: 'AutoEQ', extensions: ['txt'] }] }); } catch (e) { return; }
    if (!path) return;
    let data = null;
    try { data = await invoke('parse_eq_file', { path }); } catch (e) { }
    if (!data || !data.filters || !data.filters.length) { S._eqMsg = '文件里没找到滤波器'; render(); setTimeout(() => { S._eqMsg = null; render(); }, 2600); return; }
    S._eqMsg = null; S.settings.eqProfile = data; savePersist();
    invoke('set_eq_profile', { profile: data }).catch(() => { });
    render();
  },
  clearEqProfile() { S.settings.eqProfile = null; savePersist(); invoke('set_eq_profile', { profile: null }).catch(() => { }); render(); },
  addQueue(p) { S.queue = [...S.queue, p]; render(); if (A.closeMenu) A.closeMenu(); },
  playNext(p) { S.queue = [p, ...S.queue]; S._queueVer = (S._queueVer || 0) + 1; render(); if (A.closeMenu) A.closeMenu(); },
  hideSong(path) { batchHide([path]); savePersist(); S.menu = { open: false, path: null }; render(); },
  restoreSong(path) {
    if (!S.hiddenTracks.some(x => x.path === path)) return;
    batchRestore([path]); savePersist(); render();
  },
  selStart(ctx) { S.select = { on: true, ctx, ids: new Set() }; render(); },
  selExit() { S.select = { on: false, ctx: null, ids: new Set() }; render(); },
  selToggle(p) { if (S.select.ids.has(p)) S.select.ids.delete(p); else S.select.ids.add(p); patchState('select'); },
  selAll(ctx) {
    const pool = contextPaths(ctx);
    const inPool = pool.filter(p => S.select.ids.has(p));
    if (inPool.length === pool.length) pool.forEach(p => S.select.ids.delete(p));
    else pool.forEach(p => S.select.ids.add(p));
    patchState('select');
  },
  selFav() { S.select.ids.forEach(p => S.favorites.add(p)); afterBatch(); },
  selUnfav() { S.select.ids.forEach(p => S.favorites.delete(p)); afterBatch(); },
  selFavAlbum() { S.select.ids.forEach(k => S.favAlbums.add(k)); afterBatch(); },
  selUnfavAlbum() { S.select.ids.forEach(k => S.favAlbums.delete(k)); afterBatch(); },
  selHide() { batchHide([...S.select.ids]); afterBatch(); },
  selRestore() { batchRestore([...S.select.ids]); afterBatch(); },
  selPlRemove() { const pl = curPlaylist(); if (pl) { const have = new Set(pl.tracks); markPlRemoved(pl, [...S.select.ids].filter(x => have.has(x))); } if (pl) pl.tracks = pl.tracks.filter(x => !S.select.ids.has(x)); afterBatch(); },
  selAddToPlaylist() { if (!S.select.ids.size) return; S.plPick = { open: true, ids: [...S.select.ids] }; render(); },
  plPickAdd(id) { const p = S.playlists.find(x => x.id === id); if (p) { unmarkPlRemoved(p, S.plPick.ids); for (const path of S.plPick.ids) if (!p.tracks.includes(path)) p.tracks.push(path); } S.plPick = { open: false, ids: [] }; savePersist(); afterBatch(); },
  plPickNew() { const ids = S.plPick.ids; S.plPick = { open: false, ids: [] }; clearSel(); S.np = { open: true, name: '', forPath: null, forPaths: ids }; renderNow(); setTimeout(() => { const i = document.getElementById('npinput'); if (i) i.focus(); }, 30); },
  plPickClose() { S.plPick = { open: false, ids: [] }; render(); },
  qRemove(i) { S.queue = S.queue.filter((_, j) => j !== i); render(); },
  clearQueue() { S.queue = []; render(); },
  reorderQueue(from, to, after) {
    if (from < 0 || from >= S.queue.length || to < 0 || to >= S.queue.length) return;
    const arr = S.queue.slice();
    const [item] = arr.splice(from, 1);
    let post = to > from ? to - 1 : to;
    let idx = after ? post + 1 : post;
    if (idx < 0) idx = 0; if (idx > arr.length) idx = arr.length;
    arr.splice(idx, 0, item);
    S.queue = arr; S._queueVer = (S._queueVer || 0) + 1; render();
  },
  addToPlaylist(pid, path) { const p = S.playlists.find(x => x.id === pid); if (p) unmarkPlRemoved(p, [path]); if (p && !p.tracks.includes(path)) p.tracks.push(path); savePersist(); render(); if (A.closeMenu) A.closeMenu(); },
  plRemove(path) { const p = curPlaylist(); if (p && p.tracks.includes(path)) markPlRemoved(p, [path]); if (p) p.tracks = p.tracks.filter(x => x !== path); savePersist(); render(); },
  newPlaylist(path) { S.np = { open: true, name: '', forPath: path }; S.menu = { open: false, path: null }; renderNow(); setTimeout(() => { const i = document.getElementById('npinput'); if (i) i.focus(); }, 30); },
  npInput(v) { S.np.name = v; },
  npCancel() { S.np = { open: false, name: '', forPath: null }; render(); },
  npCreate() {
    if (S.np.eq) { eqSave(S.np.name); S.np = { open: false, name: '', forPath: null }; savePersist(); render(); return; }
    if (S.np.renameId) { const { renameId, name } = S.np; S.np = { open: false, name: '', forPath: null }; A.setPlaylistName(renameId, name); return; }
    const name = (S.np.name || '').trim() || ('新建播放列表 ' + S.plSeq); const id = 'p' + S.plSeq++; const tracks = S.np.forPaths ? [...S.np.forPaths] : (S.np.forPath ? [S.np.forPath] : []); S.playlists.push({ id, name, tracks }); S.currentPlaylist = id; S.np = { open: false, name: '', forPath: null }; S.view = 'playlist'; savePersist(); render();
  },
  toggleSetting(k) { S.settings[k] = !S.settings[k]; savePersist(); render(); },
  cancelScan() { S._scanCancel = true; invoke('cancel_scan').catch(() => { }); if (S.view === 'scanning') S.view = scanPrevView(); render(); },
  setBkAccent(v) { S.settings.bkAccent = v; savePersist(); render(); if (S.settings.deskLyric) pushDeskLyric(true); },
  previewBkAccent(v) { if (themeHexOk(v)) { S.settings.bkAccentHex = v; bkSyncRootTheme(); } },
  setBkAccentHex(v) { if (!themeHexOk(v)) return; S.settings.bkAccentHex = v; A.setBkAccent('custom'); },
  toggleBkDark() { A.setBkMode(S.settings.bkDark ? 'light' : 'dark'); },
  setBkMode(v) {
    const auto = v === 'auto' || S.settings.bkMode === 'auto';
    S.settings.bkMode = v; savePersist(); bkDarkSync();
    if (auto) render(); else patchState('switch');
  },
  setBkTime(k, v) { if (!themeTimeOk(v)) return; S.settings[k] = v; savePersist(); bkDarkSync(); },
  setBkFont(v) { S.settings.bkFont = v; savePersist(); render(); if (S.settings.deskLyric) pushDeskLyric(true); },
  setBkPro(on) { S.settings.bkPro = !!on; render(); },
  askResetBkDefaults() { S._bkResetConfirm = true; render(); },
  cancelResetBkDefaults() { S._bkResetConfirm = false; render(); },
  openBkDiag() { S._bkDiagOpen = true; render(); },
  closeBkDiag() { S._bkDiagOpen = false; render(); },
  confirmResetBkDefaults() {
    S._bkResetConfirm = false;
    S.settings.exclusive = false; invoke('set_exclusive', { on: false }).catch(() => { });
    S.settings.replaygain = 0; invoke('set_replaygain', { mode: 0 }).catch(() => { });
    S.settings.crossfeed = false; invoke('set_crossfeed', { on: false }).catch(() => { });
    S.settings.crossfade = 0; invoke('set_fade', { ms: 0 }).catch(() => { });
    S.settings.output = ''; invoke('set_output', { name: null }).catch(() => { });
    A.resetEq();
    Object.assign(S.settings, themeFields({}));
    S.settings.powerSave = 'battery'; powerSync();
    savePersist(); bkDarkSync(); bkThemePush(); render();
  },
  setPowerSave(v) { S.settings.powerSave = v; powerSync(); savePersist(); render(); },
  setLang(v) { S.settings.lang = v; savePersist(); applyAppTitle(); render(); if (S.settings.deskLyric) pushDeskLyric(true); },
  setOutput(name) { S.settings.output = name; invoke('set_output', { name: name || null }).catch(() => { }); savePersist(); render(); },
  toggleExclusive() { S.settings.exclusive = !S.settings.exclusive; invoke('set_exclusive', { on: S.settings.exclusive }).catch(() => { }); savePersist(); patchState('switch'); },
  toggleCrossfeed() { S.settings.crossfeed = !S.settings.crossfeed; invoke('set_crossfeed', { on: S.settings.crossfeed }).catch(() => { }); savePersist(); patchState('switch'); },
  toggleEqBypass() { S.eqBypass = !S.eqBypass; invoke('set_eq_bypass', { on: S.eqBypass }).catch(() => { }); patchState('switch'); },
  setReplayGain(v) { S.settings.replaygain = parseInt(v) || 0; invoke('set_replaygain', { mode: S.settings.replaygain }).catch(() => { }); savePersist(); render(); },
  setSleep(v) { const m = parseInt(v) || 0; S.sleep = m > 0 ? { until: Date.now() + m * 60000, min: m } : { until: 0, min: 0 }; render(); },
  setMiniSize, miniMenuOpen, miniMenuClose, miniSearch, miniPickPlaylist, miniToast,
  toggleOnlineLyrics() {
    S.settings.onlineLyrics = !S.settings.onlineLyrics;
    invoke('set_online_lyrics', { on: S.settings.onlineLyrics }).catch(() => { });
    S.ly = { open: false };
    savePersist();
    reloadLyrics();
    patchState('switch');
  },
  setDesk(k, v) { S.settings[k] = v; savePersist(); render(); pushDeskLyric(true); },
  async toggleDeskLyric() {
    S.settings.deskLyric = !S.settings.deskLyric; savePersist(); patchState('switch');
    try {
      const w = await TAURI.window.Window.getByLabel('lyrics');
      if (!w) return;
      if (S.settings.deskLyric) { await w.show(); const c = cur(); if (c) loadLyrics(c.path); S._deskIdx = -9; pushDeskLyric(true); }
      else { await w.hide(); }
    } catch (e) { console.error(e); }
  },
};
