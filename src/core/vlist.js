const VL = { inst: {}, top: {}, key: {}, mem: {}, zero: false };

function vlHtml(cfg) {
  const id = cfg.id;
  let top = 0;
  if (!VL.zero) {
    if (cfg.remember) top = VL.mem[cfg.key] || 0;
    else if (cfg.key != null && VL.key[id] === cfg.key) top = VL.top[id] || 0;
  }
  VL.key[id] = cfg.key == null ? null : cfg.key;
  VL.top[id] = top;
  const inst = { id, cfg, top, w: -1, rs: -1, re: -1, count: cfg.count || 0, h: cfg.h, offs: cfg.offs || null, item: cfg.item, trim: cfg.trim || 0, ov: cfg.overscan == null ? 6 : cfg.overscan, sc: null, sp: null, win: null };
  VL.inst[id] = inst;
  return `<div id="${id}" onscroll="vlScroll('${id}')" ${cfg.attrs || ''}>${cfg.head || ''}<div id="${id}-sp" style="position:relative;height:${vlTotal(inst)}px;${cfg.spStyle || ''}"><div id="${id}-win" style="position:absolute;left:0;right:0;top:0"></div></div>${cfg.tail || ''}</div>`;
}
function vlTotal(inst) {
  if (inst.offs) return inst.offs[inst.count] - inst.trim;
  return Math.max(0, inst.count * (inst.h || 0) - inst.trim);
}
function vlEl(inst) {
  if (inst.sc && inst.sc.isConnected) return inst.sc;
  const sc = document.getElementById(inst.id);
  if (!sc) return null;
  inst.sc = sc; inst.sp = document.getElementById(inst.id + '-sp'); inst.win = document.getElementById(inst.id + '-win');
  inst.rs = inst.re = -1;
  return sc;
}
function vlBeginRender() {
  const kept = {};
  for (const id in VL.inst) {
    const inst = VL.inst[id];
    const el = document.getElementById(id);
    if (el) { inst.top = el.scrollTop; VL.top[id] = inst.top; if (inst.cfg.remember) VL.mem[inst.cfg.key] = inst.top; }
    if (el && el.closest('.drw-held')) kept[id] = inst;
  }
  VL.inst = kept;
}
function vlPatchRegion(rootId, gen) {
  const root = document.getElementById(rootId);
  if (!root) return false;
  for (const id in VL.inst) { const el = document.getElementById(id); if (el && root.contains(el)) VL.top[id] = el.scrollTop; }
  const html = gen();
  root.outerHTML = html;
  const nr = document.getElementById(rootId);
  if (!nr) return false;
  translateDom(nr);
  vlMountAll(nr);
  requestAnimationFrame(() => vlMountAll(nr, true));
  return true;
}
function vlPatchHtml(gen) {
  VL.zero = true;
  try { return gen(); } finally { VL.zero = false; }
}
function vlLayout(inst, sc) {
  if (!inst.cfg.build) return;
  for (let k = 0; k < 3; k++) {
    const w = sc.clientWidth;
    if (w === inst.w && k > 0) break;
    inst.w = w;
    const r = inst.cfg.build(w, sc, inst) || { count: 0, h: 1 };
    inst.count = r.count; inst.h = r.h; inst.offs = r.offs || null; inst.item = r.item; inst.trim = r.trim || 0;
    inst.sp.style.height = vlTotal(inst) + 'px';
    inst.rs = inst.re = -1;
    if (sc.clientWidth === w) break;
  }
}
function vlNodes(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  return Array.from(t.content.children);
}
function vlRender(inst) {
  const sc = vlEl(inst);
  if (!sc || !inst.win || !inst.sp) return;
  if (inst.cfg.build && (sc.clientWidth !== inst.w || inst.w < 0)) vlLayout(inst, sc);
  const sp = inst.sp, win = inst.win;
  const headH = sp.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientTop;
  const vh = sc.clientHeight || 600, top = sc.scrollTop;
  const r = inst.offs ? computeVisibleRangeVar(inst.offs, top - headH, vh, inst.ov) : computeVisibleRange(top, inst.h, vh, inst.count, inst.ov, headH);
  const start = r.start, end = r.end;
  if (inst.rs === start && inst.re === end && win.childElementCount === end - start) return;
  const off = i => inst.offs ? inst.offs[i] : i * inst.h;
  const build = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += inst.item(i); return s; };
  let added = null;
  const rs = inst.rs, re = inst.re;
  if (rs < 0 || start >= re || end <= rs || win.childElementCount !== re - rs) {
    win.innerHTML = build(start, end);
    added = Array.from(win.children);
  } else {
    for (let i = rs; i < start; i++) win.removeChild(win.firstElementChild);
    for (let i = re; i > end; i--) win.removeChild(win.lastElementChild);
    added = [];
    if (start < rs) { const nodes = vlNodes(build(start, Math.min(rs, end))); win.prepend(...nodes); added.push(...nodes); }
    if (end > re) { const nodes = vlNodes(build(Math.max(re, start), end)); win.append(...nodes); added.push(...nodes); }
  }
  win.style.transform = `translateY(${off(start)}px)`;
  inst.rs = start; inst.re = end;
  if (inst.cfg.after && added.length) inst.cfg.after(added);
}
function vlRefresh(root) {
  for (const id in VL.inst) {
    const inst = VL.inst[id];
    const sc = vlEl(inst);
    if (!sc || !root.contains(sc)) continue;
    inst.rs = inst.re = -1;
    vlRender(inst);
  }
}
function vlScroll(id) {
  const inst = VL.inst[id];
  if (!inst) return;
  const sc = vlEl(inst);
  if (!sc) return;
  inst.top = sc.scrollTop; VL.top[id] = inst.top;
  if (inst.cfg.remember) VL.mem[inst.cfg.key] = inst.top;
  vlRender(inst);
}
function vlMountAll(root, again) {
  for (const id in VL.inst) {
    const inst = VL.inst[id];
    const sc = vlEl(inst);
    if (!sc || (root && !root.contains(sc)) || sc.closest('.drw-held')) continue;
    void sc.offsetHeight;
    vlLayout(inst, sc);
    if (!again) inst.target = inst.top;
    if (!again || (sc.scrollTop === 0 && inst.target > 0)) sc.scrollTop = inst.target || 0;
    vlRender(inst);
    if (!again && inst.target > 0 && Math.abs(sc.scrollTop - inst.target) >= 1 && sc.scrollHeight - sc.clientHeight >= inst.target) { sc.scrollTop = inst.target; vlRender(inst); }
  }
}
let _vlResizeRaf = 0;
window.addEventListener('resize', () => {
  if (_vlResizeRaf) return;
  _vlResizeRaf = requestAnimationFrame(() => {
    _vlResizeRaf = 0;
    for (const id in VL.inst) { const inst = VL.inst[id]; if (inst.cfg.build && vlEl(inst)) vlRender(inst); }
  });
});

