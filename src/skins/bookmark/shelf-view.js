const BK_SMART = [
  ['musiclib', '音乐库', 'book', 'ink'], ['favorites', '收藏', 'heart', 'acc'],
  ['recent', '最近播放', 'clock', 'soft'], ['mostplayed', '最常播放', 'bar', 'soft'],
];

function bkShelfPaths(k) {
  if (k.startsWith('pl:')) { const p = S.playlists.find(x => x.id === k.slice(3)); return p ? plPaths(p, '') : []; }
  return k === 'musiclib' ? libSongs('').map(t => t.path) : smartPaths(k) || [];
}
function bkSleeveOn(k) {
  const r = S.scopeRef;
  return !!cur() && (r ? (r.t === 'pl' ? k === 'pl:' + r.id : r.t === k) : k === 'musiclib');
}
function bkShelfPatchOn() {
  app.querySelectorAll('.bd-pan .bk-slv-go[data-fk^="slv:"]').forEach(b => b.parentNode.toggleAttribute('data-on', bkSleeveOn(b.dataset.fk.slice(4))));
}
function bkSleeve(k, name, count, art, open, attrs = '') {
  const on = bkSleeveOn(k);
  const n = k === 'favorites' ? `<small data-favcount>${count} 首</small>` : `<small>${count} 首</small>`;
  return `<div class="bk-slv" ${attrs}${on ? ' data-on' : ''}>
    <button type="button" class="bk-slv-go" data-fk="slv:${esc(k)}" onclick="${open}"><span class="bk-rec"></span>${art}<b${k.startsWith('pl:') ? ' translate="no"' : ''}>${esc(name)}</b>${n}</button>
    <button type="button" class="bk-slv-pb" data-rnodrag="1" data-fk="slvp:${esc(k)}" aria-label="${tr('播放' + esc(name), 'Play ' + esc(k.startsWith('pl:') ? name : I18N[name] || name))}" onclick="bkShelfPlay('${pj(k)}')">${BK_ICON.playSm}</button>
  </div>`;
}
function bkShelfGrid() {
  const avail = libPathSet();
  const smart = BK_SMART.map(([k, name, icon, tone]) =>
    bkSleeve(k, name, bkShelfPaths(k).length, `<span class="bk-art bk-art-${tone}">${BK_ICON[icon]}</span>`, `A.go('${k}')`));
  const lists = S.playlists.map(p => {
    const first = p.tracks.find(x => trackOf(x));
    const art = first ? `<span class="bk-art" data-cover="${esc(first)}"></span>` : `<span class="bk-art">${BK_ICON.note}</span>`;
    return bkSleeve('pl:' + p.id, p.name, plCount(p, avail), art, `A.navPlaylist('${pj(p.id)}')`, `data-rord="pl" data-rid="${esc(p.id)}" data-plctx="${esc(p.id)}"`);
  });
  return `<div id="bk-shelf-scroll" class="page-scroll scroll-thin" data-keep-scroll="bk-shelf" data-rbox="1" data-rgrid="1"><div class="bk-slvs">
    ${smart.join('')}${lists.join('')}
    <div class="bk-slv"><button type="button" class="bk-slv-go" data-fk="slv:new" onclick="A.openAddMenu('pl',event)"><span class="bk-art bk-art-add">${BK_ICON.plus}</span><b>新建歌单</b></button></div>
  </div></div>`;
}
function bkShelfCrate() {
  const nav = BK_SMART.map(([k, name]) => `<button type="button" class="u-btn bk-pill" data-fk="slv:${k}" onclick="A.go('${k}')">${name}</button>`).join('');
  const add = (cls, fk, inner) => `<button type="button" class="${cls}" data-fk="${fk}" onclick="A.openAddMenu('pl',event)" title="新建歌单" aria-label="新建歌单">${inner}</button>`;
  return `<div class="crate-nav"><div class="bk-pillbar">${nav}</div>${add('icon-btn', 'slv:new', BK_ICON.plus)}</div>
    ${S.playlists.length ? bkCrateBody() : `<div class="page-scroll scroll-thin" style="text-align:center">${bkEmptyState('还没有歌单', '新建一个歌单，就是箱里的一张唱片')}${add('btn btn-primary', 'crate:new', '新建歌单')}</div>`}`;
}
function bkShelfBody() { return S.searchQuery ? bkSearchBody() : S.settings.shelfView === 'crate' ? bkShelfCrate() : bkShelfGrid(); }
function bkShelfView() {
  return `<div class="page-head"><h2>乐库</h2><button type="button" class="icon-btn bk-gear" data-fk="slv:settings" onclick="A.go('settings')" title="设置" aria-label="设置">${BK_ICON.gear}</button>${bkViewPills('sv', 'setShelfView', S.settings.shelfView, ['grid', 'crate'])}<div class="bk-shelf-find">${bkSearchField(S.searchQuery, 'A.search', '搜索歌名、歌手、专辑')}</div></div>
    <div id="bk-view-body">${bkShelfBody()}</div>`;
}
function bkShelfPlay(k) {
  const paths = bkShelfPaths(k);
  if (!paths.length) return;
  S.playScope = paths;
  S.scopeRef = k.startsWith('pl:') ? { t: 'pl', id: k.slice(3) } : k === 'musiclib' ? null : { t: k };
  playIndex(idxOf(paths[0]), true);
  render();
}
async function bkShelfOpen(search) {
  if (S.boardEdit) return;
  if (search && S.side.on) await A.exitSide();
  S.searchQuery = '';
  A.go('shelf');
  renderNow();
  app.querySelector(search ? '.bd-pan [data-sk="A.search"]' : '.bd-pan .bd-x')?.focus();
}
function bkShelfBack() {
  const home = _bkPanFrom === 'board', k = S.view === 'playlist' ? 'pl:' + S.currentPlaylist : S.view;
  A.go(home ? 'board' : 'shelf');
  renderNow();
  const at = fk => app.querySelector(`[data-fk="${fk}"]`);
  (home ? at(_bkPanKey) || at('bd:lib') : at('slv:' + k) || at('crate'))?.focus();
}
function bkBackBtn() {
  const t = _bkPanFrom === 'board' ? '回到唱台' : '返回';
  return `<button type="button" class="icon-btn bk-back" data-fk="bk:back" onclick="bkShelfBack()" title="${t}" aria-label="${t}">${BK_ICON.back}</button>`;
}
