function bkFavAlbums(favs) {
  return `<div style="flex:none;padding:0 var(--bd-pad,44px) 14px">
    <div style="margin-bottom:10px;font-size:11px;letter-spacing:1px;color:var(--ink-muted)">${tr('最爱专辑', 'Favorite albums')}</div>
    <div class="scroll-thin" onwheel="if(event.deltaY){this.scrollLeft+=event.deltaY;event.preventDefault()}" style="display:flex;gap:16px;overflow-x:auto;padding-bottom:6px">${favs.map(a => `<div style="flex:none;width:112px">${bkAlbumCard(a)}</div>`).join('')}</div>
  </div>`;
}
function bkFavoritesView() {
  const rows = S.tracks.filter(t => isFav(t.path));
  const sel = S.select.on && S.select.ctx === 'fav';
  const favs = albums().filter(a => S.favAlbums.has(a.key));
  const sub = rows.length ? rows.length + ' 首收藏曲目' : favs.length ? tr(favs.length + ' 张最爱专辑', 'Favorite albums: ' + favs.length) : '还没有收藏';
  const header = `<div class="page-head">${bkBackBtn()}<div><h2>收藏</h2><div class="page-sub">${sub}</div></div>${rows.length && !sel ? bkSelBtn('fav') : ''}</div>`;
  const strip = favs.length && !sel ? bkFavAlbums(favs) : '';
  if (!rows.length) return header + strip + `<div class="page-scroll scroll-thin">${bkEmptyState('还没有收藏曲目 —— 点心形 ♥ 添加喜欢的音乐')}</div>`;
  return header + strip + bkTrackTable(rows, { vkey: 'favorites', selCtx: 'fav' });
}
function bkRecentView() {
  const rows = S.recent.map(trackOf).filter(Boolean);
  const header = `<div class="page-head">${bkBackBtn()}<div><h2>最近播放</h2><div class="page-sub">${rows.length ? rows.length + ' 首' : '还没有播放记录'}</div></div></div>`;
  return header + bkTrackTable(rows, { vkey: 'recent', empty: '还没有播放记录' });
}
function bkMostPlayedView() {
  const rows = S.tracks.filter(t => S.counts[t.path]).sort((a, b) => (S.counts[b.path] || 0) - (S.counts[a.path] || 0));
  const header = `<div class="page-head">${bkBackBtn()}<div><h2>最常播放</h2><div class="page-sub">${rows.length ? rows.length + ' 首' : '还没有播放统计'}</div></div></div>`;
  return header + bkTrackTable(rows, { vkey: 'mostplayed', empty: '还没有播放统计' });
}
function bkRemovedView() {
  const rows = hiddenList();
  const sel = S.select.on && S.select.ctx === 'removed';
  const header = `<div class="page-head" style="justify-content:space-between;align-items:flex-end">
    <div style="display:flex;align-items:center;gap:14px;min-width:0">
      <button type="button" class="icon-btn" style="width:34px;height:34px;border:1px solid var(--paper-border-strong)" onclick="A.go('settings')" title="返回">${BK_ICON.back}</button>
      <div><h2>已移除</h2><div class="page-sub">${rows.length} 首不在音乐库显示</div></div>
    </div>
    <div style="display:flex;gap:10px">${rows.length && !sel ? bkSelBtn('removed') : ''}${rows.length && !sel ? `<button type="button" class="btn" style="color:var(--danger);border-color:var(--danger)" onclick="A.askClearRemoved()">清空</button>` : ''}</div>
  </div>`;
  if (!rows.length) return header + `<div class="page-scroll scroll-thin">${bkEmptyState('没有已移除的歌曲')}</div>`;
  const batchBar = sel ? bkBatchBar('removed') : '';
  const rowHtml = t => {
    const on = sel && S.select.ids.has(t.path);
    const click = sel ? ` onclick="A.selToggle('${pj(t.path)}')"` : '';
    return `<div class="song-row${on ? ' sel' : ''}" style="display:flex;align-items:center;gap:12px;height:${BK_ROW_H}px;padding:0 12px;box-sizing:border-box;cursor:${sel ? 'pointer' : 'default'}"${click}>
    ${sel ? bkCheckCell(t.path) : bkCover(t.path, 40)}
    <div class="title-text" style="flex:1;min-width:0"><span class="t" translate="no">${esc(t.title)}</span><span class="a"><span translate="no">${esc(t.artist)}</span>${t.album ? ' · <span translate="no">' + esc(t.album) + '</span>' : ''}</span></div>
    ${sel ? '' : `<button type="button" class="btn" onclick="A.restoreSong('${pj(t.path)}')">恢复</button>`}
  </div>`;
  };
  return header + batchBar + vlHtml({ id: 'bk-removed-list', key: bkListKey('bk-removed-list', 'removed'),count: rows.length, h: BK_ROW_H, item: i => rowHtml(rows[i]), attrs: 'class="page-scroll scroll-thin" style="position:relative"', after: bkAfter });
}

