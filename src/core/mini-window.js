const MINI_SIZES = [184, 230, 276];
let miniBusy = false;
let miniTopFade = null;
async function miniSwitch(apply) {
  await miniTopFade;
  const fade = !mqReduce.matches;
  try {
    if (fade) { await invoke('window_fade', { hide: true }); await win.hide(); }
    await apply();
  } catch (e) { console.error(e); }
  finally {
    if (fade || S._miniHidden) await invoke('window_fade', { hide: false }).catch(e => console.error(e));
    S._miniHidden = false;
    uiSleepSync();
    try { await win.show(); await win.setFocus(); } catch (e) { console.error(e); }
  }
}
async function captureMiniPos() {
  if (!S.mini) return;
  try { if (await win.isMinimized()) return; const { x, y } = await win.outerPosition(); S._miniPos = { x, y }; } catch (e) { console.error(e); }
}
async function miniFit() {
  const n = S.settings.miniSize;
  document.documentElement.style.setProperty('--mz', n / 184);
  await win.setSize(new TAURI.window.LogicalSize(n, n));
  const m = await TAURI.window.currentMonitor();
  if (m) await winIntoArea(m.workArea);
}
async function setMiniSize(v) {
  if (miniBusy || !MINI_SIZES.includes(+v)) return;
  S.settings.miniSize = +v; savePersist(); render();
  if (!S.mini) return;
  miniBusy = true;
  try { await miniFit(); } catch (e) { console.error(e); } finally { miniBusy = false; }
}
async function openMini() {
  if (miniBusy || S.mini || S.side.on) return;
  miniBusy = true;
  try {
    await captureWinSize();
    await miniSwitch(async () => {
      S.miniMenu = { open: false };
      S.mini = true; renderNow();
      await win.setMinSize(new TAURI.window.LogicalSize(184, 184));
      if (S._miniPos) await win.setPosition(new TAURI.window.PhysicalPosition(S._miniPos.x, S._miniPos.y));
      await miniFit();
      await win.setResizable(false);
      await win.setAlwaysOnTop(true);
    });
    if (S._miniTimer) clearInterval(S._miniTimer);
    S._miniTimer = setInterval(() => A._miniTopCheck(), 400);
  } finally { miniBusy = false; }
}
async function _miniTopCheck() {
  if (!(S.mini || S.side.on) || miniBusy) return;
  if (S.side.on) await sideRefit();
  let fs = false;
  try { fs = await invoke('foreground_fullscreen'); } catch (e) { }
  if (!(S.mini || S.side.on) || miniBusy || !!fs === S._miniHidden) return;
  S._miniHidden = !!fs;
  uiSleepSync();
  const prev = miniTopFade;
  miniTopFade = (async () => {
    await prev;
    if (!fs) try { await win.setAlwaysOnTop(S.mini || S.side.top); } catch (e) { }
    await invoke('window_fade', { hide: !!fs });
  })().catch(() => { });
}
async function exitMini() {
  if (miniBusy || !S.mini) return;
  miniBusy = true;
  try {
    if (S._miniTimer) { clearInterval(S._miniTimer); S._miniTimer = null; }
    await captureMiniPos();
    saveSession();
    await miniSwitch(async () => {
      S.mini = false; renderNow();
      app.style.opacity = '1';
      let area = null;
      try { area = (await TAURI.window.currentMonitor())?.workArea; } catch (e) { console.error(e); }
      const L = TAURI.window.LogicalSize;
      const n = S._normSize || { w: 1180, h: 740 };
      await win.setAlwaysOnTop(false);
      await win.setResizable(true);
      await win.setMinSize(new L(MIN_WIN_W, MIN_WIN_H));
      await win.setSize(new L(n.w, n.h));
      if (area) await winIntoArea(area);
    });
  } finally { miniBusy = false; }
}
const sideMonitorAt = (list, p) => p && p.x != null && list.find(m =>
  p.x + 40 >= m.position.x && p.x + 40 < m.position.x + m.size.width && p.y + 20 >= m.position.y && p.y + 20 < m.position.y + m.size.height);
