const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const calls = { theme: 0, save: 0, render: 0, seek: [], drop: [], saved: true };
const ctx = vm.createContext({
  S: { settings: {}, playlists: [], boards: null, boardSets: null, boardLoaded: false, boardEdit: false, boardAdd: null, boardSel: null, boardConfirm: null, dur: 200000, side: { on: false, ratio: '9:16', size: 'l' } },
  bkThemePush: () => calls.theme++, flashNote: () => { }, savePersist: () => calls.save++, render: () => calls.render++, tr: zh => zh, clearSel: () => { },
  seekTo: ms => calls.seek.push(ms), posNow: () => 3000.4, I18N: { 日常: 'Daily' },
  flushSaveNow: () => Promise.resolve(calls.saved), invoke: (c, a) => { calls.drop.push([c, ...a.slots]); return Promise.resolve(); },
});
for (const f of ['board.js', 'samples.js', 'drag.js', 'deck.js', 'theme.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core', f), 'utf8'), ctx, { filename: f });
const M = vm.runInContext('({ parseDeck, deckSlot, BOARD_LIMIT, BOARD_KEYS, BOARD_PANEL, boardSleepNext, BOARD_SHAPES, BoardActions, boardItem, parseBoards, defaultBoards, activeBoard, boardFit, boardBox, boardClear, boardPlaceFree, boardPut, boardFixRot, ringFrac, ringKey, boardFrame, boardPack, boardSpan, BOARD_SHARE, BOARD_SAMPLES, sideSize, SIDE_MIN_W })', ctx);
const { S } = ctx;
Object.assign(S.settings, { deck: M.parseDeck(null), bkAccent: 'clay', bkAccentHex: '#A63D2A' });
const A = M.BoardActions;
const plain = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => assert.deepStrictEqual(plain(a), plain(b));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const lists = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: '歌单' + (i + 1), tracks: [] }));

const R = vm.runInContext('({ armDeg, armP, armDrop, ARM_ANG, ARM_PARK, DECK_ENUM })', ctx);
near(R.armDeg(1, 0), 0); near(R.armDeg(1, 1), 45);
same(Object.keys(R.ARM_ANG), R.DECK_ENUM.arm);
for (const g of Object.values(R.ARM_ANG)) {
  const [a0, a1] = g;
  near(R.armP(a0, g), 0); near(R.armP(a1, g), 1); near(R.armP(120, g), 1); near(R.armP(-90, g), R.armP(R.ARM_PARK, g));
  near(R.armDrop(a0 - 2, g), 0); near(R.armDrop((a0 + a1) / 2, g), .5); near(R.armDrop(120, g), 1);
  assert.strictEqual(R.armDrop(a0 - 5, g), null);
}

{
  const r = (left, top, right, bottom) => ({ left, top, right, bottom }), spots = [r(0, 0, 10, 10), r(0, 20, 10, 30), r(0, 40, 10, 50)];
  assert.strictEqual(M.boardClear(spots, []), 0);
  assert.strictEqual(M.boardClear(spots, [[r(0, 0, 10, 10), 1], [r(5, 20, 10, 30), 1], [r(0, 45, 10, 50), 1]]), 1);
  assert.strictEqual(M.boardClear(spots, [[r(0, 0, 10, 10), 1], [r(9, 20, 10, 21), 1000], [r(0, 40, 10, 50), 4]]), 0);
}

for (const [n, sizes] of [[0, [5]], [1, [6, 3]], [3, [8, 4, 3]]]) {
  S.playlists = lists(n);
  same(M.defaultBoards().list.map(p => p.items.length), sizes);
}

assert.ok(M.defaultBoards().list.some(p => p.items.some(i => i.action === 'crate')));

const panel = Object.values(plain(M.BOARD_PANEL)).flat(), gone = ['now', 'toggle', 'prev', 'next', 'musiclib', 'playlists'];
assert.strictEqual(new Set(panel).size, panel.length);
for (const k of [...panel, ...gone]) assert.ok(M.BOARD_KEYS[k], k);
assert.ok(!gone.some(k => panel.includes(k)));
{
  const v = plain(M.defaultBoards()), p = v.list[0];
  p.items = [...gone.map((action, i) => ({ id: 'o' + i, type: 'key', shape: 'capsule', action, x: 0, y: 0, z: i + 1 })), { id: 'pg', type: 'progress', shape: 'capsule', x: 0, y: 0, z: 9 }];
  same(M.parseBoards(v).list[0].items.map(i => i.action || i.type), [...gone, 'progress']);
}
same([0, 15, 30, 60, 45, 90].map(M.boardSleepNext), [15, 30, 60, 0, 60, 0]);

const v2 = M.defaultBoards();
same(M.parseBoards(plain(v2)), v2);
same(M.parseBoards(plain({ ...v2, legacy: true })), { ...v2, legacy: true });

same(M.boardItem({ id: 'a1', type: 'fav', shape: 'x', tone: 9, x: 'q', y: 7, w: null, h: NaN, r: 999 }),
  { id: 'a1', type: 'fav', shape: 'square', tone: 'paper', x: 0, y: 1, w: 104, h: 104, r: 180 });
assert.match(M.boardItem({ id: 5, type: 'now' }).id, /^[a-z0-9]{1,32}$/);
for (const bad of [null, 'x', {}, { type: 'toString' }, { type: 'key', action: 'rm' }, { type: 'key', action: {} }, { type: 'playlist' }]) assert.strictEqual(M.boardItem(bad), null);

const big = M.boardItem({ type: 'now', w: 9999, h: 1 });
same([big.w, big.h], [1000, 52]);
for (const w of [1, 300, 5000]) { const c = M.boardItem({ type: 'now', shape: 'circle', w, h: 77 }); assert.strictEqual(c.w, c.h); assert.ok(c.w >= 52 && c.w <= 860); }
for (const shape of M.BOARD_SHAPES) {
  const it = M.boardFit(M.boardItem({ type: 'now', w: 1000, h: 860 }), shape);
  assert.ok(it.w >= 52 && it.w <= 1000 && it.h >= 52 && it.h <= 860);
  if (shape === 'circle') assert.strictEqual(it.w, it.h);
}

