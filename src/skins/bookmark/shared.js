const BK_ICON = {
  back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>',
  prev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5 9 12l9 7V5Z"/><path d="M6 5v14"/></svg>',
  next: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5l9 7-9 7V5Z"/><path d="M18 5v14"/></svg>',
  play: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>',
  pause: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 5v14"/><path d="M15 5v14"/></svg>',
  playSm: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>',
  pauseSm: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 5v14"/><path d="M15 5v14"/></svg>',
  heart: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.6-10-9.2C.5 8.1 2.4 5 5.8 5c2 0 3.4 1 6.2 3.6C14.8 6 16.2 5 18.2 5 21.6 5 23.5 8.1 22 11.8 19.5 16.4 12 21 12 21Z"/></svg>',
  heartFill: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-10-9.2C.5 8.1 2.4 5 5.8 5c2 0 3.4 1 6.2 3.6C14.8 6 16.2 5 18.2 5 21.6 5 23.5 8.1 22 11.8 19.5 16.4 12 21 12 21Z"/></svg>',
  shuffle: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>',
  repeat: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  volume: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9v6h4l5 5V4L9 9H5Z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>',
  volumeMute: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9v6h4l5 5V4L9 9H5Z"/><path d="M17 9l5 6"/><path d="M22 9l-5 6"/></svg>',
  eq: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 21V13M4 9V3M12 21v-5M12 12V3M20 21v-8M20 9V3"/><path d="M1 13h6M9 9h6M17 9h6"/></svg>',
  queue: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h16"/></svg>',
  note: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  book: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
  clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  bar: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 21V10M12 21V4M19 21v-7"/></svg>',
  gear: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9c.2.6.7 1 1.4 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  folder: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
  edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
  refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>',
  plus: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  grip: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  close: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  caretRight: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l8 7-8 7V5Z"/></svg>',
  caretDown: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M5 8l7 8 7-8H5Z"/></svg>',
  deskLyric: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="7" y1="10" x2="13" y2="10"/><line x1="7" y1="14" x2="17" y2="14"/></svg>',
};

function bkTitlebar() {
  const btn = (onclick, title, svg, extraCls) => `<button type="button" class="tb-btn${extraCls || ''}" data-fk="tb:${onclick}" aria-label="${title}" onclick="${onclick}" onmousedown="event.stopPropagation()" title="${title}">${svg}</button>`;
  const close = () => btn('A.winClose()', tr('关闭', 'Close'), '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>', ' tb-close');
  if (S.side.on) {
    const size = { s: tr('小', 'S'), m: tr('中', 'M'), l: tr('大', 'L') }[S.side.size], top = S.side.top;
    return `<div class="titlebar" data-tauri-drag-region>
    <div class="titlebar-drag" data-tauri-drag-region></div>
    <div class="titlebar-actions">
      ${btn("A.sideNext('ratio')", tr('换比例，现在 ', 'Change ratio, now ') + S.side.ratio, S.side.ratio, ' bd-tb-txt')}
      ${btn("A.sideNext('size')", tr('换大小，现在 ', 'Change size, now ') + size, size, ' bd-tb-txt')}
      ${btn("A.sideNext('top')", top ? tr('置顶：开', 'Always on top: on') : tr('置顶：关', 'Always on top: off'), '<svg width="13" height="13" viewBox="0 0 24 24" fill="' + (top ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 3h6l-1 7 4 4H6l4-4zM12 14v7"/></svg>', top ? ' active' : '')}
      ${btn('bkMoodToday()', tr('写今天的心情', "Write today's mood"), tr('写心情', 'Mood'), ' bd-tb-txt')}
      ${btn('A.boardEdit(!S.boardEdit)', S.boardEdit ? tr('完成编辑', 'Finish editing') : tr('编辑副屏', 'Edit side screen'), S.boardEdit ? tr('完成', 'Done') : tr('编辑', 'Edit'), ' bd-tb-txt' + (S.boardEdit ? ' active' : ''))}
      <button type="button" class="tb-btn" data-fk="bd:more" onclick="bkFootPop('more', this)" onmousedown="event.stopPropagation()" aria-haspopup="menu" aria-expanded="${bkFootOpen('more')}" aria-label="${tr('更多', 'More')}" title="${tr('更多', 'More')}">${bkBdIc('more')}</button>
      ${btn('A.exitSide()', tr('退出副屏模式', 'Leave side screen'), '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v16h5M16 8l4 4-4 4M20 12H9"/></svg>')}
      ${close()}
    </div>
  </div>`;
  }
  return `<div class="titlebar" data-tauri-drag-region>
    <div class="titlebar-drag"><span class="titlebar-mark">MPDeck</span></div>
    <div class="titlebar-actions">
      ${btn("A.openMini()", '迷你模式', '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15h6v6"/></svg>')}
      ${btn('A.winMin()', '最小化', '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg>')}
      ${btn('A.winMax()', '最大化', '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/></svg>')}
      ${btn('A.winClose()', '关闭', '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>', ' tb-close')}
    </div>
  </div>`;
}

function bkEmptyState(title, hint, raw) {
  return `<div class="empty-state"><div class="title"${raw ? ' translate="no"' : ''}>${esc(title)}</div>${hint ? `<div>${esc(hint)}</div>` : ''}</div>`;
}
function bkBadge(t) {
  return `<span class="fmt-badge">${esc(t.badge || '')}</span>`;
}

