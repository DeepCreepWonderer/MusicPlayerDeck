function parseLyrics(txt) {
  const re = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const timed = [];
  const plain = [];
  let synced = false;
  for (const line of txt.split(/\r?\n/)) {
    re.lastIndex = 0;
    const times = [];
    let m;
    while ((m = re.exec(line))) {
      const ff = m[3] ? parseInt((m[3] + '00').slice(0, 3)) : 0;
      times.push(parseInt(m[1]) * 60 + parseInt(m[2]) + ff / 1000);
    }
    const text = line.replace(re, '').replace(/\[[^\]]*\]/g, '').replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim();
    if (times.length) { synced = true; for (const t of times) timed.push({ t, text }); }
    else if (text) plain.push({ t: null, text });
  }
  if (synced) return { synced: true, lines: timed.filter(l => l.text).sort((a, b) => a.t - b.t) };
  return { synced: false, lines: plain };
}
function shiftLyrics(data, sec) {
  if (!data.synced || !sec) return data;
  for (const l of data.lines) l.t = Math.max(0, l.t + sec);
  return data;
}
function reloadLyrics() {
  S._lyric = null;
  S._lyricPath = null;
  const c = cur();
  if (c) loadLyrics(c.path); else Bus.emit('lyrics-render');
}
async function loadLyrics(path) {
  if (S._lyric && S._lyric.path === path) { Bus.emit('lyrics-render'); pushDeskLyric(true); lyricSync(); return; }
  S._lyricPath = path;
  let info = null;
  try { info = await invoke('get_lyrics_ex', { path, allowUser: !!S.settings.onlineLyrics }); } catch (e) { }
  if (S._lyricPath !== path) return;
  const off = (info && info.user && info.offset_ms) || 0;
  S._lyric = { path, data: shiftLyrics(parseLyrics((info && info.text) || ''), off / 1000), user: !!(info && info.user), source: (info && info.source) || null, hasFallback: !!(info && info.has_fallback), offset: off, ver: ++S._lyricVer };
  Bus.emit('lyrics-render');
  pushDeskLyric(true);
  lyricSync();
}
function lyricIndexAt(ly, pos) {
  if (ly.synced) {
    let idx = 0;
    for (let i = 0; i < ly.lines.length; i++) { if (pos >= ly.lines[i].t) idx = i; else break; }
    return idx;
  }
  const n = ly.lines.length;
  const per = (S.dur / 1000 || n * 3) / n;
  return Math.max(0, Math.min(n - 1, Math.floor(pos / per)));
}
const DESK_SIZES = [24, 30, 38, 46];
const DESK_COLORS = ['', '#FFFFFF', '#1F1C19', '#F2C14E', '#5AA9F0', '#5CBF7A'];
function pushDeskLyric(force) {
  if (!S.settings.deskLyric) return;
  const c = cur();
  const ly = c && S._lyric && S._lyric.path === c.path ? S._lyric.data : null;
  let text = '', next = '', idx = -3;
  if (ly && ly.lines.length) {
    idx = lyricIndexAt(ly, posNow() / 1000);
    text = ly.lines[idx] ? ly.lines[idx].text : '';
    next = ly.lines[idx + 1] ? ly.lines[idx + 1].text : '';
  } else {
    idx = -2;
    text = c ? c.title : '';
  }
  if (!force && idx === S._deskIdx) return;
  S._deskIdx = idx;
  TAURI.event.emit('desk-lyric', { text, next, title: c ? c.title : '', artist: c ? c.artist : '', accent: themeAccent(S.settings, coverAccent).hex, dark: !!S.settings.bkDark, font: S.settings.bkFont, lang: S.settings.lang, lock: S.settings.deskLock, size: S.settings.deskSize, color: S.settings.deskColor }).catch(() => { });
}
let _lyRaf = 0;
function lyricPage() { return !uiAsleep && S.view === 'now' && !S.mini && S._lyric && S._lyric.data.lines.length; }
function lyricSync() {
  Bus.emit('lyrics-line');
  if (!_lyRaf && (lyricPage() || S.settings.deskLyric)) _lyRaf = requestAnimationFrame(lyricTick);
}
function lyricTick() {
  _lyRaf = 0;
  const page = lyricPage();
  if (page) Bus.emit('lyrics-progress', posNow());
  if (S.settings.deskLyric) pushDeskLyric(false);
  if (!_lyRaf && S.playing && (page || S.settings.deskLyric)) _lyRaf = requestAnimationFrame(lyricTick);
}
