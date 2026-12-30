const BOARD_KEYS = {
  musiclib: '乐库', playlists: '自建歌单', now: '正在播放', toggle: '播放/暂停', prev: '上一首', next: '下一首',
  crate: '唱片箱', spine: '唱片架', draw: ['抽一张', 'Pick one'], favorites: '收藏', recent: '最近播放', mostplayed: '最常播放', search: '搜索',
  eq: '均衡器', crossfeed: ['耳机串音', 'Crossfeed'], exclusive: ['独占输出', 'Exclusive'], sleep: ['定时关闭', 'Sleep timer'],
  desk: '桌面歌词', accent: ['换应援色', 'Cheer colour'], dark: ['深色', 'Dark'], look: '装扮唱台', layouts: ['切换布局', 'Layouts'], shot: ['复制图片', 'Copy image'], share: ['分享', 'Share'], settings: '设置',
};
const BOARD_PANEL = {
  find: ['crate', 'spine', 'draw', 'favorites', 'recent', 'mostplayed', 'search'],
  sound: ['eq', 'crossfeed', 'exclusive', 'sleep'],
  tool: ['desk', 'accent', 'dark', 'look', 'layouts', 'shot', 'share', 'settings'],
};
const boardSleepNext = min => [15, 30, 60].find(m => m > min) || 0;
const BOARD_SHAPES = ['square', 'capsule', 'circle', 'fold', 'bookmark', 'arch'];
const BOARD_TONES = ['paper', 'acc', 'ink', 'soft'];
const BOARD_DECOS = ['tape-kraft', 'tape-rose', 'tape-sage', 'pin', 'star', 'heart', 'cup'];
const BOARD_CHEER = ['#ff5fa8', '#7b4fd0', '#39b6e8', '#ffd23f', '#2fbf8f'];
const BOARD_LIMIT = { minW: 52, maxW: 1000, minH: 52, maxH: 860, pages: 12, items: 60, name: 24, sets: 8, text: 500 };
const BOARD_SIZE = { key: [158, 158], playlist: [204, 214], now: [500, 236], progress: [420, 76], fav: [104, 104], quality: [158, 196], photo: [200, 200], text: [220, 180], clock: [220, 120], lyric: [420, 110], count: [220, 140], mood: [220, 220] };
const BOARD_MOODS = ['joy', 'good', 'calm', 'low', 'upset'];
function boardNewSize(type, shape) {
  const big = ['now', 'progress', 'lyric'].includes(type), mid = ['playlist', 'quality', 'photo', 'text', 'count', 'mood'].includes(type);
  if (shape === 'square' && ['photo', 'text', 'clock', 'lyric', 'count', 'mood'].includes(type)) return BOARD_SIZE[type];
  if (shape === 'circle') return big ? [220, 220] : mid ? [160, 160] : [120, 120];
  if (shape === 'arch') return big ? [240, 290] : [150, 184];
  if (shape === 'capsule' || shape === 'bookmark') return big ? [430, 76] : [230, 70];
  return type === 'now' ? [400, 210] : type === 'progress' ? [420, 76] : mid ? [210, 140] : [132, 132];
}
const boardDate = v => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00Z').toJSON()?.startsWith(v) ? v : '');
function boardDaysLeft(date, now = new Date()) {
  if (!boardDate(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}
const boardToday = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const boardPageTitle = n => (['日常', '旧白板', '便签'].includes(n) ? tr(n, I18N[n]) : n);
const BOARD_INSET = 12;

const boardHas = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const boardId = () => 'b' + Math.random().toString(36).slice(2, 10);
const boardIsId = v => typeof v === 'string' && /^[a-z0-9]{1,32}$/.test(v);
const boardNum = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const boardName = (v, d = '便签') => [...(typeof v === 'string' ? v : '').trim()].slice(0, BOARD_LIMIT.name).join('') || d;
const boardClip = v => [...(typeof v === 'string' ? v : '')].slice(0, BOARD_LIMIT.text).join('');

function boardPos(g, dw, dh, shape, minW = BOARD_LIMIT.minW, minH = BOARD_LIMIT.minH) {
  const L = BOARD_LIMIT;
  let w = boardNum(g.w, minW, L.maxW, dw), h = boardNum(g.h, minH, L.maxH, dh);
  if (shape === 'circle') w = h = Math.min(w, L.maxH);
  return { x: boardNum(g.x, 0, 1, 0), y: boardNum(g.y, 0, 1, 0), w, h, r: boardNum(g.r, -180, 180, 0) };
}
function boardItem(it) {
  if (!it || typeof it !== 'object' || !boardHas(BOARD_SIZE, it.type)) return null;
  const L = BOARD_LIMIT, link = {};
  if (it.type === 'key') { if (!boardHas(BOARD_KEYS, it.action)) return null; link.action = it.action; }
  if (it.type === 'playlist') { if (typeof it.ref !== 'string') return null; link.ref = it.ref; }
  if (it.type === 'text' || it.type === 'count') link.text = boardClip(it.text);
  if (it.type === 'count') link.date = boardDate(it.date);
  if (it.type === 'mood') Object.assign(link, { text: boardClip(it.text), date: boardDate(it.date), mood: BOARD_MOODS.includes(it.mood) ? it.mood : '' });
  if (it.type === 'photo' && boardIsId(it.img)) link.img = it.img;
  const shape = BOARD_SHAPES.includes(it.shape) ? it.shape : 'square';
  const [dw, dh] = BOARD_SIZE[it.type];
  const at = {};
  if (it.at) for (const k in BOARD_SHARE) if (it.at[k]) at[k] = boardPos(it.at[k], dw, dh, shape, 10, 10);
  return {
    id: boardIsId(it.id) ? it.id : boardId(), type: it.type, ...link, shape,
    tone: BOARD_TONES.includes(it.tone) ? it.tone : 'paper',
    ...(BOARD_DECOS.includes(it.deco) && { deco: it.deco }),
    ...boardPos(it, dw, dh, shape), ...(Object.keys(at).length && { at }),
  };
}
function boardPage(b) {
  if (!b || !Array.isArray(b.items)) return null;
  return { id: boardIsId(b.id) ? b.id : boardId(), name: boardName(b.name), items: b.items.map(boardItem).filter(Boolean) };
}
function boardState(pages, active, legacy, rot) {
  if (!pages.length) return null;
  const seen = new Set();
  for (const o of pages.flatMap(p => [p, ...p.items])) { if (seen.has(o.id)) o.id = boardId(); seen.add(o.id); }
  return { v: 2, active: pages.some(p => p.id === active) ? active : pages[0].id, list: pages, ...(legacy && { legacy }), ...(rot && { rot: 1 }) };
}
function parseBoards(d) {
  if (!d || !Array.isArray(d.list)) return null;
  if (d.v === 1) return boardFromV1(d);
  const b = d.v === 2 ? boardState(d.list.map(boardPage).filter(Boolean), d.active, d.legacy === true, d.rot === 1) : null;
  const side = b && Array.isArray(d.side?.list) && boardState(d.side.list.map(boardPage).filter(Boolean), d.side.active);
  if (side) b.side = { active: side.active, list: side.list };
  return b;
}

function boardV1Item(it) {
  if (!boardItem(it) || !['key', 'playlist', 'now'].includes(it.type)) return null;
  const ratio = (v, d) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  return { ...it, x: ratio(it.x, 0), y: ratio(it.y, 0), z: Number.isFinite(it.z) ? it.z : 1, w: ratio(it.w, .34), h: ratio(it.h, .6) };
}
const boardV1Default = it =>
  it.type === 'key' ? it.action === 'musiclib' && it.x === 0 && it.y === 0
    : it.type === 'now' ? it.x === .5 && it.y === 1
      : it.y === .35 && it.w === .34 && it.h === .6 && (it.x === 0 || it.x === 1);
function boardFromV1(d) {
  const z = Math.min(704, 1180 * .66) / 900;
  const old = d.list.filter(b => b && Array.isArray(b.items)).map(b => ({ ...b, items: b.items.map(boardV1Item).filter(Boolean) }));
  if (old.every(b => b.items.every(boardV1Default))) return null;
  const pages = old.map(b => boardPage({
    ...b, items: b.items.sort((p, q) => p.z - q.z).map(it => {
      const [shape, w, h] = it.type === 'playlist' ? ['square', it.w * 1156 / z, it.h * 640 / z]
        : it.type === 'key' ? ['capsule', 200, 64] : ['square', 460, 150];
      return { ...it, shape, tone: 'paper', w, h, r: 0 };
    }),
  }));
  return boardState(pages, d.active, true, true);
}

function boardSheet(name, rows) {
  return boardPage({
    name, items: rows.map(([what, shape, tone, w, h, x, y, r, more]) => ({
      ...(typeof what === 'number' ? { type: 'playlist', ref: S.playlists[what]?.id }
        : boardHas(BOARD_SIZE, what) ? { type: what } : { type: 'key', action: what }),
      shape, tone, w, h, x, y, r, ...more,
    })),
  });
}
function defaultBoards() {
  const list = [boardSheet('日常', [
    [0, 'circle', 'acc', 156, 156, .022, .02, -7],
    ['crate', 'capsule', 'paper', 240, 72, .735, .035, -3],
    ['search', 'capsule', 'ink', 250, 72, .975, .035, 4],
    ['quality', 'arch', 'paper', 158, 196, .6, .825, -3],
    ['now', 'square', 'paper', 500, 236, .94, .26, -2],
    [1, 'fold', 'soft', 204, 214, .945, .66, 5],
    [2, 'bookmark', 'acc', 262, 74, .68, .605, -4],
    ['fav', 'circle', 'soft', 104, 104, .555, .06, 8],
  ])];
  const [a, b] = S.playlists;
  if (a) list.push(boardSheet(a.name, [
    [0, 'circle', 'acc', 470, 470, .93, .2, -6],
    ['now', 'capsule', 'paper', 460, 92, .8, .79, 3],
    ['fav', 'square', 'paper', 120, 120, .56, .05, -8],
    [2, 'capsule', 'ink', 220, 70, .03, .04, -4],
  ]));
  if (b) list.push(boardSheet(b.name, [
    [1, 'arch', 'ink', 300, 400, .76, .04, -3],
    ['now', 'fold', 'soft', 330, 230, .97, .7, 4],
    ['fav', 'circle', 'acc', 128, 128, .93, .12, 0],
  ]));
  return { v: 2, active: list[0].id, list, rot: 1 };
}
function activeBoard() {
  if (!S.boards) S.boards = defaultBoards();
  else if (S.boards.legacy) {
    const fresh = defaultBoards().list, old = S.boards.list;
    old.forEach(p => { p.name = '旧白板'; });
    S.boards = { v: 2, active: fresh[0].id, list: [...fresh.slice(0, Math.max(1, BOARD_LIMIT.pages - old.length)), ...old], rot: 1 };
  }
  const d = boardDoc();
  return d.list.find(b => b.id === d.active) || d.list[0];
}
const boardDoc = () => (S.side.on && S.boards.side) || S.boards;
const boardGeo = it => (S.side.on && it.at?.[S.side.ratio]) || it;
const boardSeen = it => ({ ...it, ...boardGeo(it) });
const boardGeoOf = ({ x, y, w, h, r }) => ({ x, y, w, h, r });
function boardCopy(b, make = boardId) {
  const i = b.list.findIndex(p => p.id === b.active), list = JSON.parse(JSON.stringify(b.list));
  for (const o of list.flatMap(p => [p, ...p.items])) o.id = make(o.id);
  return { active: list[Math.max(0, i)].id, list };
}
const boardSideId = id => ('s' + id).slice(0, 32);
function boardFreeze(items, ratio, cv) {
  const miss = items.filter(it => !it.at?.[ratio]);
  if (!miss.length) return false;
  const set = (it, g) => { (it.at ??= {})[ratio] = boardGeoOf(g); };
  if (miss.length < items.length) {
    const placed = items.filter(it => it.at?.[ratio]).map(it => ({ ...it, ...it.at[ratio] }));
    for (const it of miss) { const g = boardPlaceFree({ ...it }, placed, cv); set(it, g); placed.push(g); }
  } else if (ratio === '9:16' && typeof bkPackTall === 'function') {
    const { s, notes } = bkPackTall(cv, innerWidth, innerHeight, cv.z * 900);
    for (const { it, cx, cy } of notes) set(it, boardPut({ ...it, w: it.w * s, h: it.h * s }, cx, cy, cv));
  } else for (const it of items) set(it, it);
  return true;
}
let _bdSnap = null, _bdMoodNew = null;
function boardSideFit(cv = boardCanvas()) {
  const R = S.side.ratio;
  if (!S.side.on || !S.boards?.side || S.view !== 'board') return false;
  const [a, b] = R.split(':');
  if (typeof innerWidth === 'number' && Math.abs(innerWidth * b - innerHeight * a) > .02 * innerHeight * a) return false;
  const p = activeBoard();
  if (!S.boardEdit && !p.items.some(it => it.at?.[R])) return false;
  const clean = _bdSnap?.pages.get(p.id) === JSON.stringify(p);
  if (!boardFreeze(p.items, R, cv)) return false;
  if (clean) _bdSnap.pages.set(p.id, JSON.stringify(p));
  savePersist();
  return true;
}
function boardSideBegin() {
  if (!S.side.on) return;
  activeBoard();
  if (S.boards.side) { boardSideFit(); return; }
  S.boards.side = boardCopy(S.boards, boardSideId);
  _bdSnap = { doc: S.boards, pages: new Map(S.boards.side.list.map(p => [p.id, JSON.stringify(p)])) };
  boardSideFit();
  savePersist();
}
function boardSideEnd() {
  const mood = _bdMoodNew, snap = _bdSnap;
  _bdMoodNew = _bdSnap = null;
  if (mood) for (const b of [S.boards, S.boards?.side]) for (const p of b?.list || []) {
    const i = p.items.findIndex(it => it.id === mood && !it.mood && !it.text.trim());
    if (i >= 0) { p.items.splice(i, 1); savePersist(); }
  }
  const side = S.boards?.side;
  if (!side || snap?.doc !== S.boards) return;
  if (side.list.length !== snap.pages.size || side.list.some(p => snap.pages.get(p.id) !== JSON.stringify(p))) return;
  S.boards.active = S.boards.list[side.list.findIndex(p => p.id === side.active)]?.id || S.boards.active;
  delete S.boards.side;
  savePersist();
}

const BOARD_SHARE = { '9:16': [9, 16], '1:1': [1, 1], '16:10': [8, 5] };
const BOARD_SIDE_U = { '9:16': 1.1, '1:1': .62, '16:10': .66 };
const SIDE_MIN_W = { '9:16': 432, '1:1': 720, '16:10': 800 };
function sideSize(ratio, size, area, sf) {
  const [rw, rh] = BOARD_SHARE[ratio], large = Math.floor(Math.min(area.width / rw, area.height / rh));
  const small = Math.min(large, Math.ceil(SIDE_MIN_W[ratio] * sf / rw));
  const n = size === 'l' ? large : size === 's' ? small : Math.round((small + large) / 2);
  return { width: rw * n, height: rh * n };
}
function boardFrame(ratio, u) {
  const [rw, rh] = BOARD_SHARE[ratio];
  const h = ratio === '16:10' ? u + 36 : ratio === '1:1' ? u / .62 : u / 1.1 * rh / rw;
  return { w: h * rw / rh, h };
}
function boardPack(spans, w, h, gap) {
  for (let s = 1.2; ; s -= .02) {
    const last = s <= .2, rows = [];
    const at = spans.map(({ bw, bh }, i) => {
      const iw = bw * s, ih = bh * s;
      let r = rows.find(r => r.w + gap + iw <= w);
      if (r) r.w += gap; else rows.push(r = { w: 0, h: 0 });
      const x = r.w + iw / 2;
      r.w += iw; r.h = Math.max(r.h, ih);
      return { r, x };
    });
    const total = rows.reduce((n, r) => n + r.h + gap, -gap);
    if (!last && (total > h || rows.some(r => r.w > w + .5))) continue;
    let y = (h - total) / 2;
    for (const r of rows) { r.y = y + r.h / 2; y += r.h + gap; }
    return { s, pos: at.map(({ r, x }) => ({ cx: (w - r.w) / 2 + x, cy: r.y })) };
  }
}

function boardCanvas() {
  const c = typeof document !== 'undefined' && document.querySelector('.bd-canvas');
  const s = c && c.closest('.bd-stage');
  if (!s || !c.clientWidth || !c.clientHeight) return { w: 1180 - 2 * BOARD_INSET, h: 704 - 2 * BOARD_INSET, z: 704 / 900 };
  const k = S.side.on ? BOARD_SIDE_U[S.side.ratio] : .66;
  return { w: c.clientWidth, h: c.clientHeight, z: Math.min(s.clientHeight, s.clientWidth * k) / 900 };
}
function boardBox(it, cv) {
  const w = it.w * cv.z, h = it.h * cv.z, { bw, bh } = boardSpan(it, cv);
  return { w, h, l: it.x * (cv.w - bw) + (bw - w) / 2, t: it.y * (cv.h - bh) + (bh - h) / 2 };
}
function boardClear(spots, boxes) {
  const cost = s => boxes.reduce((n, [b, k]) => n + k * Math.max(0, Math.min(s.right, b.right) - Math.max(s.left, b.left)) * Math.max(0, Math.min(s.bottom, b.bottom) - Math.max(s.top, b.top)), 0);
  const all = spots.map(cost);
  return all.indexOf(Math.min(...all));
}
function boardSpan(it, cv) {
  const w = it.w * cv.z, h = it.h * cv.z, a = (it.shape === 'circle' ? 0 : it.r || 0) * Math.PI / 180;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { bw: w * c + h * s, bh: w * s + h * c };
}
function boardPut(it, cx, cy, cv) {
  const { bw, bh } = boardSpan(it, cv);
  const at = (c, b, max) => (it.r && b >= max ? .5 : boardNum((c - b / 2) / Math.max(1, max - b), 0, 1, 0));
  it.x = at(cx, bw, cv.w); it.y = at(cy, bh, cv.h);
  return it;
}
function boardFixRot(cv) {
  const b = S.boards;
  if (!b || b.rot) return false;
  for (const it of b.list.flatMap(p => p.items)) if (it.r && it.shape !== 'circle') {
    const w = it.w * cv.z, h = it.h * cv.z;
    boardPut(it, it.x * (cv.w - w) + w / 2, it.y * (cv.h - h) + h / 2, cv);
  }
  b.rot = 1; savePersist();
  return true;
}
function boardFit(it, shape) {
  const L = BOARD_LIMIT, area = it.w * it.h;
  let { w, h } = it;
  if (shape === 'circle') w = h = Math.min(Math.sqrt(area), L.maxH);
  else if ((shape === 'capsule' || shape === 'bookmark') && w < h * 1.6) { h = Math.sqrt(area / 2.8); w = h * 2.8; }
  else if (shape === 'arch' && w > h) { w = Math.sqrt(area * .8); h = w / .8; }
  return Object.assign(it, { shape, w: boardNum(w, L.minW, L.maxW), h: boardNum(h, L.minH, L.maxH) });
}
function boardPlaceFree(it, items, cv) {
  const u = 900 * cv.z, R = .46 * u, X = .36 * u - BOARD_INSET, Y = cv.h + BOARD_INSET - .36 * u;
  const others = items.map(o => boardBox(o, cv));
  const over = (a, al, b, bl) => Math.max(0, Math.min(a + al, b + bl) - Math.max(a, b) + 16);
  let best = Infinity, xy = [1, 0];
  for (let j = 0; j <= 22; j++) for (let i = 0; i <= 25; i++) {
    const x = i / 25, y = j / 25, b = boardBox({ ...it, x, y }, cv);
    let c = Math.hypot(boardNum(X, b.l, b.l + b.w) - X, boardNum(Y, b.t, b.t + b.h) - Y) < R + 16 ? 6e4 : 0;
    for (const q of others) c += over(b.l, b.w, q.l, q.w) * over(b.t, b.h, q.t, q.h);
    if (c < best) { best = c; xy = [x, y]; }
  }
  [it.x, it.y] = xy;
  return it;
}

const boardFind = id => activeBoard().items.find(it => it.id === id);

const boardSetName = v => boardName(v, tr('布局', 'Layout'));
function boardSets() {
  if (!S.boardSets) {
    const id = boardId();
    S.boardSets = { active: id, list: [{ id, name: tr('布局', 'Layout') + ' 1' }] };
  }
  return S.boardSets;
}
const boardLook = () => ({ deck: { ...S.settings.deck }, bkAccent: S.settings.bkAccent, bkAccentHex: S.settings.bkAccentHex });
function boardParseLook(l) {
  const { bkAccent, bkAccentHex } = themeFields(l);
  return { deck: parseDeck(l.deck), bkAccent, bkAccentHex };
}
function parseBoardSets(d) {
  if (!d || !Array.isArray(d.list)) return null;
  const seen = new Set(), list = [];
  for (const s of d.list) {
    if (!s || !boardIsId(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    list.push({ id: s.id, name: boardSetName(s.name), ...(s.id !== d.active && { look: boardParseLook(s.look && typeof s.look === 'object' ? s.look : boardLook()), ...(s.data && { data: s.data }) }) });
  }
  let active = d.active;
  if (!seen.has(active)) { active = boardId(); list.unshift({ id: active, name: boardSetName() }); }
  return { active, list };
}
const boardBlank = () => {
  const id = boardId();
  return { v: 2, active: id, list: [{ id, name: tr('便签', 'Note'), items: [] }], rot: 1 };
};
function boardClone(b) {
  return { ...JSON.parse(JSON.stringify(b)), ...boardCopy(b), ...(b.side && { side: boardCopy(b.side) }) };
}
function boardLoad(id) {
  activeBoard();
  const sets = boardSets(), to = sets.list.find(s => s.id === id);
  if (!to || id === sets.active) return false;
  if (S.side.on && S.boardEdit) BoardActions.boardEdit(false);
  Object.assign(sets.list.find(s => s.id === sets.active), { data: S.boards, look: boardLook() });
  if (to.look) Object.assign(S.settings, to.look);
  S.boards = parseBoards(to.data) || boardBlank();
  delete to.data;
  delete to.look;
  sets.active = id;
  S.boardSel = S.boardAdd = S.boardConfirm = null;
  return true;
}
const boardEveryItem = () => [S.boards, ...(S.boardSets?.list || []).map(s => s.data)]
  .flatMap(b => [b, b?.side]).flatMap(b => (Array.isArray(b?.list) ? b.list : [])).flatMap(p => p?.items || []);
const boardImgs = d => new Set(Array.from((JSON.stringify(d) || '').matchAll(/"img":"([a-z0-9]{1,32})"/g), m => m[1]));
function boardDropImages(gone, goneDeck) {
  if (!S.boardLoaded) return;
  const used = boardImgs([S.boards, S.boardSets]);
  const kept = new Set([S.settings.deck, ...(S.boardSets?.list || []).map(s => s.look?.deck)].flatMap(deckOwnSlots));
  const slots = [...boardImgs(gone)].filter(k => !used.has(k)).map(k => 'note-' + k)
    .concat(deckOwnSlots(goneDeck).filter(k => !kept.has(k)));
  if (slots.length) flushSaveNow().then(ok => ok && invoke('deck_image_drop', { slots })).catch(() => { });
}
function boardSetImg(id, key) {
  const it = boardEveryItem().find(x => x?.id === id && x.type === 'photo');
  const old = it ? it.img : key;
  if (it) { it.img = key; savePersist(); }
  boardDropImages({ img: old });
}

const BoardActions = {
  playFrom(plId, path) {
    const p = S.playlists.find(x => x.id === plId);
    if (!p) return;
    const paths = plPaths(p, '');
    const i = idxOf(path || paths[0]);
    if (i < 0) return;
    S.playScope = paths; S.scopeRef = { t: 'pl', id: plId };
    playIndex(i, false);
  },
  boardKey(action) {
    if (action === 'now') A.openNow();
    else if (action === 'toggle') A.togglePlay();
    else if (action === 'prev') A.prev();
    else if (action === 'next') A.next();
    else A.go(action);
  },
  boardEdit(on) {
    if (on && S.view !== 'board') { S.view = 'board'; clearSel(); }
    const was = S.boardEdit;
    S.boardEdit = !!on; S.boardAdd = null;
    S.bgAdjust = null;
    if (!on) { S.boardSel = S.boardConfirm = null; boardSideEnd(); } else if (!was) boardSideBegin();
    render();
  },
  boardMoodToday(cv = boardCanvas()) {
    BoardActions.boardEdit(true);
    const doc = boardDoc(), today = boardToday(), mine = it => it.type === 'mood' && it.date === today;
    const page = activeBoard().items.some(mine) ? activeBoard() : doc.list.find(p => p.items.some(mine));
    let it = page?.items.find(mine);
    if (page) { BoardActions.boardPageTurn(page.id); boardSideFit(cv); }
    else {
      S.boardSel = null;
      BoardActions.boardAdd('mood', undefined, 'square', cv);
      it = activeBoard().items.find(x => x.id === S.boardSel);
      if (!it) { flashNote(tr('这一页便签满了，翻到别的页再写', 'This page is full. Write on another page.')); return; }
      _bdMoodNew = it.id;
    }
    S.boardSel = it.id; render();
  },
  boardSideDrop() {
    const old = S.boards.side;
    delete S.boards.side; _bdSnap = _bdMoodNew = null;
    BoardActions.boardEdit(false); savePersist(); boardDropImages(old);
  },
  boardSelect(id) { S.boardSel = id || null; S.boardAdd = null; render(); },
  boardAddMenu(at) { S.boardAdd = at ? { x: at.x, y: at.y } : null; if (at) S.boardSel = null; render(); },
  boardAdd(type, arg, shape, cv = boardCanvas()) {
    const b = activeBoard(), at = S.boardAdd;
    S.boardAdd = null;
    const [w, h] = boardNewSize(type, shape);
    const it = b.items.length < BOARD_LIMIT.items && boardItem({ type, action: arg, ref: arg, shape, w, h, r: Math.round(Math.random() * 8 - 4), date: type === 'mood' ? boardToday() : undefined });
    if (!it) { render(); return; }
    if (at) boardPut(it, at.x, at.y, cv); else boardPlaceFree(it, b.items.map(boardSeen), cv);
    if (S.side.on && S.boards.side) it.at = { [S.side.ratio]: boardGeoOf(it) };
    b.items.push(it);
    if (S.boardEdit) S.boardSel = it.id;
    savePersist(); render();
  },
  boardDelete(id) {
    const b = activeBoard(), gone = b.items.filter(it => it.id === id);
    b.items = b.items.filter(it => it.id !== id);
    if (S.boardSel === id) S.boardSel = null;
    savePersist(); render(); boardDropImages(gone);
  },
  boardShape(id, shape, cv = boardCanvas()) {
    const it = boardFind(id);
    if (!it || !BOARD_SHAPES.includes(shape)) return;
    const b = boardBox(boardSeen(it), cv);
    for (const g of [it, ...Object.values(it.at || {})]) { const { w, h } = boardFit({ w: g.w, h: g.h }, shape); g.w = w; g.h = h; }
    it.shape = shape;
    const { x, y } = boardPut(boardSeen(it), b.l + b.w / 2, b.t + b.h / 2, cv);
    Object.assign(boardGeo(it), { x, y });
    savePersist(); render();
  },
  boardTone(id, tone) {
    const it = boardFind(id);
    if (!it || !BOARD_TONES.includes(tone)) return;
    it.tone = tone; savePersist(); render();
  },
  boardDeco(id, v) {
    const it = boardFind(id);
    if (!it || (v && !BOARD_DECOS.includes(v))) return;
    if (v) it.deco = v; else delete it.deco;
    savePersist(); render();
  },
  boardPageAdd() {
    activeBoard();
    const list = boardDoc().list;
    if (list.length >= BOARD_LIMIT.pages) return;
    const p = { id: boardId(), name: tr('便签', 'Note') + ' ' + (list.length + 1), items: [] };
    list.push(p);
    BoardActions.boardPageTurn(p.id); render();
  },
  boardPageDelete() {
    const cur = activeBoard(), list = boardDoc().list;
    if (list.length < 2) return;
    const i = list.indexOf(cur);
    S.boardConfirm = null;
    const gone = list.splice(i, 1);
    BoardActions.boardPageTurn(list[Math.min(i, list.length - 1)].id); render(); boardDropImages(gone);
  },
  boardPageName(v) {
    const p = activeBoard();
    if (v === boardPageTitle(p.name)) return;
    p.name = boardName(v); savePersist();
  },
  boardPageTurn(id) {
    activeBoard();
    const d = boardDoc();
    if (!d.list.some(p => p.id === id)) return;
    d.active = id; S.boardSel = null; S.boardAdd = null; savePersist();
  },
  boardItemNext(id) {
    const p = activeBoard(), list = boardDoc().list, it = boardFind(id), to = list[(list.indexOf(p) + 1) % list.length];
    if (!it || to === p) return;
    if (to.items.length >= BOARD_LIMIT.items) { flashNote(tr('下一页便签满了，挪不过去', 'The next page is full.')); return; }
    p.items = p.items.filter(x => x !== it);
    delete it.at;
    to.items.push(it);
    BoardActions.boardPageTurn(to.id); boardSideFit(); S.boardSel = id; render();
  },
  boardAsk(kind) { S.boardConfirm = kind; S.boardAdd = null; render(); },
  boardAskCancel() { S.boardConfirm = null; render(); },
  boardReset() { const old = S.boards; S.boards = { ...defaultBoards(), ...(old?.side && { side: old.side }) }; S.boardConfirm = null; S.boardSel = null; S.boardAdd = null; savePersist(); render(); boardDropImages(old); },
  boardText(id, v) {
    const it = boardEveryItem().find(x => x?.id === id && ['text', 'count', 'mood'].includes(x.type));
    if (it) { it.text = boardClip(v); savePersist(); }
  },
  boardDay(id, v) {
    const it = boardEveryItem().find(x => x?.id === id && ['count', 'mood'].includes(x.type));
    if (it) { it.date = boardDate(v); savePersist(); }
  },
  boardMood(id, v) {
    const it = boardEveryItem().find(x => x?.id === id && x.type === 'mood');
    if (it && BOARD_MOODS.includes(v)) { it.mood = it.mood === v ? '' : v; savePersist(); render(); }
  },
  boardCheer() {
    const i = BOARD_CHEER.indexOf(String(S.settings.bkAccentHex).toLowerCase());
    S.settings.bkAccent = 'custom';
    S.settings.bkAccentHex = BOARD_CHEER[(i + 1) % BOARD_CHEER.length];
    savePersist(); bkThemePush(); render();
  },
  boardSample(id) {
    const smp = BOARD_SAMPLES.find(s => s.id === id);
    if (!smp) return;
    activeBoard();
    const sets = boardSets();
    if (!sets.list.some(s => s.id === id)) {
      if (sets.list.length >= BOARD_LIMIT.sets) { flashNote(tr('布局已经满了，先删掉一套', 'Layouts are full. Delete one first.')); return; }
      sets.list.push({ id, name: tr(...smp.name), data: boardSampleData(smp), look: boardSampleLook(smp) });
    }
    if (sets.active === id) return;
    BoardActions.boardSetPick(id);
    flashNote(tr('已套上样板，原来的布局在「切换布局」里', 'Sample applied. Your old layout is under Layouts.'));
  },
  boardLayouts(on) { if (on && S.view !== 'board') { S.view = 'board'; clearSel(); } S.boardLayouts = !!on; S.boardAdd = null; render(); },
  boardSetPick(id) { if (boardLoad(id)) { savePersist(); bkThemePush(); render(); } },
  boardSetNew(copy) {
    activeBoard();
    const sets = boardSets(), id = boardId();
    if (sets.list.length >= BOARD_LIMIT.sets) return;
    sets.list.push({ id, name: tr('布局', 'Layout') + ' ' + (sets.list.length + 1), data: copy ? boardClone(S.boards) : boardBlank(), look: boardLook() });
    BoardActions.boardSetPick(id);
  },
  boardSetRename(id, v) {
    const s = boardSets().list.find(x => x.id === id);
    if (s) { s.name = boardSetName(v); savePersist(); }
  },
  boardSetDelete() {
    const { list, active } = boardSets(), i = list.findIndex(s => s.id === active);
    if (list.length < 2) return;
    boardLoad(list[i ? i - 1 : 1].id);
    const [gone] = list.splice(i, 1);
    savePersist(); bkThemePush(); render(); boardDropImages(gone.data, gone.look?.deck);
  },
};