for (const bad of [undefined, null, 0, 'x', [], {}, { v: 2 }, { v: 2, list: [] }, { v: 2, list: [null, {}] }, { v: 1, list: [null] }, { v: 3, list: [] }]) assert.strictEqual(M.parseBoards(bad), null);
const dup = M.parseBoards({ v: 2, active: 'no', list: [{ id: 'main', name: '  ', items: [{ id: 'a', type: 'now' }, { id: 'a', type: 'fav' }] }, { id: 'main', name: '一二三四五六七八九十'.repeat(3), items: [] }] });
assert.strictEqual(new Set(dup.list.flatMap(p => [p.id, ...p.items.map(i => i.id)])).size, 4);
same(dup.list.map(p => p.name), ['便签', '一二三四五六七八九十'.repeat(2) + '一二三四']);
assert.strictEqual(dup.active, 'main');

const v1def = [
  { id: 'k', type: 'key', shape: 'capsule', action: 'musiclib', x: 0, y: 0, z: 1 },
  { id: 'n', type: 'now', x: .5, y: 1, z: 1 },
  { id: 'p', type: 'playlist', ref: 'p1', x: 0, y: .35, w: .34, h: .6, z: 1 },
  { id: 'q', type: 'playlist', ref: 'p2', x: 1, y: .35, w: .34, h: .6, z: 1 },
];
const v1 = items => ({ v: 1, active: 'main', list: [{ id: 'main', name: '白板', items }] });
assert.strictEqual(M.parseBoards(v1(v1def)), null);
assert.strictEqual(M.parseBoards(v1([])), null);

const moved = v1def.map(i => ({ ...i }));
moved[0].x = .2; moved[0].z = 9;
S.playlists = lists(3);
const old = M.parseBoards(v1(moved));
assert.strictEqual(old.legacy, true);
same(old.list[0].items.map(i => i.id), ['n', 'p', 'q', 'k']);
const z = 704 / 900, key = old.list[0].items[3], pl = old.list[0].items[1];
same([key.shape, key.w, key.h, key.x, key.r], ['capsule', 200, 64, .2, 0]);
near(pl.w, .34 * 1156 / z); near(pl.h, .6 * 640 / z);
assert.ok(!('z' in key));
S.boards = M.parseBoards(plain(old));
M.activeBoard();
assert.ok(!('legacy' in S.boards));
same(S.boards.list.map(p => p.name), ['日常', '歌单1', '歌单2', '旧白板']);
assert.strictEqual(S.boards.active, S.boards.list[0].id);
assert.strictEqual(S.boards.list[3].items.length, 4);
assert.strictEqual(new Set(S.boards.list.map(p => p.id)).size, 4);

const many = Array.from({ length: 70 }, (_, i) => ({ id: 'm' + i, type: 'now', x: .1, y: .1, z: i }));
assert.strictEqual(M.parseBoards(plain(M.parseBoards(v1(many)))).list[0].items.length, 70);

S.boards = null;
const cv = { w: 1156, h: 680, z };
S.boardEdit = true;
A.boardAddMenu({ x: 600, y: 300 });
A.boardAdd('key', 'search', 'circle', cv);
let it = M.activeBoard().items.at(-1);
assert.strictEqual(S.boardAdd, null);
assert.strictEqual(S.boardSel, it.id);
let b = M.boardBox(it, cv);
near(b.l + b.w / 2, 600); near(b.t + b.h / 2, 300);
A.boardShape(it.id, 'capsule', cv);
b = M.boardBox(it, cv);
near(b.l + b.w / 2, 600); near(b.t + b.h / 2, 300);
A.boardTone(it.id, 'ink'); A.boardTone(it.id, 'red');
assert.strictEqual(it.tone, 'ink');
A.boardDelete(it.id);
assert.strictEqual(S.boardSel, null);
while (M.activeBoard().items.length < 60) M.activeBoard().items.push(M.boardItem({ type: 'fav' }));
A.boardAdd('fav', '', 'square', cv);
assert.strictEqual(M.activeBoard().items.length, 60);
while (S.boards.list.length < 12) A.boardPageAdd();
A.boardPageAdd();
assert.strictEqual(S.boards.list.length, 12);
A.boardPageName('  夜  ');
assert.strictEqual(M.activeBoard().name, '夜');
M.activeBoard().name = '日常';
ctx.tr = (zh, en) => en;
A.boardPageName('Daily');
assert.strictEqual(M.activeBoard().name, '日常');
A.boardPageName('Night');
assert.strictEqual(M.activeBoard().name, 'Night');
ctx.tr = zh => zh;
A.boardAsk('drop');
assert.strictEqual(S.boards.list.length, 12);
A.boardAskCancel();
assert.strictEqual(S.boardConfirm, null);
A.boardAsk('drop');
A.boardPageDelete();
assert.strictEqual(S.boardConfirm, null);
assert.strictEqual(S.boards.list.length, 11);
while (S.boards.list.length > 1) A.boardPageDelete();
A.boardPageDelete();
assert.strictEqual(S.boards.list.length, 1);
assert.strictEqual(S.boards.active, S.boards.list[0].id);
A.boardEdit(false);
assert.strictEqual(S.boardSel, null);

for (const size of [{ w: 1156, h: 680, z }, { w: 696, h: 420, z: 444 / 900 }]) {
  const free = M.boardPlaceFree(M.boardItem({ type: 'fav' }), [], size);
  const r = M.boardBox(free, size), u = 900 * size.z;
  const X = .36 * u - 12, Y = size.h + 12 - .36 * u;
  assert.ok(Math.hypot(Math.max(r.l, Math.min(X, r.l + r.w)) - X, Math.max(r.t, Math.min(Y, r.t + r.h)) - Y) >= .46 * u);
}

const at = (deg, a0, sw) => M.ringFrac(Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180), a0, sw);
for (const [a0, sw] of [[-34, 166], [-114, 138]]) {
  near(at(a0, a0, sw), 0); near(at(a0 + sw / 2, a0, sw), .5); near(at(a0 + sw, a0, sw), 1);
  assert.strictEqual(at(a0 - 20, a0, sw), 0); assert.strictEqual(at(a0 + sw + 20, a0, sw), 1);
}

const press = k => M.ringKey({ key: k, preventDefault() {}, stopPropagation() {} });
press('ArrowRight'); press('ArrowDown'); press('a');
same(calls.seek, [8000, 0]);

