const A = Object.assign({}, CoreActions, LyricActions, BoardActions, ShareActions);
window.A = A;

window.addEventListener('keydown', e => {
  const el = e.target;
  const editable = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  if (e.ctrlKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); A.mute(); return; }
  const space = e.code === 'Space' || e.key === ' ';
  if (el && el.matches && el.matches('[role="button"]:not(button)') && (e.key === 'Enter' || (space && kbNav))) { e.preventDefault(); if (!e.repeat) el.click(); return; }
  if (space && !editable) {
    if (kbNav && el && el.matches && el.matches('button')) return;
    e.preventDefault(); A.togglePlay(); return;
  }
  if ((e.key === 'Backspace' && !editable) || ((e.altKey) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) {
    e.preventDefault();
  }
}, true);
window.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (S.mini) { A.miniMenuOpen(); return; }
  const pl = e.target.closest('[data-plctx]');
  if (pl) { A.plMenuOpen(pl.getAttribute('data-plctx'), e); return; }
  const alb = e.target.closest('[data-albctx]');
  if (alb) { A.albMenu(alb.getAttribute('data-albctx'), e); return; }
  const row = e.target.closest('[data-ctx]');
  if (row) { A.menu(row.getAttribute('data-ctx'), e); return; }
  if (e.target.closest('.bd-stage') && !e.target.closest('.bd-keys button, .bd-hit, .bd-foot button, .bd-fold, .bd-under, .bd-bar, .bd-nt, .bd-pop')) bkBoardEnter(e.target);
});
(async () => {
  await loadPersist();
  bkDarkSync();
  powerSync();
  navigator.getBattery?.().then(powerWatch).catch(() => { });
  document.addEventListener('visibilitychange', bkDarkSync);
  window.addEventListener('focus', bkDarkSync);
  applyAppTitle();
  invoke('set_volume', { v: S.volume / 100 }).catch(() => { });
  invoke('set_online_lyrics', { on: !!S.settings.onlineLyrics }).catch(() => { });
  applyEq();
  if (S.folders.length || S.files.length) S.view = homeView();
  renderNow();
  invoke('set_fade', { ms: (S.settings.crossfade || 0) * 1000 }).catch(() => { });
  if (S.settings.eqProfile) invoke('set_eq_profile', { profile: S.settings.eqProfile }).catch(() => { });
  invoke('list_outputs').then(list => { if (Array.isArray(list)) { S.outputs = list; if (S.view === 'settings') render(); } }).catch(() => { });
  if (S.settings.output) invoke('set_output', { name: S.settings.output }).catch(() => { });
  if (S.settings.exclusive) invoke('set_exclusive', { on: true }).catch(() => { });
  if (S.settings.replaygain) invoke('set_replaygain', { mode: S.settings.replaygain }).catch(() => { });
  if (S.settings.crossfeed) invoke('set_crossfeed', { on: true }).catch(() => { });
  if (S.settings.deskLyric) {
    (async () => {
      try {
        let w = null;
        for (let i = 0; i < 50 && !w; i++) {
          w = await TAURI.window.Window.getByLabel('lyrics');
          if (!w) await new Promise(r => setTimeout(r, 100));
        }
        if (w) { await w.show(); pushDeskLyric(true); }
      } catch (e) { }
    })();
  }
  let cached = null;
  try { cached = await invoke('load_library'); } catch (e) { }
  if (!S._foldersFromPersist && cached) {
    if (Array.isArray(cached.folders) && cached.folders.length) S.folders = cached.folders;
    else if (cached.folder) S.folders = [cached.folder];
    if (!S.files.length && Array.isArray(cached.files)) S.files = cached.files;
  }
  if (!S.folders.length && !S.files.length) {
    S.tracks = []; S.view = 'empty'; S._session = null;
    invoke('save_library', { data: libraryPayload([]) }).catch(() => { });
    render();
  } else if (cached && Array.isArray(cached.tracks) && cached.tracks.length) {
    applyScanned(cached.tracks, false);
    render();
    scanFolders(true);
  } else {
    S.view = 'empty';
    scanFolders(false);
  }
  openStart();
  showRecoveryNotes();
  if (S.side.on) await restoreSide();
  let moveTimer = null;
  win.onMoved(() => {
    if (!S.side.on) return;
    clearTimeout(moveTimer);
    moveTimer = setTimeout(async () => { if (!miniBusy) { await captureSidePos(); saveSession(); } }, 500);
  }).catch(e => console.error(e));
  let sizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(async () => { if (!miniBusy && await captureWinSize()) saveSession(); }, 300);
  });
  captureWinSize();
  win.onResized(winMinSync).catch(e => console.error(e));
  winMinSync();
})();
async function showRecoveryNotes() {
  let notes = [];
  try { notes = await invoke('take_recovery_notes') || []; } catch (e) { }
  if (!notes.length) return;
  const msg = notes.map(([file, kind]) => {
    const lib = file === 'library.json';
    const name = tr(lib ? '曲库文件' : '歌单和设置文件', lib ? 'Library file' : 'Playlists and settings file');
    if (kind === 'restored') return name + tr('损坏，已从备份恢复', ' was damaged and restored from backup');
    if (kind === 'unreadable') return name + tr('读取失败，本次改动不会保存', ' could not be read; changes to it will not be saved');
    return name + tr('损坏且无备份，原文件已留作 .bad', ' was damaged with no backup; original kept as .bad')
      + (lib ? tr('，请重新添加文件夹', '. Please add your folders again') : '');
  }).join(tr('；', '; '));
  flashNote(msg);
  clearTimeout(_flashT);
  _flashT = setTimeout(() => Overlay.untoast('flash'), 8000);
}
TAURI.event.listen('app-close-requested', async () => {
  try { await Promise.race([Promise.all([captureWinSize(), captureMiniPos(), captureSidePos()]).then(flushSaveNow), new Promise(r => setTimeout(r, 1000))]); } catch (e) { }
  invoke('confirm_exit').catch(() => { });
}).catch(() => { });
TAURI.event.listen('open-files', () => openSoon()).catch(() => { });
TAURI.event.listen('drop-files', e => dropOpen(e.payload || [])).catch(() => { });
TAURI.event.listen('desk-lyric-hidden', () => {
  if (!S.settings.deskLyric) return;
  S.settings.deskLyric = false; savePersist(); render();
}).catch(() => { });
TAURI.event.listen('desk-lyric-lock', e => A.setDesk('deskLock', e.payload === true)).catch(() => { });
TAURI.event.listen('media', e => {
  const a = e.payload;
  if (a === 'playpause') A.togglePlay();
  else if (a === 'next') A.next();
  else if (a === 'prev') A.prev();
  else if (a === 'stop') { invoke('pause').catch(() => { }); spinPlaying(false); patchState('play-state'); }
}).catch(() => { });

setInterval(poll, 250);
setInterval(sleepTick, 1000);
setInterval(() => { if (S.playing && !S._session) saveSession(); }, 30000);
