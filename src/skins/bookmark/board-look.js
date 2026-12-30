const BD_WAX = `<div class="bd-w"><div class="bd-rot"><div class="bd-face"></div><div class="bd-lbl"></div></div><div class="bd-tape" aria-hidden="true"><i></i><i></i></div><canvas class="bd-wv" width="760" height="760"></canvas><div class="bd-gls"></div></div>`;
const BD_ARM = (() => {
  const line = (d, c, w, x = '') => `<path d="${d}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round;${x}"/>`;
  const drop = 'translate:0 calc(.7px + var(--lift)*1px)';
  const shade = (d, w) => `<g class="bd-ag">${line(d, 'rgba(10,6,3,.28)', w, drop)}</g>`;
  const tip = (x, y = 0) => `<circle cx="${x}" cy="${y}" r=".75" style="fill:var(--accent);stroke:rgba(255,248,234,.85);stroke-width:.25"/>`;
  const grab = d => `<path class="bd-grab" d="${d}"/>`;
  const edge = 'rgba(14,10,8,.6)', cream = '#E8E2D8', bend = 'M-5.5.9 12-1.9C22-3.5 27-3.7 33-1.7S41 .4 44.5.2';
  const stem = 'M-.5-.42C2-1.6 3.2-4 6.6-5 9.6-5.9 11-6.4 12-8 11.9-5.2 10.2-3.4 7-2.5 5-1.9 4.3-1.2 4-.42H26V.42H-.5Z', head = 'cx="25.2" cy="2.1" rx="2.75" ry="2" transform="rotate(24 25.2 2.1)"';
  const arms = {
    line: `${shade('M-4 0H49', 1.1)}<g class="bd-ag">${line('M-4.5 0H45', 'rgba(18,14,12,.6)', 1.05)}${line('M-4.5 0H45', cream, .5)}<rect x="44" y="-.95" width="6.4" height="1.9" rx=".95" style="fill:#1b1816;stroke:rgba(232,226,216,.75);stroke-width:.28"/>${tip(50.2)}${grab('M20-4h35v8H20z')}</g><circle r="1.5" style="fill:#1b1816;stroke:${cream};stroke-width:.4"/>`,
    curve: `${shade(bend, 1.7)}<g class="bd-ag">${line(bend, edge, 1.4)}${line(bend, 'var(--ac)', .9)}${line(bend, 'rgba(255,255,255,.5)', .25, 'translate:0 -.2px')}<path d="M50.8-.6 44.6-1.3Q43.6 0 44.6 1.5L50.6.8Q51.2.1 50.8-.6Z" style="fill:var(--ac);stroke:${edge};stroke-width:.3"/>${tip(50.2)}${grab('M20-7h35V4H20z')}</g><circle r="2" style="fill:var(--ac);stroke:${edge};stroke-width:.35"/><circle r=".7" style="fill:${edge}"/>`,
    note: `${shade('M0 0H26', 1.1)}<g class="bd-ag"><g style="${drop}"><ellipse ${head} style="fill:rgba(10,6,3,.28)"/></g></g><g class="bd-ag"><g style="fill:var(--ac);stroke:${edge};stroke-width:.32;stroke-linejoin:round"><path d="${stem}"/><ellipse ${head}/></g>${line('M23.3 1.5Q24 .7 25.2.8', 'rgba(255,255,255,.6)', .35)}${tip(25.4, 2.3)}${grab('M15-4h15V7H15z')}</g>`,
  };
  return `<svg class="bd-arm" data-prog="arc" viewBox="-50 -50 100 100" aria-hidden="true">${Object.entries(arms).map(([k, s]) => `<g data-k="${k}" transform="translate(${ARM_AT.join(' ')})">${s}</g>`).join('')}</svg>`;
})();
const BD_ARM_TH = {
  line: '<path d="M0 0H48" stroke="#E8E2D8" stroke-width="4"/>',
  curve: '<path d="M0 0 12-3C22-6 27-6 33-3S41 1 48 0" stroke="var(--ac)" stroke-width="6"/>',
  note: '<path d="M1 0C4-6 14-7 16-15 20-6 12-3 6 0M1 0H36" stroke="var(--ac)" stroke-width="4"/><ellipse cx="35" cy="5" rx="7" ry="5" fill="var(--ac)" transform="rotate(24 35 5)"/>',
};
const bkArmThumb = v => `<svg class="bd-arm1" viewBox="-50 -50 100 100" aria-hidden="true"><g transform="translate(${ARM_AT.join(' ')}) rotate(50)" fill="none" stroke-linecap="round" stroke-linejoin="round">${BD_ARM_TH[v]}</g></svg>`;

