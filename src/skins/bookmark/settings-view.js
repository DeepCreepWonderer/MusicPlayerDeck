function bkSettingsLabel(t) {
  return `<div style="font-size:11px;letter-spacing:2px;color:var(--ink-muted);margin-bottom:10px">${t}</div>`;
}
function bkSettingsRow(label, control, below) {
  return `<div class="bk-st">
    <span style="font-size:13.5px">${label}</span>${control}${below ? `<div style="flex-basis:100%">${below}</div>` : ''}
  </div>`;
}
function bkSettingsSection(inner) {
  return `<div class="bk-sec">${inner}</div>`;
}

function bkSettingsPills() {
  const on = !!S.settings.bkPro;
  return `<div class="bk-pillbar">
    <button type="button" data-fk="set:pro-0" aria-pressed="${!on}" class="u-btn bk-pill${on ? '' : ' on'}" onclick="A.setBkPro(false)">普通</button>
    <button type="button" data-fk="set:pro-1" aria-pressed="${!!on}" class="u-btn bk-pill${on ? ' on' : ''}" onclick="A.setBkPro(true)">专业模式</button>
  </div>`;
}

function bkAccentSwatches() {
  const cur = S.settings.bkAccent || 'clay';
  const pill = (v, name) => `<button type="button" class="u-btn bk-pill${cur === v ? ' on' : ''}" data-fk="set:accent-${v}" aria-pressed="${cur === v}" onclick="A.setBkAccent('${v}')">${name}</button>`;
  const color = cur === 'custom' ? `<input type="color" class="bk-color" data-fk="set:accent-hex" aria-label="自定义颜色" title="自定义颜色" value="${esc(S.settings.bkAccentHex)}" oninput="A.previewBkAccent(this.value)" onchange="A.setBkAccentHex(this.value)"/>` : '';
  return `<div style="display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:10px">${BK_ACCENTS.map(([v, name, hex]) => `<button type="button" class="u-btn" data-fk="set:accent-${v}" aria-label="${name}" aria-pressed="${cur === v}" onclick="A.setBkAccent('${v}')" title="${name}" style="flex:none;width:26px;height:26px;border-radius:50%;background:${hex};cursor:pointer;box-shadow:0 0 0 2px ${cur === v ? 'var(--ink)' : 'transparent'},0 0 0 4px var(--paper-panel)"></button>`).join('')}<div class="bk-pillbar">${pill('cover', '跟随封面')}${pill('custom', '自定义')}</div>${color}</div>`;
}
function bkDarkModeRow() {
  const s = S.settings;
  const pills = [['light', '浅色'], ['dark', '深色'], ['auto', '自动']].map(([v, name]) => `<button type="button" class="u-btn bk-pill${s.bkMode === v ? ' on' : ''}" data-fk="set:mode-${v}" data-bkmode="${v}" aria-pressed="${s.bkMode === v}" onclick="A.setBkMode('${v}')">${name}</button>`).join('');
  const time = (k, name) => `<label style="display:flex;align-items:center;gap:8px">${name}<input type="time" class="bk-select" data-fk="set:${k}" value="${esc(s[k])}" onchange="A.setBkTime('${k}', this.value)"/></label>`;
  return bkSettingsRow('深色模式', `<div class="bk-pillbar">${pills}</div>`,
    s.bkMode === 'auto' ? `<div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:14px;font-size:12.5px;color:var(--ink-muted)">${time('bkDarkFrom', '开始')}${time('bkDarkTo', '结束')}</div>` : '');
}