if (document.fonts && document.fonts.addEventListener) {
  document.fonts.addEventListener('loadingdone', () => {
    for (const id in VL.inst) { const inst = VL.inst[id]; if (inst.cfg.build && vlEl(inst)) { inst.w = -1; vlRender(inst); } }
  });
}

function vlProbe(host, html, width) {
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;display:flow-root;width:' + width + 'px';
  d.innerHTML = html;
  host.appendChild(d);
  const h = d.getBoundingClientRect().height;
  d.remove();
  return h;
}
function vlSegments(segs) {
  const starts = new Int32Array(segs.length + 1);
  let count = 0;
  for (let k = 0; k < segs.length; k++) { starts[k] = count; count += segs[k].n; }
  starts[segs.length] = count;
  const offs = new Float64Array(count + 1);
  let y = 0, i = 0;
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    for (let j = 0; j < s.n; j++) { offs[i++] = y; y += s.h; }
  }
  offs[count] = y;
  const item = i2 => {
    let a = 0, b = segs.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= i2) a = m; else b = m - 1; }
    return segs[a].fn(i2 - starts[a]);
  };
  return { count, offs, item };
}
function vlGridLayout(o, w, sc) {
  const inner = Math.max(1, w - (o.padL || 0) - (o.padR || 0));
  const cols = Math.max(1, Math.floor((inner + o.gapX) / (o.minW + o.gapX)));
  const rows = Math.ceil(o.n / cols);
  const tpl = `display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));column-gap:${o.gapX}px;align-items:start;`;
  const cardH = vlProbe(sc, `<div style="${tpl}">${o.n ? o.card(0) : ''}</div>`, inner);
  const pitch = cardH + o.gapY;
  const pad = o.rowPad ? `padding:${o.rowPad.split(' ')[0]} ${o.rowPad.split(' ')[1]} ${o.gapY}px;` : `padding-bottom:${o.gapY}px;`;
  const item = r => {
    let s = '';
    const a = r * cols, b = Math.min(o.n, a + cols);
    for (let i = a; i < b; i++) s += o.card(i);
    return `<div style="${tpl}height:${pitch}px;box-sizing:border-box;${pad}">${s}</div>`;
  };
  return { rows, pitch, item };
}
function vlGridBuild(o) {
  return function (w, sc) {
    const g = vlGridLayout(o, w, sc);
    return { count: g.rows, h: g.pitch, item: g.item, trim: g.rows ? o.gapY : 0 };
  };
}
