const TAURI = window.__TAURI__;
const win = TAURI.window.getCurrentWindow();
const cur = document.getElementById('cur');
const nx = document.getElementById('nx');
const txt = document.getElementById('txt');
const wrap = document.getElementById('wrap');

function fit() {
  cur.style.fontSize = nx.style.fontSize = '';
  nx.hidden = false;
  const room = wrap.clientHeight - 2 * parseFloat(getComputedStyle(wrap).paddingTop);
  let a = parseFloat(getComputedStyle(cur).fontSize), b = parseFloat(getComputedStyle(nx).fontSize);
  while (txt.offsetHeight > room && (a > 14 || b > 11)) {
    cur.style.fontSize = (a = Math.max(14, a - 2)) + 'px';
    nx.style.fontSize = (b = Math.max(11, b - 1)) + 'px';
  }
  nx.hidden = txt.offsetHeight > room;
}
window.addEventListener('resize', fit);

let ghost = null;
function setLines(text, next) {
  if (text === cur.textContent && next === nx.textContent) return;
  if (ghost) ghost.remove();
  ghost = null;
  txt.getAnimations().forEach(a => a.cancel());
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const old = ghost = txt.cloneNode(true);
    old.classList.add('old');
    old.removeAttribute('id');
    old.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    wrap.appendChild(old);
    const opt = { duration: 160, easing: 'cubic-bezier(.2, .8, .2, 1)' };
    old.animate({ opacity: [1, 0] }, { ...opt, fill: 'forwards' }).onfinish = () => old.remove();
    txt.animate({ opacity: [0, 1] }, opt);
  }
  cur.textContent = text;
  nx.textContent = next;
}

function applyBkTheme(hex, dark, color) {
  if (!themeHexOk(hex)) hex = THEME_ACCENTS.clay[dark ? 1 : 0];
  document.documentElement.setAttribute('data-dark', dark ? '1' : '0');
  document.documentElement.style.setProperty('--u-accent', hex);
  cur.style.color = color || hex;
  nx.style.color = color ? color + 'CC' : dark ? 'rgba(237,231,218,.6)' : 'rgba(42,38,34,.8)';
}
function applyFont(k) {
  const f = themeFontStack(k), st = document.documentElement.style;
  if (f) st.setProperty('--u-font', f); else st.removeProperty('--u-font');
}

function applySize(n) { document.documentElement.style.setProperty('--sz', (n || 30) + 'px'); }
let locked = false;
async function applyLock(on) {
  on = !!on;
  if (on === locked) return;
  try { await win.setIgnoreCursorEvents(on); locked = on; wrap.classList.toggle('locked', on); }
  catch (e) { console.error(e); TAURI.event.emit('desk-lyric-lock', locked).catch(() => { }); }
}

let accent = '', bkDark = false, color = '';
let lang = /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
let shown = false;
const LY_TXT = { zh: { hide: '隐藏', brand: 'MPDeck', title: '桌面歌词', lock: '锁定位置，鼠标可穿透（在主窗口设置里解锁）' }, en: { hide: 'Hide', brand: 'MPDeck', title: 'Desktop Lyrics', lock: 'Lock and click through (unlock in Settings)' } };
function applyLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  const t = LY_TXT[lang];
  document.documentElement.setAttribute('lang', lang);
  document.getElementById('hide').title = t.hide;
  document.getElementById('lock').title = t.lock;
  document.title = t.title;
  if (!shown) cur.textContent = t.brand;
  try { win.setTitle(t.title).catch(() => { }); } catch (e) { }
}
(function () {
  try {
    const raw = localStorage.getItem('hifi_boot') || localStorage.getItem('hifi');
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.settings) {
        bkDark = !!d.settings.bkDark;
        accent = d.settings.accent || THEME_ACCENTS[d.settings.bkAccent]?.[bkDark ? 1 : 0] || '';
        applyFont(d.settings.bkFont);
        color = d.settings.deskColor || '';
        applySize(d.settings.deskSize);
        applyLock(d.settings.deskLock);
        if (d.settings.lang === 'en' || d.settings.lang === 'zh') lang = d.settings.lang;
      }
    }
  } catch (e) { }
  applyBkTheme(accent, bkDark, color);
})();
applyLang(lang);

TAURI.event.listen('desk-lyric', e => {
  const p = e.payload || {};
  if (p.lang && p.lang !== lang) applyLang(p.lang);
  shown = true;
  if (p.accent !== undefined || p.dark !== undefined) applyBkTheme(p.accent, p.dark, p.color);
  if (p.font !== undefined) applyFont(p.font);
  applySize(p.size);
  applyLock(p.lock);
  setLines(p.text || p.title || '', p.next || '');
  fit();
});

document.getElementById('lock').onclick = () => TAURI.event.emit('desk-lyric-lock', true).catch(() => { });
document.getElementById('hide').onclick = () => { win.hide(); TAURI.event.emit('desk-lyric-hidden').catch(() => { }); };

for (const type of ['dragover', 'drop']) addEventListener(type, e => e.preventDefault());
