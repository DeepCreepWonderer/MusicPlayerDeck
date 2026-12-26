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
  if (miniBusy || S.mini) return;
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
  if (!S.mini || miniBusy) return;
  let fs = false;
  try { fs = await invoke('foreground_fullscreen'); } catch (e) { }
  if (!S.mini || miniBusy || !!fs === S._miniHidden) return;
  S._miniHidden = !!fs;
  uiSleepSync();
  const prev = miniTopFade;
  miniTopFade = (async () => {
    await prev;
    if (!fs) try { await win.setAlwaysOnTop(true); } catch (e) { }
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
