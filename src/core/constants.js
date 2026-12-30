const S = {
  view: 'empty', prev: 'musiclib', libTab: 'songs',
  tracks: [], current: -1, playing: false, pos: 0, dur: 0,
  playScope: null, scopeRef: null, _session: null,
  shuffle: false, repeat: 'off',
  favorites: new Set(),
  favAlbums: new Set(),
  hiddenTracks: [],
  playlists: [],
  plSeq: 1, currentPlaylist: null,
  queue: [], currentAlbum: null,
  libQuery: '', albumQuery: '', searchQuery: '', plQuery: '',
  eqOpen: false, queueOpen: false,
  menu: { open: false, path: null }, np: { open: false, name: '', forPath: null },
  plMenu: { open: false, id: null }, plDelConfirm: null, _plRefresh: null,
  albMenu: { open: false, key: null, x: 0, y: 0 },
  select: { on: false, ctx: null, ids: new Set() },
  plPick: { open: false, ids: [] },
  confirmClear: false,
  boards: null, boardSets: null, boardLoaded: false, boardLayouts: false, boardEdit: false, boardAdd: null, boardSel: null, boardConfirm: null, boardDrag: false, bgAdjust: null,
  overrides: {},
  edit: { open: false, path: null, title: '', artist: '', album: '' },
  ly: { open: false }, _lyricVer: 0,
  volume: 70, lastVol: 70, balance: 50,
  eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eqPreset: '平直', eqSaved: [],
  settings: {
    output: '', lossless: true, gapless: true, coverCache: true, crossfade: 0, eqProfile: null, exclusive: false, replaygain: 0, crossfeed: false, deskLyric: false, onlineLyrics: false,
    lang: (typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '')) ? 'zh' : 'en',
    bkAccent: 'clay', bkAccentHex: '#A63D2A', bkDark: false, bkMode: 'light', bkDarkFrom: '19:00', bkDarkTo: '07:00', bkFont: '', bkPro: false, bkCollapsed: {}, powerSave: 'battery', miniSize: 184, deskLock: false, deskSize: 30, deskColor: '', songSort: 'title', songDir: 'asc', albumSort: 'title', albumDir: 'asc', artistSort: 'name', artistDir: 'asc', albumView: 'grid', shelfView: 'grid', shareRatio: '9:16', shareCaption: true, deck: deckDefaults(),
  },
  outputs: [], outInfo: { exclusive: false, bitPerfect: false, desc: '' },
  eqBypass: false,
  recent: [], counts: {},
  sleep: { until: 0, min: 0 },
  side: { on: false, ratio: '9:16', size: 'l', top: false, x: null, y: null, from: null }, sidePick: null, share: null,
  mini: false, _normSize: null, _miniPos: null, _miniTimer: null, _miniHidden: false,
  _miniToast: '', _miniToastRaw: false, _miniToastT: null, miniMenu: { open: false },
  scanFile: '', _ending: false, lastFolder: null, folders: [], files: [], addMenu: { open: false, kind: null, x: 0, y: 0 }, _foldersFromPersist: false, folderConfirm: null,
  _scanCancel: false, scanDone: 0, scanTotal: 0, scanCount: 0, _scanToken: 0, _scanSeq: 0, _scanUi: 0,
  _pendingTrackOps: [],
};

const PRESETS = {
  '平直': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], '流行': [-1, 0, 2, 4, 4, 2, 0, -1, -2, -2],
  '摇滚': [5, 4, 2, -1, -1, 1, 3, 5, 5, 5], '爵士': [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  '古典': [4, 3, 2, 0, 0, 0, -1, -1, 0, 2], '人声': [-3, -2, 0, 3, 5, 5, 3, 1, 0, -1],
  '低音': [7, 6, 4, 2, 0, 0, 0, 0, 0, 0],
};
const MIN_WIN_W = 720, MIN_WIN_H = 480;
const APP_VERSION = '1.5.1';
const BK_ACCENTS = [['clay', '赭石红', '#A63D2A'], ['indigo', '靛青', '#2F4858'], ['forest', '墨绿', '#3C5A45']];
const AUDIO_EXTS = ['flac', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'aiff', 'aif', 'alac'];
const FREQS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const FORMAT_CHIPS = ['FLAC', 'WAV', 'ALAC', 'AIFF', 'MP3'];
