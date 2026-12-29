function bkBgVars(bg) {
  if (!bg) return;
  bg.style.setProperty('--blur', S.settings.deck.blur + 'px');
  bg.style.setProperty('--dim', S.settings.deck.dim / 100);
  bg.querySelectorAll('.bd-bg-l:not(.bd-out)').forEach(bkBgPos);
}
function bkBgPos(layer) {
  const d = S.settings.deck;
  if (layer._key !== `img|${d.fit}|${d.imgV}`) return;
  layer.style.setProperty('--px', d.bgX + '%');
  layer.style.setProperty('--py', d.bgY + '%');
  layer.style.setProperty('--pz', d.bgZ / 100);
}
function bkBgSync() {
  if (S.mini) return bkMiniCover();
  bkDeckSync();
  const bg = app.querySelector('.bd-bg');
  if (!bg) return;
  bkBgVars(bg);
  const d = S.settings.deck, p = cur()?.path, src = p && coverCache[p];
  let type = d.bg, url = null;
  if (type === 'img') {
    url = bkDeckImg('bg');
    if (!url) {
      if (d.imgV && !bkDeckImgs.bg.done) return;
      type = 'cover';
    }
  }
  clearTimeout(bg._timer);
  if (p && !src) {
    bg._timer = setTimeout(() => {
      if (coverCache[p]) return;
      _bkHold = null;
      bkDeckSync();
      if (type === 'cover') { bg._want = null; bkBgSwap(bg); }
    }, 600);
    applyCover(bg, p);
  }
  let color;
  if (type === 'cover') {
    if (!src) {
      bg._want = null;
      if (!p || (_coverFail.has(p) && !_coverWait.has(p))) bkBgSwap(bg);
      return;
    }
    url = src;
  } else if (DECK_PAINT.includes(type)) color = d.solid === 'auto' ? bkTint(bkDeckCover()) : d.solid;
  const key = color ? `${type}|${color}` : `${type}|${d.fit}|${type === 'img' ? d.imgV : url}`;
  if (bg._want === key) return;
  bg._want = key;
  if (bg.querySelector('.bd-bg-l:not(.bd-out)')?._key === key) return;
  if (color) {
    const box = document.createElement('div');
    box.className = `bd-bg-s bd-bg-${type}`;
    const shade = 'radial-gradient(80% 80% at 10% 100%,rgba(0,0,0,.24),transparent)';
    const paint = type === 'ruled' ? ['repeating-linear-gradient(transparent 0 31px,rgba(120,90,50,.17) 31px 32px)', 'linear-gradient(90deg,transparent 0 72px,rgba(196,88,70,.3) 72px 74px,transparent 74px)']
      : type === 'lamp' ? ['radial-gradient(34% 52% at 84% 0%,rgba(255,196,110,.42),transparent)', 'radial-gradient(90% 90% at 80% 12%,rgba(255,180,90,.16),transparent 70%)', shade]
        : ['radial-gradient(70% 90% at 78% 18%,rgba(255,240,215,.2),transparent)', shade];
    box.style.background = `${paint.join(',')},${color}`;
    bkBgSwap(bg, key, [box]);
    return;
  }
  const imgs = (d.fit === 'full' ? ['bd-bg-a'] : ['bd-bg-f', 'bd-bg-c']).map(cls => {
    const img = new Image();
    img.className = cls;
    img.alt = '';
    img.src = url;
    return img;
  });
  Promise.all(imgs.map(i => i.decode())).then(() => {
    if (bg.isConnected && bg._want === key) bkBgSwap(bg, key, imgs);
  }, () => { if (bg._want === key) bkBgSwap(bg); });
}

function bkBgSwap(bg, key, imgs) {
  const still = npReduced() || powerSave, timing = { duration: 900, easing: 'ease' };
  const layers = [...bg.children], op = e => +getComputedStyle(e).opacity;
  if (!key && layers.every(e => e.classList.contains('bd-out'))) return;
  const old = layers.sort((a, b) => op(b) - op(a))[0];
  layers.forEach(e => { if (still || e !== old) e.remove(); });
  if (old && !still) {
    const from = op(old);
    old.getAnimations().forEach(a => a.cancel());
    old.classList.add('bd-out');
    old.animate([{ opacity: from }, { opacity: 0 }], { ...timing, fill: 'forwards' }).onfinish = () => old.remove();
  }
  if (!key) return;
  const layer = document.createElement('div');
  layer.className = 'bd-bg-l';
  layer._key = key;
  layer.append(...imgs);
  bkBgPos(layer);
  bg.append(layer);
  if (!still) layer.animate([{ opacity: 0 }, { opacity: 1 }], timing);
}