let _bkHold = null;
function bkDeckCover() {
  const p = cur()?.path;
  if (!p) return (_bkHold = null);
  if (coverCache[p]) return (_bkHold = coverCache[p]);
  return _coverFail.has(p) && !_coverWait.has(p) ? (_bkHold = null) : _bkHold;
}
const bkDeckImgs = { bg: {}, label: {} };
function bkDeckImg(slot) {
  const v = S.settings.deck[slot === 'bg' ? 'imgV' : 'limgV'], c = bkDeckImgs[slot];
  if (!v) return null;
  if (c.v !== v) {
    Object.assign(c, { v, url: null, done: false });
    const end = url => { if (c.v !== v) return; Object.assign(c, { url, done: true }); bkBgSync(); };
    invoke('deck_image', { slot: deckSlot(slot, v) }).then(end, () => end(null));
  }
  return c.url;
}
async function bkDeckPick(slot) {
  const path = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('选择图片', 'Choose image'), filters: [{ name: tr('图片', 'Images'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (!path) return;
  const v = Date.now();
  let url;
  try { url = await invoke('deck_image', { slot: deckSlot(slot, v), path }); }
  catch (e) { flashNote(tr(String(e), I18N[e] || String(e))); return; }
  const d = S.settings.deck, key = slot === 'bg' ? 'imgV' : 'limgV';
  const was = { ...d };
  d[key] = v;
  Object.assign(bkDeckImgs[slot], { v, url, done: true });
  if (slot === 'bg') Object.assign(d, { bg: 'img', fit: 'full', bgX: 50, bgY: 50, bgZ: 100 }); else d.label = 'img';
  savePersist(); render(); boardDropImages(null, was);
}

let _bkShotBusy = false;
function bkPackTall(cv, w, h, u) {
  const items = [...activeBoard().items].sort((a, b) => a.y - b.y || a.x - b.x), pad = 16;
  const top = h - 36 - .82 * u - 14 - BOARD_INSET;
  const { s, pos } = boardPack(items.map(it => boardSpan(it, cv)), w - 2 * (BOARD_INSET + pad), top - 10, 22);
  return { s, notes: items.map((it, i) => ({ it, sel: `.bd-item[data-bd="${CSS.escape(it.id)}"]`, cx: pad + pos[i].cx, cy: pos[i].cy })) };
}
const _bkSideStyle = typeof document !== 'undefined' && document.createElement('style');
function bkSidePack() {
  if (document.documentElement.classList.contains('bd-shot')) return;
  if (!S.side.on || S.side.ratio !== '9:16' || !app.querySelector('.bd-canvas') || activeBoard().items.some(it => it.at?.['9:16'])) return _bkSideStyle.remove();
  const cv = boardCanvas(), { s, notes } = bkPackTall(cv, innerWidth, innerHeight, cv.z * 900);
  _bkSideStyle.textContent = notes.map(({ it, sel, cx, cy }) =>
    `.c-board.bd-side ${sel}{left:${cx - it.w * cv.z * s / 2}px!important;top:${cy - it.h * cv.z * s / 2}px!important;--z:${cv.z * s}px}`).join('\n');
  if (!_bkSideStyle.isConnected) document.head.append(_bkSideStyle);
}
if (typeof addEventListener === 'function') addEventListener('resize', () => {
  if (app.querySelector('.bd-canvas')?.clientWidth && boardSideFit()) render();
  bkSidePack();
});
function bkShareLayout(ratio) {
  const cv = boardCanvas(), u = cv.z * 900, [rw, rh] = BOARD_SHARE[ratio], f = boardFrame(ratio, u);
  const n = Math.floor(Math.min(innerWidth / rw, innerHeight / rh));
  if (S.side.on && S.side.ratio === ratio) return { width: rw * n, height: rh * n, css: '' };
  let css = `.c-shell.c-shell.c-board{width:${f.w}px!important;height:${f.h}px!important;max-width:none!important;transform-origin:0 0!important;transform:scale(${(rw * n + 1) / f.w})!important}
.c-board .bd-stage{--u:${u}px!important}`;
  if (ratio === '9:16') {
    const { s, notes } = bkPackTall(cv, f.w, f.h, u);
    for (const { it, sel, cx, cy } of notes)
      css += `\n.c-board ${sel}{left:${cx - it.w * cv.z / 2}px!important;top:${cy - it.h * cv.z / 2}px!important;scale:${s}!important}`;
    css += `\n.c-board .bd-bg-c{width:calc(100% + var(--blur) * 4)!important;height:auto!important;-webkit-mask-image:linear-gradient(#000 70%,transparent)!important;mask-image:linear-gradient(#000 70%,transparent)!important}`;
  }
  return { width: rw * n, height: rh * n, css };
}
function bkShareCaptionCss(width, height) {
  const fs = Math.min(width, height) / 44;
  const disc = height > width ? '\n.c-board .bd-disc{scale:.8;transform-origin:0 100%}\n.c-board .bd-disc[data-face="tape"]{left:calc(var(--u) * -.06)}' : '';
  return `${disc}\nhtml::after{content:"${tr('用 MPDeck 布置', 'Arranged with MPDeck')}";position:fixed;left:${width - fs / 2}px;top:${height - fs / 2}px;transform:translate(-100%,-100%);white-space:nowrap;padding:.2em .7em;border-radius:99px;font:600 ${fs}px/1.4 var(--font-sans);color:#fff;background:rgba(0,0,0,.55);z-index:2147483647;pointer-events:none}`;
}
async function bkShotBlob(ratio, caption) {
  const root = document.documentElement;
  const frames = () => new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 500); });
  const style = document.createElement('style');
  try {
    if (ratio) { await frames(); await invoke('deck_cover', { on: true }); }
    root.classList.add('bd-shot');
    if (ratio) root.classList.add('bd-share');
    document.activeElement?.blur();
    await frames();
    let width = innerWidth, height = innerHeight;
    if (ratio) {
      let css;
      ({ width, height, css } = bkShareLayout(ratio));
      if (css) _bkSideStyle.remove();
      style.textContent = css + (caption ? bkShareCaptionCss(width, height) : '');
      document.head.append(style);
      await frames();
    }
    return new Blob([await invoke('deck_shot', { width, height, page: innerWidth })], { type: 'image/png' });
  } finally {
    root.classList.add('bd-still');
    style.remove(); root.classList.remove('bd-shot', 'bd-share');
    bkSidePack();
    await frames();
    root.classList.remove('bd-still');
    if (ratio) {
      await new Promise(r => setTimeout(r, 300));
      await invoke('deck_cover', { on: false });
    }
  }
}
async function bkShotRun(ratio, caption) {
  const shot = bkShotBlob(ratio, caption);
  shot.catch(() => {});
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': shot })]).catch(async () => { await shot; throw '复制失败'; });
}
async function bkShotCopy() {
  if (_bkShotBusy) return;
  _bkShotBusy = true;
  try {
    await bkShotRun();
    flashNote(tr('已复制，可直接粘贴', 'Copied, ready to paste'));
  } catch (e) { noteErr(e); }
  finally { _bkShotBusy = false; }
}