const D = vm.runInContext('({ deckDefaults, parseDeck, deckEff, DECK_COMBOS })', ctx);
same(D.parseDeck(undefined), D.deckDefaults());
same(D.parseDeck({ anim: 'spin', face: 'toString', bg: 1, color: 'red', solid: '#12345', blur: '3', dim: NaN }), D.deckDefaults());
same(D.parseDeck({ anim: 'wave', color: 'auto', solid: '#AbCdEf', blur: 99.6, dim: -5, imgV: 2.4, limgV: -1 }),
  { ...plain(D.deckDefaults()), anim: 'wave', color: 'auto', solid: '#AbCdEf', blur: 40, dim: 0, imgV: 2, limgV: 0 });
assert.notStrictEqual(D.deckDefaults(), D.deckDefaults());
same(D.deckEff({ face: 'cover', label: 'img' }, false, false), { face: 'color', label: 'acc' });
same(D.deckEff({ face: 'cover', label: 'cover' }, true, false), { face: 'cover', label: 'cover' });
for (const [, v] of D.DECK_COMBOS) { const { imgV, limgV, bgX, bgY, bgZ, ...rest } = D.parseDeck(v); same(rest, v); }
const pos = raw => { const d = D.parseDeck(raw); return [d.bgX, d.bgY, d.bgZ]; };
same(pos({ imgV: 5 }), [50, 50, 100]);
same(pos({ bgX: -3, bgY: 120, bgZ: 40 }), [0, 100, 100]);
same(pos({ bgX: 33.333, bgY: 0, bgZ: 999 }), [33.33, 0, 300]);

same([D.parseDeck({ anim: 'wave' }).arm, D.parseDeck({ anim: 'wave' }).plat], ['line', 'plain']);
same([D.parseDeck({ arm: 'silver', plat: 'toString' }).arm, D.parseDeck({ arm: 1, plat: null }).plat], ['line', 'plain']);
same([D.parseDeck({ arm: 'note', plat: 'metal' }).arm, D.parseDeck({ arm: 'note', plat: 'metal' }).plat], ['note', 'metal']);

ctx.tr = (zh, en) => en;
const title = vm.runInContext('boardPageTitle', ctx);
same(['日常', '收藏', 'Alpha'].map(title), ['Daily', '收藏', 'Alpha']);
S.boards = { v: 2, active: 'p1', list: [{ id: 'p1', name: '收藏', items: [] }] };
A.boardPageName('收藏'); assert.strictEqual(S.boards.list[0].name, '收藏');
ctx.tr = zh => zh;
for (const [f, s] of [['core/i18n.js', "getAttribute('translate') === 'no'"], ['skins/bookmark/board-view.js', ' translate="no"']])
  assert.ok(fs.readFileSync(path.join(__dirname, '../../src', f), 'utf8').includes(s), f);

const el = no => ({ closest: () => no ? { getAttribute: () => 'no' } : null });
const texts = [['背景', true], ['曲甲 版本 10 秒', true], ['未知专辑', true], ['3 首', false]].map(([v, no]) => ({ nodeValue: v, parentElement: el(no) }));
let ti = -1;
const i18n = vm.createContext({ S: { settings: { lang: 'en' } }, NodeFilter: {}, document: { createTreeWalker: () => ({ nextNode: () => ++ti < texts.length, get currentNode() { return texts[ti]; } }) } });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core/i18n.js'), 'utf8'), i18n);
i18n.translateDom({ querySelectorAll: () => [] });
same(texts.map(n => n.nodeValue), ['背景', '曲甲 版本 10 秒', 'Unknown Album', '3 tracks']);

for (const rcv of [{ w: 1156, h: 680, z: 704 / 900 }, { w: 696, h: 420, z: 444 / 900 }]) {
  const span = (it, r) => {
    const a = (it.shape === 'circle' ? 0 : r) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return [(it.w * c + it.h * s) * rcv.z, (it.w * s + it.h * c) * rcv.z];
  };
  const mid = b => [b.l + b.w / 2, b.t + b.h / 2];
  for (const base of [{ w: 300, h: 89 }, { w: 156, h: 156, shape: 'circle' }]) for (const r of [0, 30, 90]) {
    const [bw, bh] = span(base, r);
    for (const [cx, cy] of [[0, 0], [rcv.w, 0], [0, rcv.h], [rcv.w, rcv.h]]) {
      const [x, y] = mid(M.boardBox(M.boardPut({ ...base, r }, cx, cy, rcv), rcv));
      near(x - bw / 2, cx ? rcv.w - bw : 0); near(y - bh / 2, cy ? rcv.h - bh : 0);
    }
    const [x, y] = mid(M.boardBox(M.boardPut({ ...base, r }, 400, 200, rcv), rcv));
    near(x, 400); near(y, 200);
  }
  for (const base of [{ w: 300, h: 89 }, { w: 156, h: 156, shape: 'circle' }]) {
    let it = M.boardPut({ ...base, r: 0 }, 400, 200, rcv);
    for (const r of [30, 90, 0]) {
      it = M.boardPut({ ...it, r }, ...mid(M.boardBox(it, rcv)), rcv);
      const [x, y] = mid(M.boardBox(it, rcv));
      near(x, 400); near(y, 200);
    }
  }
  for (const [w, h] of [[572, 89], [2000, 1200]]) for (const [cx, cy] of [[0, 0], [rcv.w, rcv.h], [400, 200]]) {
    const flat = M.boardPut({ w, h, r: 0 }, cx, cy, rcv);
    near(flat.x, Math.max(0, Math.min(1, (cx - w * rcv.z / 2) / Math.max(1, rcv.w - w * rcv.z))));
    near(flat.y, Math.max(0, Math.min(1, (cy - h * rcv.z / 2) / Math.max(1, rcv.h - h * rcv.z))));
    near(M.boardBox(flat, rcv).l, flat.x * (rcv.w - w * rcv.z));
  }
  const huge = M.boardPut({ w: 1000, h: 860, r: 45 }, 0, 0, rcv);
  assert.strictEqual(huge.y, .5);
  near(mid(M.boardBox(huge, rcv))[1], rcv.h / 2);
}

