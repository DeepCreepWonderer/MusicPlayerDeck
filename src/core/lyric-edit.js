const LY_SKIN = { html: null };
const LY_ERR = {
  offline: '没有网络连接，请检查网络后重试', timeout: '请求超时，请稍后重试', error: '搜索失败，请稍后重试', none: '没有找到匹配的歌词',
  io: '文件无法读取', bad_file: '请选择 .lrc 或 .txt 文件', too_large: '文件过大', encoding: '无法识别文件编码', empty: '文件里没有歌词', too_many_lines: '歌词行数过多',
  denied: '保存失败', save: '保存失败', noline: '请先输入歌词',
};
const LY_OFF_MAX = 60000;
let _lyGen = 0;
let _lyAutoGen = 0;
let _lyChain = Promise.resolve();

function lyClampOff(ms) { return Math.max(-LY_OFF_MAX, Math.min(LY_OFF_MAX, ms)); }
function lyFmtOff(ms) { return `${ms > 0 ? '+' : ''}${(ms / 1000).toFixed(1)}s`; }
function lyOpenState(path) {
  const t = trackOf(path) || {};
  return {
    open: true, path, view: 'home', title: t.title || '', artist: t.artist || '', album: t.album || '', durMs: t.duration_ms || 0,
    qTitle: t.title || '', qArtist: t.artist || '', busy: false, err: '', items: [], draft: null, user: false, userSynced: false, userOff: 0, hasFallback: false, confirm: false,
    raw: '', sync: { lines: [], idx: 0, offset: 0 },
  };
}
function lyDraftOffset() {
  const L = S.ly, d = L.draft;
  if (!d) return 0;
  return d.from === 'sync' ? L.sync.offset : d.offset;
}
function lyDraftRows(d) {
  if (!d.synced || !d.offset) return d.rows;
  return d.rows.map(r => ({ t: r.t == null ? null : Math.max(0, r.t + d.offset / 1000), text: r.text }));
}
async function lyRunAuto(draft, refS) {
  if (!draft.synced) return;
  const gen = ++_lyAutoGen, path = S.ly.path, t = trackOf(path);
  draft.auto = 'pending';
  let r = null;
  try { r = await invoke('lyrics_auto_offset', { path, lrc: draft.lrc, refDurationS: refS > 0 ? refS : null, localMs: (t && t.duration_ms) || 0 }); } catch (e) { r = null; }
  if (gen !== _lyAutoGen || !S.ly.open || S.ly.draft !== draft) return;
  if (r && r.applied && r.offset_ms) { draft.offset = lyClampOff(r.offset_ms); draft.auto = 'applied'; draft.autoMs = draft.offset; }
  else draft.auto = 'none';
  lyRefresh();
}
function lyPushOffset(path, ms) {
  _lyChain = _lyChain
    .then(() => invoke('set_lyrics_offset', { path, offsetMs: ms }))
    .catch(() => false)
    .then(ok => {
      if (ok) { lyAfterChange(path); return; }
      if (S.ly.open && S.ly.path === path) { S.ly.err = LY_ERR.save; lyRefresh(); }
    });
}
function lyRootHtml() { return S.ly && S.ly.open && LY_SKIN.html ? `<div id="ly-root">${LY_SKIN.html()}</div>` : ''; }
function lyRefresh(focusSel) {
  renderPendingNow();
  const root = document.getElementById('ly-root');
  if (!root || !S.ly.open || !LY_SKIN.html) { render(); return; }
  keepFocus(() => { root.innerHTML = LY_SKIN.html(); translateDom(root); });
  const box = root.querySelector('[data-ly-scroll]'), cu = root.querySelector('[data-ly-cur]');
  if (box && cu) box.scrollTop = Math.max(0, cu.offsetTop - box.clientHeight / 2 + cu.clientHeight / 2);
  if (focusSel) { const f = root.querySelector(focusSel); if (f) f.focus(); }
}
function lySyncPlay() {
  const b = document.querySelector('#ly-root [onclick="A.lyPlayPause()"]');
  if (b) b.textContent = S.playing ? tr('暂停', 'Pause') : tr('播放', 'Play');
}
function lyPos() {
  return Math.max(0, posNow());
}
function lyFmtT(sec) {
  const s = Math.max(0, sec), cs = Math.round(s * 100);
  const m = Math.floor(cs / 6000), r = cs - m * 6000;
  return `${String(m).padStart(2, '0')}:${String(Math.floor(r / 100)).padStart(2, '0')}.${String(r % 100).padStart(2, '0')}`;
}
function lyBuildLrc() {
  const sy = S.ly.sync;
  return sy.lines.map(l => `[${lyFmtT(Math.max(0, l.t + sy.offset) / 1000)}]${l.text}`).join('\n');
}
function lyDraftFrom(lrc, source, from, extra) {
  const rows = parseLyrics(lrc);
  return Object.assign({ lrc, source, from, synced: rows.synced, count: rows.lines.length, rows: rows.lines.slice(0, 300), more: Math.max(0, rows.lines.length - 300), offset: 0, auto: 'none', autoMs: 0 }, extra || {});
}
function lyAfterChange(path) {
  if (S._lyric && S._lyric.path === path) S._lyric = null;
  const c = cur();
  if (c && c.path === path) loadLyrics(path);
}
function lyOwnInfo() {
  const L = S.ly, p = L.path;
  if (S._lyric && S._lyric.path === p) { L.user = !!S._lyric.user; L.hasFallback = !!S._lyric.hasFallback; L.userSynced = L.user && S._lyric.data.synced; L.userOff = S._lyric.offset || 0; return; }
  invoke('get_lyrics_ex', { path: p, allowUser: true }).then(r => {
    if (S.ly.open && S.ly.path === p && r) {
      S.ly.user = !!r.user; S.ly.hasFallback = !!r.has_fallback; S.ly.userOff = r.offset_ms || 0;
      S.ly.userSynced = !!r.user && parseLyrics(r.text || '').synced;
      if (S.ly.view === 'home') lyRefresh();
    }
  }).catch(() => { });
}
function lyEnsurePlaying() {
  const c = cur(), p = S.ly.path;
  if (!c || c.path !== p) { A.play(p); return; }
  seekTo(0);
  if (!S.playing) A.togglePlay();
}

