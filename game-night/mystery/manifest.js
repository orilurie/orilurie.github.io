// "מי עשה את זה?" – asset manifest [ASSETS]
// Pure data (no DOM): safe to import from Node too. Paths are relative to game-night/ (the page's folder).
// Every asset is CC0 – see mystery/CREDITS.txt.
//
// Coordinates used by mystery-scene.js: one board cell = 1 unit; furniture nodes in furniture.glb are already
// centred on x/z, standing on y=0 and scaled to fit one cell; their FRONT faces +z (= south / towards the camera,
// level rot 0). Characters face +z too.

export const ASSET_VERSION = 62;
const V = '?v=' + ASSET_VERSION;

export const MODELS = {
  furniture: 'mystery/models/furniture.glb' + V,           // all furniture / props / treasures, one node per key
  anims: 'mystery/models/chars/anims.glb' + V,             // shared skeleton clips (Quaternius rig), no mesh
  char: (model) => `mystery/models/chars/${model}.glb${V}`, // one skinned mesh per character
};
// three.js addon needed for the meshopt-compressed GLBs: three/addons/libs/meshopt_decoder.module.js

/** Character rig: native units are ~cm (FBX); this scale makes a character ~1 cell tall. */
export const CHAR_SCALE = 0.0036;
/** Clip names inside anims.glb, by role. */
export const ANIMS = {
  idle: 'Idle', walk: 'Walk', cheer: 'Victory', caught: 'Defeat', hit: 'RecieveHit',
  sit: 'SitDown', stand: 'StandUp', pick: 'PickUp',
};

/**
 * Cast. Keys = charKey used by levels / CAST in mystery-logic.js (char0..char11 are the shipped names;
 * char12+ are spare characters for future levels – names are suggestions, gender in g).
 * model  = file in mystery/models/chars/   color = UI/ring colour   portrait = 256px WebP head shot.
 */
export const CHARACTERS = {
  char0: { model: 'dana', name: 'דנה', g: 'f', color: '#e85d75' },
  char1: { model: 'yossi', name: 'יוסי', g: 'm', color: '#3d8bfd' },
  char2: { model: 'savta', name: 'סבתא רחל', g: 'f', color: '#b36bd6' },
  char3: { model: 'moshe', name: 'הדוד משה', g: 'm', color: '#8d6e63' },
  char4: { model: 'noa', name: 'נועה', g: 'f', color: '#ff8a3d' },
  char5: { model: 'ron', name: 'רון', g: 'm', color: '#5c6bc0' },
  char6: { model: 'pierre', name: 'השף פייר', g: 'm', color: '#f5a623' },
  char7: { model: 'amos', name: 'הגנן עמוס', g: 'm', color: '#43a047' },
  char8: { model: 'michal', name: 'מיכל', g: 'f', color: '#26a69a' },
  char9: { model: 'mumu', name: 'מומו', g: 'm', color: '#9e9e9e', note: 'kid in a cow costume (no dog model in the family)' },
  char10: { model: 'tami', name: 'תמר', g: 'f', color: '#fbc02d' },
  char11: { model: 'itai', name: 'איתי', g: 'm', color: '#00897b' },
  char12: { model: 'shira', name: 'ד״ר שירה', g: 'f', color: '#00acc1' },
  char13: { model: 'avi', name: 'השכן אבי', g: 'm', color: '#546e7a' },
  char14: { model: 'zuzu', name: 'הקוסם זוזו', g: 'm', color: '#7e57c2' },
  char15: { model: 'gadi', name: 'רב־החובל גדי', g: 'm', color: '#c62828' },
  char16: { model: 'beni', name: 'סבא בני', g: 'm', color: '#795548' },
  char17: { model: 'maya', name: 'מאיה', g: 'f', color: '#ec407a' },
};
for (const k in CHARACTERS) CHARACTERS[k].portrait = `mystery/portraits/${CHARACTERS[k].model}.webp${V}`;

/**
 * Furniture types (keys = FURNITURE in mystery-logic.js). Each entry is a list of parts:
 *   [node, {x, y, z, s, ry}]  – node in furniture.glb, or 'proc:<name>' for a procedural prop built in code.
 * area:{forest:[...]} overrides per area. seat = height a character stands/sits at (walkable types),
 * pose = 'sit' | 'lie' | 'stand' for characters on it. tall = may hide a character behind it (camera fades it).
 */