function bkShareOpen() {
  S.share = { from: document.activeElement?.getAttribute?.('data-fk') || 'bd:more', msg: '' };
  renderNow();
  document.querySelector('.bk-shr [aria-pressed="true"]')?.focus({ preventScroll: true });
}
function bkShareClose() {
  const from = S.share?.from;
  S.share = null;
  renderNow();
  (document.querySelector(`[data-fk="${from}"]`) || document.querySelector('[data-fk="bd:more"]'))?.focus({ preventScroll: true });
}
function bkShareSet(key, v) {
  S.settings[key] = v;
  S.share.msg = '';
  savePersist();
  renderNow();
}
async function bkShareGo(to) {
  const panel = S.share;
  if (_bkShotBusy || !panel) return;
  _bkShotBusy = true;
  const { shareRatio: ratio, shareCaption: caption } = S.settings;
  const why = e => tr(String(e), I18N[e] || String(e));
  let msg;
  panel.msg = tr('处理中…', 'Working…'); renderNow();
  try {
    if (to === 'more') {
      try {
        const shot = bkShotBlob(ratio, caption);
        await invoke('share_image', new Uint8Array(await (await shot).arrayBuffer()));
        msg = tr('已打开 Windows 分享', 'Windows Share is open');
      } catch (e) {
        msg = tr(`Windows 分享没打开（${why(e)}）。已经开着就接着用，否则请改用「只复制图片」`, `Windows Share did not open (${why(e)}). If it is already open, use it; otherwise use "Copy image only"`);
      }
    } else {
      await bkShotRun(ratio, caption);
      msg = tr('图已复制，按 Ctrl+V 粘贴', 'Image copied. Paste with Ctrl+V');
      if (to !== 'copy') {
        try {
          await invoke('share_open', { to });
        } catch {
          msg = to === 'wechat'
            ? tr('图已复制，没找到微信，请自己打开后粘贴', 'Image copied. WeChat was not found, open it yourself and paste')
            : tr('图已复制，浏览器没打开', 'Image copied, but the browser did not open');
        }
      }
    }
  } catch (e) { msg = why(e); }
  finally { _bkShotBusy = false; }
  if (S.share !== panel) return;
  panel.msg = msg;
  renderNow();
  if (document.activeElement === document.body) document.querySelector(`[data-fk="share:${to}"]`)?.focus({ preventScroll: true });
}

const BK_LOOK_FILTER = () => [{ name: tr('MPDeck 布局', 'MPDeck layout'), extensions: ['mpdeck'] }];
async function bkLookExport() {
  const { look, images } = lookData(['bg', 'label'].filter(k => S.settings.deck[k === 'bg' ? 'imgV' : 'limgV'] && !(bkDeckImgs[k].done && !bkDeckImgs[k].url)));
  try {
    const path = await TAURI.dialog.save({ title: tr('导出布局', 'Export layout'), defaultPath: tr('我的唱台', 'My deck') + '.mpdeck', filters: BK_LOOK_FILTER() });
    if (!path) return;
    await invoke('save_look', { path, look, images: images.map(k => deckSlot(k, S.settings.deck[k === 'bg' ? 'imgV' : 'limgV'])) });
    flashNote(tr('布局已导出', 'Layout exported'));
  } catch (e) { noteErr(e); }
}
async function bkLookImport() {
  try {
    const path = await TAURI.dialog.open({ directory: false, multiple: false, title: tr('导入布局', 'Import layout'), filters: BK_LOOK_FILTER() });
    if (!path) return;
    const look = lookParse(await invoke('read_look', { path }));
    if (!look) throw '这不是有效的布局文件';
    S.lookImport = { path, ...look }; render();
  } catch (e) { noteErr(e); }
}
function bkLookCancel() { S.lookImport = null; render(); }
async function bkLookApply() {
  const m = S.lookImport, d = m.deck;
  S.lookImport = null; render();
  let err = null;
  const was = { ...S.settings.deck };
  for (const [slot, key, plain] of [['bg', 'imgV', 'cover'], ['label', 'limgV', 'acc']]) {
    if (d[slot] !== 'img') continue;
    try {
      if (!m.images.includes(slot)) throw '布局里的图片用不了';
      const v = Date.now(), url = await invoke('deck_image', { slot: deckSlot(slot, v), path: m.path });
      d[key] = v;
      Object.assign(bkDeckImgs[slot], { v, url, done: true });
    } catch (e) { err = e; d[slot] = plain; }
  }
  Object.assign(S.settings, { deck: d }, m.theme);
  bkDarkSync(); bkThemePush();
  const old = S.boards;
  S.boards = S.side.on ? { ...old, side: boardCopy(m.boards, boardSideId) } : { ...m.boards, ...(old?.side && { side: old.side }) }; S.boardSel = null; S.boardAdd = null; S.boardConfirm = null;
  savePersist(); render(); boardDropImages(old, was);
  if (S.settings.deskLyric) pushDeskLyric(true);
  if (err) noteErr(err); else flashNote(tr('布局已导入', 'Layout imported'));
}
function bkLookConfirmHtml() {
  const m = S.lookImport;
  if (!m) return '';
  return bkConfirmModal({
    title: tr('导入布局', 'Import layout'),
    body: (S.side.on
      ? tr('会替换副屏的便签页（主版面不动），以及唱碟、背景、配色、深色模式和界面字体（这些两边共用）。想留着现在的，先导出一份。', 'This replaces the side screen note pages (the main window keeps its own), plus disc, background, colors, dark mode and font (shared by both). To keep the current ones, export them first.')
      : tr('会替换当前这套布局的便签页，以及唱碟、背景、配色、深色模式和界面字体。想留着现在的，先导出一份。', 'This replaces the note pages of the current layout, plus disc, background, colors, dark mode and font. To keep the current ones, export them first.'))
      + (m.lost ? '<br>' + tr(`有 ${m.lost} 张歌单便签在这里没有同名歌单，不会导入。`, `${m.lost} playlist notes have no playlist with the same name here and will be left out.`) : ''),
    confirmLabel: tr('导入', 'Import'),
    danger: true, oncancel: 'bkLookCancel()', onconfirm: 'bkLookApply()',
  });
}

