const BD_ICON = {
  lib: 'M4 4v16M9 4v16M14 5l5 15',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  prev: 'M18 6v12l-9-6zM6 6v12',
  next: 'M6 6v12l9-6zM18 6v12',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM16 16l5 5',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  list: 'M6 3h12v18l-6-4-6 4z',
  now: 'M9 18V6l10-2v12M9 18a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0M19 16a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0',
  fav: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z',
  theme: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  turn: 'M17 17L7 7M7 15V7h8',
  lyric: 'M4 6h16M4 12h11M4 18h7',
  queue: 'M4 6h16M4 12h10M4 18h10M18 12v7M18 12l3 1.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01',
  text: 'M5 6h14M12 6v13M9 19h6',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5l3 2',
  count: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15h6',
  accent: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
};
Object.assign(BD_ICON, {
  crate: 'M3 9h18l-2 11H5zM6 9V5M10 9V4M14 9V4M18 9V5',
  phones: 'M4 17v-4a8 8 0 0 1 16 0v4M4 14h3v6H4zM17 14h3v6h-3z',
  speaker: 'M6 3h12v18H6zM12 11a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM12 7h.01',
  moon: 'M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z',
  brush: 'M20 4L10 14M10 14c-3-1-5 1-5 3s-1 3-2 3c4 1 9 0 9-4 0-1-1-2-2-2z',
  layouts: 'M4 4h7v9H4zM15 4h5v5h-5zM15 13h5v7h-5zM4 17h7v3H4z',
  camera: 'M4 7h4l2-3h4l2 3h4v13H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
  share: 'M12 15V4M8 8l4-4 4 4M5 12v8h14v-8',
});
const BD_KEY_ICON = {
  musiclib: 'lib', favorites: 'fav', playlists: 'list', search: 'search', now: 'now', prev: 'prev', next: 'next',
  crate: 'crate', spine: 'lib', crossfeed: 'phones', exclusive: 'speaker', sleep: 'moon', dark: 'theme', accent: 'accent', look: 'brush', layouts: 'layouts', shot: 'camera', share: 'share',
};
const BD_KEY_BK = { recent: 'clock', mostplayed: 'bar', settings: 'gear', draw: 'shuffle', eq: 'eq', desk: 'deskLyric' };
const BD_KEY_ON = {
  crossfeed: () => S.settings.crossfeed, exclusive: () => S.settings.exclusive,
  desk: () => S.settings.deskLyric, dark: () => S.settings.bkDark, sleep: () => S.sleep.until > 0,
};
const BD_ARC = 'M-27.96-41.45A50 50 0 0 1 37.16 33.46';

