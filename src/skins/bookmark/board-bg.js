function bkBgVars(bg) {
  if (!bg) return;
  bg.style.setProperty('--blur', S.settings.deck.blur + 'px');
  bg.style.setProperty('--dim', S.settings.deck.dim / 100);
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
  bg.append(layer);
  if (!still) layer.animate([{ opacity: 0 }, { opacity: 1 }], timing);
}
