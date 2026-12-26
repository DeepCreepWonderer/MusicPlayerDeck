const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sent = [];
let status = {};
const noop = () => { };
const ctx = vm.createContext({
  S: { tracks: [{ path: 'a', duration_ms: 200000 }, { path: 'b', duration_ms: 200000 }], current: -1, view: 'board', recent: [], counts: {}, queue: [], repeat: 'off', shuffle: false, volume: 70, settings: {}, outInfo: {}, pos: 0, dur: 0 },
  performance, console, tr: zh => zh, window: {}, document: {},
  invoke: async (cmd, args) => { sent.push([cmd, args]); return cmd === 'status' ? status : null; },
  savePersist: noop, saveSession: noop, render: noop, patchState: noop, updateProgress: noop, flashNote: noop, loadLyrics: noop, renderPendingNow: noop, flushPendingTrackOps: noop, sessionWatch: noop,
  libIndex: () => ({ idx: new Map([['a', 0], ['b', 1]]) }), libSongs: () => ctx.S.tracks, songSortKey: () => '', smartPaths: () => null,
  rordActive: () => false,
});
ctx.cur = () => ctx.S.tracks[ctx.S.current];
ctx.idxOf = p => ctx.S.tracks.findIndex(t => t.path === p);
ctx.trackOf = p => ctx.S.tracks[ctx.idxOf(p)];
const load = f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core', f), 'utf8'), ctx, { filename: f });
['playback.js', 'status-poll.js', 'drag.js'].forEach(load);
const session = fs.readFileSync(path.join(__dirname, '../../src/core/session.js'), 'utf8').replace(/\r\n/g, '\n');
for (const re of [/^function posNow\(.*?^\}/ms, /^function livePos.*$/m, /^function startRestored\(.*?^\}/ms]) vm.runInContext(session.match(re)[0], ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core/audio.js'), 'utf8'), ctx);
ctx.Bus = { emit: noop };
vm.runInContext('var togglePlay = ({' + fs.readFileSync(path.join(__dirname, '../../src/core/actions.js'), 'utf8').match(/^  togglePlay\(\) \{.*?^  \},/ms)[0] + '}).togglePlay', ctx);
const { S } = ctx;
const G = vm.runInContext('gaplessSt', ctx);

const poll = async st => {
  status = { play_seq: G.playSent, gapless_seq: G.gseq, path: S.tracks[S.current].path, dur_ms: 200000, pos_ms: 1000, playing: true, open_failed: false, exclusive: false, bit_perfect: false, out_desc: '', ...st };
  S._toggleAt = -1e9; S._seekAt = -1e9; vm.runInContext('_pollSkip = 3', ctx);
  await ctx.poll();
};
const plays = () => sent.filter(c => c[0] === 'play');
const lastStart = () => plays().at(-1)[1].start;
const finish = async () => { S.repeat = 'off'; S.playScope = null; await poll({ playing: false, pos_ms: 200000 }); assert.ok(S._ending && !S.playing); };

(async () => {
  ctx.playIndex(1, false);
  await poll({ playing: false });
  await poll({ pos_ms: 10 });
  assert.strictEqual(S.counts.b, undefined);
  await poll(); await poll();
  ctx.togglePlay(); ctx.togglePlay(); await poll();
  assert.strictEqual(S.counts.b, 1);

  await finish();
  ctx.togglePlay();
  assert.strictEqual(lastStart(), 0);
  assert.ok(S.playing && !S._ending);
  await poll();
  assert.strictEqual(S.counts.b, 2);

  await finish();
  ctx.seekTo(50000);
  await poll({ playing: false, pos_ms: 200000 });
  assert.strictEqual(S.pos, 50000);
  ctx.togglePlay();
  assert.strictEqual(lastStart(), 50000);

  S.counts = {};
  ctx.playIndex(1, false);
  await poll({ playing: false, open_failed: true, pos_ms: 200000 });
  assert.ok(S._ending && !S.playing);
  const n = plays().length;
  ctx.togglePlay();
  assert.strictEqual(plays().length, n + 1);
  await poll({ playing: false, open_failed: true });
  assert.strictEqual(S.counts.b, undefined);

  S.counts = {}; S.repeat = 'one';
  ctx.playIndex(0, false);
  await poll();
  for (let i = 1; i <= 2; i++) await poll({ gapless_seq: i });
  await poll();
  assert.strictEqual(S.counts.a, 3);

  const key = k => ctx.ringKey({ key: k, preventDefault: noop, stopPropagation: noop });
  S.playing = true; S.dur = 200000;
  key('End'); assert.strictEqual(S.pos, 200000);
  key('Home'); assert.strictEqual(S.pos, 0);
  S.playing = false;
  key('End'); assert.strictEqual(S.pos, 198500);
  ctx.A = {};
  const grab = (f, re) => fs.readFileSync(path.join(__dirname, '../../src', f), 'utf8').replace(/\r\n/g, '\n').match(re)[0];
  vm.runInContext('A.playNext = ({' + grab('core/actions.js', /^  playNext\(.*$/m) + '}).playNext', ctx);
  S.queue = ['a']; S._queueVer = 0; S.repeat = 'off';
  ctx.A.playNext('b');
  assert.deepStrictEqual([...S.queue], ['b', 'a']);
  assert.strictEqual(ctx.resolveNext(true).path, 'b');
  S.queue = [];

  vm.runInContext(grab('skins/bookmark/now-playing.js', /^function bkLyricSeek\(.*?^\}/ms), ctx);
  S.playing = true;
  S._lyric = { path: ctx.cur().path, data: { synced: true, lines: [{ t: -0.5 }, { t: 12.3401 }, { t: 999 }] } };
  ctx.bkLyricSeek(1); assert.strictEqual(S.pos, 12341);
  ctx.bkLyricSeek(0); assert.strictEqual(S.pos, 0);
  ctx.bkLyricSeek(2); assert.strictEqual(S.pos, 200000);
  S._lyric.data.synced = false;
  ctx.bkLyricSeek(1); assert.strictEqual(S.pos, 200000);
  ctx.seekTo(44080.5); assert.deepStrictEqual([sent.at(-1)[0], sent.at(-1)[1].ms], ['seek', 44081]);

  vm.runInContext(grab('skins/bookmark/render.js', /^let _wheelAcc.*?^\}/ms), ctx);
  const wheel = (dy, on = '.bd-stage') => ctx.bkWheelVol({ wheelDeltaY: dy, target: { closest: q => q.split(', ').includes(on) ? { querySelector: noop } : null } });
  S.volume = 50;
  wheel(120); assert.strictEqual(S.volume, 55);
  wheel(-240); assert.strictEqual(S.volume, 45);
  wheel(12); assert.strictEqual(S.volume, 45);
  wheel(12); assert.strictEqual(S.volume, 46);
  wheel(120, '.bd-pan'); S.boardEdit = true; wheel(120); assert.strictEqual(S.volume, 46);
  S.boardEdit = false; wheel(-12000); assert.strictEqual(S.volume, 0);

  vm.runInContext("var FREQS = Array(10).fill('');", ctx);
  S.eqSaved = []; S.eqBands = Array(10).fill(3);
  ctx.eqSave(' 夜听 '); ctx.eqSave('');
  assert.deepStrictEqual([...S.eqSaved].map(e => e.name), ['夜听', '我的曲线 1']);
  ctx.setEqBand(0, 9); assert.strictEqual(S.eqPreset, '自定义');
  assert.strictEqual(S.eqSaved[0].bands[0], 3);
  ctx.eqSave('夜听'); assert.strictEqual(S.eqSaved.length, 2); assert.strictEqual(S.eqSaved[0].bands[0], 9);
  const good = { name: 'x', bands: Array(10).fill(99) };
  const ps = ctx.parseEqSaved([null, { name: '' }, { name: 'y', bands: [1] }, good, good]);
  assert.strictEqual(ps.length, 1); assert.strictEqual(ps[0].bands[9], 12);
  assert.strictEqual(ctx.parseEqSaved(undefined).length, 0);
  let touched = 0, min = false;
  const z = vm.createContext({
    S: { mini: false, _miniHidden: false, dur: 0, view: 'board' },
    document: { addEventListener: noop, querySelectorAll: () => { touched++; return []; }, documentElement: { classList: { toggle: noop } } },
    win: { isMinimized: async () => min }, Bus: { emit: noop }, marqueeSync: noop, cur: () => null, fmt: () => '',
    ResizeObserver: class { }, TAURI: { event: { listen: async () => { } } }, invoke: async () => { }, requestAnimationFrame: noop,
  });
  z.updateProgress = () => z.tickSync();
  for (const f of ['spectrum.js', 'ticker.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../../src/core', f), 'utf8'), z, { filename: f });
  vm.runInContext('Spec.want = () => true', z);
  min = true; await z.winMinSync(); z.tickSync();
  assert.strictEqual(touched, 0); assert.strictEqual(z.specWant(), false);
  min = false; await z.winMinSync();
  assert.strictEqual(touched, 1); assert.strictEqual(z.specWant(), true);
  z.S._miniHidden = true; z.uiSleepSync(); z.tickSync();
  assert.strictEqual(touched, 1); assert.strictEqual(z.specWant(), false);
  const libSrc = fs.readFileSync(path.join(__dirname, '../../src/core/library.js'), 'utf8').replace(/\r\n/g, '\n');
  const fulls = [];
  const lib = vm.createContext({ S: { folders: [] }, authorizeFolder: async () => true, savePersist: noop, samePath: (a, b) => a === b, scanFolders: async (silent, full) => { fulls.push(full); } });
  vm.runInContext(libSrc.match(/^async function addFolderByPath\(.*?^\}/ms)[0], lib);
  await lib.addFolderByPath('d'); await lib.addFolderByPath('d');
  assert.deepStrictEqual(fulls, [false, true]);
  assert.ok(libSrc.includes("invoke('scan_folder', { path: pl.src, full: true })"));
  assert.ok(libSrc.includes("invoke('scan_folders', { paths: S.folders, scanId, full })"));
  assert.ok(/invoke\('scan_files', \{ paths: filesSnap,[^}]*\bfull \}/.test(libSrc));
  console.log('playback check ok');
})().catch(e => { console.error(e); process.exit(1); });