function bkBdIc(n) { return `<svg class="bd-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${BD_ICON[n]}"/></svg>`; }
function bkBoardKeyName(a) { const zh = BOARD_KEYS[a]; return Array.isArray(zh) ? tr(...zh) : I18N[zh] ? zh : tr(zh, I18N_ATTR[zh]); }
function bkBoardKeyIcon(a) {
  return BD_KEY_BK[a] ? BK_ICON[BD_KEY_BK[a]] : bkBdIc(a === 'toggle' ? (S.playing ? 'pause' : 'play') : BD_KEY_ICON[a]);
}
function bkBoardKey(a) {
  if (a === 'prev' || a === 'next') bkMiniSkip(a === 'prev' ? -1 : 1);
  else if (['musiclib', 'playlists', 'search'].includes(a)) bkShelfOpen(a === 'search');
  else if (a === 'crate' || a === 'draw') {
    S.settings.shelfView = 'crate'; savePersist();
    bkShelfOpen();
    if (a === 'draw' && S.playlists.length) bkCrateDraw();
  } else if (a === 'spine') {
    S.currentAlbum = null; S.libTab = 'albums';
    A.go('musiclib'); A.setAlbumView('spine');
  } else if (a === 'eq') A.openEq();
  else if (a === 'crossfeed') A.toggleCrossfeed();
  else if (a === 'exclusive') A.toggleExclusive();
  else if (a === 'desk') A.toggleDeskLyric();
  else if (a === 'dark') A.toggleBkDark();
  else if (a === 'accent') A.boardCheer();
  else if (a === 'layouts') A.boardLayouts(true);
  else if (a === 'shot') bkShotCopy();
  else if (a === 'share') bkShareOpen();
  else if (a === 'sleep') {
    const m = boardSleepNext(S.sleep.min);
    A.setSleep(m);
    flashNote(m ? tr(`${m} 分钟后停止播放`, `Playback stops in ${m} min`) : tr('已取消定时关闭', 'Sleep timer off'));
  } else A.boardKey(a);
}
function bkBoardKeys() {
  app.querySelectorAll('[data-bd-on]').forEach(e => {
    const a = e.dataset.bdOn, on = !!BD_KEY_ON[a]();
    const v = !on ? tr('关', 'Off') : a === 'sleep' ? Math.ceil((S.sleep.until - Date.now()) / 60000) + tr(' 分', ' min') : tr('开', 'On');
    e.classList.toggle('bd-lit', on);
    if (a === 'sleep') e.setAttribute('aria-label', bkBoardKeyName(a) + ' ' + v); else e.setAttribute('aria-pressed', on);
    bdText(e.lastChild, v);
  });
}
function bkBoardLen(title) { return title.length > 9 ? 'l' : title.length > 5 ? 'm' : 's'; }
function bkBoardCurPl(id) { return !!cur() && S.scopeRef?.t === 'pl' && S.scopeRef.id === id; }
function bkBoardPlayLabel() { return S.playing ? tr('暂停', 'Pause') : tr('播放', 'Play'); }
function bkBoardRate(badge, sp) {
  const m = /^([\d.]+)kHz(?:\/(\d+))?$/.exec(badge.slice(sp + 1));
  return m ? { rate: m[1], codec: 'kHz · ' + (m[2] ? m[2] + 'bit' : badge.slice(0, sp)) } : { rate: badge || '—', codec: '' };
}
function bkBoardFields() {
  const c = cur(), badge = (c && c.badge) || '', sp = badge.indexOf(' ');
  const o = S._restorePending || !S.outInfo.desc ? { exclusive: S.settings.exclusive } : S.outInfo;
  const out = !c ? '' : o.bitPerfect ? 'Bit-Perfect' : o.exclusive ? tr('独占', 'Exclusive') : tr('共享', 'Shared');
  return {
    title: c ? c.title : tr('未在播放', 'Not playing'),
    artist: c ? c.artist : '',
    ...bkBoardRate(badge, sp),
    out, tip: [badge, out].filter(Boolean).join(' · '),
  };
}
const bkBdTip = f => [f.title, f.artist].filter(Boolean).join(' — ');
function bkBdField(tag, key, f, cls) {
  return `<${tag}${cls ? ` class="${cls}"` : ''} data-bd-f="${key}"${key === 'title' || key === 'artist' ? ' translate="no"' : ''}>${esc(f[key])}</${tag}>`;
}

function bkBoardDisc(f) {
  const key = (label, attrs, inner, on) => `<button type="button" class="bd-k${on ? ' active' : ''}" aria-label="${label}" title="${label}" ${attrs}>${inner}</button>`;
  const skip = (k, label) => key(label, `data-fk="bd:skip${k}" data-bd-skip="${k}" onclick="bkMiniSkip(${k})"`, bkBdIc(k < 0 ? 'prev' : 'next'));
  const rep = S.repeat !== 'off';
  const a = bkDeckAttrs();
  return `<div class="bd-disc" data-anim="${a.anim}" data-arm="${a.arm}" data-plat="${a.plat}" data-face="${a.face}" data-label="${a.label}">
    <svg class="bd-rim" viewBox="-50 -50 100 100" aria-hidden="true"><path d="${BD_ARC}"/><path class="bd-a" d="${BD_ARC}" pathLength="1" data-prog="arc"/></svg>
    <div class="bd-hit" data-hdrag="seek" data-ring="-34,166" data-prog="arc" data-fk="bd:ring" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100"></div>
    <span class="bd-kn" data-prog="arc"></span>
    <div class="bd-wax"></div>
    ${BD_ARM}
    <div class="bd-keys">
      ${key('随机', `data-fk="bd:shuffle" onclick="A.shuffle()" aria-pressed="${!!S.shuffle}"`, BK_ICON.shuffle, S.shuffle)}
      ${skip(-1, '上一首')}
      <div class="bd-lab">
        <button type="button" class="bd-pl bd-play" data-fk="bd:play" onclick="A.togglePlay()" aria-label="${bkBoardPlayLabel()}" title="${bkBoardPlayLabel()}">${bkBdIc(S.playing ? 'pause' : 'play')}</button>
        <div class="bd-cap">${bkBdField('b', 'title', f)}<span class="bd-num"><span data-prog="pos">0:00</span> / <span data-prog="dur">0:00</span></span></div>
      </div>
      ${skip(1, '下一首')}
      ${key(repeatTitle(), `data-fk="bd:repeat" onclick="A.repeat()" aria-pressed="${rep}"`, BK_ICON.repeat + (S.repeat === 'one' ? '<span class="rep-badge">1</span>' : ''), rep)}
    </div>
  </div>`;
}

