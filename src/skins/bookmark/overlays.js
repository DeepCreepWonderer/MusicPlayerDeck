function bkNewPlaylistHtml() {
  if (!S.np.open) return '';
  const eq = S.np.eq, ren = !!S.np.renameId;
  return `<div class="bk-modal-mask" onclick="A.npCancel()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">${eq ? tr('保存均衡器曲线', 'Save EQ curve') : ren ? '重命名播放列表' : '新建播放列表'}</div>
    <input id="npinput" class="bk-modal-input" value="${esc(S.np.name)}" oninput="A.npInput(this.value)"
      onkeydown="if(event.key==='Enter'&&!event.isComposing)A.npCreate()" ${eq ? `maxlength="24" placeholder="${tr('曲线名称，同名会覆盖', 'Curve name (same name overwrites)')}"` : 'placeholder="播放列表名称"'}/>
    <div class="bk-modal-actions"><button type="button" class="btn" onclick="A.npCancel()">取消</button><button type="button" class="btn btn-primary" onclick="A.npCreate()">${eq || ren ? '保存' : '创建'}</button></div>
  </div></div>`;
}
function bkFolderConfirmHtml() {
  if (!S.folderConfirm) return '';
  const dir = S.folderConfirm.dir;
  const cnt = S.tracks.filter(t => underFolder(t.path, dir)).length;
  return bkConfirmModal({
    title: '移除音乐文件夹',
    body: `<div class="clip" style="font-size:12px;margin-bottom:8px" translate="no">${esc(dir)}</div><span translate="no">${tr(`将从音乐库移除 <b>${cnt}</b> 首歌曲`, `Will remove <b>${cnt}</b> track${cnt === 1 ? '' : 's'} from library`)}</span><br/><b>不会删除硬盘上的音频文件。</b>`,
    confirmLabel: '移除', danger: true,
    oncancel: 'A.cancelRemoveFolder()', onconfirm: 'A.doRemoveFolder()',
  });
}
function bkClearRemovedConfirmHtml() {
  if (!S.confirmClear) return '';
  return bkConfirmModal({
    title: '清空移除列表',
    body: tr(`清空这 ${hiddenList().length} 条移除记录。只从软件里清除，不会删除硬盘上的音频文件；重新扫描文件夹时它们会再次出现。`, `Clear these ${hiddenList().length} removed entries. Audio files on disk are not deleted; they reappear when you rescan.`),
    confirmLabel: '清空', danger: true,
    oncancel: 'A.cancelClear()', onconfirm: 'A.clearRemoved()',
  });
}