function bkAvgColor(img) {
  const x = document.createElement('canvas').getContext('2d');
  x.canvas.width = x.canvas.height = 12;
  x.drawImage(img, 0, 0, 12, 12);
  const px = x.getImageData(0, 0, 12, 12).data, sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    const s = Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) + 8;
    for (let j = 0; j < 3; j++) sum[j] += px[i + j] * s;
    n += s;
  }
  return sum.map(v => v / n);
}
const _bkAcc = { src: null, want: null, c: '' };
let _bkAccHold = null, _bkAccT = 0;
function bkAccentSet(c) {
  if (coverAccent === c) return;
  coverAccent = c;
  bkThemePush();
}
function bkCoverAccent() {
  if (S.settings.bkAccent !== 'cover') return;
  clearTimeout(_bkAccT);
  if (uiAsleep && !(S.settings.deskLyric && !S.settings.deskColor)) { _bkAcc.want = null; return; }
  const p = cur()?.path, src = p && coverCache[p];
  if (!src) {
    _bkAcc.want = null;
    if (!p) return bkAccentSet('');
    _bkAccT = setTimeout(() => { if (!coverCache[p]) bkAccentSet(''); }, 600);
    if (!_bkAccHold) document.body.append(_bkAccHold = Object.assign(document.createElement('i'), { className: 'bk-acc', hidden: true }));
    applyCover(_bkAccHold, p);
    return;
  }
  if (_bkAcc.want === src) return;
  _bkAcc.want = src;
  if (_bkAcc.src === src) return bkAccentSet(_bkAcc.c);
  const img = new Image();
  img.src = src;
  img.decode().then(() => {
    const avg = bkAvgColor(img);
    return Math.max(...avg) - Math.min(...avg) < 24 ? '' : themeHex(avg);
  }).catch(() => '').then(c => {
    if (_bkAcc.want !== src) return;
    Object.assign(_bkAcc, { src, c });
    bkAccentSet(c);
  });
}
const _bkTint = { src: null, want: null, c: '#4A3A30' };
function bkTint(src) {
  if (!src) return '#4A3A30';
  if (_bkTint.src === src) return _bkTint.c;
  if (_bkTint.want !== src) {
    _bkTint.want = src;
    const img = new Image();
    img.src = src;
    img.decode().then(() => {
      const avg = bkAvgColor(img), k = Math.min(1, 96 / (Math.max(...avg) || 1));
      return themeHex(avg.map(v => v * k));
    }).catch(() => '#4A3A30').then(c => {
      if (_bkTint.want !== src) return;
      Object.assign(_bkTint, { src, c });
      bkBgSync();
    });
  }
  return _bkTint.c;
}
function bkPaintImg(el, src) {
  if (el._src === src) return;
  el._src = src;
  el.style.backgroundImage = src ? `url("${src}")` : '';
}

