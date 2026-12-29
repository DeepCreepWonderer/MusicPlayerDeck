const BOARD_SAMPLES = [
  {
    id: 'smpjournal', name: ['手账风', 'Journal'], hint: ['横格纸、胶带、拍立得', 'Ruled paper, tape, instant photo'],
    accent: '#d98f6a', deck: { face: 'color', color: '#4a3b32', bg: 'ruled', solid: '#f3ead8' },
    pages: [[['手账', 'Journal'], [
      ['now', 'square', 'paper', 440, 220, .92, .2, -2, { deco: 'tape-kraft' }],
      ['photo', 'square', 'paper', 220, 240, .6, .62, -5, { deco: 'tape-sage' }],
      ['text', 'square', 'soft', 240, 180, .98, .62, 4, { deco: 'tape-rose', text: ['今天听什么\n\n', 'Today I am playing\n\n'] }],
      ['clock', 'square', 'paper', 210, 100, .82, .81, -2],
      ['fav', 'circle', 'acc', 108, 108, .55, .04, 8],
      ['crate', 'capsule', 'paper', 230, 70, .76, .02, -3],
      ['search', 'capsule', 'ink', 230, 70, .99, .03, 3],
    ]]],
  },
  {
    id: 'smpidol', name: ['应援色', 'Cheer colour'], hint: ['换应援色、倒数日、票根', 'Cheer colours, countdown, ticket stub'],
    accent: '#ff5fa8', deck: { face: 'color', color: '#7b4fd0', bg: 'solid', solid: '#efe6ff' },
    pages: [[['应援', 'Cheer'], [
      ['photo', 'arch', 'acc', 240, 300, .99, .1, 3, { deco: 'star' }],
      ['count', 'square', 'acc', 240, 150, .66, .1, -4, { deco: 'heart', text: ['下次见面', 'Next show'] }],
      ['text', 'fold', 'paper', 260, 140, .63, .55, -3, { deco: 'tape-rose', text: ['票根 TICKET\n日期　　座位', 'TICKET\nDate      Seat'] }],
      ['now', 'capsule', 'paper', 430, 80, .78, .83, 2],
      ['accent', 'circle', 'acc', 128, 128, .99, .68, 6],
      ['fav', 'circle', 'soft', 104, 104, .82, .66, -8],
    ]]],
  },
  {
    id: 'smpcd', name: ['CD 随身听', 'CD player'], hint: ['唱片换成 CD，按键像实体机', 'A CD on the deck, chunky buttons'],
    accent: '#4b86b4', deck: { face: 'cd', bg: 'solid', solid: '#cfe3ee' },
    pages: [[['随身听', 'Player'], [
      ['now', 'square', 'ink', 460, 220, .9, .18, 0],
      ['progress', 'square', 'paper', 460, 76, .9, .56, 0],
      ['quality', 'square', 'paper', 170, 180, .62, .81, 0],
      ['eq', 'square', 'paper', 130, 130, .8, .81, 0],
      ['spine', 'square', 'paper', 130, 130, .99, .81, 0],
      ['crate', 'capsule', 'paper', 220, 70, .76, .02, 0],
      ['shot', 'capsule', 'paper', 220, 70, .99, .02, 0],
    ]]],
  },
  {
    id: 'smptape', name: ['磁带', 'Cassette'], hint: ['A/B 面、手写标签、倒带键', 'Sides A and B, handwritten labels, rewind'],
    accent: '#d1502f', deck: { face: 'tape', bg: 'solid', solid: '#e8b04a' },
    pages: [
      [['A 面', 'Side A'], [
        ['text', 'square', 'paper', 300, 140, .96, .05, 2, { deco: 'tape-kraft', text: ['深夜精选\nA 面', 'Late picks\nSide A'] }],
        ['now', 'square', 'paper', 440, 220, .86, .45, -2],
        ['prev', 'square', 'ink', 130, 130, .6, .82, 0],
        ['toggle', 'square', 'acc', 130, 130, .76, .82, 0],
        ['next', 'square', 'ink', 130, 130, .92, .82, 0],
        ['progress', 'capsule', 'paper', 420, 70, .62, .03, -1],
      ]],
      [['B 面', 'Side B'], [
        ['text', 'square', 'paper', 300, 140, .9, .06, -2, { deco: 'tape-sage', text: ['B 面\n想再听一遍的', 'Side B\nPlay these again'] }],
        ['favorites', 'square', 'acc', 160, 160, .66, .5, -3],
        ['recent', 'square', 'paper', 160, 160, .85, .5, 2],
        ['mostplayed', 'square', 'paper', 160, 160, .66, .86, 2],
        ['crate', 'square', 'ink', 160, 160, .85, .86, -2],
      ]],
    ],
  },
  {
    id: 'smpcafe', name: ['日式咖啡店', 'Coffee shop'], hint: ['木色、菜单板、咖啡杯', 'Wood, menu board, coffee cup'],
    accent: '#c99a5b', deck: { face: 'color', color: '#221c18', plat: 'wood', bg: 'solid', solid: '#6d4a35' },
    pages: [[['店内', 'Shop'], [
      ['text', 'square', 'ink', 280, 230, .96, .08, 2, { deco: 'pin', text: ['今日推荐\n\n深烘咖啡 · 爵士', 'Today\n\nDark roast · Jazz'] }],
      ['text', 'capsule', 'acc', 210, 70, .6, .05, -5, { text: ['营业中', 'OPEN'] }],
      ['now', 'square', 'paper', 440, 220, .9, .58, -1],
      ['photo', 'square', 'paper', 190, 200, .56, .8, -4, { deco: 'cup' }],
      ['clock', 'square', 'soft', 210, 100, .8, .82, 2],
      ['fav', 'circle', 'soft', 104, 104, .98, .77, 6],
    ]]],
  },
  {
    id: 'smpnight', name: ['深夜书桌', 'Night desk'], hint: ['暗色、台灯、时钟和歌词', 'Dark desk, lamp, clock and lyrics'],
    accent: '#f2b54f', deck: { face: 'color', color: '#2d3d74', bg: 'lamp', solid: '#1b2340' },
    pages: [[['书桌', 'Desk'], [
      ['clock', 'square', 'paper', 260, 140, .97, .04, 0],
      ['lyric', 'square', 'paper', 520, 140, .9, .4, 0],
      ['now', 'capsule', 'paper', 460, 90, .86, .59, 0],
      ['sleep', 'square', 'paper', 130, 130, .62, .81, -2],
      ['desk', 'square', 'paper', 130, 130, .78, .81, 2],
      ['text', 'square', 'paper', 220, 160, .98, .8, 3, { deco: 'tape-kraft', text: ['晚安前想说的\n\n', 'Before bed\n\n'] }],
    ]]],
  },
];
function boardSampleData(smp) {
  const list = smp.pages.map(([name, rows]) => boardSheet(tr(...name), rows.map(r =>
    r[8]?.text ? [...r.slice(0, 8), { ...r[8], text: tr(...r[8].text) }] : r)));
  return { v: 2, active: list[0].id, list, rot: 1 };
}
function boardSampleLook(smp) {
  const { imgV, limgV, bgX, bgY, bgZ } = S.settings.deck;
  return { deck: parseDeck({ ...deckDefaults(), ...smp.deck, imgV, limgV, bgX, bgY, bgZ }), bkAccent: 'custom', bkAccentHex: smp.accent };
}