const SkinActions_menuBoxW = 220;
function bkMenuItem(onclick, label, danger, raw) {
  return `<button type="button" data-fk="menu:${onclick.split('(')[0]}" class="u-btn bk-menu-item${danger ? ' danger' : ''}" onclick="${onclick}"${raw ? ' translate="no"' : ''} style="width:100%;justify-content:flex-start;scale:none;">${esc(label)}</button>`;
}
function bkCtxMenuHtml() {
  if (!S.menu.open) return '';
  const t = trackOf(S.menu.path);
  const fav = isFav(S.menu.path);
  const pls = S.playlists.map(p => bkMenuItem(`A.addToPlaylist('${p.id}','${pj(S.menu.path)}')`, p.name, false, true)).join('');
  const inPlaylist = S.view === 'playlist' && curPlaylist() && curPlaylist().tracks.includes(S.menu.path);
  return `<div class="bk-ctxmenu c-pop" data-fit="flip" style="left:${S.menu.x}px;top:${S.menu.y}px">
    <div class="bk-menu-label" translate="no">${esc(t ? t.title : '')}</div>
    ${bkMenuItem(`A.play('${pj(S.menu.path)}');A.closeMenu()`, '立即播放')}
    ${bkMenuItem(`A.playNext('${pj(S.menu.path)}')`, '下一首播放')}
    ${bkMenuItem(`A.addQueue('${pj(S.menu.path)}')`, '加入队列')}
    ${bkMenuItem(`A.toggleFav('${pj(S.menu.path)}')`, fav ? '取消收藏' : '加入收藏')}
    <div class="bk-menu-sep"></div>
    <div class="bk-menu-label">加入播放列表</div>
    <div style="max-height:140px;overflow-y:auto">${pls}</div>
    ${bkMenuItem(`A.newPlaylist('${pj(S.menu.path)}')`, '新建播放列表…')}
    <div class="bk-menu-sep"></div>
    ${inPlaylist ? bkMenuItem(`A.plRemove('${pj(S.menu.path)}');A.closeMenu()`, '从此歌单移除', true) : ''}
    ${bkMenuItem(`A.editInfo('${pj(S.menu.path)}')`, '编辑信息')}
    ${S.settings.onlineLyrics ? bkMenuItem(`A.lyOpen('${pj(S.menu.path)}')`, '歌词') : ''}
    ${bkMenuItem(`A.hideSong('${pj(S.menu.path)}')`, '从音乐库移除', true)}
  </div>`;
}
function bkAlbMenuHtml() {
  if (!S.albMenu.open) return '';
  const a = albumByKey(S.albMenu.key);
  const fav = S.favAlbums.has(S.albMenu.key);
  return `<div class="bk-ctxmenu c-pop" data-fit="flip" style="left:${S.albMenu.x}px;top:${S.albMenu.y}px">
    <div class="bk-menu-label" translate="no">${esc(a ? a.title : '')}</div>
    ${bkMenuItem(`A.openAlbum('${pj(S.albMenu.key)}');A.closeAlbMenu()`, '打开专辑')}
    ${bkMenuItem(`A.playAlbum('${pj(S.albMenu.key)}');A.closeAlbMenu()`, '播放全部')}
    <div class="bk-menu-sep"></div>
    ${bkMenuItem(`A.toggleFavAlbum('${pj(S.albMenu.key)}')`, fav ? '移出最爱专辑' : '加入最爱专辑')}
  </div>`;
}
function bkPlMenuHtml() {
  if (!S.plMenu.open) return '';
  const p = S.playlists.find(x => x.id === S.plMenu.id);
  return `<div class="bk-ctxmenu c-pop" data-fit="flip" style="left:${S.plMenu.x}px;top:${S.plMenu.y}px">
    <div class="bk-menu-label" translate="no">${esc(p ? p.name : '')}</div>
    ${bkMenuItem(`A.navPlaylist('${S.plMenu.id}');A.closePlMenu()`, '打开')}
    ${bkMenuItem(`A.renamePlaylist('${S.plMenu.id}')`, '重命名')}
    ${p && p.src ? bkMenuItem(`A.refreshPlaylist('${S.plMenu.id}');A.closePlMenu()`, '更新文件夹歌曲') : ''}
    ${bkMenuItem(`A.exportM3u('${S.plMenu.id}');A.closePlMenu()`, tr('导出 M3U 歌单', 'Export M3U playlist'))}
    <div class="bk-menu-sep"></div>
    ${bkMenuItem(`A.askDeletePlaylist('${S.plMenu.id}');A.closePlMenu()`, '删除播放列表', true)}
  </div>`;
}
function bkFootOpen(kind) { return S.addMenu.open && S.addMenu.kind === 'bd-' + kind; }
function bkFootPop(kind, btn) {
  const r = btn.getBoundingClientRect(), w = 220;
  const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
  btn.focus({ preventScroll: true });
  const down = r.top < window.innerHeight / 2;
  S.addMenu = { open: true, kind: 'bd-' + kind, x, y: down ? r.bottom + 4 : window.innerHeight - r.top + 8, down };
  Overlay.sync();
  btn.setAttribute('aria-expanded', 'true');
  document.querySelector('.bk-footpop [role^="menuitem"], .bk-footpop [data-hdrag]')?.focus({ preventScroll: true });
}
function bkFootKey(e) {
  const el = e.target;
  if (e.key === ' ' || e.key === 'Enter') return e.stopPropagation();
  if (el.getAttribute('role') === 'slider') {
    const v = { ArrowLeft: S.volume - 5, ArrowDown: S.volume - 5, ArrowRight: S.volume + 5, ArrowUp: S.volume + 5, Home: 0, End: 100 }[e.key];
    if (v !== undefined) { e.preventDefault(); e.stopPropagation(); setVol(v, true); return; }
  }
  const items = [...e.currentTarget.querySelectorAll('button, [tabindex]')], n = items.length, i = items.indexOf(el);
  const to = { Tab: e.shiftKey ? i - 1 : i + 1, ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); e.stopPropagation();
  items[(to + n) % n].focus();
}
function bkFootPopHtml() {
  const { kind, x, y, down } = S.addMenu;
  const at = down ? `top:${y}px;max-height:calc(100vh - ${y + 8}px);overflow-y:auto` : `bottom:${y}px`;
  const box = (cls, role, label, inner) => `<div class="bk-ctxmenu c-pop bk-footpop ${cls}" role="${role}" aria-label="${label}" style="left:${x}px;${at}" onkeydown="bkFootKey(event)">${inner}</div>`;
  if (kind === 'bd-vol') {
    queueMicrotask(() => { const p = document.querySelector('.bk-volpop'); if (p) { attachDrags(p.parentNode); bkUpdateVolume(); } });
    return box('bk-volpop', 'dialog', '音量', `<button type="button" class="u-btn bk-vol-mute" data-fk="menu:mute" data-vbtn aria-pressed="false" aria-label="静音" title="静音" onclick="setVol(S.volume > 0 ? 0 : (S.lastVol || 70), true)"></button>
      <div class="bk-vol" data-hdrag="vol" role="slider" tabindex="0" aria-label="音量" aria-valuemin="0" aria-valuemax="100"><i><b data-vfill></b></i></div><span data-vtxt></span>`);
  }
  const item = (fk, act, label, attrs = 'role="menuitem"', tail = '') => `<button type="button" ${attrs} data-fk="menu:${fk}" class="u-btn bk-menu-item" onclick="A.closeAddMenu();${act}"><span>${label}</span>${tail}</button>`;
  const desk = !!S.settings.deskLyric;
  const side = !S.side.on ? '' : item('lib', 'if(S.boardEdit)A.boardEdit(false);bkShelfOpen()', tr('乐库', 'Library'))
    + item('queue', 'A.openQueue()', tr('队列', 'Queue'))
    + item('lyric', 'A.openNow()', tr('歌词', 'Lyrics'))
    + item('vol', "bkFootPop('vol', document.querySelector('.titlebar [data-fk=&quot;bd:more&quot;]'))", tr('音量', 'Volume'))
    + item('mini', 'A.exitSide().then(A.openMini)', tr('迷你模式', 'Mini mode'))
    + item('min', 'A.winMin()', tr('最小化', 'Minimize'));
  return box('bk-morepop', 'menu', tr('更多', 'More'),
    side + item('look', "A.go('look')", tr('装扮唱台', 'Deck style'))
    + item('settings', "A.go('settings')", tr('设置', 'Settings'))
    + item('eq', 'A.openEq()', tr('均衡器', 'Equalizer'))
    + item('desk', 'A.toggleDeskLyric()', tr('桌面歌词', 'Desktop lyrics'), `role="menuitemcheckbox" aria-checked="${desk}"`, `<small>${desk ? tr('开', 'On') : tr('关', 'Off')}</small>`)
    + (desk ? item('desklock', `A.setDesk('deskLock', ${!S.settings.deskLock})`, tr('锁定桌面歌词', 'Lock desktop lyrics'), `role="menuitemcheckbox" aria-checked="${S.settings.deskLock}"`, `<small>${S.settings.deskLock ? tr('开', 'On') : tr('关', 'Off')}</small>`) : '')
    + item('theme', 'A.toggleBkDark()', S.settings.bkDark ? tr('换成浅色', 'Light mode') : tr('换成深色', 'Dark mode'))
    + item('edit', 'A.boardEdit(true)', tr('编辑便签', 'Edit notes'))
    + item('sets', 'A.boardLayouts(true)', tr('切换布局', 'Layouts'))
    + item('share', 'bkShareOpen()', tr('分享…', 'Share…'))
    + item('shot', 'bkShotCopy()', tr('复制唱台图片', 'Copy deck image'))
    + `<div class="bk-share" role="group" aria-label="${tr('副屏模式', 'Side screen')}"><span aria-hidden="true">${tr('副屏模式', 'Side screen')}</span>`
    + Object.keys(BOARD_SHARE).map(r => item('side' + r, `A.openSide('${r}')`, r, `role="menuitem" aria-label="${tr('副屏模式', 'Side screen')} ${r}"`)).join('') + '</div>');
}
function bkSidePickHtml() {
  if (!S.sidePick) return '';
  const { ratio, list, primary } = S.sidePick;
  const rows = list.map((m, i) => {
    const main = primary && m.position.x === primary.position.x && m.position.y === primary.position.y;
    return `<button type="button" data-fk="menu:sideScreen:${i}" class="u-btn bk-menu-item" style="width:100%;scale:none;display:flex;justify-content:space-between" onclick="A.openSide('${ratio}', S.sidePick.list[${i}])"><span>${tr('屏幕', 'Screen')} ${i + 1}${main ? tr('（主屏）', ' (main)') : ''}</span><span style="color:var(--ink-muted)" translate="no">${m.size.width}×${m.size.height}</span></button>`;
  }).join('');
  return `<div class="bk-modal-mask" onclick="A.sidePickClose()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">${tr('放到哪块屏幕', 'Choose a screen')}</div>
    <div class="bk-modal-body">${rows}</div>
    <div class="bk-modal-actions"><button type="button" class="btn" onclick="A.sidePickClose()">${tr('取消', 'Cancel')}</button></div>
  </div></div>`;
}
function bkShareHtml() {
  if (!S.share) return '';
  const { shareRatio: ratio, shareCaption: cap } = S.settings;
  const mood = activeBoard().items.some(it => it.type === 'mood');
  const capName = tr('加小字：用 MPDeck 布置', 'Add “Arranged with MPDeck”');
  const go = (to, label, tip) => `<button type="button" class="btn" data-fk="share:${to}" onclick="bkShareGo('${to}')">${label}${tip ? `<small>${tip}</small>` : ''}</button>`;
  return `<div class="bk-modal-mask" onclick="bkShareClose()"><div class="bk-modal bk-shr" role="dialog" aria-modal="true" aria-label="${tr('分享', 'Share')}" onclick="event.stopPropagation()" onkeydown="bkFootKey(event)">
    <div class="bk-shr-head"><div class="bk-modal-title">${tr('分享', 'Share')}</div><button type="button" class="btn" data-fk="share:close" onclick="bkShareClose()">${tr('关闭', 'Close')}</button></div>
    <div class="bk-shr-body" data-dlg-scroll>
      <div class="bk-pillbar" role="group" aria-label="${tr('比例', 'Ratio')}">${Object.keys(BOARD_SHARE).map(r => `<button type="button" class="u-btn bk-pill${r === ratio ? ' on' : ''}" data-fk="share:r${r}" aria-pressed="${r === ratio}" onclick="bkShareSet('shareRatio','${r}')">${r}</button>`).join('')}</div>
      <div class="bk-shr-row"><span>${capName}</span><button type="button" class="bk-toggle${cap ? ' on' : ''}" role="switch" aria-checked="${cap}" aria-label="${capName}" data-fk="share:cap" onclick="bkShareSet('shareCaption', ${!cap})"><span class="bk-toggle-knob"></span></button></div>
      <p>${tr('会替换剪贴板里的内容。打开后按 Ctrl+V 粘贴。', 'This replaces your clipboard. After the app opens, paste with Ctrl+V.')}</p>
      ${mood ? `<p class="bk-shr-mood">${tr('图里会拍到心情便签', 'Your mood note will be in the picture')}</p>` : ''}
      <div class="bk-shr-go">${go('copy', tr('只复制图片', 'Copy image only'))
        + go('wechat', tr('微信', 'WeChat'), tr('朋友圈推荐 9:16', '9:16 suggested for Moments'))
        + go('x', 'X', tr('推荐 16:10', '16:10 suggested'))
        + go('facebook', 'Facebook', tr('推荐 16:10', '16:10 suggested'))
        + go('more', tr('更多…', 'More…'), tr('Windows 分享', 'Windows Share'))}</div>
    </div>
    <div class="bk-shr-msg" role="status">${esc(S.share.msg)}</div>
  </div></div>`;
}
function bkAddMenuHtml() {
  if (!S.addMenu.open) return '';
  if (S.addMenu.kind.startsWith('bd-')) return bkFootPopHtml();
  const items = S.addMenu.kind === 'pl'
    ? bkMenuItem('A.closeAddMenu();A.newPlaylist(null)', '新建空歌单') + bkMenuItem('A.closeAddMenu();A.importPlaylistFiles()', '从文件创建') + bkMenuItem('A.closeAddMenu();A.importPlaylistFolder()', '从文件夹创建') + bkMenuItem('A.closeAddMenu();A.importM3u()', tr('导入 M3U 歌单', 'Import M3U playlist'))
    : bkMenuItem('A.closeAddMenu();A.pickFiles()', '添加文件') + bkMenuItem('A.closeAddMenu();A.pick()', '添加文件夹');
  return `<div class="bk-ctxmenu c-pop" data-fit="clamp" style="left:${S.addMenu.x}px;top:${S.addMenu.y}px">${items}</div>`;
}
function bkPlPickHtml() {
  if (!S.plPick.open) return '';
  const n = S.plPick.ids.length;
  const avail = libPathSet();
  const rows = S.playlists.map(p => `<button type="button" data-fk="menu:plPickAdd:${p.id}" class="u-btn bk-menu-item" style="width:100%;scale:none;display:flex;justify-content:space-between" onclick="A.plPickAdd('${p.id}')"><span class="clip" translate="no">${esc(p.name)}</span><span style="color:var(--ink-muted)">${plCount(p, avail)}</span></button>`).join('');
  return `<div class="bk-modal-mask" onclick="A.plPickClose()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">加入播放列表</div>
    <div class="bk-modal-body">已选 ${n} 首</div>
    <div style="margin-top:14px;max-height:45vh;overflow-y:auto">${rows || `<div style="font-size:12.5px;color:var(--ink-faint);padding:8px 2px">还没有播放列表</div>`}</div>
    ${bkMenuItem('A.plPickNew()', '新建播放列表…')}
    <div class="bk-modal-actions"><button type="button" class="btn" onclick="A.plPickClose()">取消</button></div>
  </div></div>`;
}
function bkEditHtml() {
  if (!S.edit.open) return '';
  const hasOverride = !!S.overrides[S.edit.path];
  const fld = (lbl, id, key) => `<div style="margin-top:14px"><div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px">${lbl}</div><input ${id ? `id="${id}"` : ''} class="bk-modal-input" style="margin-top:0" value="${esc(S.edit[key])}" oninput="A.editField('${key}',this.value)"/></div>`;
  return `<div class="bk-modal-mask" onclick="A.editCancel()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">编辑信息</div>
    ${fld('标题', 'editTitle', 'title')}${fld('艺术家', '', 'artist')}${fld('专辑', '', 'album')}
    <div class="bk-modal-actions" style="align-items:center">
      ${hasOverride ? `<button type="button" class="btn" onclick="A.editReset()" style="margin-right:auto">恢复原始</button>` : ''}
      <button type="button" class="btn" onclick="A.editCancel()">取消</button><button type="button" class="btn btn-primary" onclick="A.editSave()">保存</button>
    </div>
  </div></div>`;
}
function bkOverlaysHtml() { return lyRootHtml(); }
Bus.on('dialog', kind => ({ np: bkNewPlaylistHtml, plPick: bkPlPickHtml, edit: bkEditHtml, folder: bkFolderConfirmHtml, plDel: bkPlDeleteConfirmHtml, clear: bkClearRemovedConfirmHtml, reset: bkResetConfirmHtml, look: bkLookConfirmHtml, diag: bkDiagHtml, sidePick: bkSidePickHtml, share: bkShareHtml })[kind]());
Bus.on('menu', kind => ({ menu: bkCtxMenuHtml, albMenu: bkAlbMenuHtml, plMenu: bkPlMenuHtml, addMenu: bkAddMenuHtml })[kind]());