const sideListKey = list => list.map(m => [m.position.x, m.position.y, m.workArea.size.width, m.workArea.size.height, m.scaleFactor].join()).join('|');
let _sideList = '', _sideTick = 0;
async function sideFit(pick) {
  const list = await TAURI.window.availableMonitors();
  _sideList = sideListKey(list);
  const kept = sideMonitorAt(pick ? [pick] : list, S.side);
  const m = pick || kept || await TAURI.window.primaryMonitor() || list[0];
  if (!m) return;
  const { position: at, size: area } = m.workArea, sz = sideSize(S.side.ratio, S.side.size, area, m.scaleFactor);
  const P = TAURI.window.PhysicalPosition;
  await win.setPosition(kept ? new P(S.side.x, S.side.y) : new P(at.x + Math.max(0, Math.round((area.width - sz.width) / 2)), at.y + Math.max(0, Math.round((area.height - sz.height) / 2))));
  await win.setSize(new TAURI.window.PhysicalSize(sz.width, sz.height));
  await winIntoArea(m.workArea);
}
async function captureSidePos() {
  if (!S.side.on || miniBusy) return;
  try { if (await win.isMinimized()) return; const { x, y } = await win.outerPosition(); Object.assign(S.side, { x, y }); } catch (e) { console.error(e); }
}
async function sideApply(pick) {
  document.documentElement.classList.add('bd-sidewin');
  await win.setMinSize(null);
  await win.setResizable(false);
  await sideFit(pick);
  await win.setAlwaysOnTop(S.side.top);
}
function sideWatch() {
  if (S._miniTimer) clearInterval(S._miniTimer);
  S._miniTimer = setInterval(() => A._miniTopCheck(), 400);
}
async function openSide(ratio, pick) {
  if (miniBusy || S.mini || !BOARD_SHARE[ratio]) return;
  if (S.side.on) return sideSet({ ratio });
  S.addMenu = { open: false }; S.sidePick = null;
  miniBusy = true;
  try {
    if (!pick) {
      const list = await TAURI.window.availableMonitors();
      if (list.length > 1) { S.sidePick = { ratio, list, primary: await TAURI.window.primaryMonitor() }; render(); return; }
      pick = list[0];
    }
    const max = await win.isMaximized();
    if (max) await win.unmaximize();
    else await captureWinSize();
    const { x, y } = await win.outerPosition();
    S.side.from = { x, y, max };
    await miniSwitch(async () => {
      Object.assign(S.side, { on: true, ratio });
      sideBoard(); renderNow();
      await sideApply(pick);
    });
    await win.outerPosition().then(p => Object.assign(S.side, { x: p.x, y: p.y }));
    sideWatch(); saveSession();
  } catch (e) { noteErr(e); }
  finally { miniBusy = false; }
}
async function restoreSide() {
  if (!S.side.on || miniBusy) return;
  miniBusy = true;
  try {
    await miniSwitch(async () => { sideBoard(); renderNow(); await sideApply(); });
    sideWatch();
  } catch (e) { noteErr(e); }
  finally { miniBusy = false; }
}
function sideBoard() {
  S.view = 'board'; S.boardEdit = false; S.boardAdd = null; S.boardSel = null; S.boardLayouts = false; S.boardConfirm = null;
  S.addMenu = { open: false }; S.eqOpen = false; S.queueOpen = false;
}
async function sideSet(patch) {
  if (miniBusy || !S.side.on) return;
  miniBusy = true;
  try {
    await win.outerPosition().then(p => Object.assign(S.side, { x: p.x, y: p.y }));
    if (patch.ratio && S.boardEdit) BoardActions.boardEdit(false);
    Object.assign(S.side, patch); renderNow();
    if (patch.ratio || patch.size) await sideFit();
    await win.setAlwaysOnTop(S.side.top);
    await win.outerPosition().then(p => Object.assign(S.side, { x: p.x, y: p.y }));
    saveSession();
  } catch (e) { noteErr(e); }
  finally { miniBusy = false; }
}
async function exitSide() {
  if (miniBusy || !S.side.on) return;
  miniBusy = true;
  try {
    try { if (!await win.isMinimized()) { const { x, y } = await win.outerPosition(); Object.assign(S.side, { x, y }); } } catch (e) { console.error(e); }
    if (S._miniTimer) { clearInterval(S._miniTimer); S._miniTimer = null; }
    if (S.boardEdit) BoardActions.boardEdit(false);
    await miniSwitch(async () => {
      S.side.on = false;
      document.documentElement.classList.remove('bd-sidewin');
      renderNow();
      const L = TAURI.window.LogicalSize, n = S._normSize || { w: 1180, h: 740 }, from = S.side.from;
      await win.setAlwaysOnTop(false);
      await win.setResizable(true);
      if (from) await win.setPosition(new TAURI.window.PhysicalPosition(from.x, from.y));
      await win.setSize(new L(n.w, n.h));
      await win.setMinSize(new L(MIN_WIN_W, MIN_WIN_H));
      const m = sideMonitorAt(await TAURI.window.availableMonitors(), from) || await TAURI.window.primaryMonitor();
      if (m) await winIntoArea(m.workArea);
      if (from?.max) await win.maximize();
    });
    saveSession();
  } finally { miniBusy = false; }
}
async function sideRefit() {
  if (++_sideTick % 8 || miniBusy || !S.side.on) return;
  try {
    if (sideListKey(await TAURI.window.availableMonitors()) === _sideList) return;
    await sideSet({ size: S.side.size });
  } catch (e) { console.error(e); }
}