export const FURNITURE_MODELS = {
  table: { parts: [['table']] },
  desk: { parts: [['desk_base'], ['desk_lamp', { y: 0.42, x: 0.25, z: -0.05 }]] },
  plant: { parts: [['plant']], area: { forest: [['plant2']], beach: [['cactus']] } },
  bookshelf: { parts: [['bookshelf'], ['proc:books', { y: 0 }]], tall: true },
  tv: { parts: [['tv_stand'], ['tv', { y: 0.28, s: 0.95 }]] },
  fridge: { parts: [['fridge']], tall: true },
  oven: { parts: [['oven']] },
  sink: { parts: [['sink']] },
  bathtub: { parts: [['bathtub']] },
  wardrobe: { parts: [['wardrobe']], tall: true },
  dresser: { parts: [['dresser']], area: { forest: [['cabinet']] } },
  barrel: { parts: [['barrel']] },
  crate: { parts: [['crate']] },
  chest: { parts: [['t_chest', { s: 1.25 }]] },
  clock: { parts: [['proc:clock']], tall: true },
  tree: { parts: [['tree', { sy: 0.55 }]], tall: true },   // squat: a full-height tree hid the cells behind it
  flowerbed: { parts: [['proc:flowerbed']] },
  sewing: { parts: [['proc:sewing']] },
  piano: { parts: [['proc:piano']] },
  statue: { parts: [['proc:pedestal'], ['statue', { y: 0.22, s: 0.8 }]], tall: true },
  armor: { parts: [['proc:armor']], tall: true },          // frozen knight character on a stand
  globe: { parts: [['proc:globe']] },
  harp: { parts: [['proc:harp']] },
  fireplace: { parts: [['fireplace'], ['proc:fire', { y: 0.05, z: 0.02 }]] },
  umbrella: { parts: [['proc:umbrella']], tall: true },
  sandcastle: { parts: [['proc:sandcastle']] },
  palm: { parts: [['palm']], tall: true },
  surfboard: { parts: [['proc:surfboard']] },
  boat: { parts: [['boat']] },
  toybox: { parts: [['proc:toybox']] },
  // walkable
  armchair: { parts: [['armchair']], area: { forest: [['armchair2']] }, seat: 0.2, pose: 'sit' },
  sofa: { parts: [['sofa']], area: { forest: [['sofa2']] }, seat: 0.2, pose: 'sit' },
  bed: { parts: [['bed']], area: { forest: [['bed3']], beach: [['bed2']] }, seat: 0.24, pose: 'sit' },
  rug: { parts: [['rug']], area: { forest: [['rug2']], beach: [['rug3']] }, seat: 0.01, pose: 'stand', recolor: true },
  chair: { parts: [['chair']], seat: 0.2, pose: 'sit' },
  bench: { parts: [['bench']], seat: 0.16, pose: 'sit' },
  sunbed: { parts: [['proc:sunbed']], seat: 0.18, pose: 'sit' },
  towel: { parts: [['proc:towel']], seat: 0.01, pose: 'stand' },
  hammock: { parts: [['proc:hammock']], seat: 0.22, pose: 'sit' },
  rocking: { parts: [['chair'], ['proc:rockers']], seat: 0.23, pose: 'sit' },
};

/** Treasure models (keys = TREASURES in mystery-logic.js). They glow softly and bob. */
export const TREASURE_MODELS = {
  cake: { parts: [['t_cake']], glow: '#ffd27a' },
  cookies: { parts: [['proc:cookiejar']], glow: '#ffd27a' },
  crown: { parts: [['t_crown', { s: 1.1, y: 0.05 }]], glow: '#ffe066' },
  diamond: { parts: [['proc:diamond']], glow: '#8fdcff' },
  pearl: { parts: [['proc:pearl', { s: 1.2 }]], glow: '#ffe9f5' },
  shell: { parts: [['proc:shell', { s: 1.35 }]], glow: '#ffd36b' },
  chest: { parts: [['t_chest', { s: 1.1 }], ['t_coins', { x: 0.22, z: 0.18, s: 0.55 }]], glow: '#ffd27a' },
};

/**
 * Floors: kind + colours, used by the procedural floor textures in mystery-scene.js.
 * kinds: wood | planks | tiles | checker | carpet | grass | sand | stone | marble | deck | water
 */
