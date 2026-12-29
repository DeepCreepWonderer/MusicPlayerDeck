const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const log = { notes: [], play: [], add: [] };
let reply = {}, picked = null;
const lib = p => ({ path: p });
const ctx = vm.createContext({
  S: { playlists: [], boards: null, side: { on: false }, tracks: [], plSeq: 1, view: 'board', settings: { deck: null, bkAccent: 'clay', bkDark: false } },
  savePersist() { }, render() { }, clearSel() { }, clearTimeout, setTimeout, tr: zh => zh, I18N: {}, posNow: () => 0, seekTo() { },
  flashNote: s => log.notes.push(s), normPath: p => p.toLowerCase().replace(/\//g, '\\'),
  invoke: async c => { if (reply[c] instanceof Error) throw reply[c].message; return reply[c]; },
  TAURI: { dialog: { open: async () => picked } },
  addFilesByPaths: async ps => { log.add.push([...ps]); for (const p of ps) if (!p.includes('坏')) ctx.S.tracks.push(lib(p)); },
  underFolder: (p, d) => p.toLowerCase().startsWith(d.toLowerCase().replace(/[\\/]+$/, '') + '\\'),
  idxOf: p => ctx.S.tracks.findIndex(t => t.path === p), playIndex: (i, now) => log.play.push([ctx.S.tracks[i].path, now]),
  BK_ACCENTS: [['clay'], ['indigo']],
});
const src = f => fs.readFileSync(path.join(__dirname, '../../src', f), 'utf8');
for (const f of ['core/theme.js', 'core/board.js', 'core/deck.js', 'core/share.js']) vm.runInContext(src(f), ctx, { filename: f });
const M = vm.runInContext('({ dropExpand, lookData, lookParse, openFiles, ShareActions, deckDefaults, shareName, defaultBoards, BOARD_LIMIT, accentVars, themeAccent, themeContrast, themeFields, isDarkAt, nextSwitchMs })', ctx);
const { S } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));

