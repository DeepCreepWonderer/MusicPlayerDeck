const DECK_VINYL = ['#7A2E2A', '#2F4858', '#3C5A45', '#5A3F66', '#8A5A22', '#4A4F57'];
const DECK_SOLID = ['#5B4636', '#A63D2A', '#2F4858', '#3C5A45', '#D9C9AE', '#23211F'];
const DECK_ENUM = {
  anim: ['arm', 'wave', 'roll', 'none'], arm: ['line', 'curve', 'note'], plat: ['plain', 'wood', 'marble', 'metal'], face: ['black', 'color', 'cover', 'cd', 'tape'], label: ['acc', 'cover', 'img'],
  bg: ['cover', 'img', 'solid', 'ruled', 'lamp'], fit: ['side', 'full'],
};
const DECK_PAINT = ['solid', 'ruled', 'lamp'];
function deckDefaults() {
  return { anim: 'arm', arm: 'line', plat: 'plain', face: 'black', color: '#7A2E2A', label: 'acc', bg: 'cover', fit: 'side', solid: '#5B4636', blur: 0, dim: 0, imgV: 0, limgV: 0, bgX: 50, bgY: 50, bgZ: 100 };
}
function parseDeck(raw) {
  const d = deckDefaults(), r = raw && typeof raw === 'object' ? raw : {};
  for (const k in DECK_ENUM) if (DECK_ENUM[k].includes(r[k])) d[k] = r[k];
  for (const k of ['color', 'solid']) if (typeof r[k] === 'string' && /^(auto|#[0-9a-f]{6})$/i.test(r[k])) d[k] = r[k];
  for (const [k, max, min = 0] of [['blur', 40], ['dim', 70], ['bgX', 100], ['bgY', 100], ['bgZ', 300, 100], ['imgV', Number.MAX_SAFE_INTEGER], ['limgV', Number.MAX_SAFE_INTEGER]]) {
    const f = k.startsWith('bg') ? 100 : 1;
    if (Number.isFinite(r[k])) d[k] = Math.round(Math.max(min, Math.min(max, r[k])) * f) / f;
  }
  return d;
}
const DECK_ID_MIN = 1e12;
const deckSlot = (kind, v) => v >= DECK_ID_MIN ? `${kind}-${v}` : kind;
const deckOwnSlots = d => [['bg', d?.imgV], ['label', d?.limgV]].filter(([, v]) => v >= DECK_ID_MIN).map(([k, v]) => deckSlot(k, v));
function deckEff(d, hasCover, hasLimg) {
  return {
    face: d.face === 'cover' && !hasCover ? 'color' : d.face,
    label: (d.label === 'cover' && !hasCover) || (d.label === 'img' && !hasLimg) ? 'acc' : d.label,
  };
}
const DECK_COMBOS = [
  ['原版黑胶', {}],
  ['声纹夜场', { anim: 'wave', face: 'color', color: '#2F4858', fit: 'full', blur: 10, dim: 35 }],
  ['封面唱片', { anim: 'roll', face: 'cover', label: 'cover' }],
  ['素色书房', { face: 'color', label: 'cover', bg: 'solid', solid: '#D9C9AE' }],
].map(([name, v]) => {
  const { imgV, limgV, bgX, bgY, bgZ, ...base } = deckDefaults();
  return [name, { ...base, ...v }];
});
