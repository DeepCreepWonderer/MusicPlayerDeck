const BK_MINI_STOP = 'onmousedown="event.stopPropagation()"';
const bkMiniIc = d => `<svg class="mn-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BK_MINI_IC = {
  play: 'M8 5v14l11-7z', pause: 'M7 5h3v14H7zM14 5h3v14h-3z', prev: 'M18 6v12l-9-6zM6 6v12', next: 'M6 6v12l9-6zM18 6v12',
  list: 'M6 3h12v18l-6-4-6 4z', x: 'M6 6l12 12M18 6L6 18', exit: 'M6 18L18 6M8 6h10v10', size: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  shuffle: 'M3 7h3.5c5 0 6 10 11 10H21M18 14l3 3-3 3M3 17h3.5c2 0 3.2-1.6 4.2-3.5M13.3 10.5c1-1.9 2.2-3.5 4.2-3.5H21M18 4l3 3-3 3',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
};

let _bkSkipDir = 1;
function bkSpin(el, dir) {
  if (el && !npReduced() && !powerSave) el.animate({ rotate: [`${-dir * 200}deg`, '0deg'] }, { duration: 750, easing: 'cubic-bezier(.16,.8,.24,1)' });
}
function bkMiniSkip(k) {
  _bkSkipDir = k;
  if (k < 0) A.prev(); else A.next();
  _bkSkipDir = 1;
}
function bkMiniDesk() {
  A.toggleDeskLyric();
  A.miniToast(S.settings.deskLyric ? tr('桌面歌词：开', 'Desktop lyrics: on') : tr('桌面歌词：关', 'Desktop lyrics: off'));
}

function bkMiniView() {
  const c = cur();
  const open = S.miniMenu.open;
  const btn = (cls, fk, label, act, html, extra = '') => `<button type="button" class="${cls}" data-fk="mn:${fk}" aria-label="${label}" title="${label}" onclick="${act}" ${BK_MINI_STOP}${extra}>${html}</button>`;
  const word = S.playing ? '暂停' : '播放';
  const arc = 'M74.40 172.10A74 74 0 0 1 172.10 74.40';
  return `<div data-tauri-drag-region class="mn-card${S.playing ? ' mn-on' : ''}" data-theme="${document.documentElement.dataset.theme}" data-accent="${document.documentElement.dataset.accent}">
    <div data-tauri-drag-region class="mn-body"${open ? ' inert' : ''}>
      <div id="mn-namebox" class="mn-namebox"><span id="mn-name" class="mn-name" translate="no">${c ? esc(c.title) : '未在播放'}</span></div>
      <div class="mn-artist" translate="no">${c ? esc(c.artist) : ''}</div>
      <div class="mn-disc"><div class="mn-label"></div></div>
      <svg class="mn-ring" viewBox="0 0 184 184">
        <path class="mn-track" d="${arc}"/>
        <path class="mn-arc" d="${arc}" pathLength="1" data-prog="arc"/>
        <path class="mn-hit" d="${arc}" data-prog="arc" data-hdrag="seek" data-ring="-114,138" data-ring-c="74,74" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" ${BK_MINI_STOP}/>
        <circle class="mn-knob" cx="142" cy="68" r="4.5" data-prog="arc"/>
      </svg>
      ${btn('mn-play', 'play', word, 'A.togglePlay()', bkMiniIc(S.playing ? BK_MINI_IC.pause : BK_MINI_IC.play))}
      ${btn('mn-b mn-sub mn-ly', 'desk', '桌面歌词', 'bkMiniDesk()', bkMiniIc('M4 6h16M4 12h11M4 18h7'), ` aria-pressed="${!!S.settings.deskLyric}"`)}
      ${btn('mn-b mn-sub mn-switch', 'menu', '换歌单', 'A.miniMenuOpen()', bkMiniIc(BK_MINI_IC.list))}
      <span class="mn-pos" data-prog="pos"></span>
      ${btn('mn-b mn-prev', 'prev', '上一首', 'bkMiniSkip(-1)', bkMiniIc(BK_MINI_IC.prev))}
      ${btn('mn-b mn-next', 'next', '下一首', 'bkMiniSkip(1)', bkMiniIc(BK_MINI_IC.next))}
      ${btn('mn-exit', 'exit', '返回主窗口', 'A.exitMini()', bkMiniIc(BK_MINI_IC.exit))}
    </div>
    ${open ? bkMiniMenuHtml() : ''}
  </div>`;
}
function bkMiniModes() {
  const mode = (fk, act, on, icon, text) => `<button type="button" data-fk="mn:${fk}" onclick="${act}" aria-pressed="${on}" ${BK_MINI_STOP}>${bkMiniIc(icon)}<span>${text}</span></button>`;
  return mode('shuffle', 'A.shuffle()', !!S.shuffle, BK_MINI_IC.shuffle, S.shuffle ? '随机：开' : '随机：关')
    + mode('repeat', 'A.repeat()', S.repeat !== 'off', BK_MINI_IC.repeat, repeatTitle());
}
const bkMiniSizes = () => MINI_SIZES.map((n, i) => [String(n), [tr('小', 'Small'), tr('中', 'Medium'), tr('大', 'Large')][i]]);
function bkMiniMenuHtml() {
  const at = MINI_SIZES.indexOf(S.settings.miniSize), size = tr('小窗大小：', 'Mini size: ') + bkMiniSizes()[at][1];
  return `<div ${BK_MINI_STOP} onclick="event.stopPropagation()" class="mn-menu" role="dialog" aria-label="换歌单">
    <div class="mn-menu-head"><input id="mini-search" type="search" value="${esc(S.miniMenu.q || '')}" ${imeField('A.miniSearch')} placeholder="搜索歌单…" aria-label="搜索歌单…"/><button type="button" data-fk="mn:size" class="mn-b" aria-label="${size}" title="${size}" onclick="A.setMiniSize(${MINI_SIZES[(at + 1) % MINI_SIZES.length]})">${bkMiniIc(BK_MINI_IC.size)}</button><button type="button" data-fk="mn:menu-close" class="mn-b" aria-label="关闭" title="关闭" onclick="A.miniMenuClose()">${bkMiniIc(BK_MINI_IC.x)}</button></div>
    <div id="mini-pl-list" class="mn-menu-list" data-keep-scroll="mn-pl">${bkMiniPlaylistItems()}</div>
    <div class="mn-modes">${bkMiniModes()}</div>
  </div>`;
}
function bkMiniPlaylistItems() {
  if (!S.playlists.length) return `<div class="mn-menu-empty">没有歌单</div>`;
  const pls = miniPlaylists();
  if (!pls.length) return `<div class="mn-menu-empty">无匹配歌单</div>`;
  const now = S.scopeRef && S.scopeRef.t === 'pl' ? S.scopeRef.id : null;
  return pls.map(({ p, n }) => `<button type="button" data-fk="mn:pl-${esc(p.id)}" class="mn-menu-item"${p.id === now ? ' aria-current="true"' : ''} onclick="A.miniPickPlaylist('${pj(p.id)}')"><span translate="no">${esc(p.name)}</span><small>${n}</small></button>`).join('');
}

function bkMiniPatchPlay() {
  const card = app.querySelector('.mn-card'), b = app.querySelector('.mn-play');
  if (!card || !b) return false;
  card.classList.toggle('mn-on', S.playing);
  b.innerHTML = bkMiniIc(S.playing ? BK_MINI_IC.pause : BK_MINI_IC.play);
  const word = S.playing ? tr('暂停', 'Pause') : tr('播放', 'Play');
  b.title = word; b.setAttribute('aria-label', word);
  return true;
}
function bkMiniCover() {
  const disc = app.querySelector('.mn-disc'), p = cur()?.path;
  if (!disc) return;
  const paint = () => {
    const src = bkDeckCover();
    disc.classList.toggle('mn-art', !!src);
    bkPaintImg(disc.firstElementChild, src);
  };
  clearTimeout(disc._timer);
  if (p && !coverCache[p]) {
    disc._timer = setTimeout(() => { if (!coverCache[p]) { _bkHold = null; paint(); } }, 600);
    applyCover(disc, p);
  }
  paint();
}
function bkMiniPatchTrack() {
  const name = document.getElementById('mn-name'), artist = app.querySelector('.mn-artist');
  if (!name || !artist) return false;
  const c = cur();
  name.textContent = c ? c.title : tr('未在播放', 'Not playing');
  artist.textContent = c ? c.artist : '';
  translateDom(artist);
  bkMiniPatchPlay();
  bkMiniCover();
  bkSpin(app.querySelector('.mn-disc'), _bkSkipDir);
  return true;
}
function bkMiniPatchMode() {
  const box = app.querySelector('.mn-modes');
  if (!box) return;
  const fk = box.contains(document.activeElement) && document.activeElement.dataset.fk;
  box.innerHTML = bkMiniModes();
  translateDom(box);
  if (fk) box.querySelector(`[data-fk="${fk}"]`)?.focus({ preventScroll: true });
}
Bus.on('mini-list-patch', () => { const box = document.getElementById('mini-pl-list'); if (box) { box.innerHTML = bkMiniPlaylistItems(); translateDom(box); } });

window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing || !S.mini || !S.miniMenu.open) return;
  e.preventDefault();
  A.miniMenuClose(); renderNow();
  app.querySelector('[data-fk="mn:menu"]')?.focus({ preventScroll: true });
});
window.addEventListener('blur', () => { if (S.mini && S.miniMenu.open) A.miniMenuClose(); });
