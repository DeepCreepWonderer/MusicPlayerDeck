function bkEmptyLibrary() {
  const chips = FORMAT_CHIPS.map(f => `<span class="fmt-chip">${f}</span>`).join('');
  return `<div class="page-head"><h2>音乐库</h2></div>
    <div class="page-scroll scroll-thin">${bkEmptyState('还没有音乐资料库')}
      <div style="display:flex;justify-content:center;gap:12px;margin-top:18px"><button type="button" class="btn btn-primary" onclick="A.pick()">添加文件夹</button><button type="button" class="btn" onclick="A.pickFiles()">添加文件</button></div>
      <div class="fmt-chip-row">${chips}</div>
    </div>`;
}
function bkScanning() {
  return `<div class="page-head"><h2>音乐库</h2></div>
    <div class="page-scroll scroll-thin"><div class="empty-state">
      <div class="title">正在扫描音乐文件夹…</div>
      ${S.scanTotal > 1 ? `<div class="scan-progress"><div class="scan-progress-fill" data-scan-fill style="width:${scanPct()}%"></div></div>` : ''}
      <div style="font-size:12px;color:var(--ink-muted)" data-scan-folders>${scanFoldersText()}</div>
      <div style="font-size:12px;color:var(--ink-muted)" data-scan-count>${scanCountText()}</div>
      <div class="mono" style="font-family:var(--font-mono);font-size:12px" data-scan-file translate="no">${esc(S.scanFile)}</div>
      <button type="button" class="btn" onclick="A.cancelScan()">取消扫描</button>
    </div></div>`;
}
function bkMainHtml() {
  if (S.view === 'playlists' || S.view === 'search') S.view = 'shelf';
  if (S.view === 'now') return bkNowPlaying();
  if (S.view === 'empty') return bkEmptyLibrary();
  if (S.view === 'scanning') return bkScanning();
  if (S.view === 'album') return bkAlbumDetail();
  if (S.view === 'favorites') return bkFavoritesView();
  if (S.view === 'recent') return bkRecentView();
  if (S.view === 'mostplayed') return bkMostPlayedView();
  if (S.view === 'playlist') return bkPlaylistView();
  if (S.view === 'shelf') return bkShelfView();
  if (S.view === 'settings') return bkSettingsView();
  if (S.view === 'removed') return bkRemovedView();
  if (S.view === 'look') return bkLookView();
  return bkMusicLibView();
}