const FL = (kind, a, b, c) => ({ kind, a, b, c });
export const AREA_STYLE = {
  grandma: {
    name: 'בית סבתא', music: 'grandma',
    sky: ['#9fd3ff', '#fff1dc'], fog: '#f6ead8', ground: FL('grass', '#7cbf5a', '#6aa94b'),
    wall: '#f2e3c9', wallTop: '#fffaf0', wallBase: '#c9a77e', sun: '#fff1d6', hemi: ['#fff6e8', '#8a7a5a'],
    surround: ['tree', 'bush', 'flower_r', 'flower_y', 'bush', 'flower_p'],
    floors: {
      kitchen: FL('tiles', '#f4ead7', '#e6d3b3'), living: FL('wood', '#c58d5b', '#a8713f'),
      bedroom: FL('carpet', '#d9c3e8', '#c8aedc'), bathroom: FL('tiles', '#cfe8f3', '#a9d3e6'),
      pantry: FL('planks', '#a0754d', '#86603d'), hall: FL('wood', '#b98657', '#9a6a40'),
      garden: FL('grass', '#8ccf63', '#77b852'), sewing: FL('wood', '#d6a873', '#bd8d58'),
      balcony: FL('tiles', '#e0a47a', '#c98b62'), attic: FL('planks', '#b08a62', '#94714d'),
    },
  },
  forest: {
    name: 'אחוזת היער', music: 'mansion',
    sky: ['#8fb8d9', '#f2e6cf'], fog: '#dfe7d6', ground: FL('grass', '#5f9447', '#4f7f3b'),
    wall: '#e8dcc6', wallTop: '#fbf5e8', wallBase: '#7a5a3f', sun: '#ffe9c4', hemi: ['#f4f0e4', '#5a6a48'],
    surround: ['tree', 'tree', 'bush', 'flower_p', 'tree', 'bush'],
    floors: {
      library: FL('wood', '#8a5a3a', '#734a2f'), ballroom: FL('checker', '#f1ece2', '#3b3b46'),
      dining: FL('wood', '#a8714a', '#8e5d3c'), study: FL('carpet', '#5d8a6a', '#4d7559'),
      cellar: FL('stone', '#a39a8c', '#8a8174'), greenhouse: FL('grass', '#86c46a', '#6fae56'),
      music: FL('wood', '#9b5b3e', '#7f4932'), gallery: FL('marble', '#ece7df', '#d8d0c3'),
      trophy: FL('carpet', '#4f6a9a', '#435c88'), lobby: FL('checker', '#efe6d6', '#3f6b73'),
    },
  },
  beach: {
    name: 'חוף הים', music: 'beach',
    sky: ['#6ec6ff', '#fff4d8'], fog: '#e8f4f6', ground: FL('sand', '#f1d9a6', '#e6c98f'),
    wall: '#f7f3ea', wallTop: '#ffffff', wallBase: '#7fb9c9', sun: '#fff4dc', hemi: ['#f4fbff', '#c9a96e'],
    surround: ['palm', 'palm2', 'rocks', 'palm', 'bush'], water: '#3fb6d6',
    floors: {
      veranda: FL('deck', '#c99a68', '#b48455'), kitchenette: FL('tiles', '#ffffff', '#bfe3ef'),
      shore: FL('sand', '#f3dca8', '#e8cd92'), pool: FL('water', '#7fd6ea', '#58c2dc'),
      shed: FL('planks', '#a98258', '#8f6c47'), kids: FL('carpet', '#ffe08a', '#f5cf6a'),
      shower: FL('tiles', '#d7f1f5', '#a8dde8'), dock: FL('deck', '#9c7650', '#84623f'),
      lounge: FL('wood', '#d9b285', '#c39b6c'), surf: FL('sand', '#f5e1b3', '#ead19a'),
    },
  },
};
export const DEFAULT_FLOOR = FL('wood', '#c8a27a', '#b08a62');

export const SFX = {
  place: 'mystery/sfx/place.mp3', remove: 'mystery/sfx/remove.mp3', x: 'mystery/sfx/x.mp3',
  undo: 'mystery/sfx/undo.mp3', select: 'mystery/sfx/select.mp3', hint: 'mystery/sfx/hint.mp3',
  sparkle: 'mystery/sfx/sparkle.mp3', error: 'mystery/sfx/error.mp3', wrong: 'mystery/sfx/wrong.mp3',
  win: 'mystery/sfx/win.mp3', caught: 'mystery/sfx/caught.mp3', star: 'mystery/sfx/star.mp3',
  drop: 'mystery/sfx/drop.mp3', toggle: 'mystery/sfx/toggle.mp3',
};
for (const k in SFX) SFX[k] += V;
/** Seamless loops (mono, ~0.4-0.9 MB). menu = title / map screens, the others per area. */
export const MUSIC = {
  menu: 'mystery/music/menu.mp3', grandma: 'mystery/music/grandma.mp3',
  mansion: 'mystery/music/mansion.mp3', beach: 'mystery/music/beach.mp3',
};
for (const k in MUSIC) MUSIC[k] += V;
