function tr(zh, en) { return S.settings.lang === 'en' ? en : zh; }
const I18N = {
  '搜索歌名、歌手、专辑': 'Search tracks, artists, albums',
  '回到唱台': 'Back to stage', '新建歌单': 'New playlist', '桌面歌词': 'Desktop lyrics', '白板': 'Board', '乐库': 'Library', '编辑白板': 'Edit board', '返回普通界面': 'Normal view', '恢复默认白板': 'Reset board', '恢复默认白板？': 'Reset board?', '当前布局将被清除。': 'The current layout will be cleared.', '加按键': 'Add key', '加歌单': 'Add playlist', '加播放卡': 'Add player', '歌单已删除': 'Playlist deleted', '歌单是空的': 'Playlist is empty', '未在播放': 'Not playing', '播放卡': 'Player',
  '换歌单': 'Switch playlist', '播放进度': 'Playback position', '随机：开': 'Shuffle: on', '随机：关': 'Shuffle: off', '单曲循环': 'Repeat one', '列表循环': 'Repeat all', '循环关闭': 'Repeat off', '桌面歌词：开': 'Desktop lyrics: on', '桌面歌词：关': 'Desktop lyrics: off',
  '音乐库': 'Library', '搜索': 'Search', '收藏': 'Favorites', '最近播放': 'Recent', '最常播放': 'Most Played', '设置': 'Settings', '已移除': 'Removed',
  '下一签': 'Up next', '确定': 'OK', '正在扫描音乐文件夹': 'Scanning music folder',
  '歌曲': 'Songs', '专辑': 'Albums', '艺术家': 'Artists', '歌名': 'Title', '网格': 'Grid', '列表': 'List', '唱片箱': 'Crate', '唱片架': 'Record shelf', '随机抽一张': 'Pick at random', '还没有歌单': 'No playlists yet', '新建一个歌单，就是箱里的一张唱片': 'Each playlist you create becomes a record in the crate', '放上唱台': 'Put on deck', '看曲目': 'View tracks', '上一张': 'Previous record', '下一张': 'Next record',
  '还没有音乐资料库': 'No music library yet',
  '选择一个文件夹,自动扫描其中的无损与 Hi-Res 音乐': 'Pick a folder to scan its lossless & Hi-Res music',
  '选择音乐文件夹': 'Choose Music Folder', '添加': 'Add', '添加文件': 'Add files', '添加文件夹': 'Add folder', '从文件创建': 'Create from files', '从文件夹创建': 'Create from folder', '正在扫描音乐文件夹…': 'Scanning music folder…', '正在准备扫描…': 'Preparing to scan…', '正在导入…': 'Importing…',
  '播放全部': 'Play All', '保存': 'Save', '取消': 'Cancel', '创建': 'Create', '完成': 'Done', '重置': 'Reset', '清除': 'Clear', '清空': 'Clear',
  '全选': 'Select all', '取消全选': 'Deselect all', '选择': 'Select', '移除': 'Remove', '恢复': 'Restore', '重命名': 'Rename', '关闭': 'Off',
  '加入收藏': 'Add to favorites', '取消收藏': 'Unfavorite', '加入播放列表': 'Add to playlist', '下一首播放': 'Play next', '加入队列': 'Add to queue',
  '加入最爱专辑': 'Add to favorite albums', '移出最爱专辑': 'Remove from favorite albums',
  '从音乐库移除': 'Remove from library', '从歌单移除': 'Remove from playlist', '从此歌单移除': 'Remove from this playlist',
  '恢复到音乐库': 'Restore to library', '恢复原始': 'Restore original', '删除播放列表': 'Delete playlist',
  '编辑信息': 'Edit info', '打开': 'Open', '打开专辑': 'Open album', '立即播放': 'Play now', '重命名播放列表': 'Rename playlist',
  '新建播放列表': 'New Playlist', '新建播放列表…': 'New playlist…', '新建空歌单': 'New empty playlist', '添加音乐文件夹': 'Add music folder', '从文件夹导入为歌单': 'Import folder as playlist',
  '切换歌单': 'Switch Playlist', '没有歌单': 'No playlists', '无匹配歌单': 'No matching playlists', '还没有播放列表': 'No playlists yet',
  '歌单': 'Playlists', '自建歌单': 'Playlists', '还没有自建歌单': 'No playlists yet', '新建': 'New', '刷新': 'Refresh', '刷新中': 'Refreshing', '更新文件夹歌曲': 'Update folder songs', '文件夹': 'Folder', '删除': 'Delete',
  '播放列表名称': 'Playlist name', '测试歌单': 'Test playlist', '导入歌单': 'Imported',
  '返回曲库': 'Back to Library', '已收藏': 'Favorited', '加载歌词…': 'Loading lyrics…', '暂无歌词': 'No lyrics', '随机播放当前列表': 'Shuffling current list', '已是最后一首': 'Last track',
  '音效与均衡器': 'Sound & EQ', '旁路 A/B': 'Bypass A/B', '已旁路': 'Bypassed', '居中': 'Center',
  '耳机补偿': 'Headphone EQ', '导入 AutoEQ 参数文件': 'Import AutoEQ file', '补偿曲线': 'Correction', '文件里没找到滤波器': 'No filters found in file',
  '平直': 'Flat', '流行': 'Pop', '摇滚': 'Rock', '爵士': 'Jazz', '古典': 'Classical', '人声': 'Vocal', '低音': 'Bass', '自定义': 'Custom',
  '淡入淡出': 'Crossfade', '响度均衡': 'Loudness', '单曲': 'Track', '睡眠定时器': 'Sleep timer',
  '耳机串音': 'Headphone crossfeed', '戴耳机时让左右声道轻微混合，听感更像音箱；用音箱时请关闭': 'Blends a little of each channel into the other so headphones sound more like speakers. Turn off for speakers.',
  '输出设备': 'Output device', 'WASAPI 独占': 'WASAPI Exclusive', '系统默认': 'System Default',
  '已从音乐库移除的歌曲': 'Removed songs', '播放记录': 'Play history', '还没有导入文件夹': 'No folders imported',
  '还没有收藏': 'No favorites yet', '还没有播放统计': 'No play stats yet', '还没有播放记录': 'No play history yet',
  '界面语言': 'Language',
  '移除音乐文件夹': 'Remove music folder', '不会删除硬盘上的音频文件': "Won't delete audio files on disk", '不会删除硬盘上的音频文件。': "Won't delete audio files on disk.",
  '清空移除列表': 'Clear removed list', ';重新扫描文件夹时它们会再次出现。': '; they reappear when you rescan.',
  '输入关键词,搜索你的曲库': 'Type to search your library',
  '没有匹配的曲目': 'No matching tracks', '没有已移除的歌曲': 'No removed songs',
  '此播放列表还没有歌曲 —— 在任意曲目上点 ⋯ 加入': 'This playlist is empty — add tracks via the ⋯ menu',
  '还没有收藏曲目 —— 点心形 ♥ 添加喜欢的音乐': 'No favorites yet — tap the ♥ to add',
  '还没有最爱专辑 —— 点「选择」把专辑加进来': 'No favorite albums — use “Select” to add',
  '未在播放': 'Not playing', '未知专辑': 'Unknown Album', '未知艺术家': 'Unknown Artist',
  '标题': 'Title', '格式': 'Format', '时长': 'Length',
  '只改软件里的显示,不改动音源文件': 'Display only, source file unchanged',
  '还没有艺术家': 'No artists yet', 
  '正在播放': 'Playing', '已暂停': 'Paused',
  '删除后无法恢复。': 'This cannot be undone.',
  '此播放列表还没有歌曲 —— 从音乐库播放任意曲目后加入播放列表': 'This playlist is empty — play any track from your library to add it',
  '强调色': 'Accent color', '深色模式': 'Dark mode',
  '赭石红': 'Clay Red', '靛青': 'Indigo', '墨绿': 'Forest Green',
  '普通': 'Standard', '专业模式': 'Professional',
  '诊断信息': 'Diagnostics', '查看诊断信息': 'View diagnostics',
  '恢复默认设置': 'Restore Defaults',
  '将恢复独占、响度均衡、耳机串音、淡入淡出、输出设备、均衡器、强调色、深色模式、界面字体和省电模式为默认值。': 'This resets exclusive mode, loudness, headphone crossfeed, crossfade, output device, EQ and power saving to defaults.',
  '取消扫描': 'Cancel scan',
  '当前皮肤': 'Current skin', '当前视图': 'Current view', '曲目总数': 'Total tracks',
  '正在扫描': 'Scanning', '已处理文件夹': 'Folders processed',
  '还没有正在播放的曲目': 'Nothing is playing yet', '去音乐库选一首开始播放': 'Pick a track from your library to start',
  '歌词': 'Lyrics', '在线搜索': 'Search online', '导入 .lrc 文件': 'Import .lrc file', '手动对时': 'Sync manually', '恢复内嵌歌词': 'Restore embedded lyrics',
  '恢复后将删除已保存的歌词': 'Your saved lyrics will be deleted', '搜索歌词': 'Search lyrics', '搜索中…': 'Searching…', '预览': 'Preview', '返回': 'Back',
  '同步歌词': 'Synced', '纯文本': 'Plain text', '开始对时': 'Start syncing', '播放': 'Play', '暂停': 'Pause', '从头播放': 'Restart', '回退上一句': 'Undo last line',
  '打点（空格）': 'Tap (Space)', '已完成': 'Completed',
  '没有网络连接，请检查网络后重试': 'No network connection. Check your connection and try again', '请求超时，请稍后重试': 'Request timed out. Try again later',
  '搜索失败，请稍后重试': 'Search failed. Try again later', '没有找到匹配的歌词': 'No matching lyrics found', '文件无法读取': 'Cannot read the file',
  '请选择 .lrc 或 .txt 文件': 'Choose a .lrc or .txt file', '文件过大': 'File is too large', '无法识别文件编码': 'Unknown file encoding', '文件里没有歌词': 'No lyrics in the file',
  '歌词行数过多': 'Too many lines', '保存失败': 'Save failed', '请先输入歌词': 'Enter some lyrics first',
  '在线歌词与自定义歌词': 'Online and custom lyrics',
  '唱台': 'Turntable', '日常': 'Daily', '旧白板': 'Old board', '便签': 'Note', '翻页': 'Turn', '新建便签': 'New note', '编辑便签': 'Edit notes', '切换浅色和深色': 'Toggle light / dark', '跟随封面': 'Follow cover', '自定义颜色': 'Custom color', '浅色': 'Light', '深色': 'Dark', '自动': 'Auto', '开始': 'Start', '结束': 'End', '界面字体': 'Interface font', '这张便签还是空的': 'This note is empty', '右键或长按任意位置，开始贴按键': 'Right-click or long-press anywhere to add keys', '恢复默认唱台': 'Reset Turntable', '恢复默认唱台？': 'Reset Turntable?',
  '删除这张便签？': 'Delete this note?', '贴在上面的按键会一起删除，无法恢复。': 'Its keys go with it. This cannot be undone.',
  '贴一个按键': 'Add a key', '贴按键': 'Add key', '便签名字': 'Note name', '便签样式': 'Note style', '删除便签': 'Delete note', '点任意位置，就贴在那里': 'Tap anywhere to stick one there',
  '装扮唱台': 'Deck style', '整套': 'Presets', '唱碟': 'Disc', '背景': 'Background', '原版黑胶': 'Classic vinyl', '声纹夜场': 'Night waves', '封面唱片': 'Picture disc', '素色书房': 'Quiet study', '动画': 'Animation', '唱臂': 'Tonearm', '转盘': 'Platter', '细线': 'Thin line', '弯臂': 'Curved arm', '音符': 'Music note', '默认': 'Default', '木纹': 'Wood grain', '大理石': 'Marble', '深色金属': 'Dark metal', '声纹': 'Waves', '换片': 'Record swap', '不动': 'Still', '盘面': 'Surface', '黑胶': 'Black', '彩胶': 'Colored', '封面': 'Cover', '中间标签': 'Center label', '我的图': 'My image', '专辑封面': 'Album cover', '我的图片': 'My picture', '纯色': 'Solid color', '换一张图片': 'Choose another image', '摆法': 'Layout', '整张靠右': 'Cover on the right', '铺满窗口': 'Fill window', '虚化': 'Blur', '压暗': 'Dim', '跟封面': 'Match cover', '恢复默认': 'Restore defaults', '唱碟和背景': 'Disc and background', '动画、盘面、标签、背景图': 'Animation, surface, label, background', '装扮': 'Customize', '未知图片位置': 'Unknown image slot', '读不到应用数据目录': 'Cannot open the app data folder', '只支持 PNG、JPG、WebP 图片': 'Only PNG, JPG and WebP images', '读不到这张图片': 'Cannot read this image', '图片超过 20MB': 'Image is larger than 20MB', '读不到已保存的图片': 'Cannot read the saved image', '这不是有效的图片': 'Not a valid image', '保存图片失败': 'Failed to save the image', '只支持 M3U 歌单': 'Only M3U playlists', '松开就播放': 'Drop to play', '没有可播放的歌': 'Nothing to play', '认不出这个文件的文字编码': "Cannot read this file's text encoding", '文件太大': 'The file is too large', '读不到这个文件': 'Cannot read this file', '文件名要以 .m3u8 结尾': 'The file name must end with .m3u8', '文件名要以 .mpdeck 结尾': 'The file name must end with .mpdeck', '复制失败': 'Could not copy the image', '截图失败': 'Could not capture the image', '截图超时': 'Capturing the image timed out', '只支持 MPDeck 布局文件': 'Only MPDeck layout files', '这不是有效的布局文件': 'Not a valid layout file', '布局里的图片用不了': 'The picture in this layout cannot be used', '登记失败': 'Could not register MPDeck with Windows', '打不开系统设置': 'Could not open Windows settings', '图片无效': 'Invalid image', '系统没有响应': 'Windows did not respond', '存不了临时图片': 'Could not save a temporary image', '没找到窗口': 'Window not found', '只支持 Windows': 'Windows only', '不支持的平台': 'Unsupported target', '打不开': 'Could not open',
};
const I18N_ATTR = {
  '音量': 'Volume', '更多': 'More', '正在播放，打开歌词': 'Now playing, open lyrics',
  '关闭': 'Close', '返回主窗口': 'Back to app', '桌面歌词': 'Desktop lyrics', '播放 / 暂停': 'Play / Pause',
  '删除播放列表': 'Delete playlist', '从文件夹导入为歌单': 'Import as playlist', '新建空歌单': 'New playlist', '独占': 'Exclusive',
  '单曲循环': 'Repeat one', '列表循环': 'Repeat all', '循环关闭': 'Repeat off', '静音': 'Mute',
  '迷你模式': 'Mini player', '迷你窗口': 'Mini player', '最小化': 'Minimize', '最大化': 'Maximize', '点击改名': 'Click to rename',
  '随机': 'Shuffle', '均衡器': 'Equalizer', '队列': 'Queue', '上一首': 'Previous', '下一首': 'Next', '播放/暂停': 'Play / Pause', '新建歌单': 'New playlist', '折叠': 'Collapse', '展开': 'Expand', '收藏': 'Favorite', '已收藏': 'Favorited',
  '搜索…': 'Search…', '搜索歌单…': 'Search playlists…', '搜索专辑、歌曲或艺术家…': 'Search albums, tracks, artists…', '搜索曲目…': 'Search tracks…',
  '移除': 'Remove', '重命名': 'Rename', '粘贴歌词': 'Paste lyrics',
  '颜色': 'Color', '装扮唱台': 'Deck style', '整套': 'Presets', '动画': 'Animation', '盘面': 'Surface', '中间标签': 'Center label', '背景': 'Background', '摆法': 'Layout',
};
const enCount = word => (_, n) => n + ' ' + word + (n === '1' ? '' : 's');
const I18N_RULES = [
  [/全部无损 \/ Hi-Res/g, 'All lossless / Hi-Res'],
  [/已选\s*(\d+)\s*首/g, '$1 selected'], [/已选\s*(\d+)\s*张/g, '$1 selected'],
  [/(\d+)\s*张专辑/g, enCount('album')], [/(\d+)\s*首收藏曲目/g, enCount('favorite')],
  [/(\d+)\s*首不在音乐库显示/g, '$1 not shown in library'], [/(\d+)\s*首曲目/g, enCount('track')],
  [/(\d+)\s*个歌单/g, enCount('playlist')], [/(\d+)\s*首待播/g, '$1 queued'], [/(\d+)\s*首/g, enCount('track')], [/(\d+)\s*张/g, '$1 selected'],
  [/已自动校正/g, 'Auto-adjusted'], [/第\s*(\d+)\s*\/\s*(\d+)\s*句/g, 'Line $1 / $2'], [/(\d+)\s*行/g, '$1 lines'], [/时长差/g, 'Duration diff'],
  [/(\d+)\s*段/g, '$1 bands'], [/(\d+)\s*分钟/g, '$1 min'], [/(\d+)\s*秒/g, '$1 s'],
  [/最近\s*(\d+)/g, 'Recent $1'], [/统计\s*(\d+)/g, 'tracked $1'], [/剩余/g, 'left'], [/版本/g, 'Version'],
  [/独占 · /g, 'Exclusive · '], [/共享混音/g, 'Shared mixer'], [/共享 · /g, 'Shared · '],
  [/睡眠定时器/g, 'Sleep timer'], [/播放记录/g, 'Play history'], [/已处理文件夹/g, 'Folders processed'],
  [/播放队列/g, 'Queue'], [/按曲库顺序/g, 'Library order'],
  [/清空这/g, 'Clear these'], [/条移除记录。只从软件里清除,/g, ' removed entries. App-side only,'],
];
function translateDom(root) {
  if (!root || S.settings.lang !== 'en') return;
  const keep = el => el?.closest('[translate]')?.getAttribute('translate') === 'no';
  const skip = (el, s) => keep(el) && !['未知专辑', '未知艺术家', '未在播放'].includes(s);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) {
    const raw = n.nodeValue; const key = raw.trim();
    if (!key || skip(n.parentElement, key)) continue;
    if (I18N[key] !== undefined) { n.nodeValue = raw.replace(key, I18N[key]); continue; }
    let out = raw;
    for (const [re, rep] of I18N_RULES) out = out.replace(re, rep);
    if (out !== raw) n.nodeValue = out;
  }
  const attrOf = p => I18N_ATTR[p] !== undefined ? I18N_ATTR[p] : I18N[p];
  for (const a of ['placeholder', 'title', 'aria-label']) root.querySelectorAll(`[${a}]`).forEach(el => {
    const s = el.getAttribute(a), v = skip(el, s) ? undefined : attrOf(s);
    if (v !== undefined) el.setAttribute(a, v);
  });
}
const LANGS = [['zh', '中文'], ['en', 'English']];
function applyAppTitle() {
  const t = 'MPDeck';
  document.title = t;
  try { win.setTitle(t).catch(() => { }); } catch (e) { }
}