function bkApplyRoot() {
  const root = document.documentElement, st = root.style, a = themeAccent(S.settings, coverAccent), v = a.vars || {};
  for (const [k, val] of [['--u-accent', v.accent], ['--u-soft', v.soft], ['--u-ink', v.ink], ['--u-rgb', v.rgb], ['--u-font', themeFontStack(S.settings.bkFont)]]) {
    if (val) st.setProperty(k, val); else st.removeProperty(k);
  }
  root.setAttribute('data-theme', S.settings.bkDark ? 'dark' : 'light');
  root.setAttribute('data-accent', a.attr);
}
function bkSyncRootTheme() {
  bkApplyRoot();
  const { theme, accent } = document.documentElement.dataset;
  Overlay.host.className = 'ov-host c-bk';
  Drawers.host.className = 'drw-host c-bk';
  for (const e of [Overlay.host, Drawers.host, ...app.querySelectorAll('.app-frame[data-theme], .mn-card[data-theme]')]) Object.assign(e.dataset, { theme, accent });
}
function bkThemePush() {
  bkSyncRootTheme();
  syncBootCache();
  if (S.settings.deskLyric) pushDeskLyric(true);
}
let _bkDarkT = 0;
function bkDarkSync() {
  clearTimeout(_bkDarkT);
  const s = S.settings;
  let dark = s.bkMode === 'dark';
  if (s.bkMode === 'auto') {
    const now = new Date(), ms = nextSwitchMs(now, s.bkDarkFrom, s.bkDarkTo);
    dark = isDarkAt(now, s.bkDarkFrom, s.bkDarkTo);
    if (ms) _bkDarkT = setTimeout(bkDarkSync, ms + 500);
  }
  if (dark === s.bkDark) return;
  s.bkDark = dark;
  patchState('switch');
  bkThemePush();
}
(function () {
  try {
    const st = JSON.parse(localStorage.getItem('hifi_boot') || 'null')?.settings;
    if (!st) return;
    Object.assign(S.settings, themeFields(st));
    if (S.settings.bkMode === 'auto') S.settings.bkDark = isDarkAt(new Date(), S.settings.bkDarkFrom, S.settings.bkDarkTo);
    bkApplyRoot();
  } catch (e) { }
})();
const bkStageOn = () => !S.mini;
const bkPanelOn = () => !S.mini && !S.bgAdjust && S.view !== 'board';
function bkPanelHtml() {
  return `<aside class="bd-pan${S.view === 'look' ? ' bd-lk' : ''}" id="bk-pan"><button type="button" class="icon-btn bd-x" data-fk="pan:close" onclick="${S.view === 'look' ? 'bkLookClose()' : "A.go('board')"}" aria-label="回到唱台" title="回到唱台">${BK_ICON.close}</button>${bkMainHtml()}</aside>`;
}
function bkViewHtml() {
  bkSyncRootTheme();
  bkCoverAccent();
  const adj = S.bgAdjust;
  if (adj && (S.mini || adj.view !== S.view || adj.side !== S.side.on || S.settings.deck.bg !== 'img')) S.bgAdjust = null;
  if (S.mini) return bkMiniView();
  const { theme, accent } = document.documentElement.dataset;
  if (S.view !== 'board') { if (S.boardEdit) boardSideEnd(); S.boardEdit = false; S.boardAdd = null; S.boardConfirm = null; S.boardSel = null; S.boardLayouts = false; }
  return cShell('app-frame desk c-bk c-wide c-board nobar' + (S.side.on ? ' bd-side' : ''), ` data-theme="${theme}" data-accent="${accent}"` + (S.side.on ? ` data-side="${S.side.ratio}"` : ''),
    '<div class="bd-bg" aria-hidden="true"></div>' + bkTitlebar() + bkBoardView() + (bkPanelOn() ? bkPanelHtml() : '') + (S.bgAdjust ? bkBgAdjustHtml() : '') + bkOverlaysHtml());
}

