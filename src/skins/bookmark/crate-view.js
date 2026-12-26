const bkCrate = { acc: 0, at: 0, drag: null, dragged: false, busy: false };
const bkCratePl = {
  key: null, gi: 0, lo: -3, hi: 7, name: '唱片箱', box: 'crate-box', lift: 'translateY(-34%) scale(1.03)',
  lists: () => { const l = S.playlists.map(p => ({ key: p.id, title: p.name, p })); return [l, l]; },
  cover: b => b.p.tracks.find(x => trackOf(x)),
  sub: b => `${plCount(b.p)} 首`,
  style: d => bkCrateStyle(d),
  card: b => `class="crate-card" data-plctx="${esc(b.key)}"`,
  face: b => `<span class="crate-tab clip" translate="no">${esc(b.title)}</span>`,
  ok: k => !S.mini && S.view === 'shelf' && S.settings.shelfView === 'crate' && !S.searchQuery && S.playlists.some(p => p.id === k),
  can: b => plCount(b.p) > 0,
  open: k => A.navPlaylist(k),
  play: k => bkShelfPlay('pl:' + k),
};
const bkSpines = {
  key: null, gi: 0, lo: -15, hi: 15, name: '唱片架', box: 'spine-box', lift: 'translateY(-14%)', raw: true,
  lists: () => [libAlbums(), sortedAlbums()],
  cover: b => b.cover,
  sub: b => b.artist,
  style: d => bkSpineStyle(d),
  card: b => `class="spine-card" data-albctx="${esc(b.key)}"`,
  face: b => `<span class="spine-name" translate="no"><b>${esc(b.title)}</b><i>${esc(b.artist)}</i></span>`,
  ok: k => !S.mini && S.view === 'musiclib' && S.libTab === 'albums' && S.settings.albumView === 'spine' && !S.select.on && !!albumByKey(k),
  can: () => true,
  open: k => A.openAlbum(k),
  play: k => A.playAlbum(k),
};
const bkCrateSrc = () => S.view === 'shelf' ? bkCratePl : bkSpines;

function bkCratePos(list, all, key, gi) {
  const i = list.findIndex(a => a.key === key);
  if (i >= 0) return i;
  let p = all.findIndex(a => a.key === key);
  if (p < 0) p = gi;
  let best = 0, dist = Infinity;
  for (let k = 0, j = 0; k < all.length && j < list.length; k++) {
    if (all[k] !== list[j]) continue;
    if (Math.abs(k - p) < dist) { dist = Math.abs(k - p); best = j; }
    j++;
  }
  return best;
}
function bkCrateNotch(acc, delta) {
  if (acc * delta < 0) acc = 0;
  acc += delta;
  if (Math.abs(acc) < 120) return [0, acc];
  return [acc > 0 ? -1 : 1, acc % 120];
}

function bkCratePick(ids, playing, r) {
  const rest = ids.filter(k => k !== playing), pool = rest.length ? rest : ids;
  return pool.length ? pool[Math.floor(r * pool.length)] : null;
}