let _bkRenamingId = null;
function bkStartRename(id) {
  _bkRenamingId = id; renderNow();
  setTimeout(() => { const i = document.getElementById('bk-pl-rename'); if (i) { i.focus(); i.select(); } }, 30);
}
function bkCommitRename(id, val) { if (_bkRenamingId !== id) return; _bkRenamingId = null; A.setPlaylistName(id, val); }
function bkCancelRename() { _bkRenamingId = null; render(); }
function bkAskDeletePlaylist(id) { A.askDeletePlaylist(id); }

function bkPlaylistTitle(pl) {
  if (_bkRenamingId === pl.id) {
    return `<input id="bk-pl-rename" class="pl-rename-input" value="${esc(pl.name)}"
      onkeydown="if(event.key==='Enter'&&!event.isComposing)bkCommitRename('${pl.id}',this.value);if(event.key==='Escape')bkCancelRename()"
      onblur="bkCommitRename('${pl.id}',this.value)"/>`;
  }
  return `<h2 class="pl-title-edit" onclick="bkStartRename('${pl.id}')" title="点击改名"><span translate="no">${esc(pl.name)}</span></h2>`;
}
function bkPlRefreshBtn(pl) {
  const busy = S._plRefresh === pl.id;
  return `<button type="button" class="btn"${busy ? ' disabled style="opacity:.6;cursor:default"' : ` onclick="A.refreshPlaylist('${pl.id}')"`}>${BK_ICON.refresh}<span>${busy ? '刷新中' : '刷新'}</span></button>`;
}
function bkPlaylistView() {
  const pl = curPlaylist();
  const rows = (pl ? pl.tracks : []).map(trackOf).filter(Boolean);
  const sel = S.select.on && S.select.ctx === 'playlist';
  const header = `<div class="page-head" style="justify-content:space-between;align-items:flex-end">${bkBackBtn()}
    <div style="min-width:0">${pl ? bkPlaylistTitle(pl) : '<h2></h2>'}<div class="page-sub">${rows.length} 首曲目</div></div>
    <div class="page-ctl">
      ${rows.length ? bkSearchField(S.plQuery, 'A.plSearch', '搜索曲目…') : ''}
      ${rows.length ? bkSortField(bkPlSort(pl)) : ''}
      ${playlistFolderLive(pl) ? bkPlRefreshBtn(pl) : ''}
      ${rows.length && !sel ? bkSelBtn('playlist') : ''}
      ${pl ? `<button type="button" class="icon-btn" style="width:34px;height:34px;border:1px solid var(--paper-border-strong);color:var(--danger)" onclick="bkAskDeletePlaylist('${pl.id}')" title="删除播放列表">${BK_ICON.trash}</button>` : ''}
      ${rows.length ? `<button type="button" class="btn btn-primary" onclick="A.plPlayAll()">${BK_ICON.play} 播放全部</button>` : ''}
    </div>
  </div>`;
  if (!rows.length) return header + `<div class="page-scroll scroll-thin">${bkEmptyState('此播放列表还没有歌曲 —— 从音乐库播放任意曲目后加入播放列表')}</div>`;
  return header + `<div id="bk-view-body">${bkPlBodyHtml()}</div>`;
}
function bkPlBodyHtml() {
  const pl = curPlaylist(), q = S.plQuery, sort = bkPlSort(pl);
  const rows = plPaths(pl, S.plQuery).map(trackOf);
  return bkTrackTable(rows, { vkey: 'pl:' + (pl ? pl.id : '') + ':' + sort.by + (sort.desc ? '-' : '') + ':' + norm(q), sort, remove: 'A.plRemove', reorder: norm(q) || sort.by ? '' : 'song', selCtx: 'playlist', empty: tr('没有匹配 "' + q + '" 的曲目', 'No tracks match "' + q + '"'), emptyRaw: true });
}

function bkPlDeleteConfirmHtml() {
  if (!S.plDelConfirm) return '';
  const p = S.playlists.find(x => x.id === S.plDelConfirm);
  return `<div class="bk-modal-mask" onclick="A.cancelDeletePlaylist()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">删除播放列表</div>
    <div class="bk-modal-body">删除后无法恢复。<br/><b>「<span translate="no">${esc(p ? p.name : '')}</span>」</b></div>
    <div class="bk-modal-actions"><button type="button" class="btn" onclick="A.cancelDeletePlaylist()">取消</button><button type="button" class="btn" style="background:var(--danger);border-color:var(--danger);color:var(--danger-ink)" onclick="A.confirmDeletePlaylist()">删除</button></div>
  </div></div>`;
}
