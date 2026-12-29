Object.assign(BD_ICON, {
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  rot: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v4.5h-4.5',
  progress: 'M3 12h18M10 8v8',
  quality: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  deco: 'M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7-5.1-2.9-5.1 2.9 1.1-5.7-4.3-4 5.8-.7z',
  mood: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10h.01M15 10h.01M8.5 14.5q3.5 3 7 0',
  topage: 'M5 12h14M13 6l6 6-6 6',
});
const BD_SHAPE_NAME = { square: ['方块', 'Square'], capsule: ['胶囊', 'Capsule'], circle: ['圆形', 'Circle'], fold: ['折角', 'Folded'], bookmark: ['书签', 'Bookmark'], arch: ['拱门', 'Arch'] };
const BD_TONE_NAME = { paper: ['纸色', 'Paper'], acc: ['强调色', 'Accent'], ink: ['墨色', 'Ink'], soft: ['淡彩', 'Tint'] };
const BD_DECO_NAME = { '': ['无装饰', 'No decoration'], 'tape-kraft': ['米色胶带', 'Kraft tape'], 'tape-rose': ['红色胶带', 'Red tape'], 'tape-sage': ['绿色胶带', 'Green tape'], pin: ['图钉', 'Pin'], star: ['星星贴纸', 'Star sticker'], heart: ['爱心贴纸', 'Heart sticker'], cup: ['咖啡杯', 'Coffee cup'] };
const BD_CARD_NAME = { now: ['歌名卡', 'Song card'], fav: ['收藏本曲', 'Favorite track'], quality: ['音质', 'Quality'], lyric: ['当前歌词', 'Current lyric'], clock: ['时钟', 'Clock'], text: ['文字', 'Text'], photo: ['照片', 'Photo'], count: ['倒数日', 'Countdown'], mood: ['心情', 'Mood'] };
const BD_MOOD_NAME = { joy: ['开心', 'Happy'], good: ['不错', 'Good'], calm: ['平静', 'Calm'], low: ['低落', 'Low'], upset: ['烦躁', 'Upset'] };
const BD_PANEL_NAME = { find: ['找歌', 'Find music'], sound: ['声音与定时', 'Sound & timer'], tool: ['外观与工具', 'Look & tools'] };
const BD_ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

let _bdShape = 'square';
let _bdAuto = false;
let _bdPopNew = false;
let _bdDrag = false;
let _bdTab = false;
let _bdDeco = null;

function bdFocus(id) { app.querySelector(`[data-fk="bdi:${id}"]`)?.focus({ preventScroll: true }); }
function bdShow(id) { renderNow(); if (id) bdFocus(id); }

function bdAngle(r) { r = Math.round(((r + 540) % 360 + 360) % 360 - 180); return Math.abs(r) < 2 ? 0 : r; }
function bdMoved(o, dx, dy, cv, patch) {
  const b = boardBox(o, cv);
  return boardPut({ ...o, ...patch }, b.l + b.w / 2 + dx, b.t + b.h / 2 + dy, cv);
}
function bdSized(o, w, h, cv) {
  const L = BOARD_LIMIT;
  w = boardNum(w, L.minW, L.maxW, o.w); h = boardNum(h, L.minH, L.maxH, o.h);
  if (o.shape === 'circle') w = h = boardNum(Math.abs(w - o.w) > Math.abs(h - o.h) ? w : h, L.minH, L.maxH, o.w);
  const b = boardBox(o, cv), a = o.r * Math.PI / 180;
  const x = (w - o.w) * cv.z / 2, y = (h - o.h) * cv.z / 2;
  return boardPut({ ...o, w, h }, b.l + b.w / 2 + x * Math.cos(a) - y * Math.sin(a), b.t + b.h / 2 + x * Math.sin(a) + y * Math.cos(a), cv);
}
function bdLift(it, cv) {
  const bar = app.querySelector('.bd-bar'), canvas = app.querySelector('.bd-canvas');
  if (!bar || !canvas || bar.classList.contains('bd-top')) return it;
  const g = bar.getBoundingClientRect(), c = canvas.getBoundingClientRect(), b = boardBox(it, cv), top = g.top - c.top;
  const { bw, bh } = boardSpan(it, cv), cx = b.l + b.w / 2, t = b.t + (b.h - bh) / 2;
  if (cx + bw / 2 > g.left - c.left && cx - bw / 2 < g.right - c.left && t > top - 28) boardPut(it, cx, top - 18 - bh / 2, cv);
  return it;
}
function bdSave(id, v, toTop) {
  const items = activeBoard().items, i = items.findIndex(it => it.id === id);
  if (i < 0) return;
  const { x, y, w, h, r } = v;
  Object.assign(boardGeo(items[i]), { x, y, w, h, r });
  if (toTop) items.push(...items.splice(i, 1));
  savePersist();
}
function bdStyle(el, it) {
  const { bw, bh } = boardSpan(it, { z: 1 });
  for (const [k, v] of Object.entries({ x: it.x, y: it.y, w: it.w, h: it.h, bw, bh })) el.style.setProperty('--' + k, v);
  el.style.setProperty('--r', it.r + 'deg');
}