(async () => {
  const ver = /APP_VERSION = '([^']+)'/.exec(src('core/constants.js'))[1];
  for (const f of ['../package.json', '../src-tauri/tauri.conf.json']) assert.strictEqual(JSON.parse(src(f)).version, ver, f);
  assert.ok(src('../src-tauri/Cargo.toml').includes(`version = "${ver}"`));

  S.settings.deck = M.deckDefaults();
  S.boards = { v: 2, active: 'p1', list: [{ id: 'p1', name: 'a', items: [{ id: 'i1', type: 'photo', img: 'abc' }] }] };
  const shared = M.lookData([]).look;
  assert.ok(!JSON.stringify(shared).includes('abc') && S.boards.list[0].items[0].img === 'abc');
  shared.boards.list[0].items[0].img = 'abc';
  assert.ok(!('img' in M.lookParse(plain(shared)).boards.list[0].items[0]));
  S.boards = null;

  S.boards = { v: 2, active: 'p1', list: [{ id: 'p1', name: 'a', items: [{ id: 'i1', type: 'mood', text: '秘密', date: '2026-12-28', mood: 'joy' }, { id: 'i2', type: 'clock' }] }],
    side: { active: 's1', list: [{ id: 's1', name: 'a', items: [{ id: 'si1', type: 'mood', text: '副屏秘密', date: '2027-01-02' }, { id: 'si3', type: 'photo', img: 'abc' }] }] } };
  const exported = JSON.stringify(M.lookData([]).look);
  assert.ok(!/秘密|2026-12-28|2027-01-02|mood|abc/.test(exported), exported);
  assert.strictEqual(S.boards.list[0].items.length, 2);
  const back = M.lookParse(JSON.parse(exported)).boards;
  assert.deepStrictEqual([back.list[0].items.length, back.side.list[0].items.length], [1, 1]);
  S.boards = null;

  S.settings.deck = { ...M.deckDefaults(), arm: 'curve', plat: 'marble' };
  S.boards = { v: 2, active: 'p1', list: [{ id: 'p1', name: 'a', items: [{ id: 'i1', type: 'clock', deco: 'pin' }, { id: 'i2', type: 'clock', deco: 'x"><img>' }] }] };
  const dressed = M.lookParse(plain(M.lookData([]).look));
  assert.deepStrictEqual(plain([dressed.deck.arm, dressed.deck.plat, dressed.boards.list[0].items.map(i => i.deco || '')]), ['curve', 'marble', ['pin', '']]);
  S.boards = null;

  S.settings.deck = { ...M.deckDefaults(), bg: 'img', imgV: 3, limgV: 2, blur: 12 };
  S.playlists = [{ id: 'p1', name: '晚上', tracks: [] }, { id: 'p2', name: '跑步', tracks: [] }, { id: 'p3', name: 'constructor', tracks: [] }];
  const out = plain(M.lookData(['bg', 'label']));
  assert.deepStrictEqual(out.images, ['bg']);
  assert.ok(!('imgV' in out.look.deck));
  const refs = b => b.list.flatMap(p => p.items).filter(it => it.type === 'playlist').map(it => it.ref);
  const n1 = refs(out.look.boards).filter(r => r === 'p1').length, all = refs(out.look.boards).length;
  assert.ok(n1 > 0 && all > n1);
  const raw = () => plain({ ...out.look, images: out.images });
  S.playlists = [{ id: 'p9', name: '晚上', tracks: [] }]; S.settings.deck = { ...M.deckDefaults(), imgV: 7 };
  const got = plain(M.lookParse(raw()));
  assert.deepStrictEqual(refs(got.boards), Array(n1).fill('p9'));
  assert.strictEqual(got.lost, all - n1);
  assert.strictEqual(got.deck.imgV, 7); assert.strictEqual(got.deck.blur, 12);

  for (const bad of [null, 1, 'x', [], {}, { v: 1 }, { ...raw(), v: 2 }, { ...raw(), deck: null }, { ...raw(), boards: { v: 1, list: [] } }, { ...raw(), boards: { v: 2, list: [] } }, { ...raw(), boards: { v: 2, list: [null, 3] } }]) assert.strictEqual(M.lookParse(bad), null);
  const evil = raw();
  Object.assign(evil, { accent: '"><img>', dark: 'yes', images: 'bg', lists: null });
  evil.deck.solid = 'url(http://x)'; evil.deck.anim = 'x'; evil.deck.dim = 1e9;
  evil.boards.list[0].items[0].id = "');alert(1)//";
  evil.boards.list[0].items.push({ type: 'key', action: '__proto__' }, { type: 'playlist', ref: 'constructor' });
  const e = plain(M.lookParse(evil));
  assert.deepStrictEqual([e.accent, e.dark, e.images, e.deck.solid, e.deck.anim, e.deck.dim], ['clay', false, [], '#5B4636', 'arm', 70]);
  assert.ok(e.boards.list.every(p => p.items.every(it => /^[a-z0-9]+$/.test(it.id))) && refs(e.boards).length === 0);
  const big = raw(), it = { type: 'now' };
  big.boards.list = Array.from({ length: 40 }, () => ({ name: 'x', items: Array(200).fill(it) }));
  const g = M.lookParse(big).boards;
  assert.ok(g.list.length === M.BOARD_LIMIT.pages && g.list.every(p => p.items.length === M.BOARD_LIMIT.items) && g.list.some(p => p.id === g.active));

  S.tracks = [lib('C:\\歌\\2.mp3')];
  reply = { take_open_files: ['c:/歌/2.mp3'] }; await M.openFiles();
  assert.deepStrictEqual(log.play.pop(), ['C:\\歌\\2.mp3', false]); assert.strictEqual(S.playScope, null); assert.strictEqual(log.add.length, 0);
  reply = { take_open_files: ['C:\\歌\\10.mp3', 'C:\\歌\\2.mp3', 'C:\\歌\\1.mp3'] }; await M.openFiles();
  assert.deepStrictEqual(plain(S.playScope), ['C:\\歌\\1.mp3', 'C:\\歌\\2.mp3', 'C:\\歌\\10.mp3']); assert.strictEqual(log.play.pop()[0], 'C:\\歌\\1.mp3');
  reply = { take_open_files: ['C:\\坏.mp3'] }; await M.openFiles();
  assert.ok(!log.play.length && log.notes.pop() === '打不开这个文件');

  picked = 'C:\\a.m3u8'; S.playlists = [];
  reply = { read_m3u: { name: '我的', paths: ['C:\\歌\\10.mp3', 'C:\\新.mp3', 'C:\\歌\\1.mp3', 'C:\\坏2.mp3'], missing: 1 } };
  await M.ShareActions.importM3u();
  assert.deepStrictEqual(plain(S.playlists), [{ id: 'p1', name: '我的', tracks: ['C:\\歌\\10.mp3', 'C:\\新.mp3', 'C:\\歌\\1.mp3'] }]);
  assert.strictEqual(log.notes.pop(), '已导入 3 首，2 首没找到');
  reply = { read_m3u: { name: '空', paths: [], missing: 4 } }; await M.ShareActions.importM3u();
  assert.ok(S.playlists.length === 1 && log.notes.pop() === '歌单里的歌都没找到');
  reply = { read_m3u: new Error('文件太大') }; await M.ShareActions.importM3u();
  assert.strictEqual(log.notes.pop(), '文件太大');
  assert.strictEqual(M.shareName('a/b:c. '), 'a b c'); assert.strictEqual(M.shareName('...'), 'MPDeck');
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  for (const dark of [false, true]) {
    const paper = rgb(dark ? '#332D25' : '#EAE3D5');
    for (let n = 0; n < 17 ** 3; n++) {
      const hex = '#' + [n % 17, (n / 17 | 0) % 17, n / 289 | 0].map(v => (v * 15).toString(16).padStart(2, '0')).join('');
      const v = M.accentVars(hex, dark), c = rgb(v.accent);
      assert.ok(M.themeContrast(rgb(v.ink), c) >= 4.5, 'ink ' + hex);
      assert.ok(M.themeContrast(c, mix(paper, c, dark ? .16 : .12)) >= 3 && M.themeContrast(c, paper) >= 3, 'accent ' + hex);
    }
  }
  assert.strictEqual(M.accentVars('#2F4858', false).accent, '#2f4858');
  const at = (h, m) => new Date(2026, 0, 5, h, m);
  for (const [h, m, want] of [[18, 59, false], [19, 0, true], [0, 0, true], [6, 59, true], [7, 0, false], [12, 0, false]]) assert.strictEqual(M.isDarkAt(at(h, m), '19:00', '07:00'), want, h + ':' + m);
  assert.deepStrictEqual([M.isDarkAt(at(8, 0), '08:00', '17:00'), M.isDarkAt(at(17, 0), '08:00', '17:00'), M.isDarkAt(at(8, 0), '08:00', '08:00')], [true, false, false]);
  assert.strictEqual(M.nextSwitchMs(at(18, 59), '19:00', '07:00'), 60000);
  assert.strictEqual(M.nextSwitchMs(at(19, 0), '19:00', '07:00'), 12 * 3600000);
  assert.strictEqual(M.nextSwitchMs(at(19, 0), '08:00', '08:00'), 0);
  const look = m => { const t = plain(M.themeFields(m)); return [t.bkMode, t.bkDark]; };
  assert.deepStrictEqual([look({ bkDark: true }), look({ bkDark: false }), look({}), look({ bkMode: 'light', bkDark: true })], [['dark', true], ['light', false], ['light', false], ['light', false]]);
  assert.deepStrictEqual(plain(M.themeFields({ bkAccent: 'constructor', bkAccentHex: 'red;}', bkMode: 'x', bkDarkFrom: '24:00', bkDarkTo: 7, bkFont: 'Arial', bkDark: 'yes' })),
    { bkAccent: 'clay', bkAccentHex: '#A63D2A', bkMode: 'light', bkDarkFrom: '19:00', bkDarkTo: '07:00', bkFont: '', bkDark: false });
  assert.strictEqual(M.themeAccent({ bkAccent: 'cover', bkDark: true }, '').hex, M.accentVars('#D9895F', true).accent);
  assert.strictEqual(M.themeAccent({ bkAccent: 'indigo', bkDark: true }, '').hex, '#8FB1C6');
  Object.assign(S.settings, { bkAccent: 'custom', bkAccentHex: '#ffee88', bkMode: 'auto', bkDarkFrom: '20:30', bkDarkTo: '06:00', bkFont: 'kai', bkDark: true });
  assert.deepStrictEqual(plain(M.lookParse(plain({ ...M.lookData([]).look, images: [] })).theme),
    { bkAccent: 'custom', bkAccentHex: '#ffee88', bkMode: 'auto', bkDarkFrom: '20:30', bkDarkTo: '06:00', bkFont: 'kai', bkDark: true });
  const songs = ['C:\\Music\\a.mp3', 'C:\\Music\\sub\\b.mp3', 'C:\\Music2\\c.mp3'].map(lib);
  const drop = (...items) => plain(M.dropExpand(items.map(([p, dir]) => ({ path: p, dir })), songs));
  assert.deepStrictEqual(drop(['c:\\music2\\C.mp3', false], ['c:\\MUSIC', true], ['C:\\Music\\a.mp3', false], ['C:\\none.mp3', false]), [songs[2].path, songs[0].path, songs[1].path]);
  console.log('share.check: OK');
})().catch(e => { console.error(e); process.exit(1); });
