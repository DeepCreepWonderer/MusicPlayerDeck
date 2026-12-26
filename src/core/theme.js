const THEME_ACCENTS = { clay: ['#A63D2A', '#D9895F'], indigo: ['#2F4858', '#8FB1C6'], forest: ['#3C5A45', '#95C2A6'] };
const THEME_FONTS = [
  ['', '默认', 'Default', ''],
  ['yahei', '微软雅黑 UI', 'Microsoft YaHei UI', '"Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'],
  ['dengxian', '等线', 'DengXian', '"DengXian","Microsoft YaHei",system-ui,sans-serif'],
  ['song', '宋体', 'SimSun', '"Times New Roman","SimSun","Songti SC",serif'],
  ['kai', '楷体', 'KaiTi', '"Times New Roman","KaiTi","STKaiti","Kaiti SC",serif'],
  ['fang', '仿宋', 'FangSong', '"Times New Roman","FangSong","STFangsong",serif'],
  ['segoe', 'Segoe UI', 'Segoe UI', '"Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif'],
  ['georgia', 'Georgia', 'Georgia', 'Georgia,"SimSun","Songti SC",serif'],
  ['cascadia', 'Cascadia', 'Cascadia', '"Cascadia Mono",Consolas,"Microsoft YaHei",monospace'],
];
let coverAccent = '';

const themeFontStack = k => (THEME_FONTS.find(f => f[0] === k) || THEME_FONTS[0])[3];
const themeHexOk = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const themeTimeOk = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const themeRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const themeHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const themeMix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function themeContrast(a, b) {
  const lum = c => {
    const [r, g, bl] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * bl;
  };
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
function accentVars(hex, dark) {
  const paper = themeRgb(dark ? '#332D25' : '#EAE3D5'), alpha = dark ? .16 : .12, to = dark ? [255, 255, 255] : [0, 0, 0];
  let c = themeRgb(hex);
  while (themeContrast(c, themeMix(paper, c, alpha)) < 3) c = themeMix(c, to, .05);
  const inks = dark ? ['#241a12', '#ffffff', '#000000'] : ['#ffffff', '#241a12', '#000000'];
  return { accent: themeHex(c), soft: `rgba(${c.join(', ')}, ${alpha})`, ink: inks.find(k => themeContrast(themeRgb(k), c) >= 4.5), rgb: c.join(',') };
}
function themeAccent(s, cover) {
  const i = s.bkDark ? 1 : 0;
  const raw = s.bkAccent === 'custom' ? s.bkAccentHex : s.bkAccent === 'cover' ? cover || THEME_ACCENTS.clay[i] : '';
  if (themeHexOk(raw)) { const vars = accentVars(raw, s.bkDark); return { attr: 'custom', hex: vars.accent, vars }; }
  const attr = Object.hasOwn(THEME_ACCENTS, s.bkAccent) ? s.bkAccent : 'clay';
  return { attr, hex: THEME_ACCENTS[attr][i], vars: null };
}

const themeMins = t => +t.slice(0, 2) * 60 + +t.slice(3);
function isDarkAt(date, from, to) {
  const m = date.getHours() * 60 + date.getMinutes(), a = themeMins(from), b = themeMins(to);
  return a < b ? m >= a && m < b : a > b && (m >= a || m < b);
}
function nextSwitchMs(date, from, to) {
  if (from === to) return 0;
  return Math.min(...[from, to].map(t => {
    const d = new Date(date);
    d.setHours(+t.slice(0, 2), +t.slice(3), 0, 0);
    if (d <= date) d.setDate(d.getDate() + 1);
    return d - date;
  }));
}
function themeFields(m) {
  const mode = ['light', 'dark', 'auto'].includes(m.bkMode) ? m.bkMode : m.bkDark === true ? 'dark' : 'light';
  return {
    bkAccent: Object.hasOwn(THEME_ACCENTS, m.bkAccent) || m.bkAccent === 'custom' || m.bkAccent === 'cover' ? m.bkAccent : 'clay',
    bkAccentHex: themeHexOk(m.bkAccentHex) ? m.bkAccentHex : THEME_ACCENTS.clay[0],
    bkMode: mode,
    bkDarkFrom: themeTimeOk(m.bkDarkFrom) ? m.bkDarkFrom : '19:00',
    bkDarkTo: themeTimeOk(m.bkDarkTo) ? m.bkDarkTo : '07:00',
    bkFont: THEME_FONTS.some(f => f[0] === m.bkFont) ? m.bkFont : '',
    bkDark: mode === 'dark' || (mode === 'auto' && m.bkDark === true),
  };
}