function bkBoardEnter(target) {
  let id = target.closest('.bd-item')?.dataset.bd;
  A.boardEdit(true);
  if (id && !boardFind(id)) id = boardSideId(id);
  if (id && boardFind(id)) S.boardSel = id;
  bdShow(id);
}
function bdHold(e) {
  const target = e.target;
  if (e.button !== 0 || target.closest('.bd-keys button, [data-hdrag], .bd-foot, .bd-fold, .bd-under')) return;
  const x0 = e.clientX, y0 = e.clientY;
  const swallow = c => { c.preventDefault(); c.stopPropagation(); };
  let fired = false, timer = 0;
  const move = v => { if (!fired && Math.hypot(v.clientX - x0, v.clientY - y0) > 4) off(); };
  const off = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'blur'].forEach(n => window.removeEventListener(n, off));
    if (fired) setTimeout(() => window.removeEventListener('click', swallow, true));
  };
  timer = setTimeout(() => { fired = true; window.addEventListener('click', swallow, true); bkBoardEnter(target); }, 500);
  window.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'blur'].forEach(n => window.addEventListener(n, off));
}

function bdDown(e) {
  if (!S.boardEdit) return bdHold(e);
  if (e.button !== 0 || _bdDrag) return;
  const stage = e.currentTarget;
  const hadPop = !!S.boardAdd;
  if (hadPop && !e.target.closest('.bd-pop')) { S.boardAdd = null; stage.querySelector('.bd-pop')?.remove(); }
  const canvas = e.target.closest('.bd-canvas');
  if (!canvas) return;
  e.preventDefault();
  const c = canvas.getBoundingClientRect(), el = e.target.closest('.bd-item'), found = el && boardFind(el.dataset.bd), it = found && boardSeen(found);
  if (!it) {
    document.activeElement?.blur();
    if (S.boardSel) A.boardSelect(null);
    else if (!hadPop && activeBoard().items.length < BOARD_LIMIT.items) bkBoardOpenAdd({ x: e.clientX - c.left, y: e.clientY - c.top });
    return;
  }
  const mode = e.target.closest('.bd-hd') ? 'size' : e.target.closest('.bd-ro') ? 'turn' : 'move';
  _bdDrag = S.boardDrag = true;
  if (S.boardSel !== it.id) {
    S.boardSel = it.id;
    stage.querySelector('.bd-nt')?.remove();
    stage.querySelectorAll('.bd-item').forEach(n => n.classList.toggle('bd-sel', n === el));
  }
  el.focus({ preventScroll: true });
  const o = { ...it }, cv = boardCanvas(), b = boardBox(o, cv), a = o.r * Math.PI / 180;
  const x0 = e.clientX, y0 = e.clientY, mx = c.left + b.l + b.w / 2, my = c.top + b.t + b.h / 2;
  let next = null;
  const move = v => {
    if (v.pointerId !== e.pointerId) return;
    if (!v.buttons) return up();
    const dx = v.clientX - x0, dy = v.clientY - y0;
    if (!next && Math.hypot(dx, dy) < 4) return;
    next = mode === 'size' ? bdSized(o, o.w + (dx * Math.cos(a) + dy * Math.sin(a)) / cv.z, o.h + (dy * Math.cos(a) - dx * Math.sin(a)) / cv.z, cv)
      : mode === 'turn' ? bdMoved(o, 0, 0, cv, { r: bdAngle(o.r + (Math.atan2(v.clientY - my, v.clientX - mx) - Math.atan2(y0 - my, x0 - mx)) * 180 / Math.PI) })
        : bdMoved(o, dx, dy, cv);
    stage.classList.add('bd-moving');
    bdStyle(el, next);
  };
  const up = v => {
    if (!_bdDrag || (v?.pointerId !== undefined && v.pointerId !== e.pointerId)) return;
    window.removeEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'blur'].forEach(n => window.removeEventListener(n, up));
    _bdDrag = S.boardDrag = false;
    stage.classList.remove('bd-moving');
    if (next) bdSave(o.id, bdLift(next, cv), true);
    bdShow(o.id);
  };
  window.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'blur'].forEach(n => window.addEventListener(n, up));
}

