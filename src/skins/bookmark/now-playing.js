function bkNowTitle(c) { return `<h2 title="${esc(c.title)}" translate="no">${esc(c.title)}</h2><div class="page-sub" translate="no">${esc(c.artist)}</div>`; }
function bkNowPlaying() {
  const c = cur();
  if (!c) return `<div class="page-head"><h2>歌词</h2></div><div class="page-scroll scroll-thin">${bkEmptyState('还没有正在播放的曲目', '去音乐库选一首开始播放')}</div>`;
  const edit = S.settings.onlineLyrics ? `<button type="button" class="btn" data-fk="ly:edit" onclick="cur()&&A.lyOpen(cur().path)">${tr('改歌词', 'Edit lyrics')}</button>` : '';
  return `<div class="page-head bk-lyr-head"><div class="bk-lyr-title">${bkNowTitle(c)}</div>${edit}</div>
    <div class="bk-lyr"><div class="lyrics-wrap"><div class="lyrics-list" id="bk-lyrics" data-path="${esc(c.path)}"></div></div></div>`;
}
function bkNowPatchTrack() {
  const c = cur(), box = document.getElementById('bk-lyrics'), head = app.querySelector('.bd-pan .bk-lyr-title');
  if (!c || !box || !head) return false;
  head.innerHTML = bkNowTitle(c);
  translateDom(head);
  if (box.dataset.path !== c.path) {
    box.dataset.path = c.path;
    delete box.dataset.sig;
    box.innerHTML = '';
    box.style.transform = '';
    S._bkLyricActive = -1;
  }
  bkRenderLyricDom();
  return true;
}

function bkRenderLyricDom() {
  const box = document.getElementById('bk-lyrics'), c = cur();
  if (!box || !S._lyric || !c || S._lyric.path !== c.path) return;
  const ly = S._lyric.data;
  const sig = c.path + '|' + ly.lines.length + '|' + S._lyric.ver;
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.style.transform = '';
    box.innerHTML = ly.lines.length ? ly.lines.map((l, i) => `<div class="line${ly.synced ? ' seek" onclick="bkLyricSeek(' + i + ')' : ''}" id="bk-lyric-${i}">${esc(l.text)}</div>`).join('')
      : `<div class="line bk-lyr-none">${tr('暂无歌词', 'No lyrics')}</div>`;
    S._bkLyricActive = -1;
  }
  if (ly.lines.length) bkUpdateLyrics(true);
}
function bkLyricSeek(i) {
  const c = cur(), ly = S._lyric, l = c && ly && ly.path === c.path && ly.data.synced && ly.data.lines[i];
  if (!l) return;
  const ms = Math.max(0, Math.ceil(l.t * 1000));
  seekTo(S.dur > 0 ? Math.min(ms, S.dur) : ms);
}
function bkUpdateLyrics(force, posMs) {
  if (!S._lyric || S.view !== 'now') return;
  const c = cur();
  if (!c || S._lyric.path !== c.path) return;
  const ly = S._lyric.data;
  const wrap = document.getElementById('bk-lyrics');
  if (!ly.lines.length || !wrap) return;
  const pos = (posMs != null ? posMs : posNow()) / 1000;
  const idx = lyricIndexAt(ly, pos);
  if (idx !== S._bkLyricActive || force) {
    const prev = document.getElementById('bk-lyric-' + S._bkLyricActive);
    if (prev) prev.classList.remove('current');
    const cel = document.getElementById('bk-lyric-' + idx);
    if (cel) {
      cel.classList.add('current');
      wrap.style.setProperty('--push', cel.offsetHeight * (26 / 18 - 1) / 2 + 'px');
      const off = cel.offsetTop - wrap.parentElement.clientHeight / 2 + cel.clientHeight / 2;
      wrap.style.transform = `translateY(${-off}px)`;
    }
    S._bkLyricActive = idx;
  }
}
Bus.on('lyrics-render', bkRenderLyricDom);
Bus.on('lyrics-force', () => bkUpdateLyrics(true));
Bus.on('lyrics-progress', pos => bkUpdateLyrics(false, pos));
