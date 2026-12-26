function bkAlbumCard(a, sel) {
  const on = sel && S.select.ids.has(a.key);
  const click = sel ? `A.selToggle('${pj(a.key)}')` : `A.openAlbum('${pj(a.key)}')`;
  const check = sel ? `<div style="position:absolute;top:8px;left:8px;z-index:2">${bkCheckCell(a.key)}</div>` : '';
  return `<div class="album-card"${sel ? '' : ` data-albctx="${esc(a.key)}"`} onclick="${click}" style="position:relative">
    ${check}
    <div class="album-cover" data-cover="${esc(a.cover)}">${bkFold()}</div>
    <div class="album-meta"><span class="t" translate="no">${esc(a.title)}</span><span class="a" translate="no">${esc(a.artist)}</span></div>
  </div>`;
}
function bkListKey(id, key) {
  if (!document.getElementById(id)) VL.key[id] = null;
  return key;
}
function bkAlbumGrid(sel) {
  const albs = libAlbums();
  if (!albs.length) return `<div class="page-scroll scroll-thin">${bkEmptyState(tr('没有匹配 "' + S.libQuery + '" 的专辑', 'No albums match "' + S.libQuery + '"'), '', true)}</div>`;
  return vlHtml({
    id: 'bk-albumgrid', key: bkListKey('bk-albumgrid', 'albums:' + libSortKey('albums') + norm(S.libQuery)),head: sel ? bkBatchBar('albums') : '', attrs: 'class="page-scroll scroll-thin" style="position:relative"', spStyle: 'margin:4px 0 32px;',
    build: vlGridBuild({ n: albs.length, card: i => bkAlbumCard(albs[i], sel), minW: 148, gapX: 20, gapY: 26, padL: 24, padR: 24 }),
    after: bkAfter,
  });
}
function bkAlbumListRow(a, sel, h) {
  const on = sel && S.select.ids.has(a.key);
  const click = sel ? `A.selToggle('${pj(a.key)}')` : `A.openAlbum('${pj(a.key)}')`;
  const hs = h ? `height:${h}px;` : '';
  return `<div class="song-row${on ? ' sel' : ''}"${sel ? '' : ` data-albctx="${esc(a.key)}"`} onclick="${click}" style="${hs}box-sizing:border-box;display:flex;align-items:center;gap:14px;padding:8px 12px;cursor:pointer">
    ${sel ? bkCheckCell(a.key) : ''}${bkCover(a.cover, 48)}
    <div class="title-text" style="flex:1;min-width:0"><span class="t" translate="no">${esc(a.title)}</span><span class="a" translate="no">${esc(a.artist)}</span></div>
    <span style="flex:none;width:56px;text-align:right;font-size:12px;color:var(--ink-muted)">${a.tracks.length} 首</span>
  </div>`;
}
function bkAlbumList(sel) {
  const albs = libAlbums();
  if (!albs.length) return `<div class="page-scroll scroll-thin">${bkEmptyState(tr('没有匹配 "' + S.libQuery + '" 的专辑', 'No albums match "' + S.libQuery + '"'), '', true)}</div>`;
  return vlHtml({
    id: 'bk-albumlist', key: bkListKey('bk-albumlist', 'albums:' + libSortKey('albums') + norm(S.libQuery)),head: sel ? bkBatchBar('albums') : '', attrs: 'class="page-scroll scroll-thin" style="position:relative"', spStyle: 'margin:4px 0 32px;',
    build: (w, sc) => {
      const h = Math.round(vlProbe(sc, bkAlbumListRow(albs[0], sel), Math.max(1, w - 48)));
      return { count: albs.length, h, item: i => bkAlbumListRow(albs[i], sel, h) };
    },
    after: bkAfter,
  });
}
function bkArtistRow(t, sel) {
  const active = cur() && cur().path === t.path;
  const on = sel && S.select.ids.has(t.path);
  const click = sel ? `A.selToggle('${pj(t.path)}')` : `A.play('${pj(t.path)}')`;
  const fx = active ? bkNowFx(S.playing) : '';
  return `<div class="song-row${active ? ' playing' : ''}${on ? ' sel' : ''}"${sel ? '' : ` data-ctx="${esc(t.path)}"`} style="display:grid;grid-template-columns:${bkCols(false)};align-items:center;height:${BK_ROW_H}px;box-sizing:border-box;padding:0 12px" onclick="${click}">${fx}
    <div class="idx-cell">${sel ? bkCheckCell(t.path) : ''}</div>
    <div class="title-cell">${bkCover(t.path, 40)}<div class="title-text"><span class="t" translate="no">${esc(t.title)}</span><span class="a" translate="no">${esc(t.artist)}</span></div></div>
    <div class="album-cell" translate="no">${esc(t.album)}</div>
    <div class="fmt-cell">${bkBadge(t)}</div>
    <div class="dur-cell">${fmt(t.duration_ms)}</div>
    <div style="display:flex;justify-content:center">${sel ? '' : `<button type="button" class="icon-btn row-fav" data-fav="${esc(t.path)}" onclick="event.stopPropagation();A.toggleFav('${pj(t.path)}')" title="收藏">${isFav(t.path) ? BK_ICON.heartFill : BK_ICON.heart}</button>`}</div>
  </div>`;
}
function bkArtistHeadHtml(g, h) {
  const hs = h ? ` style="height:${h}px;overflow:hidden;box-sizing:border-box;white-space:nowrap"` : ' style="white-space:nowrap"';
  return `<div class="artist-head"${hs}>${bkFold()}<span class="name" translate="no">${esc(g.name)}</span><span class="count">${g.tracks.length} 首</span></div>`;
}
function bkArtistList(sel) {
  const groups = libArtists(S.libQuery);
  if (!groups.length) return `<div class="page-scroll scroll-thin">${bkEmptyState(norm(S.libQuery) ? tr('没有匹配 "' + S.libQuery + '" 的艺术家', 'No artists match "' + S.libQuery + '"') : '还没有艺术家', '', !!norm(S.libQuery))}</div>`;
  return vlHtml({
    id: 'bk-artistlist', key: bkListKey('bk-artistlist', 'artists:' + libSortKey('artists') + norm(S.libQuery)),head: sel ? bkBatchBar('artist') : '', attrs: 'class="page-scroll scroll-thin" style="position:relative;padding-left:0;padding-right:0"', spStyle: 'margin:0 24px;',
    build: (w, sc) => {
      const inner = w - 48;
      const hH = vlProbe(sc, bkArtistHeadHtml(groups[0]), inner);
      const segs = [];
      for (const g of groups) {
        segs.push({ n: 1, h: hH, fn: () => bkArtistHeadHtml(g, hH) });
        segs.push({ n: g.tracks.length, h: BK_ROW_H, fn: j => bkArtistRow(trackOf(g.tracks[j]), sel) });
      }
      return vlSegments(segs);
    },
    after: bkAfter,
  });
}
function bkLibBodyHtml() {
  const ctxOf = { songs: 'lib', albums: 'albums', artists: 'artist' };
  const ctx = ctxOf[S.libTab];
  const sel = S.select.on && S.select.ctx === ctx;
  return S.libTab === 'albums' ? (S.settings.albumView === 'list' ? bkAlbumList(sel) : S.settings.albumView === 'spine' && !sel ? bkCrateBody() : bkAlbumGrid(sel)) : S.libTab === 'artists' ? bkArtistList(sel)
    : bkTrackTable(libSongs(S.libQuery), { vkey: 'lib', sort: bkLibSort(), hideAlbum: false, selCtx: 'lib' });
}
function bkLibSubText() {
  return `${albums().length} 张专辑 · ${S.tracks.length} 首${S.tracks.length && S.tracks.every(t => t.lossless) ? ' · 全部无损 / Hi-Res' : ''}`;
}
function bkMusicLibView() {
  const ctxOf = { songs: 'lib', albums: 'albums', artists: 'artist' };
  const ctx = ctxOf[S.libTab];
  const sel = S.select.on && S.select.ctx === ctx;
  const selBtnHtml = S.tracks.length && !sel ? `<button type="button" data-fk="sel:start" class="icon-btn" onclick="A.selStart('${ctx}')" aria-label="选择" title="选择"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4zM8 12l3 3 5-6"/></svg></button>` : '';
  return `<div class="page-head" style="justify-content:space-between;align-items:flex-end">
    ${bkBackBtn()}<div style="flex:none"><h2>音乐库</h2><div id="bk-lib-sub" class="page-sub">${bkLibSubText()}</div></div>
    <div class="bk-hbtns"><button type="button" class="icon-btn" onclick="A.openAddMenu('lib',event)" aria-label="添加" title="添加">${BK_ICON.plus}</button>${selBtnHtml}</div>
    <div class="page-ctl">${bkTabPills()}${bkSortField(bkLibSort())}${S.libTab === 'albums' ? bkViewPills('av', 'setAlbumView', S.settings.albumView, ['grid', 'list', 'spine']) : ''}${bkSearchField(S.libQuery, 'A.libSearch', '搜索…', ' bk-lib-find')}</div>
  </div><div id="bk-view-body">${bkLibBodyHtml()}</div>`;
}
function bkAlbumBodyHtml() {
  const a = albumByKey(S.currentAlbum);
  const rows = (a ? a.tracks : []).map(trackOf).filter(Boolean).filter(t => match(t, S.albumQuery));
  return bkTrackTable(rows, { vkey: 'album:' + S.currentAlbum, hideAlbum: true, empty: tr('没有匹配 "' + S.albumQuery + '" 的曲目', 'No tracks match "' + S.albumQuery + '"'), emptyRaw: true });
}
function bkAlbumDetail() {
  const a = albumByKey(S.currentAlbum);
  const header = `<div class="page-head" style="justify-content:space-between;align-items:flex-end">
    <button type="button" class="icon-btn bk-back" data-fk="bk:back" onclick="A.albumBack()" title="返回" aria-label="返回">${BK_ICON.back}</button>
    <div style="min-width:0;flex:1"><h2 class="clip" translate="no">${esc(a ? a.title : '')}</h2><div class="page-sub clip"><span translate="no">${esc(a ? a.artist : '')}</span> · ${a ? a.tracks.length : 0} 首</div></div>
    <div class="page-ctl">${bkSearchField(S.albumQuery, 'A.albumSearch', '搜索曲目…')}</div>
  </div>`;
  return header + `<div id="bk-view-body">${bkAlbumBodyHtml()}</div>`;
}
