function bkQueueRow(r, h) {
  const { p, t, i } = r;
  const hs = h ? ` style="height:${h}px;box-sizing:border-box;overflow:hidden"` : '';
  return `<div class="queue-row" draggable="true" data-qidx="${i}"${hs}>
    <span class="drag-handle">⋮⋮</span>
    <div onclick="A.play('${pj(p)}')" style="cursor:pointer">${bkCover(p, 36)}</div>
    <div onclick="A.play('${pj(p)}')" style="flex:1;min-width:0;cursor:pointer"><div class="title-text"><span class="t" translate="no">${esc(t.title)}</span><span class="a" translate="no">${esc(t.artist)}</span></div></div>
    <button type="button" class="icon-btn" onclick="A.qRemove(${i})" title="移除">${BK_ICON.close}</button>
  </div>`;
}
function bkQueueDrawer() {
  const c = cur();
  const now = c ? `<div class="eq-section-label">${tr('正在播放', 'Now Playing')}</div>
    <div class="queue-now">${bkNowFx(S.playing)}${bkCover(c.path, 42)}<div style="flex:1;min-width:0"><div class="title-text"><span class="t" translate="no">${esc(c.title)}</span><span class="a" translate="no">${esc(c.artist)}</span></div></div></div>` : '';
  const { rows: queueRows, seq } = queueUpNext();
  let list, listHead = '';
  if (S.queue.length) {
    listHead = `<div class="eq-section-label" style="display:flex;justify-content:space-between"><span>${tr('接下来播放', 'Up Next')}</span><button type="button" data-fk="q:clear" class="u-btn chip-btn" style="cursor:pointer" onclick="A.clearQueue()">清空</button></div>`;
  } else {
    const head = `<div class="eq-section-label">${tr('接下来播放', 'Up Next')}</div>`;
    if (S.shuffle) {
      list = head + `<div class="page-sub">随机播放当前列表</div>`;
    } else {
      list = head + (seq.length ? seq.map(t => `<div class="queue-row" onclick="A.play('${pj(t.path)}')">${bkCover(t.path, 32)}<div style="flex:1;min-width:0"><div class="title-text"><span class="t" translate="no">${esc(t.title)}</span><span class="a" translate="no">${esc(t.artist)}</span></div></div></div>`).join('') : `<div class="page-sub">已是最后一首</div>`);
    }
  }
  return `<div class="bk-drawer-mask c-pmask" onclick="A.closeQueue()"></div>
  <div class="bk-drawer c-sidep">
    <div class="bk-drawer-head"><div><div class="bk-drawer-title">播放队列</div><div class="bk-drawer-sub">${S.queue.length ? S.queue.length + ' 首待播' : '按曲库顺序'}</div></div><button type="button" class="icon-btn" style="border:1px solid var(--paper-border-strong)" data-fk="q:close" aria-label="关闭" onclick="A.closeQueue()">${BK_ICON.close}</button></div>
    ${queueRows ? vlHtml({ id: 'bk-queue-scroll', key: 'queue', attrs: 'class="bk-drawer-body scroll-thin" style="position:relative"', head: now + listHead, spStyle: 'flex:none;', build: (w, sc) => { const h = queueRows.length ? vlProbe(sc, bkQueueRow(queueRows[0]), w - 44) : 1; return { count: queueRows.length, h, item: k => bkQueueRow(queueRows[k], h) }; }, after: bkAfter }) : `<div class="bk-drawer-body scroll-thin" data-keep-scroll="queue">${now}${list}</div>`}
  </div>`;
}

let _bkQDrag = null, _bkQSnap = null;
function bkAttachQueueDnd() {
  const list = document.getElementById('bk-queue-scroll');
  if (!list) return;
  const rowOf = e => (e.target && e.target.closest) ? e.target.closest('[data-qidx]') : null;
  const clearMarks = () => list.querySelectorAll('[data-qidx]').forEach(x => x.style.boxShadow = '');
  list.addEventListener('dragstart', e => {
    const el = rowOf(e);
    if (!el) return;
    _bkQDrag = parseInt(el.getAttribute('data-qidx'));
    _bkQSnap = S.queue.join('\n');
    Drawers.hold(el);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(_bkQDrag)); } catch (_) { }
    el.addEventListener('dragend', () => { el.style.opacity = ''; clearMarks(); _bkQDrag = null; Drawers.release(); }, { once: true });
    setTimeout(() => { el.style.opacity = '.35'; }, 0);
  });
  list.addEventListener('dragover', e => {
    const el = rowOf(e);
    if (!el || _bkQDrag == null) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = el.getBoundingClientRect();
    const after = e.clientY - r.top > r.height / 2;
    clearMarks();
    el.style.boxShadow = after ? 'inset 0 -2px 0 0 var(--accent)' : 'inset 0 2px 0 0 var(--accent)';
  });
  list.addEventListener('drop', e => {
    const el = rowOf(e);
    if (!el || _bkQDrag == null) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const after = e.clientY - r.top > r.height / 2;
    const to = parseInt(el.getAttribute('data-qidx'));
    clearMarks();
    const from = _bkQDrag, same = S.queue.join('\n') === _bkQSnap;
    _bkQDrag = null;
    Drawers.release();
    if (same && to !== from) A.reorderQueue(from, to, after);
  });
}