function bdKeys(e) {
  if (!S.boardEdit || _bdDrag || e.ctrlKey || e.altKey || e.metaKey) return;
  const el = e.target.closest('.bd-item'), d = BD_ARROWS[e.key], turn = e.key === '[' ? -3 : e.key === ']' ? 3 : 0;
  if (!el || !(d || turn || e.key === 'Delete')) return;
  e.preventDefault(); e.stopPropagation();
  const id = el.dataset.bd, found = boardFind(id), it = found && boardSeen(found);
  if (!it) return;
  if (e.key === 'Delete') return bkBoardDel(id);
  const cv = boardCanvas();
  const next = turn ? bdMoved(it, 0, 0, cv, { r: bdAngle(it.r + turn) })
    : e.shiftKey ? bdSized(it, it.w + d[0] * 12, it.h + d[1] * 12, cv) : bdMoved(it, d[0] * 8, d[1] * 8, cv);
  bdSave(id, next);
  if (S.boardSel !== id) { S.boardSel = id; return bdShow(id); }
  bdStyle(el, next); bdPlace();
}
function bdFocusIn(e) {
  const id = e.target.closest('.bd-item')?.dataset.bd;
  if (_bdTab && S.boardEdit && id && S.boardSel !== id) A.boardSelect(id);
}

function bkBoardOpenAdd(at) {
  _bdShape = 'square'; _bdAuto = !at; _bdPopNew = true;
  A.boardAddMenu(at || { x: 0, y: 0 });
}
function bkBoardPickShape(shape, btn) {
  _bdShape = shape;
  btn.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === btn));
}
function bkBoardPick(type, arg) {
  if (_bdAuto) S.boardAdd = null;
  const cv = boardCanvas();
  A.boardAdd(type, arg, _bdShape, cv);
  const it = S.boardSel && boardFind(S.boardSel);
  if (it) bdSave(it.id, bdLift(boardSeen(it), cv));
  bdShow(S.boardSel);
}
function bkBoardStyle(act, id, v) { A[act](id, v); bdShow(id); }
function bkBoardDecoOpen() { return !!_bdDeco && _bdDeco === S.boardSel; }
function bkBoardDecoToggle(id) {
  _bdDeco = _bdDeco === id ? null : id;
  renderNow();
  app.querySelector(_bdDeco ? '.bd-decos [aria-pressed="true"]' : '[data-fk="bd:deco"]')?.focus({ preventScroll: true });
}
function bkBoardType(id, v) {
  A.boardText(id, v);
  const p = app.querySelector(`.bd-item[data-bd="${CSS.escape(id)}"] :is(.bd-text p, .bd-count span, .bd-mood p)`), it = boardFind(id);
  if (p && it) p.textContent = it.text;
}

function bkBoardDay(id, v) {
  A.boardDay(id, v);
  const f = app.querySelector(`.bd-item[data-bd="${CSS.escape(id)}"] .bd-count`), it = boardFind(id);
  if (f && it) { f.dataset.date = it.date; bkBoardClock(); }
  const t = app.querySelector(`.bd-item[data-bd="${CSS.escape(id)}"] .bd-mood time`);
  if (t && it) t.textContent = bkMoodDate(it.date);
}

