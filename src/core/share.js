const noteErr = e => flashNote(tr(String(e), I18N[e] || String(e)));
const shareName = s => (s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().replace(/[. ]+$/, '') || 'MPDeck';
const M3U_FILTER = ext => [{ name: tr('M3U 歌单', 'M3U playlist'), extensions: ext }];

async function libPathsOf(paths) {
  const index = () => new Map(S.tracks.map(t => [normPath(t.path), t.path]));
  let idx = index();
  const rest = paths.filter(p => !idx.has(normPath(p)));
  if (rest.length) { await addFilesByPaths(rest); idx = index(); }
  return [...new Set(paths.map(p => idx.get(normPath(p))).filter(Boolean))];
}

let _openReady = false, _openT = null;
function openSoon(ms = 300) { clearTimeout(_openT); if (_openReady) _openT = setTimeout(openFiles, ms); }
function openStart() { _openReady = true; openSoon(); }
async function openFiles() {
  if (S.view === 'scanning') return openSoon(500);
  const files = await invoke('take_open_files').catch(() => []);
  if (!files.length) return;
  const got = await libPathsOf(files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
  if (!got.length) return flashNote(tr('打不开这个文件', 'Cannot open this file'));
  playPaths(got);
}
function playPaths(got, scoped) {
  S.playScope = scoped || got.length > 1 ? got : null; S.scopeRef = S.playScope && { t: 'files' };
  playIndex(idxOf(got[0]), false);
}

function dropExpand(items, tracks) {
  const known = new Map(tracks.map(t => [normPath(t.path), t.path]));
  return [...new Set(items.flatMap(it => (it.dir
    ? tracks.filter(t => underFolder(normPath(t.path), normPath(it.path))).map(t => t.path)
    : known.get(normPath(it.path)) || [])))];
}
let _dropChain = Promise.resolve();
function dropOpen(items) { _dropChain = _dropChain.then(() => playDropped(items)).catch(e => console.error(e)); }
async function dropIdle() { while (!_openReady || S.view === 'scanning') await new Promise(r => setTimeout(r, 200)); }
async function playDropped(items) {
  await dropIdle();
  for (const { path, dir } of items) {
    if (!dir || S.folders.some(f => samePath(f, path) || underFolder(path, f))) continue;
    const ok = await addFolderByPath(path);
    await dropIdle();
    if (!ok || !S.folders.some(f => samePath(f, path))) return;
  }
  const files = items.filter(it => !it.dir).map(it => it.path);
  if (files.length) await libPathsOf(files);
  const got = dropExpand(items, S.tracks);
  if (!got.length) return flashNote(tr('没有可播放的歌', 'Nothing to play'));
  playPaths(got, items.some(it => it.dir));
}

function lookData(images) {
  activeBoard();
  const { imgV, limgV, ...deck } = S.settings.deck;
  const strip = b => ({ ...b, list: b.list.map(p => ({ ...p, items: p.items.filter(it => it.type !== 'mood') })) });
  const boards = strip(S.boards);
  if (boards.side) boards.side = strip(boards.side);
  const used = new Set([boards, boards.side].flatMap(b => b?.list || []).flatMap(p => p.items).map(it => it.ref));
  return {
    look: {
      app: 'MPDeck', v: 1, deck, accent: S.settings.bkAccent, dark: S.settings.bkDark, accentHex: S.settings.bkAccentHex,
      mode: S.settings.bkMode, darkFrom: S.settings.bkDarkFrom, darkTo: S.settings.bkDarkTo, font: S.settings.bkFont,
      boards: JSON.parse(JSON.stringify(boards, (k, v) => (k === 'img' ? undefined : v))),
      lists: Object.fromEntries(S.playlists.filter(p => used.has(p.id)).map(p => [p.id, p.name])),
    },
    images: images.filter(k => deck[k] === 'img'),
  };
}
function lookParse(raw) {
  const boards = raw && raw.v === 1 && raw.boards && raw.boards.v === 2 ? parseBoards(raw.boards) : null;
  if (!boards || !raw.deck || typeof raw.deck !== 'object') return null;
  const lists = raw.lists && typeof raw.lists === 'object' ? raw.lists : {};
  const images = ['bg', 'label'].filter(k => Array.isArray(raw.images) && raw.images.includes(k));
  let lost = 0;
  delete boards.legacy;
  boards.list = boards.list.slice(0, BOARD_LIMIT.pages);
  if (!boards.list.some(p => p.id === boards.active)) boards.active = boards.list[0].id;
  if (boards.side) {
    boards.side = boardCopy(boards.side);
    boards.side.list = boards.side.list.slice(0, BOARD_LIMIT.pages);
    if (!boards.side.list.some(p => p.id === boards.side.active)) boards.side.active = boards.side.list[0].id;
  }
  for (const p of [...boards.list, ...(boards.side?.list || [])]) {
    p.items = p.items.slice(0, BOARD_LIMIT.items).filter(it => {
      delete it.img;
      if (it.type === 'mood') return false;
      if (it.type !== 'playlist') return true;
      const mine = boardHas(lists, it.ref) && S.playlists.find(x => x.name === lists[it.ref]);
      if (mine) it.ref = mine.id; else lost++;
      return !!mine;
    });
  }
  const { imgV, limgV, bgX, bgY, bgZ } = S.settings.deck;
  const theme = themeFields({ bkAccent: raw.accent, bkAccentHex: raw.accentHex, bkDark: raw.dark === true, bkMode: raw.mode, bkDarkFrom: raw.darkFrom, bkDarkTo: raw.darkTo, bkFont: raw.font });
  return {
    boards, images, lost, deck: { ...parseDeck({ bgX, bgY, bgZ, ...raw.deck }), imgV, limgV },
    theme, accent: theme.bkAccent, dark: theme.bkDark,
  };
}

const ShareActions = {
  async importM3u() {
    let path, r;
    try {
      path = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('导入 M3U 歌单', 'Import M3U playlist'), filters: M3U_FILTER(['m3u8', 'm3u']) });
      if (!path) return;
      r = await invoke('read_m3u', { path });
    } catch (e) { return noteErr(e); }
    const all = new Set(r.paths.map(normPath)).size + r.missing;
    const tracks = await libPathsOf(r.paths);
    if (!tracks.length) return flashNote(tr('歌单里的歌都没找到', 'None of the songs were found'));
    const id = 'p' + S.plSeq++;
    S.playlists.push({ id, name: r.name, tracks });
    S.currentPlaylist = id; S.view = 'playlist'; S.plQuery = ''; clearSel();
    savePersist(); render();
    const miss = Math.max(0, all - tracks.length);
    flashNote(tr(`已导入 ${tracks.length} 首`, `Imported ${tracks.length} songs`) + (miss ? tr(`，${miss} 首没找到`, `, ${miss} not found`) : ''));
  },
  async exportM3u(id) {
    const p = S.playlists.find(x => x.id === id);
    const items = plPaths(p, '').map(trackOf).map(t => ({ path: t.path, title: t.title || '', artist: t.artist || '', ms: Math.round(t.duration_ms || 0) }));
    if (!items.length) return flashNote(tr('歌单里没有歌', 'This playlist is empty'));
    try {
      const path = await TAURI.dialog.save({ title: tr('导出 M3U 歌单', 'Export M3U playlist'), defaultPath: shareName(p.name) + '.m3u8', filters: M3U_FILTER(['m3u8']) });
      if (!path) return;
      await invoke('save_m3u', { path, items });
      flashNote(tr(`已导出 ${items.length} 首`, `Exported ${items.length} songs`));
    } catch (e) { noteErr(e); }
  },
  openDefaultApps() { invoke('open_default_apps').catch(noteErr); },
};