function bkDeckAttrs() {
  const d = S.settings.deck;
  return { anim: d.anim, arm: d.arm, plat: d.plat, ...deckEff(d, !!bkDeckCover(), !!bkDeckImg('label')) };
}
const BD_RPM = { arm: 2.8, wave: .7, roll: 1.4 };
let _bkSpd = 0, _bkRampId = 0, _bkRampAt = 0;
window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => bkDeckSync());
const bkDeckSpeed = () => (!uiAsleep && S.playing && !npReduced() && BD_RPM[S.settings.deck.anim]) || 0;
function bkDeckEase(a) {
  const rpm = BD_RPM[S.settings.deck.anim], e = powerSave && rpm ? `steps(${Math.round(130 / rpm)})` : 'linear';
  if (a.effect.getTiming().easing !== e) a.effect.updateTiming({ easing: e });
}
Bus.on('power', () => {
  const a = app.querySelector('.bd-w:not(.bd-old) .bd-rot')?._turn;
  if (a) bkDeckEase(a);
});
function bkRamp(t) {
  _bkRampId = 0;
  const a = app.querySelector('.bd-w:not(.bd-old) .bd-rot')?._turn;
  if (!a) { _bkSpd = 0; return; }
  const w = bkDeckSpeed(), dt = Math.min(50, t - _bkRampAt || 16);
  _bkRampAt = t;
  _bkSpd += (w - _bkSpd) * (1 - Math.exp(-dt / (w ? 420 : 760)));
  if (Math.abs(w - _bkSpd) < .012) _bkSpd = w;
  if (!_bkSpd) a.pause();
  else if (a.playState !== 'running') { a.playbackRate = _bkSpd; a.play(); }
  else if (!a.pending) a.playbackRate = _bkSpd;
  if (_bkSpd !== w || a.pending) _bkRampId = requestAnimationFrame(bkRamp);
}
function bkRampKick() {
  if (!_bkRampId && _bkSpd !== bkDeckSpeed()) { _bkRampAt = 0; _bkRampId = requestAnimationFrame(bkRamp); }
}
Bus.on('sleep', () => {
  if (!uiAsleep) bkDarkSync();
  bkCoverAccent();
  bkBoardLive();
  cancelAnimationFrame(_bkRampId); _bkRampId = 0;
  const a = app.querySelector('.bd-w:not(.bd-old) .bd-rot')?._turn;
  _bkSpd = a ? bkDeckSpeed() : 0;
  if (!a) return;
  if (_bkSpd) { a.playbackRate = _bkSpd; a.play(); } else a.pause();
});
function bkDeckSnap(disc, w) {
  const c = w.cloneNode(true);
  c.querySelector('canvas')?.remove();
  c.querySelector('.bd-rot').style.transform = getComputedStyle(w.querySelector('.bd-rot')).transform;
  c.classList.add('bd-old');
  c.style.scale = '';
  c.style.setProperty('--wx', disc.style.getPropertyValue('--wx'));
  return c;
}
function bkDeckTurn(disc, host, w, old) {
  const k = _bkSkipDir, anim = S.settings.deck.anim, ease = 'cubic-bezier(.3,.05,.2,1)';
  w.getAnimations().forEach(a => a.cancel());
  if (anim === 'arm') {
    const arm = disc.querySelector('.bd-arm');
    clearTimeout(arm._t);
    arm.classList.add('lift');
    arm._t = setTimeout(() => arm.classList.remove('lift'), 850);
    w.animate({ rotate: [`${-k * 70}deg`, '0deg'] }, { duration: 900, easing: 'cubic-bezier(.16,.8,.24,1)' });
  } else if (anim === 'wave') {
    _bkBurst = 1;
  } else if (old) {
    const go = innerWidth - disc.getBoundingClientRect().left, deg = go / (Math.PI * w.offsetWidth) * 360;
    const o = { duration: 980, easing: ease, fill: 'both' };
    let out;
    if (k > 0) {
      host.insertBefore(old, w);
      w.animate({ translate: [`${go}px 0`, '0 0'], rotate: [`${deg}deg`, '0deg'] }, { duration: 980, easing: ease, fill: 'backwards' });
      out = old.animate({ opacity: [1, 1, 0], scale: [1, .97] }, o);
    } else {
      host.append(old);
      out = old.animate({ translate: ['0 0', `${go}px 0`], rotate: ['0deg', `${deg}deg`] }, o);
    }
    out.onfinish = () => old.remove();
  }
}
function bkArmDown(e) {
  const grab = e.target.closest?.('.bd-grab');
  if (!grab || e.button !== 0 || S.boardEdit) return;
  e.preventDefault(); e.stopPropagation();
  const arm = grab.closest('.bd-arm'), disc = arm.parentNode, path = cur()?.path;
  const kn = disc.querySelector('.bd-kn').getBoundingClientRect();
  if (Math.hypot(e.clientX - kn.left - kn.width / 2, e.clientY - kn.top - kn.height / 2) < 12) return void disc.querySelector('.bd-hit').dispatchEvent(new PointerEvent('pointerdown', e));
  if (!path || !(S.dur > 0) || arm.classList.contains('dragging')) return;
  const ang = ARM_ANG[S.settings.deck.arm], [a0, a1] = ang;
  const ptr = v => { const r = arm.getBoundingClientRect(); return armDeg(v.clientX - r.left - r.width * (50 + ARM_AT[0]) / 100, v.clientY - r.top - r.height * (50 + ARM_AT[1]) / 100); };
  const lift = +getComputedStyle(arm).getPropertyValue('--lift'), was = (1 - lift) * (a0 + (arm._p || 0) * (a1 - a0)) + lift * ARM_PARK;
  const off = ptr(e) - was;
  let deg = null;
  const move = v => {
    if (!v.buttons) return end();
    if (deg === null) {
      if (Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 3) return;
      arm.classList.add('dragging');
      try { grab.setPointerCapture(e.pointerId); } catch (_) { }
    }
    deg = ptr(v) - off;
    arm.style.setProperty('--p', armP(deg, ang));
    S._armP = armDrop(deg, ang);
    tickSync();
  };
  const end = v => {
    window.removeEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'blur'].forEach(n => window.removeEventListener(n, end));
    if (deg === null) return;
    const to = S._armP, from = a0 + armP(deg, ang) * (a1 - a0);
    S._armP = null;
    if (v?.type === 'pointerup' && cur()?.path === path) {
      if (to !== null) { seekTo(Math.round(Math.min(to * S.dur, Math.max(0, S.dur - 1500)))); if (!S.playing) A.togglePlay(); }
      else if (S.playing) A.togglePlay();
    }
    arm.style.transition = 'none';
    arm.classList.remove('dragging', 'lift');
    delete arm._p;
    tickSync();
    void getComputedStyle(arm).getPropertyValue('--lift');
    arm.style.transition = '';
    if (!npReduced()) arm.querySelectorAll('.bd-ag').forEach(g => g.animate([{ transform: `rotate(${from}deg)` }, {}], { duration: 220, easing: 'ease-out' }));
  };
  window.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'blur'].forEach(n => window.addEventListener(n, end));
}
app.addEventListener('pointerdown', bkArmDown, true);
function bkDeckSync() {
  const disc = app.querySelector('.bd-disc'), host = disc?.querySelector('.bd-wax');
  if (!host) return;
  let w = host.querySelector('.bd-w:not(.bd-old)');
  if (!w) {
    host.innerHTML = BD_WAX;
    w = host.firstElementChild;
    const rot = w.firstElementChild;
    rot._turn = rot.animate({ transform: ['rotate(0deg)', 'rotate(360deg)'] }, { duration: 1e4, iterations: Infinity });
    rot._turn.pause();
    _bkSpd = 0;
  }
  bkDeckEase(w.firstElementChild._turn);
  const d = S.settings.deck, c = cur(), path = c?.path || null, still = npReduced() || powerSave;
  const turned = !!host._song && !!path && host._song !== path;
  if (turned) host.querySelectorAll('.bd-old').forEach(e => e.remove());
  const old = turned && d.anim === 'roll' && !still ? bkDeckSnap(disc, w) : null;
  host._song = path;

  const cu = bkDeckCover(), a = bkDeckAttrs();
  Object.assign(disc.dataset, a);
  const [a0, a1] = ARM_ANG[a.arm];
  for (const [k, v] of [['--a0', a0 + 'deg'], ['--as', a1 - a0 + 'deg'], ['--ak', ARM_PARK + 'deg'], ['--tint', bkTint(cu)]]) disc.style.setProperty(k, v);
  disc.style.setProperty('--wx', a.face === 'black' ? '#1f1c19' : d.color === 'auto' || d.face === 'cover' ? bkTint(cu) : d.color);
  bkPaintImg(w.querySelector('.bd-face'), a.face === 'cover' ? cu : null);
  bkPaintImg(w.querySelector('.bd-lbl'), a.label === 'cover' ? cu : a.label === 'img' ? bkDeckImg('label') : null);
  if (a.anim !== 'wave') w.style.scale = '';

  if (turned && !still) bkDeckTurn(disc, host, w, old);
  bkRampKick();
  specSync();
  if (a.anim === 'wave') specKick();
  bkLookFill();
}

