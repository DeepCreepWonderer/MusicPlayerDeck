const BK_ROW_H = 56;

function bkCols(hideAlbum) {
  return hideAlbum ? '40px 1fr 90px 64px 40px' : '40px 1fr 22% 90px 64px 40px';
}

function bkTrackRow(t, opts, i) {
  opts = opts || {};
  const active = cur() && cur().path === t.path;
  const idxCell = String(i + 1).padStart(2, '0');
  const fav = isFav(t.path);
  const sel = opts.sel;
  const trail = sel ? '' : opts.remove
    ? `<button type="button" class="icon-btn row-fav" onclick="event.stopPropagation();${opts.remove}('${pj(t.path)}')" title="移除">${BK_ICON.close}</button>`
    : `<button type="button" class="icon-btn row-fav" data-fav="${esc(t.path)}" onclick="event.stopPropagation();A.toggleFav('${pj(t.path)}')" title="收藏">${fav ? BK_ICON.heartFill : BK_ICON.heart}</button>`;
  const drag = opts.reorder && !sel ? ` draggable="true" data-drag="${opts.reorder}" data-did="${esc(t.path)}"` : '';
  const albumCell = opts.hideAlbum ? '' : `<div class="album-cell" translate="no">${esc(t.album)}</div>`;
  const clickAttr = sel ? `onclick="A.selToggle('${pj(t.path)}')"` : `onclick="A.play('${pj(t.path)}')"`;
  const ctxAttr = sel ? '' : ` data-ctx="${esc(t.path)}"`;
  const idxOrCheck = sel ? bkCheckCell(t.path) : idxCell;
  const fx = active ? bkNowFx(S.playing) : '';
  return `<div class="song-row${active ? ' playing' : ''}${sel && S.select.ids.has(t.path) ? ' sel' : ''}"${drag}${ctxAttr} style="display:grid;grid-template-columns:${bkCols(opts.hideAlbum)};align-items:center;height:${BK_ROW_H}px;box-sizing:border-box;padding:0 12px" ${clickAttr}>${fx}
    <div class="idx-cell">${idxOrCheck}</div>
    <div class="title-cell">${bkCover(t.path, 40)}<div class="title-text"><span class="t" translate="no">${esc(t.title)}</span><span class="a" translate="no">${esc(t.artist)}</span></div></div>
    ${albumCell}
    <div class="fmt-cell">${bkBadge(t)}</div>
    <div class="dur-cell">${fmt(t.duration_ms)}</div>
    <div style="display:flex;justify-content:center">${trail}</div>
  </div>`;
}

function bkTrackTableHead(hideAlbum, sort) {
  const h = (k, n) => {
    const on = !!sort && sort.by === k;
    return sort ? `<button type="button" class="u-btn bk-th${on ? ' on' : ''}" data-fk="th:${k}" title="${tr('点击排序', 'Click to sort')}" onclick="${sort.act}('${k}')"><span>${n}</span>${on ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>` : n;
  };
  const albH = hideAlbum ? '' : `<div class="album-h">${h('album', '专辑')}</div>`;
  return `<div class="song-head" style="display:grid;grid-template-columns:${bkCols(hideAlbum)};padding:0 12px 10px;font-size:11px;letter-spacing:1px;color:var(--ink-muted)">
    <div>#</div><div>${h('title', '标题')}</div>${albH}<div class="fmt-h">格式</div><div style="text-align:right">${h('duration', '时长')}</div><div></div>
  </div>`;
}

function bkAfter(nodes) {
  for (const n of nodes) {
    n.querySelectorAll('[data-cover]').forEach(box => applyCover(box, box.getAttribute('data-cover')));
    translateDom(n);
  }
}

function bkTrackTable(rows, opts) {
  opts = opts || {};
  opts.sel = !!(opts.selCtx && S.select.on && S.select.ctx === opts.selCtx);
  const batchBar = opts.sel ? bkBatchBar(opts.selCtx) : '';
  const head = `<div style="padding:0 var(--bd-pad,44px)">${bkTrackTableHead(opts.hideAlbum, opts.sort)}</div>`;
  if (!rows.length) {
    return `<div style="display:flex;flex-direction:column;flex:1;min-height:0">${batchBar}${head}<div class="page-scroll scroll-thin">${bkEmptyState(opts.empty || '没有匹配的曲目', '', opts.emptyRaw)}</div></div>`;
  }
  const list = vlHtml({
    id: 'bk-tt-scroll', key: opts.vkey, count: rows.length, h: BK_ROW_H, item: i => bkTrackRow(rows[i], opts, i),
    build: opts.buildList, attrs: 'class="page-scroll scroll-thin" style="position:relative"', after: bkAfter,
  });
  return `<div style="display:flex;flex-direction:column;flex:1;min-height:0">${batchBar}${head}${list}</div>`;
}

function bkCheckCell(path) {
  const on = S.select.ids.has(path);
  return `<div class="bk-check${on ? ' on' : ''}">${on ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2"><polyline points="20 6 9 17 4 12"/></svg>' : ''}</div>`;
}
function bkSelBtn(ctx) {
  return `<button type="button" data-fk="sel:start" class="btn" style="cursor:pointer" onclick="A.selStart('${ctx}')">选择</button>`;
}
function bkBatchBar(ctx) {
  const pool = contextPaths(ctx);
  const poolSet = new Set(pool);
  let n = 0;
  for (const p of S.select.ids) if (poolSet.has(p)) n++;
  const allOn = pool.length > 0 && n === pool.length;
  const acts = batchActions(ctx).map(a => `<button type="button" data-fk="sel:${a.fn}" class="btn" style="flex:none;white-space:nowrap${a.danger ? ';color:var(--danger);border-color:var(--danger)' : ''}" onclick="${a.fn}">${a.label}</button>`).join('');
  return `<div data-batchbar style="display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:12px;padding:12px var(--bd-pad,44px);background:var(--accent-soft);">
    <button type="button" data-fk="sel:all" class="btn" style="flex:none;white-space:nowrap;cursor:pointer" onclick="A.selAll('${ctx}')">${allOn ? '取消全选' : '全选'}</button>
    <span style="margin-right:auto;white-space:nowrap;font-size:12.5px;color:var(--ink-muted)">已选 ${n} ${ctx === 'albums' ? '张' : '首'}</span>
    ${n ? acts : ''}
    <button type="button" data-fk="sel:exit" class="btn" style="flex:none;white-space:nowrap;cursor:pointer" onclick="A.selExit()">完成</button>
  </div>`;
}
