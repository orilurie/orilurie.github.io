// "מי עשה את זה?" – asset manifest [ASSETS]
// Pure data (no DOM): safe to import from Node too. Paths are relative to game-night/ (the page's folder).
// Every asset is CC0 – see mystery/CREDITS.txt.
//
// Coordinates used by mystery-scene.js: one board cell = 1 unit; furniture nodes in furniture.glb are already
// centred on x/z, standing on y=0 and scaled to fit one cell; their FRONT faces +z (= south / towards the camera,
// level rot 0). Characters face +z too.

export const ASSET_VERSION = 69;
const V = '?v=' + ASSET_VERSION;

export const MODELS = {
  furniture: 'mystery/models/furniture.glb' + V,           // all furniture / props / treasures, one node per key
  anims: 'mystery/models/chars/anims.glb' + V,             // shared skeleton clips (Quaternius rig), no mesh
  char: (model) => `mystery/models/chars/${model}.glb${V}`, // one skinned mesh per character
  area: (key) => `mystery/models/area-${key}.glb${V}`,       // [EXPAND] per-area furniture, loaded lazily (AREA_STYLE[k].glb)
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
 * model  = file in mystery/models/chars/   color = UI/ring colour   portrait = 512px WebP head shot (mystery/tools/portraits.cjs).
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
  char9: { model: 'mumu', name: 'מוקי', g: 'm', color: '#9e9e9e', note: 'kid in a cow costume (no dog model in the family)' },
  char10: { model: 'tami', name: 'תמר', g: 'f', color: '#fbc02d' },
  char11: { model: 'itai', name: 'איתי', g: 'm', color: '#00897b' },
  char12: { model: 'shira', name: 'ד״ר שירה', g: 'f', color: '#00acc1' },
  char13: { model: 'avi', name: 'השכן אבי', g: 'm', color: '#546e7a' },
  char14: { model: 'zuzu', name: 'הקוסם זוזו', g: 'm', color: '#7e57c2' },
  char15: { model: 'gadi', name: 'רב־החובל גדי', g: 'm', color: '#c62828' },
  char16: { model: 'beni', name: 'סבא בני', g: 'm', color: '#795548' },
  char17: { model: 'maya', name: 'מאיה', g: 'f', color: '#ec407a' },
  // [EXPAND] more suspects for the new areas
  char18: { model: 'lili', name: 'השפית לילי', g: 'f', color: '#ff7043' },
  char19: { model: 'adi', name: 'הפיראטית עדי', g: 'f', color: '#8e24aa' },
  char20: { model: 'galit', name: 'החוואית גלית', g: 'f', color: '#9ccc65' },
  char21: { model: 'tzipi', name: 'הקוסמת ציפי', g: 'f', color: '#6a1b9a' },
  char22: { model: 'arie', name: 'האביר אריה', g: 'm', color: '#ffb300' },
  char23: { model: 'yael', name: 'האבירה יעל', g: 'f', color: '#d81b60' },
  char24: { model: 'odi', name: 'אודי הוויקינג', g: 'm', color: '#1e88e5' },
  char25: { model: 'alon', name: 'הפרופסור אלון', g: 'm', color: '#0097a7' },
  char26: { model: 'orit', name: 'המנהלת אורית', g: 'f', color: '#455a64' },
  char27: { model: 'elfi', name: 'אלפי', g: 'm', color: '#66bb6a' },
  char28: { model: 'boaz', name: 'הטכנאי בועז', g: 'm', color: '#ef6c00' },
  char29: { model: 'chen', name: 'הטייסת חן', g: 'f', color: '#1565c0' },
  char30: { model: 'chiko', name: 'צ׳יקו', g: 'm', color: '#a1887f', note: 'kid in a dog costume' },
  char31: { model: 'tomer', name: 'הבוקר תומר', g: 'm', color: '#6d4c41' },
  char32: { model: 'nir', name: 'ניר הנינג׳ה', g: 'm', color: '#37474f' },
  char33: { model: 'lea', name: 'הגברת לאה', g: 'f', color: '#c2185b' },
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
  // [EXPAND] new areas – blocking (nodes 'camp_*', 'farm_*', … live in mystery/models/area-<key>.glb)
  tent: { parts: [['camp_tent']], tall: true },
  campfire: { parts: [['camp_fire'], ['proc:fire', { y: 0.06, s: 1.3 }]] },
  canoe: { parts: [['camp_canoe']] },
  rock: { parts: [['camp_rock']], area: { space: [['sp_rock']] } },
  pine: { parts: [['camp_pine']], tall: true },
  logpile: { parts: [['camp_logs']] },
  target: { parts: [['camp_target']] },
  hay: { parts: [['proc:hay']] },
  pumpkin: { parts: [['farm_pumpkin']] },
  well: { parts: [['farm_well']], area: { castle: [['cas_well']] }, tall: true },
  wheelbarrow: { parts: [['farm_barrow']] },
  trough: { parts: [['proc:trough']] },
  corn: { parts: [['proc:corn']], tall: true },
  chicken: { parts: [['proc:chicken']] },
  counter: { parts: [['rest_counter']], area: { museum: [['mus_counter']] } },
  pot: { parts: [['rest_pot']] },
  shelf: { parts: [['rest_shelf']], area: { museum: [['mus_shelf']] }, tall: true },
  dessertcart: { parts: [['proc:dessertcart']] },
  column: { parts: [['mus_column']], tall: true },
  dino: { parts: [['proc:dino']] },
  vitrine: { parts: [['proc:vitrine']] },
  painting: { parts: [['mus_frame']] },
  obelisk: { parts: [['mus_obelisk']], tall: true },
  vase: { parts: [['proc:pedestal'], ['mus_vase2', { y: 0.22, s: 0.9 }]] },
  weapons: { parts: [['cas_weapons']], area: { museum: [['mus_weapons']] } },
  cannon: { parts: [['ship_cannon']] },
  wheel: { parts: [['proc:wheel']] },
  mast: { parts: [['ship_mast']], tall: true },
  ropes: { parts: [['proc:ropes']] },
  anchor: { parts: [['proc:anchor']] },
  torch: { parts: [['cas_torch']] },
  cauldron: { parts: [['cauldron'], ['proc:fire', { y: 0.0, s: 0.8 }]] },
  anvil: { parts: [['cas_anvil']] },
  dummy: { parts: [['cas_dummy']] },
  console: { parts: [['proc:console']] },
  container: { parts: [['sp_container']] },
  telescope: { parts: [['proc:telescope']] },
  robot: { parts: [['proc:robot']] },
  // [EXPAND] new areas – walkable
  log: { parts: [['camp_log']], seat: 0.18, pose: 'sit' },
  stump: { parts: [['camp_stump']], seat: 0.22, pose: 'sit' },
  sleepingbag: { parts: [['proc:sleepingbag']], seat: 0.08, pose: 'sit' },
  sack: { parts: [['farm_sack']], area: { restaurant: [['rest_sack']] }, seat: 0.26, pose: 'sit' },
  stool: { parts: [['rest_stool']], area: { castle: [['cas_stool']], ship: [['ship_stool']], space: [['sp_stool']], museum: [['mus_stool']] }, seat: 0.36, pose: 'sit' },
  throne: { parts: [['proc:throne']], seat: 0.3, pose: 'sit' },
};
// [EXPAND] per-area looks for existing furniture types in the new areas (their own CC0 models)
Object.assign(FURNITURE_MODELS.table.area = FURNITURE_MODELS.table.area || {}, { restaurant: [['rest_table']], castle: [['cas_table']], space: [['sp_table']] });
Object.assign(FURNITURE_MODELS.chair.area = FURNITURE_MODELS.chair.area || {}, { restaurant: [['rest_chair']], castle: [['cas_chair']], space: [['sp_chair']] });
Object.assign(FURNITURE_MODELS.bed.area, { castle: [['cas_bed']], space: [['sp_bed']] });
Object.assign(FURNITURE_MODELS.crate.area = FURNITURE_MODELS.crate.area || {}, { restaurant: [['rest_crate']], ship: [['ship_crate']], space: [['sp_cargo']], castle: [['cas_crates']], farm: [['farm_cratei']] });
Object.assign(FURNITURE_MODELS.barrel.area = FURNITURE_MODELS.barrel.area || {}, { ship: [['ship_barrel']], castle: [['cas_barrel']] });
Object.assign(FURNITURE_MODELS.chest.area = FURNITURE_MODELS.chest.area || {}, { ship: [['ship_chest']], castle: [['cas_trunk']] });
Object.assign(FURNITURE_MODELS.oven.area = FURNITURE_MODELS.oven.area || {}, { restaurant: [['rest_oven']], space: [['sp_oven']] });
Object.assign(FURNITURE_MODELS.fridge.area = FURNITURE_MODELS.fridge.area || {}, { restaurant: [['rest_fridge']], space: [['sp_fridge']] });
Object.assign(FURNITURE_MODELS.sink.area = FURNITURE_MODELS.sink.area || {}, { restaurant: [['rest_sink']] });
Object.assign(FURNITURE_MODELS.sofa.area, { space: [['sp_couch']] });
Object.assign(FURNITURE_MODELS.plant.area, { space: [['sp_cactus']] });