function bkCrateNow(src = bkCrateSrc()) {
  const [list, all] = src.lists();
  const i = bkCratePos(list, all, src.key, src.gi), a = list[i];
  if (a && src.key === null) src.key = a.key;
  if (a && a.key === src.key) src.gi = all.indexOf(a);
  return { list, i, a };
}
function bkCrateStyle(d) {
  const back = Math.max(0, d), s = 1 - back * .055;
  const y = d < 0 ? 0 : -((1 - s) * 100 + back * 7);
  const rx = d < 0 ? (d === -1 ? -106 : -116) : 0;
  return `transform:translateY(${y.toFixed(1)}%) rotateX(${rx}deg) scale(${s.toFixed(3)});opacity:${d < 0 || d > 6 ? 0 : 1};pointer-events:${d < 0 || d > 6 ? 'none' : 'auto'};` +
    `z-index:${d < 0 ? 200 + d : 100 - d};--dim:${d < 0 ? (d === -1 ? .35 : .6) : (back * .11).toFixed(2)}`;
}
function bkSpineStyle(d) {
  const side = Math.sign(d);
  return `transform:translateX(calc(${side} * (var(--s) / 2 + var(--w) / 2 + 12px) + ${d - side} * (var(--w) + 3px)));z-index:${100 - Math.abs(d)}`;
}
function bkCrateCard(src, a, d) {
  const p = src.cover(a), img = coverCache[p];
  return `<div ${src.card(a)} data-k="${esc(a.key)}" data-d="${d}"${p ? ` data-cover="${esc(p)}"` : ''} style="${src.style(d)}">${img ? `<img src="${img}" style="width:100%;height:100%;object-fit:cover"/>` : ''}<span class="crate-blank" translate="no">${esc(a.title)}</span>${src.face(a)}</div>`;
}
const bkCrateCount = (i, n) => tr(`第 ${i + 1} / ${n} 张`, `${i + 1} of ${n}`);
function bkCrateBody() {
  const src = bkCrateSrc(), { list, i, a } = bkCrateNow(src);
  if (!a) return `<div class="page-scroll scroll-thin">${bkEmptyState(tr('没有匹配 "' + S.libQuery + '" 的专辑', 'No albums match "' + S.libQuery + '"'), '', true)}</div>`;
  let cards = '';
  for (let d = src.lo; d <= src.hi; d++) if (list[i + d]) cards += bkCrateCard(src, list[i + d], d);
  const arrow = (dir, label, path) => `<button type="button" class="icon-btn crate-arrow" data-fk="crate:${dir}" aria-label="${label}" title="${label}" aria-disabled="${!list[i + dir]}" onclick="bkCrateStep(${dir})"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;
  return `<div class="crate${src === bkCratePl ? ' crate-side' : ''}" onkeydown="bkCrateKeys(event)" onwheel="bkCrateWheel(event)">
    <div class="crate-row">${arrow(-1, '上一张', 'M15 5l-7 7 7 7')}
      <div class="crate-stage" tabindex="0" role="group" aria-label="${src.name}" data-fk="crate" onclick="bkCrateClick(event)" onpointerdown="bkCrateDown(event)" onpointermove="bkCrateMove(event)" onpointerup="bkCrateUp()" onpointercancel="bkCrateUp()">
        <div class="${src.box}">${cards}<div class="crate-lip" aria-hidden="true"></div></div>
      </div>${arrow(1, '下一张', 'M9 5l7 7-7 7')}</div>
    <div class="crate-info">
      <div class="crate-title clip" aria-live="polite" translate="no" title="${esc(a.title)}">${esc(a.title)}</div>
      <div class="crate-sub"><span class="crate-artist clip"${src.raw ? ` translate="no" title="${esc(src.sub(a))}"` : ''}>${esc(src.sub(a))}</span><span class="crate-count">${bkCrateCount(i, list.length)}</span></div>
      <div class="crate-btns">
        <button type="button" class="btn btn-primary" data-fk="crate:play" onclick="bkCratePlay()">放上唱台</button>
        ${src === bkCratePl ? '<button type="button" class="btn" data-fk="crate:draw" onclick="bkCrateDraw()">随机抽一张</button>' : ''}
        <button type="button" class="btn" data-fk="crate:open" onclick="bkCrateOpen()">看曲目</button>
      </div>
    </div>
  </div>`;
}
function bkCrateOpen() { const src = bkCrateSrc(), { a } = bkCrateNow(src); if (a) src.open(a.key); }
const bkCrateStill = () => npReduced() || powerSave || uiAsleep;
function bkCrateSync() {
  const box = document.querySelector('.crate-stage > div');
  if (!box) return;
  const src = bkCrateSrc(), { list, i, a } = bkCrateNow(src);
  if (!a) return;
  box.classList.toggle('still', bkCrateStill());
  box.classList.add('flip');
  const old = new Map([...box.querySelectorAll('[data-k]')].map(e => [e.dataset.k, e]));
  for (let d = src.lo; d <= src.hi; d++) {
    const b = list[i + d];
    if (!b) continue;
    const e = old.get(b.key);
    if (e) {
      old.delete(b.key);
      e.dataset.d = d;
      e.style.cssText = src.style(d);
    } else {
      box.insertAdjacentHTML('afterbegin', bkCrateCard(src, b, d));
      const n = box.firstElementChild;
      if (n.dataset.cover) applyCover(n, n.dataset.cover);
    }
  }
  old.forEach(e => e.remove());
  const root = box.closest('.crate'), put = (sel, text) => {
    const e = root.querySelector(sel);
    if (e.textContent === text) return;
    e.textContent = text;
    if (e.getAttribute('translate') === 'no') e.title = text;
    translateDom(e.parentNode);
  };
  put('.crate-title', a.title);
  put('.crate-artist', src.sub(a));
  put('.crate-count', bkCrateCount(i, list.length));
  for (const dir of [-1, 1]) root.querySelector(`[data-fk="crate:${dir}"]`).setAttribute('aria-disabled', !list[i + dir]);
}
function bkCrateGo(to) {
  if (bkCrate.busy) return;
  const src = bkCrateSrc(), { list, i } = bkCrateNow(src), j = Math.max(0, Math.min(list.length - 1, to));
  if (j === i || !list[j]) return;
  src.key = list[j].key;
  bkCrateSync();
}
const bkCrateStep = n => bkCrateGo(bkCrateNow().i + n);
function bkCrateClick(e) {
  const card = e.target.closest('[data-k]');
  if (!card || bkCrate.dragged) return;
  const d = +card.dataset.d;
  if (d) bkCrateStep(d); else bkCratePlay();
}
function bkCrateKeys(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (step) bkCrateStep(step);
  else if (e.key === 'Home') bkCrateGo(0);
  else if (e.key === 'End') bkCrateGo(Infinity);
  else if (e.key === 'Enter' && e.target.classList.contains('crate-stage')) { if (!e.repeat) bkCratePlay(); }
  else return;
  e.preventDefault();
}
function bkCrateWheel(e) {
  if (e.ctrlKey) return;
  e.preventDefault();
  if (e.timeStamp - bkCrate.at > 200) bkCrate.acc = 0;
  bkCrate.at = e.timeStamp;
  const [n, rest] = bkCrateNotch(bkCrate.acc, Math.abs(e.wheelDeltaY) >= Math.abs(e.wheelDeltaX) ? e.wheelDeltaY : e.wheelDeltaX);
  bkCrate.acc = rest;
  if (n) bkCrateStep(n);
}
function bkCrateDown(e) {
  bkCrate.dragged = false;
  bkCrate.drag = e.button === 0 ? { x: e.clientX, y: e.clientY, i: bkCrateNow().i } : null;
}
function bkCrateMove(e) {
  const g = bkCrate.drag;
  if (!g || !(e.buttons & 1)) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (!bkCrate.dragged) {
    if (Math.hypot(dx, dy) < 7) return;
    bkCrate.dragged = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  bkCrateGo(g.i + Math.trunc((Math.abs(dx) > Math.abs(dy) ? -dx : dy) / 48));
}
function bkCrateUp() { bkCrate.drag = null; }
function bkCratePlay() {
  const src = bkCrateSrc(), { a } = bkCrateNow(src);
  if (!a || bkCrate.busy) return;
  if (!src.can(a)) return flashNote(tr('歌单是空的', 'Playlist is empty'));
  bkCrate.busy = true;
  const k = a.key, still = bkCrateStill(), card = document.querySelector('.crate-stage [data-d="0"]');
  if (card && !still) {
    card.parentNode.classList.remove('still');
    card.style.transform = src.lift;
    card.style.opacity = 0;
  }
  setTimeout(() => {
    bkCrate.busy = false;
    if (!src.ok(k)) {
      if (card) card.style.cssText = src.style(0);
      return;
    }
    A.go('board');
    renderNow();
    src.play(k);
  }, still ? 0 : 300);
}
function bkCrateDraw() {
  if (bkCrate.busy) return;
  const src = bkCratePl, { list } = bkCrateNow(src), r = S.scopeRef;
  const id = bkCratePick(list.filter(src.can).map(b => b.key), cur() && r && r.t === 'pl' ? r.id : null, Math.random());
  if (id === null) return flashNote(tr('歌单都是空的，没有可抽的', 'Every playlist is empty'));
  const j = list.findIndex(b => b.key === id), n = list.length - 1;
  if (bkCrateStill()) { src.key = id; bkCrateSync(); return bkCratePlay(); }
  src.key = list[Math.max(0, Math.min(n, j * 2 >= n ? j - 6 : j + 6))].key;
  bkCrate.busy = true;
  bkCrateSync();
  const beat = () => {
    if (!src.ok(id)) { bkCrate.busy = false; return; }
    const { list, i } = bkCrateNow(src), left = list.findIndex(b => b.key === id) - i;
    if (!left) { bkCrate.busy = false; return bkCratePlay(); }
    src.key = list[i + Math.sign(left)].key;
    bkCrateSync();
    setTimeout(beat, Math.abs(left) === 1 ? 650 : 90 + 240 / Math.abs(left));
  };
  setTimeout(beat, 160);
}