async function winIntoArea({ position: at, size: max }) {
  try {
    const [outer, pos, size] = await Promise.all([win.outerPosition(), win.innerPosition(), win.innerSize()]);
    const fit = (v, len, a, l) => Math.max(a, Math.min(v, a + l - len));
    const dx = fit(pos.x, size.width, at.x, max.width) - pos.x, dy = fit(pos.y, size.height, at.y, max.height) - pos.y;
    if (dx || dy) await win.setPosition(new TAURI.window.PhysicalPosition(outer.x + dx, outer.y + dy));
  } catch (e) { console.error(e); }
}
function miniMenuOpen() {
  const open = !S.miniMenu.open;
  S.miniMenu = { open, q: '' }; renderNow();
  if (open) setTimeout(() => { const i = document.getElementById('mini-search'); if (i) i.focus(); }, 30);
}
function miniMenuClose() { S.miniMenu = { open: false, q: '' }; render(); }
function miniSearch(v) {
  if (!S.miniMenu.open || (v || '') === S.miniMenu.q) return;
  S.miniMenu.q = v || '';
  Bus.emit('mini-list-patch');
}
function miniPlaylists() {
  const q = norm(S.miniMenu.q || '');
  return S.playlists.map(p => ({ p, n: p.tracks.filter(x => trackOf(x)).length }))
    .filter(({ p, n }) => n && (!q || p.name.toLowerCase().includes(q)));
}
function miniPickPlaylist(id) {
  const p = S.playlists.find(x => x.id === id); S.miniMenu = { open: false, q: '' };
  if (!p) { render(); return; }
  const paths = plPaths(p, '');
  if (!paths.length) { render(); return; }
  S.playScope = paths; S.scopeRef = { t: 'pl', id };
  const i = idxOf(paths[0]);
  if (i >= 0) playIndex(i, false);
  A.miniToast(p.name, true);
}
function miniToast(text, raw) {
  S._miniToast = text; S._miniToastRaw = !!raw; render();
  clearTimeout(S._miniToastT);
  S._miniToastT = setTimeout(() => { S._miniToast = ''; Overlay.sync(); }, 1600);
}
const MARQUEES = [
  { sel: '#mn-namebox', speed: 26, pad: 0, slots: [], fit: box => { box.style.textAlign = 'left'; } },
  { sel: '.bd-now strong', speed: 26, pad: 12, slots: [], fit: (box, roll) => {
    box.toggleAttribute('data-roll', roll);
    box.removeAttribute('data-tight');
    if (box.scrollHeight > box.clientHeight + 2) box.setAttribute('data-tight', '');
  } },
];
const mqEach = fn => MARQUEES.forEach(d => d.slots.forEach(fn));
const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const mqRO = new ResizeObserver(es => mqEach(m => { if (es.some(e => e.target === m.box || e.target === m.span)) mqFit(m); }));
mqReduce.addEventListener('change', () => mqEach(m => mqFit(m)));
function mqFit(m) {
  const { box, span, anim: old } = m;
  const over = box && span && !mqReduce.matches ? span.scrollWidth - box.clientWidth : 0;
  const key = over > 1 ? span.textContent + '|' + box.clientWidth + '|' + over : '';
  if (box) m.d.fit(box, !!key);
  if (old && key === m.key && old.effect.target === span) return;
  const at = old && key === m.key ? old.currentTime : 0;
  if (old) old.cancel();
  m.key = key; m.anim = null;
  if (!key) return;
  const hold = 1400, dist = over + m.d.pad, move = dist / m.d.speed * 1000, total = 2 * (hold + move);
  const start = 'translateX(0px)', end = `translateX(${-dist}px)`;
  m.anim = span.animate([
    { transform: start, offset: 0 },
    { transform: start, offset: hold / total },
    { transform: end, offset: (hold + move) / total },
    { transform: end, offset: (2 * hold + move) / total },
    { transform: start, offset: 1 },
  ], { duration: total, iterations: Infinity });
  m.anim.currentTime = at;
  if (!S.playing || uiAsleep) m.anim.pause();
}
function marqueeSync() {
  for (const d of MARQUEES) {
    const boxes = document.querySelectorAll(d.sel);
    while (d.slots.length < boxes.length) d.slots.push({ d });
    d.slots.forEach((m, i) => mqSlot(m, boxes[i] || null));
    d.slots.length = boxes.length;
  }
}
function mqSlot(m, box) {
  const span = box && box.firstElementChild;
  if (box !== m.box || span !== m.span) {
    for (const el of [m.box, m.span]) if (el) mqRO.unobserve(el);
    m.box = box; m.span = span;
    if (box && span) { mqRO.observe(box); mqRO.observe(span); } else mqFit(m);
  } else if (span && span.textContent !== m.text) mqFit(m);
  m.text = span && span.textContent;
  if (m.anim) { if (S.playing && !uiAsleep) m.anim.play(); else m.anim.pause(); }
}