/** Treasure models (keys = TREASURES in mystery-logic.js). They glow softly and bob. */
export const TREASURE_MODELS = {
  cake: { parts: [['t_cake']], glow: '#ffd27a' },
  cookies: { parts: [['proc:cookiejar']], glow: '#ffd27a' },
  crown: { parts: [['t_crown', { s: 1.1, y: 0.05 }]], glow: '#ffe066' },
  diamond: { parts: [['proc:diamond']], glow: '#8fdcff' },
  pearl: { parts: [['proc:pearl', { s: 1.2 }]], glow: '#ffe9f5' },
  shell: { parts: [['proc:shell', { s: 1.35 }]], glow: '#ffd36b' },
  chest: { parts: [['t_chest', { s: 1.1 }], ['t_coins', { x: 0.22, z: 0.18, s: 0.55 }]], glow: '#ffd27a' },
  // [EXPAND]
  teapot: { parts: [['proc:teapot']], glow: '#ffd9f0' },
  candlestick: { parts: [['proc:candlestick']], glow: '#fff1c4' },
  starfish: { parts: [['proc:starfish']], glow: '#ffb38a' },
  medal: { parts: [['proc:medal']], glow: '#ffe066' },
  compass: { parts: [['proc:compass']], glow: '#ffd27a' },
  lantern: { parts: [['camp_lantern'], ['proc:fire', { y: 0.2, s: 0.45 }]], glow: '#ffcf70' },
  goldegg: { parts: [['proc:goldegg']], glow: '#ffe066' },
  honey: { parts: [['farm_honey', { s: 1.1 }]], glow: '#ffc94a' },
  bell: { parts: [['proc:bell']], glow: '#ffe066' },
  recipe: { parts: [['proc:pedestal', { s: 0.8 }], ['rest_scroll', { y: 0.15, s: 0.9 }]], glow: '#fff1c4' },
  pie: { parts: [['rest_pie', { s: 1.1 }]], glow: '#ffb3c7' },
  cupcake: { parts: [['cupcake', { s: 1.4 }]], glow: '#ffc4e1' },
  mask: { parts: [['proc:mask']], glow: '#ffe066' },
  dinoegg: { parts: [['proc:dinoegg']], glow: '#d8ffb0' },
  emerald: { parts: [['proc:emerald']], glow: '#8affb5' },
  map: { parts: [['proc:map']], glow: '#ffe7a8' },
  coins: { parts: [['t_chest', { s: 1.1 }], ['t_coins', { x: 0.22, z: 0.18, s: 0.55 }]], glow: '#ffd27a' },
  spyglass: { parts: [['proc:spyglass']], glow: '#ffe066' },
  scepter: { parts: [['proc:scepter']], glow: '#ffd0f0' },
  chalice: { parts: [['proc:pedestal', { s: 0.7 }], ['cas_chalice', { y: 0.15, s: 1.2 }]], glow: '#ffe066' },
  key: { parts: [['proc:pedestal', { s: 0.7 }], ['cas_key', { y: 0.2, ry: 0.6 }]], glow: '#ffe066' },
  crystal: { parts: [['proc:crystal']], glow: '#d9a8ff' },
  moonrock: { parts: [['proc:moonrock']], glow: '#a8c8ff' },
  helmet: { parts: [['proc:helmet']], glow: '#ffe0b0' },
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
// [EXPAND] the 7 new areas. glb: load mystery/models/area-<key>.glb before building the level.
// Extra style knobs: ground.kind 'moon' (craters), 'ocean' (the whole ground is water), stars: night sky with stars.
Object.assign(AREA_STYLE, {
  camp: {
    name: 'מחנה הקיץ', music: 'camp', glb: true,
    sky: ['#7ec8f2', '#fff0d2'], fog: '#e4efe0', ground: FL('grass', '#5c9a45', '#4a853a'),
    wall: '#b98b5e', wallTop: '#d9b48a', wallBase: '#6f5034', sun: '#fff0d0', hemi: ['#f3f7ea', '#5b6b40'],
    surround: ['camp_pine2', 'camp_pine', 'camp_bush', 'camp_pine2', 'camp_mush', 'camp_tent2', 'camp_pine', 'camp_sign'],
    floors: {
      tents: FL('grass', '#93c56b', '#7cb158'), fire: FL('sand', '#d8b98a', '#c6a273'), mess: FL('planks', '#b88a5c', '#9f744a'),
      lake: FL('sand', '#e9d6a6', '#d8c08a'), crafts: FL('wood', '#d4a46f', '#bb8a56'), cabin: FL('planks', '#a77d55', '#8c6643'),
      trail: FL('grass', '#7db35d', '#679c4b'), field: FL('grass', '#a5d66f', '#8cc35a'),
    },
  },
  farm: {
    name: 'החווה', music: 'farm', glb: true,
    sky: ['#8fd0ff', '#fff3d6'], fog: '#eef0dc', ground: FL('grass', '#8bbf4f', '#77a943'),
    wall: '#c9583e', wallTop: '#f4efe4', wallBase: '#7a4b33', sun: '#fff2d2', hemi: ['#fff8e6', '#7a6a40'],
    surround: ['farm_windmill', 'farm_silo', 'farm_fence', 'farm_wheat', 'farm_crop', 'tree', 'farm_fence', 'bush', 'farm_wheat'],
    floors: {
      barn: FL('planks', '#b07a4f', '#966340'), coop: FL('sand', '#d9bf86', '#c8a96e'), field: FL('grass', '#9bc45a', '#86ae4b'),
      orchard: FL('grass', '#7fb85b', '#6aa34b'), patch: FL('grass', '#a6cf62', '#90bb51'), yard: FL('stone', '#c9bfae', '#b3a995'),
      house: FL('wood', '#d6a873', '#bd8d58'), store: FL('planks', '#a1835e', '#876b4a'),
    },
  },
  restaurant: {
    name: 'המסעדה', music: 'restaurant', glb: true,
    sky: ['#9cc9f0', '#ffeede'], fog: '#efe8e0', ground: FL('stone', '#b9b4ad', '#a39d95'),
    wall: '#f4e4cf', wallTop: '#fffaf2', wallBase: '#7a5b4a', sun: '#fff1dc', hemi: ['#fff6ec', '#7d6c5c'],
    surround: ['rest_lamp', 'rest_bush', 'rest_taxi', 'rest_hydrant', 'rest_bench', 'rest_bush', 'rest_car', 'rest_lamp'],
    floors: {
      kitchen: FL('tiles', '#f5f1ea', '#d9d2c6'), hall: FL('wood', '#b8794a', '#9e643b'), bar: FL('checker', '#efe6d6', '#4a4a58'),
      pantry: FL('planks', '#a98258', '#8f6c47'), terrace: FL('tiles', '#e7b48a', '#d29c72'), pastry: FL('checker', '#fde4ec', '#f3b6c9'),
      office: FL('carpet', '#7d9cc4', '#6a88b0'), cold: FL('tiles', '#dcf0f7', '#b4dbe8'),
    },
  },
  museum: {
    name: 'המוזיאון', music: 'museum', glb: true,
    sky: ['#a8d4f5', '#f6f0e6'], fog: '#efece6', ground: FL('stone', '#d9d2c3', '#c4bca9'),
    wall: '#efe9de', wallTop: '#ffffff', wallBase: '#8c8274', sun: '#fff5e6', hemi: ['#ffffff', '#8a8478'],
    surround: ['mus_column', 'tree', 'bush', 'mus_head', 'mus_block', 'bush', 'mus_column', 'tree'],
    floors: {
      dino: FL('stone', '#d6c8a8', '#c4b490'), sculpt: FL('marble', '#f3efe8', '#d9d1c2'), art: FL('wood', '#c9a27a', '#b38b62'),
      egypt: FL('sand', '#ecd39b', '#dcc083'), knights: FL('checker', '#e8e1d3', '#5a6670'), shop: FL('carpet', '#7fb3a8', '#6a9e93'),
      lobby: FL('marble', '#ece7df', '#cfc6b6'), maps: FL('carpet', '#a88bc7', '#9578b3'),
    },
  },
  ship: {
    name: 'ספינת הפיראטים', music: 'ship', glb: true,
    sky: ['#64b9f0', '#fff1d8'], fog: '#e2f0f5', ground: FL('ocean', '#2f9fc8', '#2a8db3'), ocean: true,
    wall: '#8a5a37', wallTop: '#b98552', wallBase: '#5c3a22', sun: '#fff3dc', hemi: ['#f2fbff', '#5a6e78'],
    surround: ['ship_boat', 'ship_rocks', 'ship_island', 'ship_rocks2', 'ship_boat2', 'ship_palm', 'ship_island'],
    floors: {
      deck: FL('deck', '#c49567', '#ad7f54'), captain: FL('carpet', '#8c3b4a', '#7a2f3e'), galley: FL('planks', '#a77b52', '#8d6542'),
      hold: FL('planks', '#8f6a46', '#775737'), bunks: FL('planks', '#b08460', '#96704e'), bow: FL('deck', '#cfa173', '#b98b5e'),
      stern: FL('deck', '#be8f62', '#a67a50'), guns: FL('planks', '#9a7350', '#825f40'), maps: FL('wood', '#b07a4d', '#94653e'),
    },
  },
  castle: {
    name: 'הטירה', music: 'castle', glb: true,
    sky: ['#7fa8d8', '#f6e6d0'], fog: '#e2e4e8', ground: FL('grass', '#6e9f4e', '#5d8c41'),
    wall: '#a7a197', wallTop: '#c9c3b8', wallBase: '#6b665e', sun: '#ffeccc', hemi: ['#f4f2ee', '#5e5a52'],
    surround: ['cas_tower', 'tree', 'cas_tower2', 'tree', 'cas_keep', 'bush', 'tree'],
    floors: {
      throne: FL('carpet', '#8f5fbf', '#7a4dab'), kitchen: FL('stone', '#b5aa98', '#9f9482'), armory: FL('stone', '#a3a3a8', '#8c8c92'),
      tower: FL('wood', '#a0714b', '#87603d'), cellar: FL('stone', '#9b9388', '#857e73'), wizard: FL('carpet', '#3f6aa8', '#355b93'),
      queen: FL('carpet', '#d68fb0', '#c37a9c'), yard: FL('grass', '#86b764', '#72a252'), stable: FL('sand', '#cdb07a', '#b99b65'),
    },
  },
  space: {
    name: 'תחנת החלל', music: 'space', glb: true, stars: true,
    sky: ['#0b1030', '#3a2b6b'], fog: '#1c1840', ground: FL('moon', '#9a9aa6', '#7f7f8c'),
    wall: '#dfe6ee', wallTop: '#ffffff', wallBase: '#56606e', sun: '#f0f4ff', hemi: ['#dfe8ff', '#3a3550'],
    surround: ['sp_module', 'sp_solar', 'sp_rocks', 'sp_lander', 'sp_turbine', 'sp_module2', 'sp_truck', 'sp_drill', 'sp_solar'],
    floors: {
      bridge: FL('metal', '#c3ccd8', '#9fabbb'), lab: FL('tiles', '#eef4f8', '#cfdbe6'), garden: FL('grass', '#7ccf7a', '#66b866'),
      engine: FL('metal', '#a9a29a', '#8c857c'), quarters: FL('carpet', '#7f8fd6', '#6c7cc2'), galley: FL('tiles', '#f7f1e3', '#e3d8bf'),
      cargo: FL('metal', '#b9a77d', '#9c8c66'), dome: FL('carpet', '#4b3f8f', '#3e3479'), airlock: FL('metal', '#d0d4da', '#aeb4bd'),
    },
  },
});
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
  // [EXPAND] one CC0 loop per new area (see CREDITS.txt)
  camp: 'mystery/music/camp.mp3', farm: 'mystery/music/farm.mp3', restaurant: 'mystery/music/restaurant.mp3',
  museum: 'mystery/music/museum.mp3', ship: 'mystery/music/ship.mp3', castle: 'mystery/music/castle.mp3', space: 'mystery/music/space.mp3',
};
for (const k in MUSIC) MUSIC[k] += V;