let _bkLastView = null;
let _bkPanFrom = 'board', _bkPanKey = '';
let _bkHomeKey = '';
let _bkNowPath = null;
const _bkCloseAddMenu = CoreActions.closeAddMenu;
CoreActions.closeAddMenu = () => {
  const kind = String(S.addMenu.kind);
  _bkCloseAddMenu();
  app.querySelectorAll('.bd-foot [aria-haspopup], .titlebar [aria-haspopup]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  if (kind.startsWith('bd-') && document.activeElement === document.body) app.querySelector(`[data-fk="bd:${S.side.on ? 'more' : kind.slice(3)}"]`)?.focus({ preventScroll: true });
};
function bkGraftView(html, sels, shells = []) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const map = new Map(), leaves = new Set();
  for (const sel of [...sels, ...shells]) {
    let f = tmp.querySelector(sel), l = app.querySelector(sel);
    if (!f || !l) return false;
    if (sels.includes(sel)) leaves.add(l);
    while (f !== tmp) {
      if (!l || l === app || f.tagName !== l.tagName) return false;
      const m = map.get(f);
      if (m && m !== l) return false;
      map.set(f, l);
      f = f.parentNode; l = l.parentNode;
    }
    if (l !== app) return false;
  }
  bkGraftInto(app, tmp, map, leaves);
  return true;
}
function bkGraftInto(live, fresh, map, leaves) {
  const kids = Array.from(fresh.childNodes);
  const want = kids.map(n => map.get(n) || n);
  const wantSet = new Set(want);
  for (const n of Array.from(live.childNodes)) if (!wantSet.has(n)) n.remove();
  let ref = live.firstChild;
  for (const n of want) {
    if (n === ref) ref = ref.nextSibling;
    else live.insertBefore(n, ref);
  }
  kids.forEach((f, i) => {
    const l = want[i];
    if (l === f || leaves.has(l)) return;
    bkSyncAttrs(l, f);
    bkGraftInto(l, f, map, leaves);
  });
}
function bkSyncAttrs(live, fresh) {
  for (const a of Array.from(live.attributes)) if (a.name !== 'style' && !fresh.hasAttribute(a.name)) live.removeAttribute(a.name);
  for (const a of Array.from(fresh.attributes)) if (live.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
}

function bkRenderView() {
  if (!S.mini && _bkLastView === 'board' && S.view !== 'board') _bkHomeKey = document.activeElement?.dataset?.fk || '';
  if (!S.mini && (_bkLastView === 'board' || _bkLastView === 'shelf') && !['board', 'shelf', 'playlists', 'search'].includes(S.view)) {
    _bkPanFrom = _bkLastView;
    _bkPanKey = document.activeElement?.dataset?.fk || '';
  }
  vlBeginRender();

  const nowPath = (S.view === 'now' && cur() && !S.mini) ? cur().path : null;
  const keepNow = !!(nowPath && nowPath === _bkNowPath);
  const savedLyrics = keepNow ? document.getElementById('bk-lyrics') : null;

  const html = bkViewHtml();
  const cv = S.mini ? null : app.querySelector('.bd-canvas');
  const same = !!cv && !S.boardEdit && cv._bkKey === bkCanvasKey();
  const sels = ['.bd-bg', '.bd-wax', '.bd-arm', ...(same ? ['.bd-canvas'] : [])];
  const shells = same ? [] : ['.bd-canvas'];
  const hot = !same && cv?.querySelector('.bd-item:hover')?.dataset.bd;
  const grafted = S.mini ? bkGraftView(html, ['.mn-disc']) : bkGraftView(html, sels, shells);
  if (!grafted) app.innerHTML = html;
  translateDom(app);
  const lit = hot && app.querySelector(`.bd-item[data-bd="${CSS.escape(hot)}"]`);
  if (lit) { lit.classList.add('bd-hot'); requestAnimationFrame(() => requestAnimationFrame(() => lit.classList.remove('bd-hot'))); }
  bkBgSync();
  let keptLyrics = false;
  if (savedLyrics) {
    const freshLyrics = document.getElementById('bk-lyrics');
    if (freshLyrics && freshLyrics.parentNode) { freshLyrics.parentNode.replaceChild(savedLyrics, freshLyrics); keptLyrics = true; }
  }
  _bkNowPath = nowPath;
  const viewChanged = !S.mini && _bkLastView !== null && _bkLastView !== S.view;
  const opening = _bkLastView === 'board';
  if (!S.mini && S.view === 'board' && _bkLastView !== 'board') {
    bkPeek();
    if (_bkHomeKey && document.activeElement === document.body) app.querySelector(`[data-fk="${CSS.escape(_bkHomeKey)}"]`)?.focus({ preventScroll: true });
  }
  _bkLastView = S.mini ? null : S.view;

  attachDrags();
  if (bkStageOn()) {
    const cv = app.querySelector('.bd-canvas');
    if (cv?.clientWidth && (S.side.on ? boardSideFit() : boardFixRot(boardCanvas()))) cv.querySelectorAll('.bd-item').forEach(e => { const it = boardFind(e.dataset.bd); if (it) bdStyle(e, boardSeen(it)); });
    bkBoardEditAttach(); bkCanvasMark(); bkBoardLive();
  }
  attachReorder('var(--accent)');
  Drawers.sync();
  vlMountAll();
  requestAnimationFrame(() => vlMountAll(null, true));
  loadCovers();
  bkSidePack();
  if (nowPath && !keptLyrics) loadLyrics(nowPath);
  else if (nowPath) bkUpdateLyrics(true);

  const panel = app.querySelector('.bd-pan');
  if (viewChanged) {
    _bkFade = !panel || npReduced() ? null : { el: panel, view: S.view, t: performance.now(), frames: opening ? BK_PAN_IN : BK_VIEW_FADE, ms: opening ? 280 : 140 };
    if (_bkFade) npAnim(panel, _bkFade.frames, _bkFade.ms);
  } else if (_bkFade && _bkFade.view !== S.view) {
    _bkFade = null;
  } else if (_bkFade && !S.mini && panel && panel !== _bkFade.el) {
    const dt = performance.now() - _bkFade.t;
    const a = dt < _bkFade.ms ? npAnim(panel, _bkFade.frames, _bkFade.ms) : null;
    if (a) { a.currentTime = dt; _bkFade.el = panel; } else _bkFade = null;
  }
}
const BK_PAN_IN = [{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }];
const BK_VIEW_FADE = [{ opacity: 0 }, { opacity: 1 }];
let _bkFade = null;
Bus.on('render', bkRenderView);
Bus.on('drawer', name => name === 'eq' ? bkEqDrawer() : bkQueueDrawer());
Bus.on('drawer-mounted', name => { if (name === 'queue') bkAttachQueueDnd(); });

window.addEventListener('keydown', e => {
  if (S.mini || e.key !== 'Escape' || e.isComposing || e.repeat) return;
  const el = e.target;
  const find = S.view === 'shelf' && el?.dataset?.sk === 'A.search' && !e.isComposing;
  if (el && !find && ((el.tagName === 'INPUT' && el.type !== 'range') || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  if (S.sidePick) A.sidePickClose();
  else if (S.share) bkShareClose();
  else if (S.boardConfirm) A.boardAskCancel();
  else if (S.boardLayouts) A.boardLayouts(false);
  else if (S.folderConfirm) A.cancelRemoveFolder();
  else if (S.plDelConfirm) A.cancelDeletePlaylist();
  else if (S.confirmClear) A.cancelClear();
  else if (S._bkResetConfirm) A.cancelResetBkDefaults();
  else if (S.lookImport) bkLookCancel();
  else if (S.menu.open) A.closeMenu();
  else if (S.plMenu.open) A.closePlMenu();
  else if (S.albMenu.open) A.closeAlbMenu();
  else if (S.addMenu?.open) A.closeAddMenu();
  else if (S.ly?.open || S.np.open || S.edit.open || S.plPick.open || S._bkDiagOpen) return;
  else if (S.eqOpen) A.closeEq();
  else if (S.queueOpen) A.closeQueue();
  else if (S.bgAdjust) bkBgAdjust(false);
  else if (S.boardAdd) A.boardAddMenu(null);
  else if (bkBoardDecoOpen()) bkBoardDecoToggle(S.boardSel);
  else if (S.boardSel) A.boardSelect(null);
  else if (S.boardEdit) A.boardEdit(false);
  else if (S.view === 'album') A.albumBack();
  else if (S.view === 'shelf' && S.searchQuery) {
    const i = app.querySelector('.bd-pan [data-sk="A.search"]');
    if (i) i.value = '';
    A.search('');
  }
  else if (['musiclib', 'favorites', 'recent', 'mostplayed', 'playlist', 'settings'].includes(S.view)) bkShelfBack();
  else if (S.view === 'now') A.back();
  else if (S.view === 'look') bkLookClose();
  else if (S.view !== 'board') A.go('board');
});

Bus.on('progress', () => {
  if (bkStageOn()) bkBoardPatchOut();
});
Bus.on('play-state', () => {
  if (S.mini) {
    if (!bkMiniPatchPlay()) return false;
    lySyncPlay();
    return true;
  }
  if (!bkBoardPatchPlay()) return false;
  bkCanvasMark();
  document.querySelectorAll('.bk-sheen, .bk-nowtab').forEach(e => e.classList.toggle('paused', !S.playing));
  lySyncPlay();
  return true;
});
Bus.on('track', () => {
  bkCoverAccent();
  if (S.mini) {
    if (!bkMiniPatchTrack()) return false;
    specSync(); sessionWatch();
    return true;
  }
  if (S.queueOpen || S.ly?.open || !bkBoardPatchTrack()) return false;
  bkCanvasMark();
  bkBgSync();
  if (S.view === 'now') {
    if (!bkNowPatchTrack()) return false;
    _bkNowPath = cur().path;
    specSync(); sessionWatch();
    return true;
  }
  if (['musiclib', 'shelf', 'album', 'favorites', 'recent', 'mostplayed', 'playlist', 'playlists', 'search'].includes(S.view)) {
    if (imeActive() || dragActive()) return false;
    if (S.view === 'recent' || S.view === 'mostplayed') { if (!vlPatchRegion('bk-pan', bkPanelHtml)) return false; }
    else {
      const pan = app.querySelector('.bd-pan');
      if (!pan) return false;
      vlRefresh(pan);
      bkShelfPatchOn();
    }
    loadCovers();
  }
  specSync(); sessionWatch();
  return true;
});
Bus.on('fav', () => {
  const favPage = S.view === 'favorites' && !S.mini;
  if (favPage && (S.queueOpen || S.eqOpen)) return false;
  app.querySelectorAll('[data-fav]').forEach(e => {
    const fav = isFav(e.dataset.fav);
    e.innerHTML = fav ? BK_ICON.heartFill : BK_ICON.heart;
    if (e.hasAttribute('aria-pressed')) e.setAttribute('aria-pressed', fav);
  });
  const n = app.querySelector('[data-favcount]');
  if (n) { n.textContent = S.tracks.filter(t => isFav(t.path)).length + ' 首'; translateDom(n); }
  if (!S.mini) bkCanvasMark();
  if (favPage) {
    if (!vlPatchRegion('bk-pan', bkPanelHtml)) return false;
    loadCovers();
  }
  return true;
});
Bus.on('mode', () => {
  if (S.mini) { bkMiniPatchMode(); return true; }
  if (S.queueOpen) return false;
  const set = (e, on) => {
    e.classList.toggle('active', on);
    if (e.hasAttribute('aria-pressed')) e.setAttribute('aria-pressed', !!on);
  };
  app.querySelectorAll('[onclick="A.shuffle()"]').forEach(e => set(e, S.shuffle));
  app.querySelectorAll('[onclick="A.repeat()"]').forEach(e => {
    set(e, S.repeat !== 'off');
    e.title = repeatTitle();
    if (e.hasAttribute('aria-label')) e.setAttribute('aria-label', repeatTitle());
    e.innerHTML = BK_ICON.repeat + (S.repeat === 'one' ? '<span class="rep-badge">1</span>' : '');
    translateDom(e.parentElement);
  });
  return true;
});
Bus.on('select', () => {
  const bar = app.querySelector('[data-batchbar]');
  if (!bar) return false;
  bar.outerHTML = bkBatchBar(S.select.ctx);
  translateDom(app.querySelector('[data-batchbar]'));
  vlRefresh(app.querySelector('.bd-pan'));
  return true;
});
Bus.on('fav-album', () => {
  if (S.view !== 'favorites' || S.mini) return true;
  if (S.queueOpen || S.eqOpen || !vlPatchRegion('bk-pan', bkPanelHtml)) return false;
  loadCovers();
  return true;
});
Bus.on('switch', () => {
  const s = S.settings;
  const each = (fn, f) => document.querySelectorAll(`[onclick="A.${fn}()"]`).forEach(f);
  const sw = (e, on) => { e.classList.toggle('on', !!on); if (e.hasAttribute('aria-checked')) e.setAttribute('aria-checked', !!on); };
  each('toggleBkDark', e => sw(e, s.bkDark));
  app.querySelectorAll('[data-bkmode]').forEach(e => { const on = e.dataset.bkmode === s.bkMode; e.classList.toggle('on', on); e.setAttribute('aria-pressed', on); });
  each('toggleExclusive', e => sw(e, s.exclusive));
  each('toggleCrossfeed', e => sw(e, s.crossfeed));
  bkBoardPatchOut(); bkBoardKeys();
  each('toggleOnlineLyrics', e => sw(e, s.onlineLyrics));
  each('toggleDeskLyric', e => {
    if (e.classList.contains('bk-toggle')) return sw(e, s.deskLyric);
    e.classList.toggle(e.classList.contains('ctl-sm') ? 'active' : 'on', s.deskLyric);
    if (e.hasAttribute('aria-pressed')) e.setAttribute('aria-pressed', !!s.deskLyric);
  });
  each('toggleEqBypass', e => {
    e.classList.toggle('on', S.eqBypass);
    e.setAttribute('aria-pressed', !!S.eqBypass);
    e.textContent = S.eqBypass ? '已旁路' : tr('旁路对比', 'Bypass A/B');
    translateDom(e);
  });
  document.querySelectorAll('.eq-bands').forEach(e => e.classList.toggle('bypassed', S.eqBypass));
  app.querySelectorAll('[data-excl-desc]').forEach(e => { e.innerHTML = bkExclDesc(); translateDom(e); });
  bkSyncRootTheme();
  return true;
});
function bkUpdateVolume() {
  const z = S.volume === 0, v = S.volume + '%';
  document.querySelectorAll('[data-vfill]').forEach(e => { e.style.width = v; });
  document.querySelectorAll('[data-vtxt]').forEach(e => { e.textContent = v; });
  document.querySelectorAll('.bk-vol').forEach(e => e.setAttribute('aria-valuenow', S.volume));
  document.querySelectorAll('[data-vbtn]').forEach(e => { e.classList.toggle('active', z && e.hasAttribute('data-vact')); if (e.hasAttribute('aria-pressed')) e.setAttribute('aria-pressed', z); e.innerHTML = z ? BK_ICON.volumeMute : BK_ICON.volume; });
}
Bus.on('volume', bkUpdateVolume);
let _wheelAcc = 0;
function bkWheelVol(e) {
  const pop = e.target.closest('.ov-layer')?.querySelector('.bk-volpop');
  if (e.ctrlKey || S.boardEdit || !(pop || e.target.closest('.bd-stage, .mn-card')) || e.target.closest('.mn-menu')) return;
  _wheelAcc += e.wheelDeltaY;
  const n = Math.trunc(_wheelAcc / 24);
  if (!n) return;
  _wheelAcc -= n * 24;
  setVol(S.volume + n, true);
  if (pop) return;
  const msg = tr('音量 ', 'Volume ') + S.volume + '%';
  if (S.mini) A.miniToast(msg); else flashNote(msg);
}
window.addEventListener('wheel', bkWheelVol, { passive: true });
function bkPatchBodyView(html) {
  const b = document.getElementById('bk-view-body');
  if (!b) { render(); return; }
  b.innerHTML = html;
  translateDom(b);
  vlMountAll(b);
  requestAnimationFrame(() => vlMountAll(b, true));
  loadCovers();
}
Bus.on('patch:lib', () => bkPatchBodyView(vlPatchHtml(bkLibBodyHtml)));
Bus.on('patch:album', () => bkPatchBodyView(vlPatchHtml(bkAlbumBodyHtml)));
Bus.on('patch:search', () => bkPatchBodyView(vlPatchHtml(bkShelfBody)));
Bus.on('patch:pl', () => bkPatchBodyView(vlPatchHtml(bkPlBodyHtml)));
Bus.on('patch:chrome', () => {
  const e = document.getElementById('bk-lib-sub');
  if (e) { e.textContent = bkLibSubText(); translateDom(e); }
});
