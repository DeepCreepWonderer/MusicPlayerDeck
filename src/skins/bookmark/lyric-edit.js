function bkLyBtn(label, onclick, primary, off) {
  return `<button type="button" class="btn${primary ? ' btn-primary' : ''}${off ? ' ly-off' : ''}" ${off ? 'disabled' : `data-fk="ly:${onclick}" onclick="${onclick}"`}>${label}</button>`;
}
function bkLyOpt(label, onclick) { return `<button type="button" data-fk="ly:${onclick}" class="u-btn ly-opt" onclick="${onclick}" style="width:100%;justify-content:flex-start;scale:none;">${label}</button>`; }
function bkLyInput(label, id, val, key) {
  return `<div class="ly-field"><div class="ly-lbl">${label}</div><input id="${id}" class="bk-modal-input" style="margin-top:0" value="${esc(val)}" oninput="A.lyField('${key}',this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing)A.lySearch()"/></div>`;
}
function bkLyOffset(ms, fn) {
  return `<div class="ly-offset">${bkLyBtn('-0.1s', `A.${fn}(-1)`)}<span class="ly-offv">${lyFmtOff(ms)}</span>${bkLyBtn('+0.1s', `A.${fn}(1)`)}</div>`;
}
function bkLyRows(rows, curIdx, seek) {
  return rows.map((r, i) => {
    const can = seek && r.t != null;
    return `<div class="ly-row${i === curIdx ? ' cur' : ''}${can ? ' seek' : ''}" ${i === curIdx ? 'data-ly-cur' : ''} ${can ? `onclick="A.lySeekRow(${r.t})"` : ''}><span class="ly-t">${r.t == null ? '' : lyFmtT(r.t)}</span><span class="ly-x" translate="no">${esc(r.text)}</span></div>`;
  }).join('');
}
function bkLyChip(synced) { return `<span class="ly-chip${synced ? ' on' : ''}">${synced ? '同步歌词' : '纯文本'}</span>`; }
function bkLyHtml() {
  const L = S.ly;
  const sub = `<div class="ly-sub clip"><span translate="no">${esc(L.title)}</span>${L.artist ? ' · <span translate="no">' + esc(L.artist) + '</span>' : ''}</div>`;
  const err = L.err ? `<div class="ly-err">${esc(L.err)}</div>` : '';
  let body = '';
  if (L.view === 'home') {
    const delLabel = L.hasFallback ? tr('恢复原歌词', 'Restore original lyrics') : tr('删除已保存的歌词', 'Delete saved lyrics');
    const restore = L.user
      ? (L.confirm
        ? `<div class="ly-confirm"><div>${L.hasFallback ? tr('恢复后将删除已保存的歌词', 'Restoring will delete the saved lyrics') : tr('确定删除已保存的歌词？', 'Delete the saved lyrics?')}</div><div class="bk-modal-actions" style="margin-top:12px">${bkLyBtn('取消', 'A.lyCancelRestore()')}<button type="button" class="btn" style="background:var(--danger);border-color:var(--danger);color:var(--danger-ink)" data-fk="ly:restore" onclick="A.lyRestore()">${L.hasFallback ? tr('恢复', 'Restore') : tr('删除', 'Delete')}</button></div></div>`
        : bkLyOpt(delLabel, 'A.lyAskRestore()'))
      : '';
    body = `<div class="bk-modal-title">歌词</div>${sub}
      <div class="ly-opts">${bkLyOpt('在线搜索', "A.lyView('search')")}${bkLyOpt('导入 .lrc 文件', 'A.lyImport()')}${bkLyOpt('手动对时', 'A.lyPaste()')}${restore}</div>
      ${L.user && L.userSynced ? bkLyOffset(L.userOff, 'lyAdjust') : ''}${err}
      <div class="bk-modal-actions">${bkLyBtn('取消', 'A.lyClose()')}</div>`;
  } else if (L.view === 'search') {
    const items = L.items.map((it, i) => {
      const meta = [it.album ? `<span translate="no">${esc(it.album)}</span>` : '', it.diff_s != null ? `时长差 ${it.diff_s.toFixed(1)}s` : (it.duration_s ? lyFmtT(it.duration_s).slice(0, 5) : '')].filter(Boolean).join(' · ');
      const bad = it.diff_s != null && it.diff_s > 3;
      return `<button type="button" data-fk="ly:pick-${i}" class="u-btn ly-item" onclick="A.lyPick(${i})" style="width:100%;justify-content:flex-start;scale:none;"><div class="ly-item-main"><div class="clip ly-item-t"><span translate="no">${esc(it.title)}</span>${it.artist ? ' - <span translate="no">' + esc(it.artist) + '</span>' : ''}</div><div class="clip ly-item-m${bad ? ' bad' : ''}">${meta}</div></div>${bkLyChip(it.synced)}</button>`;
    }).join('');
    const res = L.busy ? `<div class="ly-busy">搜索中…</div>` : (L.items.length ? `<div class="ly-res">${items}</div>` : '');
    body = `<div class="bk-modal-title">在线搜索</div>${sub}
      <div class="ly-fields">${bkLyInput('标题', 'ly-q-title', L.qTitle, 'qTitle')}${bkLyInput('艺术家', 'ly-q-artist', L.qArtist, 'qArtist')}</div>
      ${res}${L.busy ? '' : err}
      <div class="bk-modal-actions">${bkLyBtn('返回', "A.lyView('home')")}${bkLyBtn('搜索歌词', 'A.lySearch()', true, L.busy)}</div>`;
  } else if (L.view === 'preview' && L.draft) {
    const d = L.draft;
    const canSeek = d.synced && cur() && cur().path === L.path;
    body = `<div class="bk-modal-title">预览</div><div class="ly-sub clip" translate="no">${esc(d.label || '')}</div>
      <div class="ly-meta"><span>${d.count} 行</span>${bkLyChip(d.synced)}</div>
      <div class="ly-rows" data-ly-scroll>${bkLyRows(lyDraftRows(d), -1, canSeek)}${d.more ? `<div class="ly-more">… ${d.more}</div>` : ''}</div>
      ${d.synced ? bkLyOffset(lyDraftOffset(), 'lyOffset') : ''}
      ${d.auto === 'applied' ? `<div class="ly-auto">已自动校正 ${lyFmtOff(d.autoMs)}</div>` : ''}${err}
      <div class="bk-modal-actions">${bkLyBtn('返回', 'A.lyBack()')}${bkLyBtn('保存', 'A.lySave()', true, L.busy || d.auto === 'pending')}</div>`;
  } else if (L.view === 'paste') {
    body = `<div class="bk-modal-title">手动对时</div>${sub}
      <textarea id="ly-raw" class="bk-modal-input ly-raw" oninput="A.lyRaw(this.value)" placeholder="${tr('粘贴歌词', 'Paste lyrics')}" translate="no">${esc(L.raw)}</textarea>${err}
      <div class="bk-modal-actions">${bkLyBtn('返回', "A.lyView('home')")}${bkLyBtn('开始对时', 'A.lyStartSync()', true)}</div>`;
  } else if (L.view === 'sync') {
    const sy = L.sync, n = sy.lines.length, done = sy.idx >= n;
    const rows = sy.lines.map(l => ({ t: l.t == null ? null : Math.max(0, l.t + sy.offset) / 1000, text: l.text }));
    body = `<div class="bk-modal-title">手动对时</div>
      <div class="ly-head"><div class="ly-sub clip" style="margin-top:0" translate="no">${esc(L.title)}</div><span class="ly-count">${done ? '已完成' : `第 ${sy.idx + 1} / ${n} 句`}</span></div>
      <div class="ly-rows ly-rows-sync" data-ly-scroll>${bkLyRows(rows, done ? n - 1 : sy.idx, false)}</div>
      <div class="ly-ctrl">${bkLyBtn(S.playing ? '暂停' : '播放', 'A.lyPlayPause()')}${bkLyBtn('从头播放', 'A.lyReplay()')}${bkLyBtn('回退上一句', 'A.lyUndo()', false, sy.idx <= 0)}<span style="flex:1"></span>${bkLyBtn('打点（空格）', 'A.lyTap()', true, done)}</div>
      ${bkLyOffset(sy.offset, 'lyOffset')}
      <div class="bk-modal-actions">${bkLyBtn('返回', 'A.lyPaste()')}${bkLyBtn('完成', 'A.lyFinish()', true, !done)}</div>`;
  }
  return `<div class="bk-modal-mask" onclick="A.lyClose()"><div class="bk-modal ly-modal" onclick="event.stopPropagation()">${body}</div></div>`;
}
LY_SKIN.html = bkLyHtml;