function bkBoardFace(it, f) {
  const fk = `data-fk="bd:${esc(it.id)}"`;
  const btn = (cls, attrs, inner) => `<button type="button" class="bd-fc ${cls}" ${fk} ${attrs}>${inner}</button>`;
  if (it.type === 'key') {
    const a = it.action, name = bkBoardKeyName(a);
    return [name, btn(a === 'toggle' ? 'bd-key bd-play' : 'bd-key', `aria-label="${name}" onclick="bkBoardKey('${a}')"${BD_KEY_ON[a] ? ` data-bd-on="${a}"` : ''}`, `${bkBoardKeyIcon(a)}<span>${name}</span>${BD_KEY_ON[a] ? '<small></small>' : ''}`)];
  }
  if (it.type === 'playlist') {
    const p = S.playlists.find(x => x.id === it.ref);
    if (!p) return ['歌单已删除', '<div class="bd-fc bd-gone"><span>歌单已删除</span></div>'];
    return [p.name, btn('bd-list', `data-bd-pl="${esc(p.id)}"${bkBoardCurPl(p.id) ? ' aria-current="true"' : ''} onclick="A.playFrom('${pj(p.id)}')"`,
      `<span>${esc(p.name)}</span><small translate="yes">${plCount(p)} 首</small>`)];
  }
  if (it.type === 'now') {
    return ['正在播放', btn('bd-now', 'aria-label="正在播放，打开歌词" onclick="A.openNow()"', `<span class="bd-bars" aria-hidden="true"><i></i><i></i><i></i></span><strong data-bd-tip translate="no" title="${esc(bkBdTip(f))}">${bkBdField('span', 'title', f)}</strong>${bkBdField('span', 'artist', f)}`)];
  }
  if (it.type === 'quality') {
    return [tr('音质', 'Quality'), `<div class="bd-fc bd-quality" title="${esc(f.tip)}" data-len="${f.rate.length}">${bkBdField('strong', 'rate', f)}${bkBdField('small', 'codec', f)}${bkBdField('span', 'out', f, 'bd-bit')}</div>`];
  }
  if (it.type === 'progress') {
    return ['播放进度', `<div class="bd-fc bd-progress"><span data-prog="pos">0:00</span><div class="bd-sl" data-hdrag="seek" data-prog="arc" ${fk} role="slider" tabindex="0" onkeydown="ringKey(event)" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100"><i></i></div><span data-prog="dur">0:00</span></div>`];
  }
  if (it.type === 'fav') {
    const c = cur(), on = !!c && isFav(c.path), label = tr('收藏', 'Favorite');
    return [label, btn('bd-fav', `data-bd-fav${c ? ` data-fav="${esc(c.path)}"` : ''} aria-pressed="${on}" aria-label="${label}" onclick="bkBoardFav()"`,
      on ? BK_ICON.heartFill : BK_ICON.heart)];
  }
  if (it.type === 'photo') {
    const label = it.img ? tr('换一张图片', 'Change image') : tr('选一张图片', 'Choose an image');
    return [tr('照片', 'Photo'), btn('bd-photo', `aria-label="${label}" onclick="bkBoardPhoto('${pj(it.id)}')"`,
      `${it.img ? `<img alt="" draggable="false" data-bd-img="${esc(it.img)}"/>` : ''}${bkBdIc('photo')}<span>${tr('选一张图片', 'Choose an image')}</span>`)];
  }
  if (it.type === 'mood') return [tr('心情', 'Mood'), `<div class="bd-fc bd-mood"><time translate="no">${esc(bkMoodDate(it.date))}</time>${bkMoodFace(it.mood)}<p translate="no">${esc(it.text)}</p></div>`];
  if (it.type === 'text') {
    return [tr('文字', 'Text'), `<div class="bd-fc bd-text"><p translate="no">${esc(it.text)}</p><small>${tr('还没写字', 'Nothing written yet')}</small></div>`];
  }
  if (it.type === 'count') return [tr('倒数日', 'Countdown'), `<div class="bd-fc bd-count" data-date="${esc(it.date)}"><span translate="no">${esc(it.text)}</span><strong></strong><small></small></div>`];
  if (it.type === 'clock') return [tr('时钟', 'Clock'), '<div class="bd-fc bd-clock" translate="no"><strong></strong><span></span></div>'];
  if (it.type === 'lyric') return [tr('当前歌词', 'Current lyric'), '<div class="bd-fc bd-lyric" translate="no"><strong></strong><span></span></div>'];
  return ['', ''];
}

