const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const noop = () => { };
let synced = 0;
const ctx = vm.createContext({
  S: { settings: {}, libQuery: '', libTab: 'songs', playScope: null, scopeRef: null, overrides: {}, tracks: [], playlists: [], currentPlaylist: null, current: -1 },
  window: {}, document: { getElementById: noop, querySelector: noop }, TAURI: { event: { listen: async () => { } } }, console, setTimeout, clearTimeout, tr: zh => zh, norm: q => (q || '').trim().toLowerCase(),
  VL: { mem: {}, inst: {}, top: {} }, savePersist: noop, syncNextIfChanged: noop, syncNext: () => { synced++; }, render: noop,
});
const src = f => fs.readFileSync(path.join(__dirname, '../../src/core', f), 'utf8').replace(/\r\n/g, '\n');
vm.runInContext(src('library.js'), ctx);
vm.runInContext(src('session.js').match(/^function scopeFromRef\(.*?^\}/ms)[0], ctx);
const act = n => src('actions.js').match(new RegExp('^  ' + n + '\\(.*?^  \\},', 'ms'))[0];
vm.runInContext('var A = ({' + act('setLibSort') + act('setPlSort') + act('reorder') + '})', ctx);
const { S, A } = ctx;
const T = (p, title, artist, album, duration_ms) => ({ path: p, title, artist, album, duration_ms });
S.tracks = [T('1', 'C', 'Bob', 'Zoo', 300), T('2', 'A', 'Bob', 'Zoo', 0), T('3', 'B', 'Amy', 'Moon', 100), T('4', 'D', '', '', 200), T('5', 'E', 'Cat', 'Ant', 50)];
Object.assign(S.settings, { songSort: 'title', songDir: 'asc', albumSort: 'title', albumDir: 'asc', artistSort: 'name', artistDir: 'asc' });
const ids = list => list.map(t => t.path).join('');
const songs = (by, dir) => { S.settings.songSort = by; S.settings.songDir = dir; return ids(ctx.libSongs('')); };

assert.equal(songs('title', 'asc'), '23145');
assert.equal(songs('title', 'desc'), '54132');
assert.equal(songs('artist', 'asc'), '32154');
assert.equal(songs('album', 'asc'), '53214');
assert.equal(songs('album', 'desc'), '21354', '没有专辑的始终在最后，同专辑内仍按歌名升序');
assert.equal(songs('duration', 'asc'), '53412', '没有时长的始终在最后');
assert.equal(songs('duration', 'desc'), '14352');

const names = list => list.map(a => a.title).join();
const before = names(ctx.albums());
const albs = (by, dir) => { S.settings.albumSort = by; S.settings.albumDir = dir; return names(ctx.libAlbums()); };
assert.equal(albs('title', 'desc'), 'Zoo,Moon,Ant,未知专辑');
assert.equal(albs('artist', 'asc'), 'Moon,Zoo,Ant,未知专辑');
assert.equal(albs('count', 'desc').split(',')[0], 'Zoo');
assert.equal(names(ctx.albums()), before, '别处共用的专辑顺序不能变');
S.libQuery = 'o';
albs('title', 'desc');
const all = ctx.sortedAlbums().map(a => a.key), some = ctx.libAlbums().map(a => all.indexOf(a.key));
assert.ok(some.length > 1 && some.every((n, i) => !i || n > some[i - 1]), '搜索结果是整列的有序子集（唱片架定位靠它）');
S.libQuery = '';

const fixed = ctx.artistGroups('').map(g => g.name).join();
S.settings.artistSort = 'count'; S.settings.artistDir = 'desc';
assert.equal(ctx.libArtists('').map(g => g.name).filter(n => n !== '未知艺术家').join(), 'Bob,Amy,Cat', '同数按名字');
S.settings.artistSort = 'name';
assert.equal(ctx.libArtists('').map(g => g.name).join(), 'Cat,Bob,Amy,未知艺术家');
assert.equal(ctx.artistGroups('').map(g => g.name).join(), fixed);

songs('title', 'asc');
S.playScope = ['2', '3', '1', '4', '5']; S.scopeRef = null;
A.setLibSort('title'); assert.equal(S.playScope.join(''), '54132');
A.setLibSort('duration'); assert.equal(S.settings.songDir, 'asc'); assert.equal(S.playScope.join(''), '53412');
S.playScope = ['4', '1']; S.scopeRef = { t: 'files' };
A.setLibSort('title'); assert.equal(S.playScope.join(''), '41', '从外部打开的几首不变');
S.libTab = 'artists'; S.playScope = ['5', '1']; S.scopeRef = { t: 'lib', tab: 'artists', q: '' };
A.setLibSort('count'); assert.equal(S.settings.artistDir, 'desc'); assert.equal(S.playScope.slice(0, 2).sort().join(''), '12');
S.libTab = 'songs'; const keep = S.playScope; A.setLibSort('artist'); assert.equal(S.playScope, keep);

const P = { id: 'p1', tracks: ['4', '1', 'gone', '2', '5', '3'] }, Q = { id: 'p2', tracks: ['5', '3', '1'] };
S.playlists = [P, Q]; S.currentPlaylist = 'p1'; S.current = 0;
const hand = P.tracks.join(), pl = (p, q) => ctx.plPaths(p, q || '').join('');
S.playScope = ctx.plPaths(P, ''); S.scopeRef = { t: 'pl', id: 'p1' };
assert.equal(pl(P), '41253');
A.setPlSort('title'); assert.equal(pl(P), '23145'); assert.equal(S.playScope.join(''), '23145'); assert.equal(synced, 1, '下一首要重报');
A.setPlSort('title'); assert.equal(pl(P), '54132');
A.setPlSort('duration'); assert.equal(pl(P), '53412', '换键回到升序，没有时长的在最后');
A.setPlSort('duration'); assert.equal(pl(P), '14352');
A.setPlSort('artist'); assert.equal(pl(P), '32154'); assert.equal(pl(P, 'bob'), '21', '搜索结果也按排序');
A.reorder('song', '3', '4', true); assert.equal(P.tracks.join(), hand, '排序中不能拖');
assert.equal(pl(Q), '531');
P.tracks.push('6'); S.tracks.push(T('6', 'AA', 'Abe', 'Q', 10)); ctx.libChanged(); assert.equal(pl(P), '632154', '新加的歌进到该在的位置');
P.tracks.pop(); S.tracks.pop(); ctx.libChanged();
const was = S.playScope, n = synced; S.currentPlaylist = 'p2';
A.setPlSort('title'); assert.equal(pl(Q), '315'); assert.equal(S.playScope, was, '在播的是另一个歌单'); assert.equal(synced, n);
S.currentPlaylist = 'p1'; A.setPlSort(''); assert.equal(pl(P), '41253'); assert.equal(S.playScope.join(''), '41253'); assert.ok(!('sort' in P || 'dir' in P));
A.reorder('song', '3', '4', false); assert.equal(pl(P), '34125');
P.sort = 'constructor'; assert.equal(pl(P), '34125', '认不得的排序当自定义');
console.log('library.check OK');