{
  const cv = { w: 1156, h: 680, z: 704 / 900 };
  const at = { type: 'now', w: 300, h: 90, x: .3, y: .6 };
  const old = () => ({ v: 2, active: 'p1', list: [{ id: 'p1', name: 'a', items: [
    { ...at, id: 'a', shape: 'bookmark', r: 60 }, { ...at, id: 'b', shape: 'square', r: 0 }, { ...at, id: 'c', shape: 'circle', r: 40 }] }] });
  S.boards = M.parseBoards(old());
  const before = plain(S.boards.list[0].items);
  assert.ok(!S.boards.rot && M.boardFixRot(cv) && S.boards.rot === 1);
  const [a, b, c] = S.boards.list[0].items, box = M.boardBox(a, cv);
  const w = 300 * cv.z, h = 90 * cv.z;
  near(box.l, .3 * (cv.w - w)); near(box.t, .6 * (cv.h - h));
  assert.notStrictEqual(a.x, .3);
  same([b, c], before.slice(1));
  S.boards = M.parseBoards(plain(S.boards));
  const once = plain(S.boards);
  assert.strictEqual(M.boardFixRot(cv), false);
  same(S.boards, once);
}

{
  const src = fs.readFileSync(path.join(__dirname, '../../src/skins/bookmark/mini-view.js'), 'utf8');
  const label = {}, art = new Set(), cache = { a: 'imgA' };
  const disc = { firstElementChild: label, classList: { toggle: (c, on) => (on ? art.add(c) : art.delete(c)) } };
  let path0 = 'a', timer = null, asked = 0;
  const c = vm.createContext({
    app: { querySelector: () => disc }, cur: () => ({ path: path0 }), coverCache: cache, _bkHold: null,
    applyCover: () => asked++, bkPaintImg: (el, v) => { el.src = v; },
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; },
  });
  vm.runInContext('function bkDeckCover() { const v = coverCache[cur().path]; return v ? (_bkHold = v) : _bkHold; }' + /function bkMiniCover\(\) \{[\s\S]*?\r?\n\}/.exec(src)[0], c);
  c.bkMiniCover();
  assert.ok(art.has('mn-art') && label.src === 'imgA' && !timer && asked === 0);
  path0 = 'b'; c.bkMiniCover();
  assert.ok(art.has('mn-art') && label.src === 'imgA' && timer && asked === 1);
  timer();
  assert.ok(!art.has('mn-art') && !label.src);
}

const V = vm.createContext({ document: { addEventListener() {} }, window: { addEventListener() {} }, Bus: { on() {} }, tr: zh => zh });
for (const f of ['core/util.js', 'skins/bookmark/board-view.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src', f), 'utf8'), V, { filename: f });
const textFace = V.bkBoardFace({ id: 'a1', type: 'text', text: '<img src=x onerror=alert(1)>\n"' }, {})[1];
assert.ok(textFace.includes('<p translate="no">&lt;img src=x onerror=alert(1)&gt;\n&quot;</p>'), textFace);

{
  const els = [{ firstChild: {}, lastChild: {} }], timers = new Map(), lines = [{ t: 1, text: '一' }, { t: 1.4, text: '二' }, { t: 9, text: '三' }];
  let n = 0, rafs = 0, pos = 1100;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core/lyrics-bridge.js'), 'utf8'), V);
  Object.assign(V, {
    uiAsleep: false, cur: () => ({ path: 'a', title: '歌' }), posNow: () => pos, app: { querySelectorAll: () => els },
    S: { view: 'board', playing: true, settings: {}, dur: 100000, _lyric: { path: 'a', data: { synced: true, lines } } },
    setTimeout: (f, ms) => (timers.set(++n, ms), n), clearTimeout: id => timers.delete(id), requestAnimationFrame: () => ++rafs,
  });
  V.Bus.emit = name => { if (name === 'lyrics-line') V.bkBoardLyric(); };
  const waits = () => { V.lyricSync(); V.lyricSync(); return [...timers.values()].map(Math.round); };
  assert.deepStrictEqual(waits(), [310]);
  assert.strictEqual(els[0].firstChild.textContent, '一');
  pos = 1399; assert.deepStrictEqual(waits(), [50]);
  pos = 2000; assert.deepStrictEqual(waits(), [1000]);
  pos = 9500; assert.deepStrictEqual(waits(), []);
  V.S._lyric.data.synced = false; assert.deepStrictEqual(waits(), [1000]);
  V.S.playing = false; assert.deepStrictEqual(waits(), []);
  V.S.playing = true; V.uiAsleep = true; assert.deepStrictEqual(waits(), []);
  V.uiAsleep = false;
  assert.strictEqual(rafs, 0);
  V.S.view = 'now'; V.lyricSync(); assert.strictEqual(rafs, 1);
}