function bkCover(path, size) {
  const s = size || 34;
  const src = coverCache[path];
  const img = src ? `<img src="${src}" style="width:100%;height:100%;object-fit:cover"/>` : '';
  return `<div class="mini-cover" data-cover="${esc(path)}" style="width:${s}px;height:${s}px;background-color:var(--paper-card-hover)">${img}<div class="fold"></div></div>`;
}
function coverPaint(box, d) {
  if (box.matches('.bk-acc')) return bkCoverAccent();
  if (box.matches('.bd-bg, .mn-disc')) return bkBgSync();
  let img = box.querySelector('img');
  if (!img) { img = document.createElement('img'); img.style.cssText = 'width:100%;height:100%;object-fit:cover'; box.insertBefore(img, box.firstChild); }
  if (img.getAttribute('src') !== d) img.src = d;
}

function bkSearchField(val, fn, ph, cls = '') {
  return `<label class="bk-search${cls}"><span class="bk-search-ic">${BK_ICON.search}</span><input value="${esc(val)}" ${imeField(fn)} placeholder="${ph}" aria-label="${ph}"/></label>`;
}
const BK_SORT_NAME = { title: ['按名称', 'By title'], name: ['按名字', 'By name'], artist: ['按艺术家', 'By artist'], album: ['按专辑', 'By album'], duration: ['按时长', 'By length'], count: ['按歌曲数', 'By songs'] };
function bkLibSort() { const c = LIB_SORTS[S.libTab]; return { keys: c.keys, by: S.settings[c.by], desc: S.settings[c.dir] === 'desc', act: 'A.setLibSort' }; }
function bkPlSort(p) { return { keys: LIB_SORTS.songs.keys, by: plSort(p), desc: !!p && p.dir === 'desc', act: 'A.setPlSort', custom: true }; }
function bkSortField(s) {
  const { by, desc } = s;
  const opts = (s.custom ? `<option value="">${tr('自定义顺序', 'Custom order')}</option>` : '') + s.keys.map(k => `<option value="${k}"${k === by ? ' selected' : ''}>${tr(...BK_SORT_NAME[k])}</option>`).join('');
  const dir = desc ? tr('降序，点一下改成升序', 'Descending, click for ascending') : tr('升序，点一下改成降序', 'Ascending, click for descending');
  return `<div class="bk-pillbar bk-sort"><select data-fk="sort:by" aria-label="${tr('排序方式', 'Sort by')}" title="${tr('排序方式', 'Sort by')}" onchange="${s.act}(this.value)">${opts}</select>${by ? `<button type="button" class="u-btn bk-pill on" data-fk="sort:dir" aria-label="${dir}" title="${dir}" onclick="${s.act}('${by}')">${desc ? '↓' : '↑'}</button>` : ''}</div>`;
}
const BK_VIEW_NAME = { grid: '网格', list: '列表', spine: '唱片架', crate: '唱片箱' };
function bkViewPills(fk, act, cur, keys) {
  const ic = {
    grid: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>',
    list: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/></svg>',
    crate: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10M5.5 10h13M3.5 13h17v7h-17zM10 16.5h4"/></svg>',
    spine: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5v13M8 5v13M12 5v13M15.5 5.5L20 17.5M3 21h18"/></svg>',
  };
  const inner = keys.map(k => [k, BK_VIEW_NAME[k]]).map(([k, n]) => `<button type="button" class="u-btn bk-pill${cur === k ? ' on' : ''}" data-fk="${fk}:${k}" aria-pressed="${cur === k}" aria-label="${n}" title="${n}" style="display:inline-flex;align-items:center;padding:6px 10px" onclick="A.${act}('${k}')">${ic[k]}</button>`).join('');
  return `<div class="bk-pillbar">${inner}</div>`;
}
function bkTabPills() {
  const tabs = [['songs', '歌曲'], ['albums', '专辑'], ['artists', '艺术家']];
  const inner = tabs.map(([k, n]) => `<button type="button" class="u-btn bk-pill${S.libTab === k ? ' on' : ''}" data-fk="tab:${k}" aria-pressed="${S.libTab === k}" onclick="A.tab('${k}')">${esc(n)}</button>`).join('');
  return `<div class="bk-pillbar">${inner}</div>`;
}
function bkSelectField(val, options, onchange) {
  const opts = options.map(o => { const v = Array.isArray(o) ? o[0] : o, lbl = Array.isArray(o) ? o[1] : o, raw = Array.isArray(o) && o[2]; return `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}${raw ? ' translate="no"' : ''}>${esc(lbl)}</option>`; }).join('');
  return `<select class="bk-select" onchange="${onchange}">${opts}</select>`;
}
function bkToggle(on, onclick, label) {
  return `<button type="button" class="u-btn bk-toggle${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${label}" data-fk="sw:${onclick}" onclick="${onclick}" style="scale:none"><span class="bk-toggle-knob"></span></button>`;
}
function bkFold() { return '<div class="corner-fold"></div>'; }

function bkNowFx(playing) {
  const p = playing ? '' : ' paused';
  return `<div class="bk-sheen${p}"></div><span class="bk-nowtab${p}"><span class="bk-nowtab-bars"><span></span><span></span><span></span></span></span>`;
}

function bkConfirmModal(opts) {
  return `<div class="bk-modal-mask" onclick="${opts.oncancel}"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">${esc(opts.title)}</div>
    <div class="bk-modal-body">${opts.body}</div>
    <div class="bk-modal-actions"><button type="button" class="btn" onclick="${opts.oncancel}">取消</button>
      <button type="button" class="btn" style="${opts.danger ? 'background:var(--danger);border-color:var(--danger);color:var(--danger-ink)' : 'background:var(--accent);border-color:var(--accent);color:var(--accent-ink)'}" onclick="${opts.onconfirm}">${esc(opts.confirmLabel || '确定')}</button>
    </div>
  </div></div>`;
}