const LyricActions = {
  lyOpen(path) {
    if (!S.settings.onlineLyrics || !path || !trackOf(path)) return;
    S.menu = { open: false, path: null };
    S.ly = lyOpenState(path);
    lyOwnInfo();
    render();
  },
  lyClose() { _lyGen++; S.ly = { open: false }; render(); },
  lyView(v) { S.ly.view = v; S.ly.err = ''; S.ly.confirm = false; lyRefresh(v === 'search' ? '#ly-q-title' : (v === 'paste' ? '#ly-raw' : null)); },
  lyField(k, v) { S.ly[k] = v; },
  async lySearch() {
    const L = S.ly;
    if (L.busy) return;
    const title = (L.qTitle || '').trim();
    if (!title) { L.err = LY_ERR.noline; lyRefresh(); return; }
    const gen = ++_lyGen;
    L.busy = true; L.err = ''; L.items = [];
    lyRefresh();
    let r = null;
    try { r = await invoke('lyrics_search', { title, artist: (L.qArtist || '').trim(), album: L.album || '', durationMs: L.durMs || 0 }); } catch (e) { r = { status: 'error', items: [] }; }
    if (gen !== _lyGen || !S.ly.open) return;
    L.busy = false;
    const st = r && r.status ? r.status : 'error';
    if (st !== 'ok') L.err = LY_ERR[st] || LY_ERR.error;
    else if (!r.items.length) L.err = LY_ERR.none;
    else L.items = r.items;
    lyRefresh();
  },
  lyPick(i) {
    const it = S.ly.items[i];
    if (!it) return;
    S.ly.draft = lyDraftFrom(it.lrc, 'lrclib', 'search', { label: `${it.title}${it.artist ? ' - ' + it.artist : ''}` });
    S.ly.view = 'preview';
    S.ly.err = '';
    lyRunAuto(S.ly.draft, it.duration_s);
    lyRefresh();
  },
  async lyImport() {
    let f;
    try { f = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('选择歌词文件', 'Choose a lyrics file'), filters: [{ name: 'LRC', extensions: ['lrc', 'txt'] }] }); } catch (e) { return; }
    if (!f || !S.ly.open) return;
    const path = S.ly.path;
    try {
      const r = await invoke('read_lrc_file', { path: f });
      if (!S.ly.open || S.ly.path !== path) return;
      S.ly.draft = lyDraftFrom(r.text, 'file', 'file', { label: String(f).split(/[\\/]/).pop() });
      S.ly.view = 'preview'; S.ly.err = '';
      lyRunAuto(S.ly.draft, 0);
    } catch (e) {
      if (!S.ly.open) return;
      S.ly.err = LY_ERR[String(e)] || LY_ERR.io;
    }
    lyRefresh();
  },
  lyPaste() {
    const L = S.ly;
    if (!L.raw && S._lyric && S._lyric.path === L.path && S._lyric.data.lines.length) L.raw = S._lyric.data.lines.map(l => l.text).join('\n');
    L.view = 'paste'; L.err = '';
    lyRefresh('#ly-raw');
  },
  lyRaw(v) { S.ly.raw = v; },
  lyStartSync() {
    const L = S.ly;
    const el = document.getElementById('ly-raw');
    if (el) L.raw = el.value;
    const lines = (L.raw || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 2000).map(text => ({ text, t: null }));
    if (!lines.length) { L.err = LY_ERR.noline; lyRefresh(); return; }
    L.sync = { lines, idx: 0, offset: 0 };
    L.view = 'sync'; L.err = '';
    lyEnsurePlaying();
    lyRefresh();
  },
  lyTap() {
    const L = S.ly, sy = L.sync;
    if (!L.open || L.view !== 'sync' || sy.idx >= sy.lines.length) return;
    const prev = sy.idx > 0 ? sy.lines[sy.idx - 1].t : 0;
    sy.lines[sy.idx].t = Math.max(prev, Math.round(lyPos()));
    sy.idx++;
    lyRefresh();
  },
  lyUndo() {
    const L = S.ly, sy = L.sync;
    if (!L.open || L.view !== 'sync' || sy.idx <= 0) return;
    sy.idx--;
    sy.lines[sy.idx].t = null;
    seekTo(sy.idx > 0 ? sy.lines[sy.idx - 1].t : 0);
    lyRefresh();
  },
  lyReplay() { seekTo(0); if (!S.playing) A.togglePlay(); lyRefresh(); },
  lyPlayPause() { A.togglePlay(); },
  lyOffset(dir) {
    const L = S.ly;
    if (L.view === 'preview' && L.draft && L.draft.from !== 'sync') {
      if (L.draft.auto === 'pending') return;
      L.draft.offset = lyClampOff(L.draft.offset + dir * 100);
      lyRefresh();
      return;
    }
    L.sync.offset += dir * 100;
    if (L.view === 'preview' && L.draft && L.draft.from === 'sync') L.draft = lyDraftFrom(lyBuildLrc(), 'manual', 'sync');
    lyRefresh();
  },
  lyAdjust(dir) {
    const L = S.ly;
    if (!L.user || !L.userSynced) return;
    L.userOff = lyClampOff(L.userOff + dir * 100);
    lyPushOffset(L.path, L.userOff);
    lyRefresh();
  },
  lyFinish() {
    const L = S.ly, sy = L.sync;
    if (sy.idx < sy.lines.length) return;
    L.draft = lyDraftFrom(lyBuildLrc(), 'manual', 'sync');
    L.view = 'preview';
    lyRefresh();
  },
  lySeekRow(t) { const c = cur(); if (c && c.path === S.ly.path && S.ly.draft && S.ly.draft.synced && typeof t === 'number' && isFinite(t)) seekTo(Math.max(0, t * 1000)); },
  lyBack() {
    const L = S.ly;
    L.err = '';
    L.view = L.draft && L.draft.from === 'sync' ? 'sync' : (L.draft && L.draft.from === 'search' ? 'search' : 'home');
    L.draft = null;
    lyRefresh();
  },
  async lySave() {
    const L = S.ly, d = L.draft;
    if (!d || L.busy || d.auto === 'pending') return;
    const path = L.path;
    L.busy = true; lyRefresh();
    try {
      await invoke('save_user_lyrics', { path, draft: { lrc: d.lrc, source: d.source, offset_ms: d.from === 'sync' ? 0 : d.offset } });
    } catch (e) {
      if (S.ly.open) { S.ly.busy = false; S.ly.err = LY_ERR[String(e)] || LY_ERR.save; lyRefresh(); }
      return;
    }
    S.ly = { open: false };
    lyAfterChange(path);
    render();
  },
  lyAskRestore() { S.ly.confirm = true; lyRefresh(); },
  lyCancelRestore() { S.ly.confirm = false; lyRefresh(); },
  async lyRestore() {
    const path = S.ly.path;
    let ok = false;
    try { ok = await invoke('delete_user_lyrics', { path }); } catch (e) { ok = false; }
    if (!S.ly.open) return;
    if (!ok) { S.ly.confirm = false; S.ly.err = LY_ERR.save; lyRefresh(); return; }
    S.ly = { open: false };
    lyAfterChange(path);
    render();
  },
};

window.addEventListener('keydown', e => {
  if (!S.ly || !S.ly.open || S.ly.view !== 'sync') return;
  const el = e.target;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) LyricActions.lyTap(); }
  else if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) LyricActions.lyUndo(); }
}, true);
window.addEventListener('keyup', e => {
  if (!S.ly || !S.ly.open || S.ly.view !== 'sync') return;
  if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
function lyGuard() {
  const L = S.ly;
  if (!L || !L.open || L.view !== 'sync') return;
  const c = cur();
  if (c && c.path === L.path) return;
  L.view = 'paste'; L.err = '';
}