(async () => {
  const P = vm.runInContext('({ parseBoardSets, boardSetImg, boardNewSize })', ctx);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const dropped = async () => { await tick(); return calls.drop.splice(0).map(d => { assert.strictEqual(d[0], 'deck_image_drop'); return d.slice(1).sort(); }).flat(); };
  const items = () => M.activeBoard().items;

  const long = M.boardItem({ type: 'text', text: '😀'.repeat(600) });
  assert.strictEqual([...long.text].length, 500);
  assert.ok(!/[\ud800-\udfff]/u.test(long.text));
  assert.strictEqual(M.boardItem({ type: 'text', text: 5 }).text, '');
  assert.strictEqual(M.boardItem({ type: 'text', text: 'a\nb <img>' }).text, 'a\nb <img>');
  for (const img of ['../x', 'A', 'a'.repeat(33), 'a\\b', 'a b', 7, '']) assert.ok(!('img' in M.boardItem({ type: 'photo', img })), String(img));
  assert.strictEqual(M.boardItem({ type: 'photo', img: 'ab1' }).img, 'ab1');
  for (const t of ['photo', 'text', 'clock', 'lyric']) assert.ok(P.boardNewSize(t, 'square')[0] >= 200, t);

  for (const raw of [plain(old), plain(v2), { v: 2, active: 'p1', list: [{ id: 'p1', name: 'a', items: [] }] }]) {
    S.boardSets = P.parseBoardSets(undefined);
    assert.strictEqual(S.boardSets, null);
    S.boards = M.parseBoards(raw);
    M.activeBoard();
    const first = plain(S.boards);
    A.boardSetNew(false);
    assert.strictEqual(S.boardSets.list.length, 2);
    same(S.boardSets.list[0].data, first);
    A.boardSetPick(S.boardSets.list[0].id);
    same(S.boards, first);
  }

  S.boardSets = null; S.boards = M.defaultBoards();
  const a0 = plain(S.boards);
  items().push(M.boardItem({ id: 't1', type: 'text', text: '甲' }), M.boardItem({ id: 'f1', type: 'photo', img: 'pic1' }));
  const a1 = plain(S.boards);
  A.boardSetNew(true);
  const [sa, sb] = S.boardSets.list;
  assert.ok(!('data' in sb) && sa.data && !items().some(i => i.id === 't1'));
  A.boardText(items().find(i => i.type === 'text').id, '乙');
  A.boardText('t1', '甲改');
  assert.strictEqual(sa.data.list[0].items.find(i => i.id === 't1').text, '甲改');
  assert.strictEqual(items().find(i => i.type === 'text').text, '乙');
  A.boardText('t1', '甲');
  A.boardSetPick(sa.id);
  same(S.boards, a1);
  const disk = plain({ boards: S.boards, boardSets: S.boardSets });
  same(P.parseBoardSets(disk.boardSets), disk.boardSets);
  same(M.parseBoards(disk.boards), disk.boards);
  A.boardSetRename(sa.id, '  客厅  ');
  assert.strictEqual(sa.name, '客厅');

  S.boardLoaded = false; A.boardDelete('f1'); same(await dropped(), []);
  items().push(M.boardItem({ id: 'f1', type: 'photo', img: 'pic1' }));
  S.boardLoaded = true; A.boardDelete('f1'); same(await dropped(), []);
  A.boardSetPick(sb.id);
  const copy = items().find(i => i.type === 'photo');
  calls.saved = false; A.boardDelete(copy.id); same(await dropped(), []);
  calls.saved = true;
  items().push(copy);
  A.boardDelete(copy.id); same(await dropped(), ['note-pic1']);
  items().push(M.boardItem({ id: 'f2', type: 'photo', img: 'old2' }));
  P.boardSetImg('f2', 'new2'); same(await dropped(), ['note-old2']);
  P.boardSetImg('gone', 'late'); same(await dropped(), ['note-late']);
  A.boardSetPick(sa.id);
  P.boardSetImg('f2', 'new3'); same(await dropped(), ['note-new2']);
  A.boardSetPick(sb.id);
  A.boardPageAdd(); items().push(M.boardItem({ type: 'photo', img: 'pg' })); A.boardPageDelete(); same(await dropped(), ['note-pg']);
  A.boardSetDelete(); same(await dropped(), ['note-new3']);
  same(S.boardSets.list.map(s => s.id), [sa.id]);
  assert.strictEqual(S.boardSets.active, sa.id);
  assert.strictEqual(S.boards.list[0].items.find(i => i.id === 't1').text, '甲');
  A.boardSetDelete();
  assert.strictEqual(S.boardSets.list.length, 1);
  items().push(M.boardItem({ type: 'photo', img: 'rs' }));
  A.boardReset(); same(await dropped(), ['note-rs']);
  same(S.boards.list.map(p => p.items.length), a0.list.map(p => p.items.length));

  for (let i = 0; i < 12; i++) A.boardSetNew(i % 2 === 0);
  assert.strictEqual(S.boardSets.list.length, 8);

  for (const deco of [undefined, '', 'none', 'toString', 1, '"><img>']) assert.ok(!('deco' in M.boardItem({ type: 'clock', deco })), String(deco));
  assert.strictEqual(M.boardItem({ type: 'clock', deco: 'tape-rose' }).deco, 'tape-rose');
  assert.ok(M.defaultBoards().list.every(p => p.items.every(it => !('deco' in it))));
  items().push(M.boardItem({ id: 'd1', type: 'clock' }));
  const deco = () => items().find(i => i.id === 'd1').deco;
  A.boardDeco('d1', 'pin'); assert.strictEqual(deco(), 'pin');
  A.boardDeco('d1', 'nope'); assert.strictEqual(deco(), 'pin');
  A.boardSetNew(false);
  assert.strictEqual(deco(), 'pin');
  same(M.parseBoards(plain(S.boards)), S.boards);
  A.boardDeco('d1', ''); assert.ok(!('deco' in items().find(i => i.id === 'd1')));

  const [x, y] = S.boardSets.list;
  x.data = { v: 2, list: 'bad' };
  const good = plain(y.data);
  A.boardText('nobody', 'z');
  same(P.parseBoardSets(plain(S.boardSets)).list[1].data, good);
  A.boardSetPick(x.id);
  same(S.boards.list.map(p => p.items.length), [0]);
  assert.strictEqual(S.boards.rot, 1);
  A.boardSetPick(y.id);
  same(S.boards, good);
  const fixed = P.parseBoardSets({ active: 'nope', list: [{ id: 'aa', name: '', data: good }, { id: 'aa' }, null, { id: '../x' }] });
  assert.strictEqual(fixed.list.length, 2);
  assert.strictEqual(fixed.active, fixed.list[0].id);
  same({ ...fixed.list[1], look: 0 }, { id: 'aa', name: '布局', look: 0, data: good });

  const look = () => [S.settings.deck.bg, S.settings.deck.imgV, S.settings.bkAccent];
  const id1 = 1798300000000, id2 = 1798300000001;
  const set = (bg, imgV, bkAccent) => { Object.assign(S.settings.deck, { bg, imgV }); S.settings.bkAccent = bkAccent; };
  Object.assign(S, { boards: null, boardSets: null, boardLoaded: true });
  Object.assign(S.settings, { deck: M.parseDeck(null), bkAccent: 'clay', bkAccentHex: '#A63D2A', bkDark: true, bkFont: 'x' });
  S.boardSets = P.parseBoardSets({ active: 's1', list: [{ id: 's1' }, { id: 's2', data: plain(good) }] });
  set('img', id1, 'custom');
  A.boardSetPick('s2'); assert.deepStrictEqual(look(), ['cover', 0, 'clay']);
  set('solid', 0, 'cover');
  A.boardSetPick('s1'); assert.deepStrictEqual(look(), ['img', id1, 'custom']);
  assert.ok(!S.boardSets.list[0].look && calls.theme);
  assert.deepStrictEqual([S.settings.bkDark, S.settings.bkFont], [true, 'x']);
  const saved = plain(S.boardSets);
  same(P.parseBoardSets(saved), saved);
  await dropped();
  A.boardSetNew(true); assert.deepStrictEqual(look(), ['img', id1, 'custom']);
  set('img', id2, 'custom');
  A.boardSetPick('s1'); assert.strictEqual(S.settings.deck.imgV, id1);
  A.boardSetPick(S.boardSets.list[2].id); await dropped();
  A.boardSetDelete();
  assert.ok((await dropped()).includes('bg-' + id2));
  A.boardSetPick('s1'); A.boardSetNew(false); A.boardSetDelete();
  assert.ok(!(await dropped()).includes('bg-' + id1));
  assert.deepStrictEqual([M.deckSlot('bg', 3), M.deckSlot('label', id1)], ['bg', 'label-' + id1]);
  const PW = vm.createContext({ S: { settings: {} }, Bus: { emit() {} }, document: { addEventListener() {}, documentElement: { classList: { toggle() {} } } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core/ticker.js'), 'utf8'), PW);
  const bat = { charging: true, addEventListener(_, f) { this.f = f; } };
  const on = () => vm.runInContext('powerSave', PW);
  for (const [mode, plugged, unplugged] of [['off', false, false], ['battery', false, true], ['always', true, true]]) {
    PW.S.settings.powerSave = mode;
    vm.runInContext('_battery = null; powerSync()', PW);
    assert.strictEqual(on(), mode === 'always');
    bat.charging = true; PW.powerWatch(bat); assert.strictEqual(on(), plugged, mode);
    bat.charging = false; bat.f(); assert.strictEqual(on(), unplugged, mode);
  }
  const line = /.*S\.settings\.powerSave = 'battery';/.exec(fs.readFileSync(path.join(__dirname, '../../src/core/persist.js'), 'utf8'))[0];
  for (const [v, want] of [[undefined, 'battery'], ['x', 'battery'], ['off', 'off'], ['always', 'always']]) {
    PW.S.settings.powerSave = v; vm.runInContext(line, PW); assert.strictEqual(PW.S.settings.powerSave, want);
  }
  const CR = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/skins/bookmark/crate-view.js'), 'utf8'), CR);
  const al = ['a', 'b', 'c', 'd', 'e'].map(key => ({ key })), sub = [al[0], al[3], al[4]];
  for (const [list, key, gi, want] of [[al, 'c', 0, 2], [sub, 'd', 0, 1], [sub, 'c', 0, 1], [sub, 'b', 0, 0], [sub, 'gone', 4, 2], [al, 'gone', 99, 4], [al, null, 0, 0], [[], 'a', 0, 0]]) {
    assert.strictEqual(CR.bkCratePos(list, al, key, gi), want, `${key} ${gi}`);
  }
  same(CR.bkCrateNotch(0, -120), [1, 0]);
  same(CR.bkCrateNotch(0, 120), [-1, 0]);
  same(CR.bkCrateNotch(0, -1200), [1, 0]);
  for (const [ids, playing, r, want] of [[['a', 'b', 'c'], 'a', 0, 'b'], [['a', 'b', 'c'], 'a', .999, 'c'], [['a', 'b'], null, 0, 'a'], [['a'], 'a', .5, 'a'], [[], 'a', .5, null]]) {
    assert.strictEqual(CR.bkCratePick(ids, playing, r), want);
  }
  const vs = fs.readFileSync(path.join(__dirname, '../../src/core/persist.js'), 'utf8').split('\n').filter(l => /albumView|shelfView/.test(l) && /^\s+if/.test(l)).join('\n');
  for (const [a, s, wa, ws] of [['crate', undefined, 'spine', 'grid'], ['spine', 'crate', 'spine', 'crate'], ['x', 'list', 'grid', 'grid'], ['list', 'grid', 'list', 'grid']]) {
    Object.assign(PW.S.settings, { albumView: a, shelfView: s }); vm.runInContext(vs, PW);
    assert.strictEqual(PW.S.settings.albumView, wa); assert.strictEqual(PW.S.settings.shelfView, ws);
  }
  let acc = 0, flips = 0;
  for (let k = 0; k < 100; k++) { const [n, rest] = CR.bkCrateNotch(acc, -6); acc = rest; flips += n; }
  assert.strictEqual(flips, 5);
  same(CR.bkCrateNotch(-100, 30), [0, 30]);
  {
    const X = vm.runInContext('({ BOARD_SAMPLES, boardSampleData, boardSampleLook, boardDaysLeft, parseBoards, parseBoardSets, parseDeck, boardDate })', ctx);
    assert.strictEqual(new Set(X.BOARD_SAMPLES.map(s => s.id)).size, 6);
    for (const s of X.BOARD_SAMPLES) {
      assert.match(s.id, /^[a-z0-9]{1,32}$/);
      const data = X.boardSampleData(s), look = X.boardSampleLook(s);
      same(X.parseBoards(plain(data)), data);
      same(X.parseDeck(plain(look.deck)), look.deck);
      data.list.forEach((p, i) => assert.strictEqual(p.items.length, s.pages[i][1].length, s.id));
      for (const [k, v] of Object.entries(s.deck)) assert.strictEqual(look.deck[k], v, `${s.id} ${k}`);
    }
    S.view = 'library'; A.boardLayouts(true);
    assert.strictEqual(S.view, 'board'); assert.strictEqual(S.boardLayouts, true);
    A.boardLayouts(false);
    S.boardSets = X.parseBoardSets(undefined); S.boards = M.defaultBoards();
    Object.assign(S.settings, { deck: M.parseDeck(null), bkAccent: 'clay', bkAccentHex: '#A63D2A' });
    const mine = plain(S.boards), myLook = plain(S.settings), first = X.BOARD_SAMPLES[0];
    A.boardSample(first.id);
    assert.strictEqual(S.boardSets.active, first.id);
    assert.strictEqual(S.settings.bkAccentHex, first.accent);
    A.boardSample(first.id);
    assert.strictEqual(S.boardSets.list.length, 2);
    A.boardSetPick(S.boardSets.list[0].id);
    same(S.boards, mine); same(S.settings, myLook);
    A.boardSample('nope');
    assert.strictEqual(S.boardSets.list.length, 2);
    while (S.boardSets.list.length < M.BOARD_LIMIT.sets) A.boardSetNew(false);
    const at = S.boardSets.active;
    A.boardSample(X.BOARD_SAMPLES[1].id);
    assert.strictEqual(S.boardSets.active, at);

    const now = new Date(2026, 11, 27, 23, 59);
    for (const [d, want] of [['2026-12-27', 0], ['2026-12-28', 1], ['2027-01-01', 5], ['2026-12-26', -1], ['', null], ['2026-13-40', null]]) {
      assert.strictEqual(X.boardDaysLeft(X.boardDate(d), now), want, d);
    }
    const it = M.boardItem({ type: 'count', text: '见面', date: '2027-03-01' });
    same(M.boardItem(plain(it)), it); assert.strictEqual(it.date, '2027-03-01');
  }
  {
    const u = 704, z = u / 900;
    for (const [ratio, [rw, rh]] of Object.entries(M.BOARD_SHARE)) { const f = M.boardFrame(ratio, u); near(f.w / f.h, rw / rh); assert.ok(f.h - 36 >= u - 1e-9, ratio); }
    const f = M.boardFrame('9:16', u), w = f.w - 56, h = f.h - 36 - .82 * u - 36;
    const pages = M.BOARD_SAMPLES.flatMap(s => s.pages.map(([, rows]) => rows.map(r => ({ shape: r[1], w: r[3], h: r[4], r: r[7] }))));
    pages.push(M.defaultBoards().list[0].items, Array(M.BOARD_LIMIT.items || 24).fill({ shape: 'square', w: 220, h: 180, r: 0 }), []);
    for (const items of pages) {
      const spans = items.map(it => M.boardSpan(it, { z })), { s, pos } = M.boardPack(spans, w, h, 22);
      const boxes = pos.map((p, i) => [p.cx - spans[i].bw * s / 2, p.cy - spans[i].bh * s / 2, p.cx + spans[i].bw * s / 2, p.cy + spans[i].bh * s / 2]);
      if (items.length && items.length < 12) assert.ok(s >= .7, '倍率过小 ' + s);
      boxes.forEach((a, i) => {
        assert.ok(a[0] >= -.5 && a[1] >= -.5 && a[2] <= w + .5 && a[3] <= h + .5, '便签出框');
        boxes.slice(i + 1).forEach(c => assert.ok(a[2] <= c[0] + .5 || c[2] <= a[0] + .5 || a[3] <= c[1] + .5 || c[3] <= a[1] + .5, '便签重叠'));
      });
      if (items.length) console.log('  9:16', items.length, 'notes, scale', s.toFixed(2));
    }
  }
  for (const [ratio, [rw, rh]] of Object.entries(M.BOARD_SHARE))
    for (const area of [{ width: 2560, height: 1392 }, { width: 1080, height: 1872 }, { width: 800, height: 432 }])
      for (const sf of [1, 1.5, 2]) {
        const [s, m, l] = ['s', 'm', 'l'].map(k => M.sideSize(ratio, k, area, sf));
        for (const v of [s, m, l]) assert.ok(v.width * rh === v.height * rw && v.width <= area.width && v.height <= area.height && v.width > 0, ratio);
        assert.ok(s.width <= m.width && m.width <= l.width, ratio);
        assert.ok(l.width + rw > area.width || l.height + rh > area.height, ratio + ' 大档没贴满');
      }
  {
    Object.assign(S, { boards: M.defaultBoards(), boardSets: null, boardLoaded: true, boardEdit: false });
    Object.assign(ctx, { innerWidth: 432, innerHeight: 768, app: { querySelector: () => null } });
    const items = () => [S.boards, S.boards.side].flatMap(b => b?.list || []).flatMap(p => p.items);
    const main = plain(S.boards);
    S.side.on = true;
    A.boardEdit(true); assert.ok(S.boardEdit && S.boards.side);
    assert.strictEqual(new Set(items().map(i => i.id)).size, items().length, '主副两份 id 重号');
    A.boardEdit(false); same(S.boards, main);
    A.boardEdit(true);
    const first = M.activeBoard().items[0].id;
    A.boardTone(first, 'ink'); A.boardEdit(false);
    assert.ok(S.boards.side, '改过就留下');
    same({ ...S.boards, side: undefined }, { ...main, side: undefined });
    const side = plain(S.boards.side);
    S.side.on = false; A.boardEdit(true); A.boardTone(S.boards.list[0].items[1].id, 'ink'); A.boardEdit(false);
    same(S.boards.side, side);
    same(M.parseBoards(plain(S.boards)), S.boards);
    same(vm.runInContext('boardClone', ctx)(S.boards).side.list.length, side.list.length);
    S.side.on = true;
    A.boardMoodToday(); const mood = S.boardSel;
    assert.ok(mood); A.boardText(mood, '好天'); A.boardMood(mood, 'joy'); A.boardEdit(false);
    A.boardMoodToday(); assert.strictEqual(S.boardSel, mood); A.boardEdit(false);
    const it = () => items().find(i => i.id === mood), at916 = plain(it().at['9:16']);
    S.side.ratio = '1:1'; A.boardEdit(true); assert.ok(!it().at['1:1'], '窗口还是旧比例时不记'); A.boardEdit(false);
    Object.assign(ctx, { innerWidth: 720, innerHeight: 720 }); A.boardEdit(true); assert.ok(it().at['1:1']); A.boardEdit(false); same(it().at['9:16'], at916);
    S.side.ratio = '9:16'; Object.assign(ctx, { innerWidth: 432, innerHeight: 768 });
    same(M.parseBoards(plain(S.boards)), S.boards);
    A.boardEdit(true); A.boardDelete(mood); A.boardEdit(false);
    const n = items().length;
    A.boardMoodToday(); A.boardEdit(false); assert.strictEqual(items().length, n);
    A.boardEdit(true); const pg = M.activeBoard(), keep = pg.items, one = keep[0];
    pg.items = Array.from({ length: M.BOARD_LIMIT.items || 24 }, (_, i) => ({ ...one, id: 'full' + i, type: 'key' }));
    S.boardSel = 'full0'; A.boardMoodToday(); assert.strictEqual(S.boardSel, null); pg.items = keep; A.boardEdit(false);
    A.boardEdit(true); A.boardPageAdd(); const to = S.boards.side.active;
    A.boardPageTurn(S.boards.side.list[0].id);
    const mv = M.activeBoard().items[0].id;
    A.boardItemNext(mv); assert.ok(S.boards.side.list[1].items.some(i => i.id === mv) && to); A.boardEdit(false);
    A.boardReset(); assert.ok(S.boards.side, '恢复默认不动副屏');
    A.boardSideDrop(); assert.ok(!S.boards.side);
    A.boardEdit(true); A.boardTone(M.activeBoard().items[0].id, 'ink');
    S.side.ratio = '1:1'; Object.assign(ctx, { innerWidth: 720, innerHeight: 720 });
    S.view = 'look'; assert.strictEqual(vm.runInContext('boardSideFit', ctx)(), false);
    S.view = 'board'; assert.ok(M.activeBoard().items.every(i => !i.at?.['1:1']));
    A.boardSetNew(true); assert.strictEqual(S.boardEdit, false);
    A.boardSetDelete(); S.side.ratio = '9:16';
    S.side.on = false;
  }
  const put = [];
  const scr = x => ({ position: { x, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1, workArea: { position: { x, y: 0 }, size: { width: 1920, height: 1032 } } });
  const list = [scr(0), scr(1920)];
  class Pt { constructor(x, y) { Object.assign(this, { x, y }); } }
  Object.assign(ctx, { TAURI: { window: { availableMonitors: async () => list, primaryMonitor: async () => list[0], PhysicalPosition: Pt, PhysicalSize: Pt } }, win: { setPosition: async p => put.push([p.x, p.y]), setSize: async () => { } } });
  const mw = fs.readFileSync(path.join(__dirname, '../../src/core/mini-window.js'), 'utf8');
  vm.runInContext(mw.slice(mw.indexOf('const sideMonitorAt'), mw.indexOf('async function captureSidePos')), ctx);
  vm.runInContext('winIntoArea = async () => {}', ctx);
  const fit = async (x, y, pick) => { Object.assign(S.side, { x, y }); await ctx.sideFit(pick); return put.pop(); };
  same(await fit(100, 50, list[0]), [100, 50]);
  same(await fit(2000, 60, list[1]), [2000, 60]);
  same(await fit(100, 50), [100, 50]);
  assert.ok((await fit(100, 50, list[1]))[0] > 1920, '换屏应在新屏居中');
  assert.ok((await fit(null, null, list[0]))[0] > 100, '首次应居中');
  const adj = () => S.bgAdjust = { view: 'board' };
  for (const on of [true, false]) { adj(); A.boardEdit(on); assert.strictEqual(S.bgAdjust, null); }
  adj(); A.boardMoodToday(); assert.strictEqual(S.bgAdjust, null);
  A.boardEdit(false);
  {
    assert.ok(M.BOARD_KEYS.share && M.BOARD_PANEL.tool.includes("share"));
    const src = fs.readFileSync(path.join(__dirname, "../../src/core/persist.js"), "utf8").split("\n").filter(l => /share(Ratio|Caption)/.test(l)).join("\n");
    for (const [r, c, wr, wc] of [[undefined, undefined, "9:16", true], ["1:1", false, "1:1", false], ["toString", "no", "9:16", true]]) {
      const P = vm.createContext({ S: { settings: { shareRatio: r, shareCaption: c } }, BOARD_SHARE: M.BOARD_SHARE });
      vm.runInContext(src, P);
      same(P.S.settings, { shareRatio: wr, shareCaption: wc });
    }
    const log = [], H = vm.createContext({
      window: {}, Bus: { on() {}, emit() {} }, app: { addEventListener() {}, querySelector: () => null }, addEventListener() {},
      S: { settings: { shareRatio: "1:1", shareCaption: true } }, I18N: {}, tr: zh => zh, render() {}, renderNow() {}, savePersist() {},
      document: { createElement: () => ({}), activeElement: null, body: {}, querySelector: () => null },
      invoke: async (c, a) => { log.push(c + ":" + a.to); if (H.openFails) throw "打不开"; },
    });
    const look = fs.readFileSync(path.join(__dirname, "../../src/skins/bookmark/board-look.js"), "utf8");
    vm.runInContext(look.slice(look.indexOf("let _bkShotBusy"), look.indexOf("const BK_LOOK_FILTER")), H);
    let done;
    H.bkShotRun = (ratio, caption) => (log.push("copy:" + ratio + ":" + caption), new Promise((ok, no) => { done = { ok, no }; }));
    const go = async (to, fail) => {
      log.length = 0; H.S.share = { msg: "" };
      const first = H.bkShareGo(to);
      await H.bkShareGo("x"); await H.bkShareGo(to);
      fail ? done.no("复制失败") : done.ok();
      await first;
      return H.S.share.msg;
    };
    assert.match(await go("x"), /按 Ctrl\+V/); same(log, ["copy:1:1:true", "share_open:x"]);
    assert.strictEqual(await go("wechat", true), "复制失败"); same(log, ["copy:1:1:true"]);
    assert.match(await go("copy"), /按 Ctrl\+V/); same(log, ["copy:1:1:true"]);
    H.openFails = true;
    assert.strictEqual(await go("facebook"), "图已复制，浏览器没打开");
    assert.match(await go("wechat"), /没找到微信/);
    assert.match(H.bkShareCaptionCss(414, 736), /\.bd-disc\{scale:/);
    for (const [w, h] of [[720, 720], [800, 500]]) assert.doesNotMatch(H.bkShareCaptionCss(w, h), /bd-disc/);
  }
  const rs = fs.readFileSync(path.join(__dirname, '../../src/skins/bookmark/render.js'), 'utf8');
  const from = rs.indexOf("window.addEventListener('keydown'"), log = [];
  let esc;
  Object.assign(ctx, { window: { addEventListener: (_, f) => { esc = f; } }, bkBgAdjust: () => log.push('adj') });
  vm.runInContext(rs.slice(from, rs.indexOf("Bus.on('progress'", from)), ctx);
  Object.assign(ctx.A = {}, { closeAddMenu: () => log.push('menu'), closeEq: () => log.push('eq'), closeQueue: () => log.push('queue') });
  Object.assign(S, { view: 'board', mini: false, menu: {}, plMenu: {}, albMenu: {}, np: {}, edit: {}, plPick: {} });
  ctx.bkShareClose = () => log.push("share");
  for (const open of [{ share: {} }, { addMenu: { open: true } }, { eqOpen: true }, { queueOpen: true }, {}]) {
    Object.assign(S, { share: null, addMenu: {}, eqOpen: false, queueOpen: false, bgAdjust: {} }, open);
    esc({ key: 'Escape' });
  }
  same(log, ['share', 'menu', 'eq', 'queue', 'adj']);
  console.log('board.check: OK');
})().catch(e => { console.error(e); process.exit(1); });
