function applyPersistData(d) {
  if (d.favorites) S.favorites = new Set(d.favorites);
  if (d.favAlbums) S.favAlbums = new Set(d.favAlbums);
  if (d.hiddenTracks) S.hiddenTracks = d.hiddenTracks;
  if (d.hidden) S._migrateHidden = new Set(d.hidden);
  if (d.playlists && d.ver >= 2) { S.playlists = d.playlists; S.plSeq = d.plSeq || S.plSeq; }
  if (d.settings) Object.assign(S.settings, d.settings, themeFields(d.settings));
  S.settings.deck = parseDeck(S.settings.deck);
  if (S.settings.output === '系统默认') S.settings.output = '';
  if (S.settings.albumView === 'crate') S.settings.albumView = 'spine';
  if (!['list', 'spine'].includes(S.settings.albumView)) S.settings.albumView = 'grid';
  if (S.settings.shelfView !== 'crate') S.settings.shelfView = 'grid';
  if (!MINI_SIZES.includes(S.settings.miniSize)) S.settings.miniSize = MINI_SIZES[0];
  S.settings.deskLock = S.settings.deskLock === true;
  if (!Object.keys(BOARD_SHARE).includes(S.settings.shareRatio)) S.settings.shareRatio = '9:16';
  S.settings.shareCaption = S.settings.shareCaption !== false;
  if (!['off', 'battery', 'always'].includes(S.settings.powerSave)) S.settings.powerSave = 'battery';
  if (!DESK_SIZES.includes(S.settings.deskSize)) S.settings.deskSize = 30;
  if (!DESK_COLORS.includes(S.settings.deskColor)) S.settings.deskColor = '';
  for (const c of Object.values(LIB_SORTS)) {
    if (!c.keys.includes(S.settings[c.by])) S.settings[c.by] = c.keys[0];
    if (S.settings[c.dir] !== 'desc') S.settings[c.dir] = 'asc';
  }
  if (typeof d.volume === 'number') { S.volume = d.volume; S.lastVol = d.volume || 70; }
  if (typeof d.lastVol === 'number' && d.lastVol > 0) S.lastVol = d.lastVol;
  if (d.repeat === 'off' || d.repeat === 'all' || d.repeat === 'one') S.repeat = d.repeat;
  if (d.eqBands) { S.eqBands = d.eqBands; S.eqPreset = d.eqPreset || '自定义'; }
  S.eqSaved = parseEqSaved(d.eqSaved);
  if (typeof d.balance === 'number') S.balance = d.balance;
  if (d.overrides) S.overrides = d.overrides;
  if (Array.isArray(d.folders)) { S.folders = d.folders; S._foldersFromPersist = true; }
  else if (d.lastFolder) { S.folders = [d.lastFolder]; S._foldersFromPersist = true; }
  S.files = Array.isArray(d.files) ? d.files.filter(f => typeof f === 'string') : [];
  if (Array.isArray(d.recent)) S.recent = d.recent;
  if (d.counts) S.counts = d.counts;
  S.boards = parseBoards(d.boards);
  S.boardSets = parseBoardSets(d.boardSets);
  if (d.session && typeof d.session === 'object') S._session = d.session;
}

function buildPersistData() {
  return {
    schemaVer: 1, ver: 2,
    favorites: [...S.favorites], favAlbums: [...S.favAlbums], hiddenTracks: S.hiddenTracks, playlists: S.playlists, plSeq: S.plSeq,
    settings: S.settings, volume: S.volume, lastVol: S.lastVol, repeat: S.repeat, eqBands: S.eqBands, eqPreset: S.eqPreset, eqSaved: S.eqSaved,
    balance: S.balance, overrides: S.overrides, folders: S.folders, files: S.files,
    recent: S.recent, counts: S.counts, boards: S.boards, boardSets: S.boardSets,
  };
}

function syncBootCache() {
  try {
    const { bkAccent, bkAccentHex, bkDark, bkMode, bkDarkFrom, bkDarkTo, bkFont, lang, deskLock, deskSize, deskColor } = S.settings;
    const accent = themeAccent(S.settings, coverAccent).hex;
    localStorage.setItem('hifi_boot', JSON.stringify({ settings: { bkAccent, bkAccentHex, bkDark, bkMode, bkDarkFrom, bkDarkTo, bkFont, accent, lang, deskLock, deskSize, deskColor } }));
  } catch (e) { }
}

async function loadSession() {
  let ss = null;
  try { ss = await invoke('load_session'); } catch (e) { ss = null; }
  if (ss && typeof ss === 'object') S._session = ss;
  else if (S._session) _queueWrite('save_session', S._session);
  const w = S._session && S._session.win;
  if (w && w.w >= MIN_WIN_W && w.h >= MIN_WIN_H) S._normSize = { w: w.w, h: w.h };
  const m = S._session && S._session.mini;
  if (m && Number.isInteger(m.x) && Number.isInteger(m.y)) S._miniPos = { x: m.x, y: m.y };
  const d = S._session && S._session.side, xy = v => !!v && Number.isInteger(v.x) && Number.isInteger(v.y);
  if (d && BOARD_SHARE[d.ratio] && ['s', 'm', 'l'].includes(d.size)) {
    S.side = { on: d.on === true, ratio: d.ratio, size: d.size, top: d.top === true, ...(xy(d) ? { x: d.x, y: d.y } : { x: null, y: null }), from: xy(d.from) ? { x: d.from.x, y: d.from.y, max: d.from.max === true } : null };
  }
}
async function loadPersist() {
  await loadPrefsFile();
  await loadSession();
}
async function loadPrefsFile() {
  let disk = null;
  try { disk = await invoke('load_prefs'); } catch (e) { disk = null; }
  if (disk) { applyPersistData(disk); S.boardLoaded = true; syncBootCache(); return; }

  let raw = null;
  try { raw = localStorage.getItem('hifi'); } catch (e) { raw = null; }
  if (!raw) { syncBootCache(); return; }
  let legacy = null;
  try { legacy = JSON.parse(raw); } catch (e) { legacy = null; }
  if (!legacy) { syncBootCache(); return; }

  applyPersistData(legacy);
  syncBootCache();
  try {
    const backedUp = await invoke('backup_prefs_migration', { raw });
    if (!backedUp) return;
    await invoke('save_prefs', { data: buildPersistData() });
    try { localStorage.removeItem('hifi'); } catch (e) { }
  } catch (e) { }
}

let _saveTimer = null, _sessTimer = null, _writeChain = Promise.resolve();
function _queueWrite(cmd, data) {
  _writeChain = _writeChain.then(() => invoke(cmd, { data }).then(() => true, () => false));
  return _writeChain;
}
function flushSessionNow() {
  if (_sessTimer) { clearTimeout(_sessTimer); _sessTimer = null; }
  return _queueWrite('save_session', sessionSnapshot());
}
function flushSaveNow() {
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  const saved = _queueWrite('save_prefs', buildPersistData());
  return flushSessionNow().then(() => saved);
}
function savePersist() {
  syncBootCache();
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => { _saveTimer = null; flushSaveNow(); }, 300);
}
function saveSession() {
  if (_saveTimer) return;
  if (_sessTimer) clearTimeout(_sessTimer);
  _sessTimer = setTimeout(() => { _sessTimer = null; flushSessionNow(); }, 300);
}