function bkBgAdjust(on) {
  S.bgAdjust = on ? { view: S.view, side: S.side.on } : null;
  if (on) S.boardAdd = S.boardSel = null;
  renderNow();
  app.querySelector(on ? '.bd-adj' : '[data-fk="lk:adj"], [data-fk="bd:adj"]')?.focus();
}
function bkBgAdjustHtml() {
  const z = Math.round(S.settings.deck.bgZ), t = tr('调整照片', 'Adjust photo');
  return `<div class="bd-adj" role="group" aria-label="${t}" aria-describedby="bd-adj-hint" tabindex="0" data-fk="bg:surface" onpointerdown="bkBgDown(event)" onwheel="bkBgZoomBy(-Math.sign(event.deltaY)*5)" onkeydown="bkBgKeys(event)">
    <div class="bd-adj-bar">
      <p id="bd-adj-hint">${tr('拖动移动照片，滚轮缩放；某个方向拖不动时先放大', 'Drag to move, scroll to zoom. Zoom in if one direction is stuck.')}</p>
      <label>${tr('缩放', 'Zoom')}<input type="range" min="100" max="300" value="${z}" data-fk="bg:zoom" style="--v:${(z - 100) / 2}%" oninput="bkBgSet('bgZ',+this.value)" onchange="savePersist()"><span>${z}%</span></label>
      <button type="button" class="btn" data-fk="bg:reset" onclick="bkBgReset()">${tr('复位', 'Reset')}</button>
      <button type="button" class="btn" data-fk="bg:done" onclick="bkBgAdjust(false)">${tr('完成', 'Done')}</button>
    </div>
  </div>`;
}
function bkBgSet(k, v) {
  const d = S.settings.deck, [min, max] = k === 'bgZ' ? [100, 300] : [0, 100];
  d[k] = Math.round(Math.max(min, Math.min(max, v)) * 100) / 100;
  bkBgVars(app.querySelector('.bd-bg'));
  const zoom = app.querySelector('[data-fk="bg:zoom"]'), z = Math.round(d.bgZ);
  if (!zoom) return;
  zoom.value = z;
  zoom.style.setProperty('--v', (z - 100) / 2 + '%');
  zoom.nextElementSibling.textContent = z + '%';
}
function bkBgZoomBy(step) {
  bkBgSet('bgZ', S.settings.deck.bgZ + step);
  savePersist();
}
function bkBgReset() {
  Object.assign(S.settings.deck, { bgX: 50, bgY: 50 });
  bkBgSet('bgZ', 100);
  savePersist();
}
function bkBgSlack() {
  const img = app.querySelector('.bd-bg-l:not(.bd-out) :is(.bd-bg-a, .bd-bg-c)');
  if (!img?.naturalWidth) return null;
  const z = S.settings.deck.bgZ / 100, w = img.offsetWidth, h = img.offsetHeight;
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  return [z * s * img.naturalWidth - w, z * s * img.naturalHeight - h];
}
function bkBgMove(from, dx, dy) {
  const slack = bkBgSlack();
  if (!slack) return;
  if (slack[0] > .5) bkBgSet('bgX', from[0] - dx / slack[0] * 100);
  if (slack[1] > .5) bkBgSet('bgY', from[1] - dy / slack[1] * 100);
}
function bkBgDown(e) {
  if (e.button !== 0 || e.target !== e.currentTarget || S.boardDrag) return;
  e.preventDefault();
  e.currentTarget.focus();
  const d = S.settings.deck, from = [d.bgX, d.bgY], x0 = e.clientX, y0 = e.clientY;
  S.boardDrag = true;
  const move = v => {
    if (v.pointerId !== e.pointerId) return;
    if (!v.buttons) return up();
    bkBgMove(from, v.clientX - x0, v.clientY - y0);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'blur'].forEach(n => window.removeEventListener(n, up));
    S.boardDrag = false;
    savePersist(); renderFlush();
  };
  window.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'blur'].forEach(n => window.addEventListener(n, up));
}
function bkBgKeys(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (['+', '=', '-'].includes(e.key)) bkBgZoomBy(e.key === '-' ? -5 : 5);
  else {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir || e.target !== e.currentTarget) return;
    const d = S.settings.deck, step = e.shiftKey ? 40 : 10;
    bkBgMove([d.bgX, d.bgY], dir[0] * step, dir[1] * step);
    savePersist();
  }
  e.preventDefault(); e.stopPropagation();
}