const BD_RINGS = 11;
const bkWaveHist = [], bkWaveCur = new Float32Array(SPEC_N);
let _bkBurst = 0;
function bkWaveDraw(ctx, size, _h, cur48) {
  for (let i = 0; i < SPEC_N; i++) bkWaveCur[i] = S.playing ? cur48[i] : bkWaveCur[i] * .86;
  _bkBurst = _bkBurst > .01 ? _bkBurst * .9 : 0;
  bkWaveHist.unshift(bkWaveCur.slice());
  bkWaveHist.length = Math.min(bkWaveHist.length, BD_RINGS * 3);
  const cv = ctx.canvas, acc = getComputedStyle(cv).getPropertyValue('--accent'), C = 380;
  let live = 0;
  ctx.save();
  ctx.scale(size / 760, size / 760);
  ctx.lineJoin = 'round';
  for (let r = BD_RINGS - 1; r >= 0; r--) {
    const h = bkWaveHist[Math.min(bkWaveHist.length - 1, r * 3)], R = C * (.42 + r * .05), A = C * (.19 - r * .009);
    const g = j => h[Math.max(0, Math.min(SPEC_N - 1, j))];
    const ripple = _bkBurst * .35 * Math.max(0, 1 - Math.abs(r - (1 - _bkBurst) * BD_RINGS) / 2.5);
    ctx.beginPath();
    for (let k = 0; k <= SPEC_N * 4; k++) {
      const m = k % (SPEC_N * 2), i = m < SPEC_N ? m : SPEC_N * 2 - 1 - m;
      const v = (g(i - 2) + g(i - 1) * 2 + g(i) * 3 + g(i + 1) * 2 + g(i + 2)) / 9 + ripple;
      if (v > live) live = v;
      const ang = k / (SPEC_N * 4) * Math.PI * 2 - Math.PI / 2, q = R + v * A;
      ctx.lineTo(C + Math.cos(ang) * q, C + Math.sin(ang) * q);
    }
    ctx.closePath();
    ctx.globalAlpha = .95 - r * .065;
    ctx.lineWidth = r ? 1.7 : 2.8;
    ctx.strokeStyle = r % 3 === 0 ? acc : '#F3EADA';
    ctx.stroke();
  }
  ctx.restore();
  cv.parentNode.style.scale = 1 + bkWaveCur[1] * .012;
  return S.playing || live > .01;
}
Spec.sel = '.bd-wv';
Spec.draw = bkWaveDraw;
Spec.want = () => S.settings.deck.anim === 'wave' && !['cd', 'tape'].includes(S.settings.deck.face) && !S.mini && S.current >= 0 && document.visibilityState === 'visible' && !npReduced();