function bkMoodToday() {
  A.boardMoodToday();
  const it = S.boardSel && boardFind(S.boardSel);
  if (!it) return;
  if (it.id === _bdMoodNew) bdSave(it.id, bdLift(boardSeen(it), boardCanvas()));
  renderNow();
  const box = app.querySelector(`[data-sk="nt:${CSS.escape(it.id)}"]`);
  box?.focus({ preventScroll: true });
  box?.setSelectionRange(box.value.length, box.value.length);
}

function bkBoardDel(id) {
  A.boardDelete(id);
  renderNow();
  if (document.activeElement === document.body) app.querySelector('.bd-item[tabindex], [data-fk="bd:done"]')?.focus();
}

function bdIconBtn(fk, label, on, inner, pressed) {
  return `<button type="button" data-fk="bd:${fk}" aria-label="${label}" title="${label}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`} onclick="${on}">${inner}</button>`;
}
function bdFloat(it) {
  const id = pj(it.id);
  return `<div class="bd-nt" role="toolbar" aria-label="便签样式">
    ${it.type === 'photo' ? bdIconBtn('photo', tr('选一张图片', 'Choose an image'), `bkBoardPhoto('${id}')`, bkBdIc('photo')) + '<i></i>' : ''}
    ${BOARD_SHAPES.map(s => bdIconBtn('shape-' + s, tr(...BD_SHAPE_NAME[s]), `bkBoardStyle('boardShape','${id}','${s}')`, `<s class="bd-g bd-g-${s}"></s>`, it.shape === s)).join('')}
    <i></i>
    ${BOARD_TONES.map(t => bdIconBtn('tone-' + t, tr(...BD_TONE_NAME[t]), `bkBoardStyle('boardTone','${id}','${t}')`, `<s class="bd-dot bd-dot-${t}"></s>`, it.tone === t)).join('')}
    <i></i>
    <button type="button" data-fk="bd:deco" aria-label="${tr('装饰', 'Decoration')}" title="${tr('装饰', 'Decoration')}" aria-expanded="${_bdDeco === it.id}" onclick="bkBoardDecoToggle('${id}')">${bkBdIc('deco')}</button>
    ${bdIconBtn('del', '移除', `bkBoardDel('${id}')`, bkBdIc('x'))}
    ${_bdDeco === it.id ? `<div class="bd-decos" role="group" aria-label="${tr('装饰', 'Decoration')}">${['', ...BOARD_DECOS].map(d => bdIconBtn('deco-' + (d || 'none'), tr(...BD_DECO_NAME[d]), `bkBoardStyle('boardDeco','${id}','${d}')`, d ? bkDeco(d) : '<s class="bd-dot bd-dot-none"></s>', (it.deco || '') === d)).join('')}</div>` : ''}
    ${it.type === 'mood' ? `<div class="bd-moods" role="group" aria-label="${tr('心情', 'Mood')}">${BOARD_MOODS.map(m => bdIconBtn('mood-' + m, tr(...BD_MOOD_NAME[m]), `bkBoardStyle('boardMood','${id}','${m}')`, bkMoodFace(m), it.mood === m)).join('')}${boardDoc().list.length > 1 ? '<i></i>' + bdIconBtn('topage', tr('挪到下一页', 'Move to next page'), `bkBoardStyle('boardItemNext','${id}')`, bkBdIc('topage')) : ''}</div>` : ''}
    ${['text', 'count', 'mood'].includes(it.type) ? `<textarea translate="no" data-sk="nt:${esc(it.id)}" rows="3" maxlength="${BOARD_LIMIT.text}" aria-label="${tr('便签文字', 'Note text')}" placeholder="${it.type === 'mood' ? tr('今天过得怎么样', 'How was your day') : tr('写点什么', 'Write something')}" oninput="if(!imeBusy(this))bkBoardType('${id}',this.value)">\n${esc(it.text)}</textarea>` : ''}
    ${it.type === 'count' || it.type === 'mood' ? `<input type="date" data-sk="nd:${esc(it.id)}" min="1900-01-01" max="9999-12-31" aria-label="${tr('日期', 'Date')}" value="${esc(it.date)}" oninput="bkBoardDay('${id}',this.value)"/>` : ''}
  </div>`;
}
function bdPop() {
  const pick = (type, arg, icon, label, attr = '') => `<button type="button" data-fk="bd:pick-${type}-${esc(arg)}" onclick="bkBoardPick('${type}','${pj(arg)}')">${icon}<span${attr}>${label}</span></button>`;
  const group = (name, picks) => `<h3>${tr(...name)}</h3><div class="bd-grid" role="group" aria-label="${tr(...name)}">${picks.join('')}</div>`;
  return `<div class="bd-pop" role="dialog" aria-label="贴一个按键" data-keep-scroll="bd-pop">
    <header><h2>贴一个按键</h2>${bdIconBtn('pop-close', '关闭', 'A.boardAddMenu(null)', bkBdIc('x'))}</header>
    <h3>${tr('形状', 'Shape')}</h3>
    <div class="bd-grid">${BOARD_SHAPES.map(s => `<button type="button" data-fk="bd:pick-shape-${s}" aria-pressed="${_bdShape === s}" onclick="bkBoardPickShape('${s}',this)"><s class="bd-g bd-g-${s}"></s><span>${tr(...BD_SHAPE_NAME[s])}</span></button>`).join('')}</div>
    ${Object.keys(BOARD_PANEL).map(g => group(BD_PANEL_NAME[g], BOARD_PANEL[g].map(a => pick('key', a, bkBoardKeyIcon(a), bkBoardKeyName(a))))).join('')}
    ${group(['卡片', 'Cards'], Object.keys(BD_CARD_NAME).map(t => pick(t, '', bkBdIc(t), tr(...BD_CARD_NAME[t]))))}
    ${S.playlists.length ? group(['我的歌单', 'My playlists'], S.playlists.map(p => pick('playlist', p.id, bkBdIc('list'), esc(p.name), ' translate="no"'))) : ''}
  </div>`;
}
function bkBoardEditUi() {
  const page = activeBoard(), pages = boardDoc().list, a = document.activeElement;
  const name = a?.dataset?.page === page.id ? a.value : boardPageTitle(page.name);
  const sel = page.items.find(it => it.id === S.boardSel);
  if (_bdDeco !== sel?.id) _bdDeco = null;
  const btn = (fk, label, on, off, icon) => `<button type="button" class="bd-btn" data-fk="bd:${fk}" onclick="${on}"${off ? ' disabled' : ''}>${icon ? bkBdIc(icon) : ''}<span>${label}</span></button>`;
  return `<div class="bd-bar" role="toolbar" aria-label="编辑便签">
    ${btn('add', '贴按键', 'bkBoardOpenAdd()', page.items.length >= BOARD_LIMIT.items, 'plus')}
    <input class="bd-name" data-page="${esc(page.id)}" value="${esc(name)}" maxlength="${BOARD_LIMIT.name}" aria-label="便签名字" title="便签名字" ${imeField('A.boardPageName')}/>
    ${btn('new', '新建便签', 'A.boardPageAdd()', pages.length >= BOARD_LIMIT.pages)}
    ${btn('drop', '删除便签', `A.boardAsk('drop')`, pages.length < 2)}
    ${S.side.on ? btn('follow', tr('恢复跟随', 'Follow main'), `A.boardAsk('side')`) : btn('reset', tr('恢复默认', 'Reset'), `A.boardAsk('reset')`)}
    ${btn('sets', tr('布局', 'Layouts'), 'A.boardLayouts(true)')}
    ${S.settings.deck.bg === 'img' && S.settings.deck.imgV ? btn('adj', tr('调整照片', 'Adjust photo'), 'bkBgAdjust(true)') : ''}
    ${btn('done', '完成', 'A.boardEdit(false)')}
  </div>${sel ? bdFloat(sel) : ''}${S.boardAdd ? bdPop() : ''}`;
}

function bdDock(stage) {
  const bar = stage.querySelector('.bd-bar');
  if (!bar) return;
  const at = top => { bar.classList.toggle('bd-top', top); return bar.getBoundingClientRect(); };
  at(boardClear([at(false), at(true)], bdBoxes(stage)) === 1);
}
function bdBoxes(stage) {
  return [...stage.querySelectorAll('.bd-canvas .bd-item, .bd-canvas .bd-sel :is(.bd-hd, .bd-ro)')]
    .map(e => [e.getBoundingClientRect(), !e.matches('.bd-item') ? 1000 : e.matches('.bd-sel') ? 4 : 1]);
}
function bdPlace() {
  const stage = app.querySelector('.bd-stage');
  if (!stage) return;
  bdDock(stage);
  const s = stage.getBoundingClientRect(), bar = stage.querySelector('.bd-bar');
  const g = bar?.getBoundingClientRect(), up = !!bar?.classList.contains('bd-top');
  const ceil = up ? g.bottom - s.top + 8 : 8;
  const floor = bar && !up ? g.top - s.top - 8 : s.height - 8;
  const put = (e, x, y) => {
    e.style.left = Math.max(8, Math.min(x, s.width - e.offsetWidth - 8)) + 'px';
    e.style.top = Math.max(ceil, Math.min(y, s.height - e.offsetHeight - 8)) + 'px';
  };
  const nt = stage.querySelector('.bd-nt'), el = stage.querySelector('.bd-canvas .bd-sel');
  if (nt && el) {
    const r = el.getBoundingClientRect(), h = nt.offsetHeight;
    const above = r.top - s.top - h - 12, below = r.bottom - s.top + 20;
    const x = r.left - s.left + r.width / 2 - nt.offsetWidth / 2;
    const ys = [...(above >= ceil ? [Math.min(above, floor - h)] : []), ...(below + h <= floor ? [below] : []), ceil, floor - h];
    const spots = ys.map(y => { put(nt, x, y); return nt.getBoundingClientRect(); });
    put(nt, x, ys[boardClear(spots, bdBoxes(stage))]);
  }
  const pop = stage.querySelector('.bd-pop');
  if (pop && S.boardAdd) {
    pop.style.maxHeight = up ? s.height - ceil - 8 + 'px' : '';
    if (_bdAuto && bar) put(pop, g.left - s.left, up ? ceil : floor - pop.offsetHeight);
    else put(pop, S.boardAdd.x + BOARD_INSET, S.boardAdd.y + BOARD_INSET);
    if (_bdPopNew) { _bdPopNew = false; pop.querySelector('.bd-grid button')?.focus({ preventScroll: true }); }
  }
}
let _bdBlank = false;
function bdBlankDown(e) { _bdBlank = e.target === e.currentTarget && e.button === 0; }
function bdBlankClick(e) {
  if (_bdBlank && e.target === e.currentTarget && !S.boardEdit) app.querySelector('.bd-pan .bd-x')?.click();
}
function bkBoardEditAttach() {
  const stage = app.querySelector('.bd-stage');
  if (!stage) return;
  if (!stage._bdBound) {
    stage._bdBound = true;
    stage.addEventListener('pointerdown', bdDown);
    stage.addEventListener('pointerdown', bdBlankDown);
    stage.addEventListener('click', bdBlankClick);
    stage.addEventListener('keydown', bdKeys);
    stage.addEventListener('focusin', bdFocusIn);
  }
  bdPlace();
  bdAskFocus();
  bdSetsFocus();
}
let _bdSets = false;
function bdSetsFocus() {
  const open = !!S.boardLayouts;
  if (open) {
    if (!S.boardConfirm && !app.querySelector('.bd-sets')?.contains(document.activeElement)) app.querySelector('.bd-sets input')?.focus();
  } else if (_bdSets) (app.querySelector('[data-fk="bd:sets"]') || app.querySelector('[data-fk="bd:more"]'))?.focus();
  _bdSets = open;
}
let _bdAsk = null;
function bdAskFocus() {
  if (S.boardConfirm === _bdAsk) return;
  const back = _bdAsk;
  _bdAsk = S.boardConfirm;
  const el = app.querySelector(_bdAsk ? '.bk-modal[role=alertdialog] .btn' : `[data-fk="bd:${back}"]:not(:disabled)`);
  (el || app.querySelector('.bd-item[tabindex], [data-fk="bd:done"]'))?.focus();
}
window.addEventListener('keydown', e => { _bdTab = e.key === 'Tab'; }, true);
window.addEventListener('resize', bdPlace);
