function bkSearchArtistRow(g, h) {
  const hs = h ? ` style="height:${h}px;box-sizing:border-box;overflow:hidden"` : '';
  return `<div class="search-artist-row"${hs} onclick="A.go('musiclib');A.tab('artists')"><span class="ic">${BK_ICON.book}</span><div style="min-width:0"><div class="t clip" translate="no">${esc(g.name)}</div><div class="a">${g.tracks.length} 首曲目</div></div></div>`;
}
function bkSearchBuild(albs, arts, songs) {
  return (w, sc) => {
    const pad = songs.length ? 24 : 0;
    const inner = w - 48 - 2 * pad;
    const segs = [];
    const label = t => {
      const html = `<div class="search-label"${segs.length ? ' style="margin-top:0"' : ''}>${t}</div>`;
      const h = vlProbe(sc, `<div style="padding:0 ${pad}px">${html}</div>`, w - 48);
      return { n: 1, h, fn: () => `<div style="height:${h}px;box-sizing:border-box;padding:0 ${pad}px;display:flow-root">${html}</div>` };
    };
    if (albs.length) {
      segs.push(label(tr('专辑', 'Albums')));
      const g = vlGridLayout({ n: albs.length, card: i => bkAlbumCard(albs[i]), minW: 148, gapX: 20, gapY: 26, padL: 24 + pad, padR: 24 + pad, rowPad: `0 ${pad}px` }, w, sc);
      segs.push({ n: g.rows, h: g.pitch, fn: g.item });
      segs.push({ n: 1, h: 18, fn: () => '<div style="height:18px"></div>' });
    }
    if (arts.length) {
      segs.push(label(tr('艺术家', 'Artists')));
      const aH = vlProbe(sc, bkSearchArtistRow(arts[0]), inner);
      segs.push({ n: arts.length, h: aH + 2, fn: j => `<div style="height:${aH + 2}px;box-sizing:border-box;padding:0 ${pad}px 2px">${bkSearchArtistRow(arts[j], aH)}</div>` });
      segs.push({ n: 1, h: 20, fn: () => '<div style="height:20px"></div>' });
    }
    if (songs.length) {
      segs.push(label(tr('歌曲', 'Tracks')));
      segs.push({ n: songs.length, h: BK_ROW_H, fn: j => bkTrackRow(songs[j], {}, j) });
    }
    return vlSegments(segs);
  };
}
function bkSearchBody() {
  const q = norm(S.searchQuery);
  if (!q) return `<div class="page-scroll scroll-thin"><div class="empty-state">${BK_ICON.search}<div class="title" style="margin-top:10px">输入关键词,搜索你的曲库</div></div></div>`;
  const songs = filterTracks(q);
  const albs = searchAlbums(q);
  const arts = artistGroups(q);
  if (!albs.length && !songs.length && !arts.length) {
    return `<div class="page-scroll scroll-thin">${bkEmptyState(tr('没有匹配 "' + S.searchQuery + '" 的结果', 'No results for "' + S.searchQuery + '"'), '', true)}</div>`;
  }
  const build = bkSearchBuild(albs, arts, songs);
  if (!songs.length) return vlHtml({ id: 'bk-tt-scroll', key: 'search:' + q, attrs: 'class="page-scroll scroll-thin" style="position:relative"', build, after: bkAfter });
  return bkTrackTable(songs, { vkey: 'search:' + q, buildList: build });
}