let _bkLookTab = 'combo';
const BD_LOOK_IMG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01"/></svg>';
function bkLookGroup(k, label, cls, list) {
  const val = k === 'tab' ? _bkLookTab : S.settings.deck[k];
  return `<div class="${cls}" role="radiogroup" aria-label="${label}" onkeydown="bkLookKeys(event)">${list.map(([v, inner, extra = '', name]) =>
    `<button type="button" role="radio" aria-checked="${val === v}" data-fk="lk:${k}:${v}" ${extra}${name ? ` aria-label="${name}"` : ''} onclick="bkLook('${k}','${v}')">${inner}</button>`).join('')}</div>`;
}
function bkDm(m, inner = '', cls = '', attr = '') { return `<span class="bd-dm ${cls}" style="--m:${m}"${attr}>${inner}</span>`; }
function bkLookSwatches(k, list) {
  return bkLookGroup(k, '颜色', 'bd-sw', [
    ['auto', '<i></i>跟封面', 'class="bd-au"'],
    ...list.map((c, i) => [c, '', `style="--c:${c}"`, tr(`颜色 ${i + 1}`, `Color ${i + 1}`)]),
  ]);
}
function bkLookRange(k, label, max, unit) {
  const v = S.settings.deck[k];
  return `<h3><label for="bd-lk-${k}">${label}</label><span>${v}${unit}</span></h3><input id="bd-lk-${k}" type="range" min="0" max="${max}" value="${v}" data-fk="lk:${k}" style="--v:${v / max * 100}%" oninput="bkLookSlide('${k}',this,'${unit}')" onchange="savePersist()">`;
}
function bkLookView() {
  const d = S.settings.deck, tab = _bkLookTab, tint = 'var(--tint,#4A3A30)';
  const color = v => v === 'auto' ? tint : v;
  const dot = (img, l = 'var(--accent)') => `<i style="--l:${l}"${img ? ` data-img="${img}"` : ''}></i>`;
  const op = (k, label, cls, list) => bkLookGroup(k, label, `bd-op ${cls}`, list.map(([v, name, thumb]) => [v, thumb + `<span>${name}</span>`]));
  let body;
  if (tab === 'combo') {
    const sets = boardSets();
    body = `<h3>${tr('样板（另开一套布局）', 'Samples (adds a layout)')}</h3><div class="bd-op bd-two">${BOARD_SAMPLES.map(s => `<button type="button" data-fk="lk:sample:${s.id}"${sets.active === s.id ? ' aria-current="true"' : ''} title="${tr(...s.hint)}" onclick="bkLook('sample','${s.id}')"><span class="bd-combo" style="background-color:${s.deck.solid}"><span class="bd-dm" data-face="${s.deck.face}" style="--m:${s.deck.color || s.deck.solid}"><i style="--l:${s.accent}"></i></span></span><span>${tr(...s.name)}</span></button>`).join('')}</div>
      <h3>${tr('配色（改当前这套）', 'Colours (changes this layout)')}</h3><div class="bd-op bd-two" role="radiogroup" aria-label="整套" onkeydown="bkLookKeys(event)">${DECK_COMBOS.map(([name, v], i) => {
      const on = Object.keys(v).every(k => v[k] === d[k]);
      const under = v.bg === 'solid' ? `style="background-color:${v.solid}"` : 'data-img="cu"';
      const disc = `<span class="bd-dm" style="--m:${v.face === 'black' ? '#1f1c19' : v.face === 'cover' ? tint : v.color}"${v.face === 'cover' ? ' data-img="cu"' : ''}>${v.label === 'cover' ? dot('cu', tint) : dot()}</span>`;
      return `<button type="button" role="radio" aria-checked="${on}" data-fk="lk:combo:${i}" onclick="bkLook('combo',${i})"><span class="bd-combo" ${under}>${disc}</span><span>${name}</span></button>`;
    }).join('')}</div>`;
  } else if (tab === 'disc') {
    const k = '#1f1c19';
    body = `<h3>动画</h3>${op('anim', '动画', '', [['arm', '唱臂', bkDm(k, dot() + bkArmThumb(d.arm))], ['wave', '声纹', bkDm(k, dot(), 'bd-wav')], ['roll', '换片', bkDm(k, dot(), 'bd-rol')], ['none', '不动', bkDm(k, dot())]])}
      ${d.anim === 'arm' ? `<h3>唱臂</h3>${op('arm', '唱臂', 'bd-three', [['line', '细线'], ['curve', '弯臂'], ['note', '音符']].map(([v, name]) => [v, name, bkDm(k, dot() + bkArmThumb(v))]))}` : ''}
      <h3>盘面</h3>${op('face', '盘面', 'bd-three', [['black', '黑胶', bkDm(k, dot())], ['color', '彩胶', bkDm(color(d.color), dot())], ['cover', '封面', `<span class="bd-dm" style="--m:${tint}" data-img="cu">${dot()}</span>`], ['cd', 'CD', bkDm(k, dot(), '', ' data-face="cd"')], ['tape', tr('磁带', 'Cassette'), bkDm(k, dot(), '', ' data-face="tape"')]])}
      ${d.face === 'color' ? bkLookSwatches('color', DECK_VINYL) : ''}
      <h3>中间标签</h3>${op('label', '中间标签', 'bd-three', [['acc', '强调色', bkDm(k, dot())], ['cover', '封面', bkDm(k, dot('cu', tint))], ['img', '我的图', bkDm(k, dot('limg', '#6b6155'))]])}
      <h3>转盘</h3>${op('plat', '转盘', '', [['plain', '默认'], ['wood', '木纹'], ['marble', '大理石'], ['metal', '深色金属']].map(([v, name]) => [v, name, bkDm(k, '', 'bd-pt', ` data-plat="${v}"`)]))}`;
  } else {
    body = `${op('bg', '背景', 'bd-three', [['cover', '专辑封面', `<span class="bd-dm bd-th" style="--m:${tint}" data-img="cu"></span>`], ['img', '我的图片', `<span class="bd-dm bd-th" style="--m:#6b6155" data-img="img">${d.imgV ? '' : BD_LOOK_IMG}</span>`], ['solid', '纯色', bkDm(color(d.solid), '', 'bd-th')], ['ruled', tr('横格纸', 'Ruled paper'), bkDm(color(d.solid), '', 'bd-th bd-th-ruled')], ['lamp', tr('台灯', 'Lamp light'), bkDm(color(d.solid), '', 'bd-th bd-th-lamp')]])}
      ${d.bg === 'img' ? `<button type="button" class="btn bd-wide" data-fk="lk:pick" onclick="bkLook('pick','bg')">${BD_LOOK_IMG}<span>换一张图片</span></button><button type="button" class="btn bd-wide" data-fk="lk:adj" onclick="bkBgAdjust(true)">${tr('调整位置和缩放', 'Position and zoom')}</button>` : ''}
      ${DECK_PAINT.includes(d.bg) ? bkLookSwatches('solid', DECK_SOLID) : `<h3>摆法</h3>${bkLookGroup('fit', '摆法', 'bd-seg', [['side', '整张靠右'], ['full', '铺满窗口']])}${bkLookRange('blur', '虚化', 40, '')}`}
      ${bkLookRange('dim', '压暗', 70, '%')}`;
  }
  return `<div class="page-head"><h2>装扮唱台</h2></div>
    ${bkLookGroup('tab', '装扮唱台', 'bd-seg bd-tabs', [['combo', '整套'], ['disc', '唱碟'], ['bg', '背景']])}
    <div class="page-scroll scroll-thin" data-keep-scroll="look-${tab}">${body}</div>
    <footer><button type="button" class="btn" data-fk="lk:reset" onclick="bkLook('reset')">${tr('恢复默认', 'Reset')}</button><button type="button" class="btn" data-fk="lk:in" title="${tr('导入布局文件', 'Import a layout file')}" onclick="bkLookImport()">${tr('导入', 'Import')}</button><button type="button" class="btn" data-fk="lk:out" title="${tr('把便签、唱碟和背景存成一个文件', 'Save notes, disc and background to one file')}" onclick="bkLookExport()">${tr('导出', 'Export')}</button></footer>`;
}
function bkLookFill() {
  const pan = app.querySelector('.bd-lk');
  if (!pan) return;
  const cu = bkDeckCover(), url = { cu, img: bkDeckImg('bg'), limg: bkDeckImg('label') };
  pan.style.setProperty('--tint', bkTint(cu));
  pan.querySelectorAll('[data-img]').forEach(e => bkPaintImg(e, url[e.dataset.img]));
}
function bkLook(k, v) {
  const d = S.settings.deck;
  if (k === 'tab') { _bkLookTab = v; render(); return; }
  if (k === 'pick') return bkDeckPick(v);
  if (k === 'sample') return A.boardSample(v);
  if (k === 'label' && v === 'img') return bkDeckPick('label');
  if (k === 'bg' && v === 'img' && (!d.imgV || (bkDeckImgs.bg.done && !bkDeckImgs.bg.url))) return bkDeckPick('bg');
  if (k === 'combo') Object.assign(d, DECK_COMBOS[v][1]);
  else if (k === 'reset') {
    const { imgV, limgV, bgX, bgY, bgZ } = d;
    Object.assign(d, deckDefaults(), { imgV, limgV, bgX, bgY, bgZ });
    flashNote(tr('已恢复默认', 'Defaults restored'));
  } else d[k] = v;
  savePersist(); render();
}
function bkLookSlide(k, el, unit) {
  S.settings.deck[k] = +el.value;
  el.style.setProperty('--v', el.value / el.max * 100 + '%');
  el.previousElementSibling.lastElementChild.textContent = el.value + unit;
  bkBgVars(app.querySelector('.bd-bg'));
}
function bkLookKeys(e) {
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (!step) return;
  e.preventDefault(); e.stopPropagation();
  const all = [...e.currentTarget.children], next = all[(all.indexOf(e.target) + step + all.length) % all.length];
  next.focus();
  next.click();
}
function bkLookClose() {
  A.go('board');
  renderNow();
  app.querySelector('[data-fk="bd:more"]')?.focus();
}