const BD_MOOD_FACE = {
  joy: 'M7.5 10q1.5-2 3 0M13.5 10q1.5-2 3 0M7 14q5 6 10 0z',
  good: 'M9 10.5h.01M15 10.5h.01M8 14.5q4 3.5 8 0',
  calm: 'M9 10.5h.01M15 10.5h.01M8.5 15h7',
  low: 'M9 10.5h.01M15 10.5h.01M8 16.5q4-3 8 0',
  upset: 'M7 8.5l3.5 1.5M17 8.5l-3.5 1.5M8 16.5q4-4 8 0',
};
function bkMoodFace(m) { return BD_MOOD_FACE[m] ? `<svg class="bd-ic bd-mood-face" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z${BD_MOOD_FACE[m]}"/></svg>` : ''; }
function bkMoodDate(v) {
  const d = v ? new Date(v + 'T00:00') : null;
  if (!d || isNaN(d)) return '';
  return d.toLocaleDateString(S.settings.lang === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

const _bdPics = {};
let _bdClockT = 0;
function bdText(e, v) { if (e.textContent !== v) e.textContent = v; }
async function bdThumb(url) {
  if (!url) return url;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, k = 1200 / Math.max(w, h);
    if (!(k < 1)) return url;
    const bmp = await createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'high' });
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    cv.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close();
    const blob = await new Promise(r => cv.toBlob(r, url.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/webp', .9));
    return await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });
  } catch (e) { return url; }
}
function bkBoardPics() {
  app.querySelectorAll('img[data-bd-img]:not([src])').forEach(img => {
    const k = img.dataset.bdImg;
    if (_bdPics[k]) img.src = _bdPics[k];
    else if (_bdPics[k] === undefined) {
      _bdPics[k] = '';
      invoke('deck_image', { slot: 'note-' + k }).then(bdThumb).then(url => { if (url) { _bdPics[k] = url; bkBoardPics(); } }, () => { });
    }
  });
}
function bkBoardClock() {
  clearTimeout(_bdClockT);
  const els = app.querySelectorAll('.bd-clock, .bd-count');
  if (uiAsleep || !els.length) return;
  const now = new Date(), loc = S.settings.lang === 'en' ? 'en-US' : 'zh-CN';
  const time = now.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  const date = now.toLocaleDateString(loc, loc === 'en-US' ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'long', day: 'numeric', weekday: 'long' });
  els.forEach(e => {
    if (e.dataset.date === undefined) { bdText(e.firstChild, time); bdText(e.lastChild, date); return; }
    const n = boardDaysLeft(e.dataset.date, now), [, big, small] = e.children;
    bdText(big, n === null ? '--' : n ? String(Math.abs(n)) : tr('今天', 'Today'));
    bdText(small, n === null ? tr('编辑便签里选日期', 'Pick a date in edit mode') : n > 0 ? tr('天后', n > 1 ? 'days to go' : 'day to go') : n < 0 ? tr('天前', n < -1 ? 'days ago' : 'day ago') : tr('就是这天', 'is the day'));
  });
  _bdClockT = setTimeout(bkBoardClock, 60000 - now.getTime() % 60000 + 20);
}
let _bdLyricT = 0;
function bkBoardLyric() {
  clearTimeout(_bdLyricT);
  const els = app.querySelectorAll('.bd-lyric');
  if (uiAsleep || !els.length) return;
  const c = cur(), ly = c && S._lyric?.path === c.path ? S._lyric.data : null;
  let line = tr('暂无歌词', 'No lyrics'), next = '';
  const pos = posNow() / 1000;
  if (ly?.lines.length) {
    const i = lyricIndexAt(ly, pos);
    line = ly.lines[i]?.text || ''; next = ly.lines[i + 1]?.text || '';
  } else if (c) { next = line; line = c.title; }
  els.forEach(e => { bdText(e.firstChild, line); bdText(e.lastChild, next); });
  if (!S.playing || !ly?.lines.length) return;
  const at = ly.synced ? ly.lines.find(l => l.t > pos)?.t : pos + 1;
  if (at != null) _bdLyricT = setTimeout(bkBoardLyric, Math.max(50, Math.min(1000, (at - pos) * 1000 + 10)));
}
function bkBoardLive() {
  bkBoardPics(); bkBoardClock(); bkBoardKeys(); lyricSync();
  const c = cur();
  if (c && S.view !== 'now' && !S.settings.deskLyric && app.querySelector('.bd-lyric') && S._lyric?.path !== c.path && S._lyricPath !== c.path) loadLyrics(c.path);
}
Bus.on('lyrics-line', bkBoardLyric);
async function bkBoardPhoto(id) {
  const path = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('选择图片', 'Choose image'), filters: [{ name: tr('图片', 'Images'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (!path) return;
  const key = boardId();
  try { _bdPics[key] = await bdThumb(await invoke('deck_image', { slot: 'note-' + key, path })); }
  catch (e) { flashNote(tr(String(e), I18N[e] || String(e))); return; }
  boardSetImg(id, key); render();
}
const BD_STICKER = {
  cup: ['#8A5A3B', 'M4 8h13v2h1.5a3.5 3.5 0 0 1 0 7H16.6A6.5 6.5 0 0 1 4 15zM17 12v3h1.5a1.5 1.5 0 0 0 0-3zM3 20h15v2H3zM8 2h1.6v4H8zM12 2h1.6v4H12z'],
  star: ['#E9B43C', 'M12 2.5l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17l-5.8 3.3 1.3-6.5L2.7 9.3l6.5-.8z'],
  heart: ['#D45B62', 'M12 20.5C6 16.5 2.5 13 2.5 8.8 2.5 6 4.7 4 7.3 4c2 0 3.7 1.1 4.7 2.9C13 5.1 14.7 4 16.7 4c2.6 0 4.8 2 4.8 4.8 0 4.2-3.5 7.7-9.5 11.7z'],
};
function bkDeco(d) {
  const s = BD_STICKER[d];
  return `<i class="bd-deco bd-deco-${d}" aria-hidden="true">${s ? `<svg viewBox="0 0 24 24"><path d="${s[1]}" fill="${s[0]}"/></svg>` : ''}</i>`;
}
function bkBoardItem(it, f) {
  it = boardSeen(it);
  const edit = S.boardEdit, [label, face] = bkBoardFace(it, f);
  const raw = it.type === 'playlist' && S.playlists.some(p => p.id === it.ref);
  const { bw, bh } = boardSpan(it, { z: 1 });
  return `<div class="bd-item bd-s-${it.shape} bd-t-${it.tone}${edit && S.boardSel === it.id ? ' bd-sel' : ''}" data-bd="${esc(it.id)}"${raw ? ' translate="no"' : ''} style="--x:${it.x};--y:${it.y};--w:${it.w};--h:${it.h};--bw:${bw};--bh:${bh};--r:${it.r}deg"${edit ? ` tabindex="0" data-fk="bdi:${esc(it.id)}" role="group" aria-label="${esc(label)}"` : ''}><div class="bd-sh"${edit ? ' inert' : ''}>${face}</div>${it.deco ? bkDeco(it.deco) : ''}${edit ? `<span class="bd-hd" aria-label="${tr('改大小', 'Resize')}" title="${tr('改大小', 'Resize')}"></span><span class="bd-ro" aria-label="${tr('旋转', 'Rotate')}" title="${tr('旋转', 'Rotate')}">${bkBdIc('rot')}</span>` : ''}</div>`;
}

function bkCanvasKey() { const f = bkBoardFields(); return activeBoard().items.map(it => bkBoardItem(it, f)).join('') + S.settings.lang; }
function bkCanvasMark() {
  const cv = app.querySelector('.bd-canvas');
  if (!cv) return;
  cv.querySelectorAll('[data-bd-pl]').forEach(e => {
    const p = S.playlists.find(x => x.id === e.dataset.bdPl), n = e.querySelector('small');
    if (p && n) { n.textContent = plCount(p) + ' 首'; translateDom(n); }
  });
  cv._bkKey = S.boardEdit ? null : bkCanvasKey();
}
function bkBoardView() {
  const page = activeBoard(), list = boardDoc().list, edit = S.boardEdit, f = bkBoardFields();
  const i = list.findIndex(p => p.id === page.id), next = list[(i + 1) % list.length], many = list.length > 1;
  const nextLabel = tr(`翻到下一张便签：${next.name}`, `Next note: ${boardPageTitle(next.name)}`);
  return `<main class="bd-stage${edit ? ' bd-editing' : ''}${S.playing ? ' bd-on' : ''}" data-len="${bkBoardLen(f.title)}"${S.boardConfirm || S.boardLayouts ? ' inert' : ''}>
    ${bkBoardDisc(f)}
    <div class="bd-canvas">${page.items.map(it => bkBoardItem(it, f)).join('')}</div>
    ${page.items.length ? '' : '<p class="bd-empty"><b>这张便签还是空的</b>' + (edit ? '点任意位置，就贴在那里' : '右键或长按任意位置，开始贴按键') + '</p>'}
    <div class="bd-foot${S.settings.lang === 'en' ? ' bd-en' : ''}">
      <div class="bd-ttl"><h2 translate="no">${esc(boardPageTitle(page.name))}</h2><span>${i + 1} / ${list.length}</span></div>
      <div class="bd-tls">
        <button type="button" class="bd-btn bd-icon" data-fk="bd:lyric" onclick="S.view==='now'?A.go('board'):A.openNow()" aria-expanded="${S.view === 'now'}" aria-label="歌词" title="歌词">${bkBdIc('lyric')}</button>
        <button type="button" class="bd-btn" data-fk="bd:lib" onclick="bkShelfOpen()" aria-label="乐库" title="乐库">${bkBdIc('lib')}<span>乐库</span></button>
        <button type="button" class="bd-btn bd-icon" data-fk="bd:queue" onclick="A.openQueue()" aria-label="队列" title="队列">${bkBdIc('queue')}</button>
        <button type="button" class="bd-btn bd-icon" data-fk="bd:vol" data-vbtn onclick="bkFootPop('vol', this)" aria-haspopup="dialog" aria-expanded="${bkFootOpen('vol')}" aria-label="音量" title="音量">${S.volume === 0 ? BK_ICON.volumeMute : BK_ICON.volume}</button>
        <button type="button" class="bd-btn bd-icon bd-more" data-fk="bd:more" onclick="bkFootPop('more', this)" aria-haspopup="menu" aria-expanded="${bkFootOpen('more')}" aria-label="更多" title="更多">${bkBdIc('more')}</button>
      </div>
    </div>
    <button type="button" class="bd-fold${many ? '' : ' bd-add'}" data-fk="bd:fold" onclick="${many ? 'bkBoardTurn()' : 'A.boardPageAdd()'}" aria-label="${many ? esc(nextLabel) : '新建便签'}"><span>${many ? '翻页' : '新建便签'}</span>${many ? bkBdIc('turn') : ''}</button><div class="bd-under" aria-hidden="true" onclick="${many ? 'bkBoardTurn()' : 'A.boardPageAdd()'}"></div>
    ${edit && typeof bkBoardEditUi === 'function' ? bkBoardEditUi() : ''}
  </main>
  ${S.boardLayouts ? bkBoardSetsHtml() : ''}${S.boardConfirm ? bkBoardAskHtml() : ''}`;
}

function bkBoardSetsHtml() {
  const sets = boardSets(), a = document.activeElement, t = tr('布局', 'Layouts');
  const rows = sets.list.map(s => {
    if (s.id !== sets.active) return `<button type="button" class="btn" data-fk="set:${esc(s.id)}" onclick="A.boardSetPick('${pj(s.id)}');A.boardLayouts(false)"><span translate="no">${esc(s.name)}</span></button>`;
    const key = 'bdset:' + s.id;
    return `<input data-sk="${esc(key)}" aria-current="true" aria-label="${tr('当前布局的名字', 'Current layout name')}" maxlength="${BOARD_LIMIT.name}" value="${esc(a?.dataset?.sk === key ? a.value : s.name)}" oninput="if(!imeBusy(this))A.boardSetRename('${pj(s.id)}',this.value)"/>`;
  }).join('');
  const full = sets.list.length >= BOARD_LIMIT.sets ? ' disabled' : '';
  const act = (fk, label, on, off = '') => `<button type="button" class="btn" data-fk="${fk}" onclick="${on}"${off}>${label}</button>`;
  return `<div class="bk-modal-mask" onclick="A.boardLayouts(false)"${S.boardConfirm ? ' inert' : ''}><div class="bk-modal bd-sets" role="dialog" aria-modal="true" aria-label="${t}" onclick="event.stopPropagation()" onkeydown="if(event.key==='Escape'&&!event.isComposing){event.stopPropagation();A.boardLayouts(false)}">
    <div class="bk-modal-title">${t}</div>
    <div class="bd-setlist">${rows}</div>
    <button type="button" class="btn bd-wide" data-fk="set:sample" onclick="bkSampleOpen()">${tr('从样板新建', 'Start from a sample')}</button>
    <div class="bk-modal-actions">${act('set:new', tr('新建空白', 'New blank'), 'A.boardSetNew(false)', full)}${act('set:copy', tr('复制当前', 'Duplicate'), 'A.boardSetNew(true)', full)}${act('bd:set', tr('删除', 'Delete'), "A.boardAsk('set')", sets.list.length < 2 ? ' disabled' : '')}${act('set:done', tr('完成', 'Done'), 'A.boardLayouts(false)')}</div>
  </div></div>`;
}
function bkSampleOpen() {
  _bkLookTab = 'combo';
  A.boardLayouts(false);
  A.go('look');
}
function bkBoardAskHtml() {
  const drop = S.boardConfirm === 'drop', set = S.boardConfirm === 'set';
  if (S.boardConfirm === 'side') return bkBoardAsk(tr('恢复跟随主版面？', 'Follow the main board again?'),
    tr('副屏里单独贴的按键和写的心情会一起删掉，无法恢复。', "The side screen's own notes and moods will be deleted. This cannot be undone."), 'A.boardSideDrop()', tr('恢复跟随', 'Follow main'));
  const t = drop ? '删除这张便签？' : set ? tr('删除这套布局？', 'Delete this layout?') : '恢复默认唱台？';
  const name = v => `<br/><b>「<span translate="no">${esc(v)}</span>」</b>`;
  const body = drop ? '贴在上面的按键会一起删除，无法恢复。' + name(boardPageTitle(activeBoard().name))
    : set ? tr('里面的便签页会一起删除，无法恢复。', 'Its note pages will be deleted too. This cannot be undone.') + name(boardSets().list.find(s => s.id === boardSets().active)?.name || '')
      : '当前布局将被清除。';
  return bkBoardAsk(t, body, drop ? 'A.boardPageDelete()' : set ? 'A.boardSetDelete()' : 'A.boardReset()', drop || set ? '删除' : '恢复');
}
function bkBoardAsk(t, body, yes, label) {
  return `<div class="bk-modal-mask" onclick="A.boardAskCancel()"><div class="bk-modal" role="alertdialog" aria-modal="true" aria-label="${t}" onclick="event.stopPropagation()">
    <div class="bk-modal-title">${t}</div>
    <div class="bk-modal-body">${body}</div>
    <div class="bk-modal-actions"><button type="button" class="btn" data-fk="ask:no" onclick="A.boardAskCancel()">取消</button><button type="button" class="btn" data-fk="ask:yes" style="background:var(--danger);border-color:var(--danger);color:var(--danger-ink)" onclick="${yes}">${label}</button></div>
  </div></div>`;
}

function bkBoardFav() { const c = cur(); if (c) A.toggleFav(c.path); }
function bkBoardPatchPlay() {
  const stage = app.querySelector('.bd-stage');
  if (!stage) return false;
  stage.classList.toggle('bd-on', !!S.playing);
  stage.querySelectorAll('.bd-play').forEach(e => {
    const ic = e.querySelector('.bd-ic');
    if (ic) ic.outerHTML = bkBdIc(S.playing ? 'pause' : 'play');
    if (e.classList.contains('bd-pl')) { e.title = bkBoardPlayLabel(); e.setAttribute('aria-label', bkBoardPlayLabel()); }
  });
  bkDeckSync();
  return true;
}
function bkBoardPatchOut() {
  const f = bkBoardFields(), v = f.out;
  app.querySelectorAll('[data-bd-f="out"]').forEach(e => { if (e.textContent !== v) e.textContent = v; });
  app.querySelectorAll('.bd-quality').forEach(e => { if (e.title !== f.tip) e.title = f.tip; e.dataset.len = f.rate.length; });
}
function bkBoardPatchTrack() {
  const stage = app.querySelector('.bd-stage');
  if (!stage) return false;
  const c = cur(), f = bkBoardFields(), k = _bkSkipDir;
  stage.dataset.len = bkBoardLen(f.title);
  stage.querySelectorAll('[data-bd-f]').forEach(e => { e.textContent = f[e.dataset.bdF]; translateDom(e); });
  stage.querySelectorAll('[data-bd-tip]').forEach(e => { e.title = bkBdTip(f); });
  bkBoardPatchOut();
  stage.querySelectorAll('[data-bd-fav]').forEach(e => {
    const on = !!c && isFav(c.path);
    if (c) e.dataset.fav = c.path; else delete e.dataset.fav;
    e.setAttribute('aria-pressed', on);
    e.innerHTML = on ? BK_ICON.heartFill : BK_ICON.heart;
  });
  stage.querySelectorAll('[data-bd-pl]').forEach(e => {
    if (bkBoardCurPl(e.dataset.bdPl)) e.setAttribute('aria-current', 'true');
    else e.removeAttribute('aria-current');
  });
  bkBoardPatchPlay();
  tickSync();
  bkBoardLive();
  if (!npReduced() && !powerSave) {
    stage.querySelector('.bd-cap')?.animate({ rotate: [`${-k * 90}deg`, '0deg'], opacity: [0, 1] }, { duration: 750, easing: 'cubic-bezier(.16,.8,.24,1)' });
    stage.querySelector(`[data-bd-skip="${k}"] svg`)?.animate({ translate: ['0', `${k * 5}px`, '0'] }, 260);
  }
  return true;
}
let _bkPeekT = 0;
function bkPeek() {
  document.body.classList.add('bd-peek');
  clearTimeout(_bkPeekT);
  _bkPeekT = setTimeout(() => document.body.classList.remove('bd-peek'), 2600);
}
function bkBoardTurn() {
  bkPeek();
  activeBoard();
  const list = boardDoc().list;
  const next = list[(list.findIndex(p => p.id === boardDoc().active) + 1) % list.length];
  app.querySelectorAll('.bd-turn-old').forEach(e => e.remove());
  const old = app.querySelector('.bd-canvas');
  const clone = old && !npReduced() ? old.cloneNode(true) : null;
  A.boardPageTurn(next.id);
  renderNow();
  const fresh = app.querySelector('.bd-canvas');
  if (!clone || !fresh) return;
  const drop = ['id', 'tabindex', 'data-bd', 'data-fk', 'data-prog', 'data-hdrag', 'data-fav', 'data-bd-fav', 'data-bd-f', 'data-bd-pl'];
  clone.querySelectorAll('*').forEach(e => drop.forEach(a => e.removeAttribute(a)));
  clone.classList.remove('bd-turn-new');
  clone.classList.add('bd-turn-old');
  clone.inert = true;
  clone.setAttribute('aria-hidden', 'true');
  clone.addEventListener('animationend', e => { if (e.target === clone) clone.remove(); });
  fresh.classList.remove('bd-turn-new'); void fresh.offsetWidth;
  fresh.classList.add('bd-turn-new');
  fresh.after(clone);
}