function bkFoldersSection() {
  const rows = S.folders.length ? S.folders.map(f => {
    const cnt = S.tracks.filter(t => underFolder(t.path, f)).length;
    return `<div class="bk-st">
      <div style="min-width:0"><div class="clip" style="font-size:13px" translate="no">${esc(folderBase(f))}</div><div class="clip" style="font-size:11px;color:var(--ink-muted);margin-top:2px" translate="no">${esc(f)}</div></div>
      <div style="display:flex;align-items:center;gap:10px;flex:none"><span style="font-size:12px;color:var(--ink-muted)">${cnt} 首</span><button type="button" class="btn" style="color:var(--danger);border-color:var(--danger)" onclick="A.askRemoveFolder('${pj(f)}')">移除</button></div>
    </div>`;
  }).join('') : `<div style="font-size:12.5px;color:var(--ink-faint);padding:2px 2px 10px">还没有导入文件夹</div>`;
  return rows + `<button type="button" data-fk="set:pick" class="btn" style="width:100%;scale:none;justify-content:center;border-style:dashed;cursor:pointer" onclick="A.pick()">添加音乐文件夹</button>`;
}

Bus.on('crossfade', () => {
  app.querySelectorAll('[data-hdrag="cross"] [data-fill]').forEach(e => { e.style.width = S.settings.crossfade / 12 * 100 + '%'; });
  app.querySelectorAll('[data-cross-txt]').forEach(e => { e.textContent = crossfadeLabel(); translateDom(e); });
});
function bkExclDesc() {
  return S.settings.exclusive && S.outInfo.exclusive && S.outInfo.desc ? `<div class="clip" style="font-size:11.5px;color:var(--accent);margin-top:2px">${esc(S.outInfo.desc.replace('独占 · ', ''))}${S.outInfo.bitPerfect ? ' · Bit-Perfect' : ''}</div>` : '';
}
function bkSettingsNormal() {
  const s = S.settings;
  return `
  ${bkSettingsSection(`${bkSettingsLabel(tr('外观', 'Appearance'))}
    ${bkSettingsRow('唱碟和背景<small style="display:block;color:var(--ink-muted)">动画、盘面、标签、背景图</small>', '<button type="button" class="btn" data-fk="st:look" onclick="A.go(\'look\')">装扮</button>')}
      ${bkSettingsRow('强调色', bkAccentSwatches())}
    ${bkDarkModeRow()}
    ${bkSettingsRow('界面字体', bkSelectField(s.bkFont, THEME_FONTS.map(f => [f[0], tr(f[1], f[2]), true]), 'A.setBkFont(this.value)'))}
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('播放', 'Playback'))}
    ${bkSettingsRow('淡入淡出', `<span data-cross-txt style="font-family:var(--font-mono);font-size:13px">${crossfadeLabel()}</span>`, `<div data-hdrag="cross" style="height:18px;display:flex;align-items:center;cursor:pointer"><div class="pb-track" style="flex:1"><div class="fill" data-fill style="width:${s.crossfade / 12 * 100}%"></div></div></div>`)}
    ${bkSettingsRow('响度均衡', bkSelectField(String(s.replaygain || 0), [['0', '关闭'], ['1', '单曲'], ['2', '专辑']], 'A.setReplayGain(this.value)'))}
    ${bkSettingsRow('耳机串音', bkToggle(!!s.crossfeed, 'A.toggleCrossfeed()', '耳机串音'),
      '<div style="font-size:11.5px;color:var(--ink-muted)">戴耳机时让左右声道轻微混合，听感更像音箱；用音箱时请关闭</div>')}
    ${bkSettingsRow('睡眠定时器' + (S.sleep.until ? ` · 剩余 <span id="sleep-remain" style="font-family:var(--font-mono);color:var(--accent)">${fmt(S.sleep.until - Date.now())}</span>` : ''), bkSelectField(String(S.sleep.min || 0), [['0', '关闭'], ['15', '15 分钟'], ['30', '30 分钟'], ['45', '45 分钟'], ['60', '60 分钟'], ['90', '90 分钟']], 'A.setSleep(this.value)'))}
    ${bkSettingsRow('界面语言', bkSelectField(s.lang, LANGS, 'A.setLang(this.value)'))}
    ${bkSettingsRow(tr('省电模式', 'Power saving') + `<small style="display:block;color:var(--ink-muted)">${tr('减少动画、关掉模糊，不影响音质', 'Less animation, no blur. Sound quality is unchanged.')}</small>`, bkSelectField(s.powerSave, [['off', tr('关闭', 'Off')], ['battery', tr('用电池时', 'On battery')], ['always', tr('始终', 'Always')]], 'A.setPowerSave(this.value)'))}
    ${bkSettingsRow(tr('小窗大小', 'Mini window size'), bkSelectField(String(s.miniSize), bkMiniSizes(), 'A.setMiniSize(this.value)'))}
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('桌面歌词', 'Desktop lyrics'))}
    ${bkSettingsRow('桌面歌词', bkToggle(!!s.deskLyric, 'A.toggleDeskLyric()', '桌面歌词'))}
    ${bkSettingsRow(tr('锁定（鼠标可点到后面的窗口）', 'Lock (clicks pass through)'), bkToggle(s.deskLock, `A.setDesk('deskLock', ${!s.deskLock})`, tr('锁定桌面歌词', 'Lock desktop lyrics')))}
    ${bkSettingsRow(tr('字号', 'Text size'), bkSelectField(String(s.deskSize), DESK_SIZES.map((n, i) => [String(n), [tr('小', 'Small'), tr('中', 'Medium'), tr('大', 'Large'), tr('特大', 'Extra large')][i]]), "A.setDesk('deskSize', +this.value)"))}
    ${bkSettingsRow(tr('文字颜色', 'Text color'), bkSelectField(s.deskColor, DESK_COLORS.map((c, i) => [c, [tr('跟随主题', 'Match theme'), tr('白', 'White'), tr('黑', 'Black'), tr('黄', 'Yellow'), tr('蓝', 'Blue'), tr('绿', 'Green')][i]]), "A.setDesk('deskColor', this.value)"))}
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('歌词', 'Lyrics'))}
    ${bkSettingsRow('在线歌词与自定义歌词', bkToggle(!!s.onlineLyrics, 'A.toggleOnlineLyrics()', '在线歌词与自定义歌词'))}
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('输出', 'Output'))}
    ${bkSettingsRow('输出设备', bkSelectField(s.output || '', [['', '系统默认'], ...S.outputs.map(n => [n, n, true])], 'A.setOutput(this.value)'))}
    ${bkSettingsRow('WASAPI 独占', bkToggle(!!s.exclusive, 'A.toggleExclusive()', 'WASAPI 独占'))}
    <div data-excl-desc>${bkExclDesc()}</div>
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('音乐文件夹', 'Folders'))}${bkFoldersSection()}`)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('音乐库', 'Library'))}
    ${bkSettingsRow(tr('双击歌曲用 MPDeck 打开', 'Open songs with MPDeck'), `<button type="button" class="btn" data-fk="set:default" onclick="A.openDefaultApps()">${tr('去系统设置', 'Open Windows settings')}</button>`,
      `<div style="font-size:11.5px;color:var(--ink-muted)">${tr('在系统设置里把 MPDeck 选为默认应用。程序换了位置后，要再点一次', 'Choose MPDeck as the default app there. If you move the program, click this again')}</div>`)}
    <button type="button" data-fk="set:removed" class="btn" style="width:100%;scale:none;justify-content:space-between;cursor:pointer" onclick="A.go('removed')"><span>已从音乐库移除的歌曲</span><span style="color:var(--ink-muted)">${hiddenList().length} 首 ›</span></button>
    ${bkSettingsRow('播放记录 · 最近 ' + recentCount() + ' · 统计 ' + playedCount(), `<button type="button" class="btn" style="color:var(--danger);border-color:var(--danger)" onclick="A.clearHistory()">清除</button>`)}
  `)}
  ${bkSettingsSection(`<div class="bk-st" style="justify-content:flex-start"><div style="width:40px;height:40px;border-radius:50%;background:var(--paper-card);display:flex;align-items:center;justify-content:center;color:var(--accent)">${BK_ICON.book}</div><div><div style="font-family:var(--font-serif);font-size:16px">MPDeck</div><div style="font-size:11px;color:var(--ink-muted);margin-top:2px">版本 ${APP_VERSION}</div></div></div>`)}
  `;
}

function bkSettingsPro() {
  return `
  ${bkSettingsSection(`${bkSettingsLabel(tr('诊断', 'Diagnostics'))}
    <button type="button" data-fk="set:diag" class="btn" style="width:100%;scale:none;justify-content:space-between;cursor:pointer" onclick="A.openBkDiag()"><span>查看诊断信息</span><span>›</span></button>
  `)}
  ${bkSettingsSection(`${bkSettingsLabel(tr('恢复', 'Reset'))}
    <button type="button" class="btn" style="color:var(--danger);border-color:var(--danger)" onclick="A.askResetBkDefaults()">恢复默认设置</button>
  `)}
  `;
}

function bkSettingsView() {
  return `<div class="page-head" style="justify-content:space-between;align-items:flex-end">
    ${bkBackBtn()}<div><h2>设置</h2></div>${bkSettingsPills()}
  </div>
  <div class="page-scroll scroll-thin" data-keep-scroll="settings-${S.settings.bkPro ? 'pro' : 'normal'}"><div style="max-width:640px">${S.settings.bkPro ? bkSettingsPro() : bkSettingsNormal()}</div></div>`;
}

function bkViewName(v) {
  const m = { musiclib: ['音乐库', 'Library'], album: ['专辑', 'Album'], favorites: ['收藏', 'Favorites'], recent: ['最近播放', 'Recent'], mostplayed: ['最常播放', 'Most Played'], playlist: ['歌单', 'Playlist'], playlists: ['歌单', 'Playlists'], shelf: ['乐库', 'Library'], search: ['搜索', 'Search'], settings: ['设置', 'Settings'], removed: ['已移除', 'Removed'], now: ['正在播放', 'Now Playing'], empty: ['音乐库', 'Library'], scanning: ['正在扫描', 'Scanning'], look: ['装扮唱台', 'Deck style'] };
  const e = m[v];
  return e ? tr(e[0], e[1]) : v;
}
function bkDiagHtml() {
  if (!S._bkDiagOpen) return '';
  const c = cur();
  const rows = [
    ['当前视图', bkViewName(S.view)],
    ['曲目总数', String(S.tracks.length)],
    ['输出设备', S.settings.output || '系统默认', !!S.settings.output],
    ['版本', APP_VERSION],
  ];
  const body = rows.map(([k, v, raw]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;font-size:12.5px"><span style="color:var(--ink-muted)">${esc(k)}</span><span style="font-family:var(--font-mono)"${raw ? ' translate="no"' : ''}>${esc(v)}</span></div>`).join('');
  return `<div class="bk-modal-mask" onclick="A.closeBkDiag()"><div class="bk-modal" onclick="event.stopPropagation()">
    <div class="bk-modal-title">诊断信息</div>
    <div class="bk-modal-body" style="margin-top:4px">${body}</div>
    <div class="bk-modal-actions"><button type="button" class="btn btn-primary" onclick="A.closeBkDiag()">完成</button></div>
  </div></div>`;
}

function bkResetConfirmHtml() {
  if (!S._bkResetConfirm) return '';
  return bkConfirmModal({
    title: '恢复默认设置',
    body: '将恢复独占、响度均衡、耳机串音、淡入淡出、输出设备、均衡器、强调色、深色模式、界面字体和省电模式为默认值。',
    confirmLabel: '恢复默认设置',
    danger: true,
    oncancel: 'A.cancelResetBkDefaults()',
    onconfirm: 'A.confirmResetBkDefaults()',
  });
}
