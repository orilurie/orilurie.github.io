// "מי עשה את זה?" – pure puzzle logic (no DOM). Importable in the browser and in Node.
// Rules, checker, full solver (solution count capped), deduction-only solver (hints + difficulty),
// Hebrew clue texts with correct gender, thief detection.
//
// Level format:
//   {id, area, n, title?, rooms:[{id,type,name}], cells:[[roomId,...]...] (n×n),
//    furniture:[{type,r,c,block,rot}], suspects:[{id,charKey}], treasure:{type},
//    clues:[{who, kind, ...params}], globals:[{kind,...}], solution:{id:[r,c], T:[r,c]}}
// Item ids: suspects 's0'..'sK', the treasure is always 'T'.
// Coordinates: r = row (0 = top = north), c = column (0 = left = west). East = right on screen.
// rot (furniture): quarter turns about +Y; 0 faces south (+row / toward camera), 1 east, 2 north, 3 west.

// ---------------------------------------------------------------- data tables
// Placeholder cast keys char0..char11 (manifest maps charKey -> model/tint). g = grammatical gender.
// def = name starts with the definite article (so "ל"+"הדוד משה" -> "לדוד משה").
export const CAST = [
  { key: 'char0', name: 'דנה', g: 'f' },
  { key: 'char1', name: 'יוסי', g: 'm' },
  { key: 'char2', name: 'סבתא רחל', g: 'f' },
  { key: 'char3', name: 'הדוד משה', g: 'm', def: true },
  { key: 'char4', name: 'נועה', g: 'f' },
  { key: 'char5', name: 'רון', g: 'm' },
  { key: 'char6', name: 'השף פייר', g: 'm', def: true },
  { key: 'char7', name: 'הגנן עמוס', g: 'm', def: true },
  { key: 'char8', name: 'מיכל', g: 'f' },
  { key: 'char9', name: 'מוקי', g: 'm' },
  { key: 'char10', name: 'תמר', g: 'f' },
  { key: 'char11', name: 'איתי', g: 'm' },
  // [EXPAND] more suspects (models in manifest.js CHARACTERS)
  { key: 'char12', name: 'ד״ר שירה', g: 'f' },
  { key: 'char13', name: 'השכן אבי', g: 'm', def: true },
  { key: 'char14', name: 'הקוסם זוזו', g: 'm', def: true },
  { key: 'char15', name: 'רב־החובל גדי', g: 'm' },
  { key: 'char16', name: 'סבא בני', g: 'm' },
  { key: 'char17', name: 'מאיה', g: 'f' },
  { key: 'char18', name: 'השפית לילי', g: 'f', def: true },
  { key: 'char19', name: 'הפיראטית עדי', g: 'f', def: true },
  { key: 'char20', name: 'החוואית גלית', g: 'f', def: true },
  { key: 'char21', name: 'הקוסמת ציפי', g: 'f', def: true },
  { key: 'char22', name: 'האביר אריה', g: 'm', def: true },
  { key: 'char23', name: 'האבירה יעל', g: 'f', def: true },
  { key: 'char24', name: 'אודי הוויקינג', g: 'm' },
  { key: 'char25', name: 'הפרופסור אלון', g: 'm', def: true },
  { key: 'char26', name: 'המנהלת אורית', g: 'f', def: true },
  { key: 'char27', name: 'אלפי', g: 'm' },
  { key: 'char28', name: 'הטכנאי בועז', g: 'm', def: true },
  { key: 'char29', name: 'הטייסת חן', g: 'f', def: true },
  { key: 'char30', name: 'צ׳יקו', g: 'm' },
  { key: 'char31', name: 'הבוקר תומר', g: 'm', def: true },
  { key: 'char32', name: 'ניר הנינג׳ה', g: 'm' },
  { key: 'char33', name: 'הגברת לאה', g: 'f', def: true },
];
const CAST_BY_KEY = Object.fromEntries(CAST.map(c => [c.key, c]));

export const TREASURES = {
  cake: { name: 'עוגת יום ההולדת', def: 'העוגה', g: 'f' },
  cookies: { name: 'צנצנת העוגיות', def: 'צנצנת העוגיות', g: 'f' },
  crown: { name: 'כתר הזהב', def: 'הכתר', g: 'm' },
  diamond: { name: 'היהלום הכחול', def: 'היהלום', g: 'm' },
  pearl: { name: 'פנינת הים', def: 'הפנינה', g: 'f' },
  shell: { name: 'צדף הזהב', def: 'הצדף', g: 'm' },
  // [EXPAND]
  teapot: { name: 'קומקום הפרחים', def: 'הקומקום', g: 'm' },
  candlestick: { name: 'פמוט הכסף', def: 'הפמוט', g: 'm' },
  starfish: { name: 'כוכב הים הזוהר', def: 'כוכב הים', g: 'm' },
  medal: { name: 'מדליית האלופים', def: 'המדליה', g: 'f' },
  compass: { name: 'המצפן העתיק', def: 'המצפן', g: 'm' },
  lantern: { name: 'הפנס הקסום', def: 'הפנס', g: 'm' },
  goldegg: { name: 'ביצת הזהב', def: 'ביצת הזהב', g: 'f' },
  honey: { name: 'צנצנת הדבש', def: 'צנצנת הדבש', g: 'f' },
  bell: { name: 'פעמון הפרה', def: 'הפעמון', g: 'm' },
  recipe: { name: 'המתכון הסודי', def: 'המתכון', g: 'm' },
  pie: { name: 'פאי התותים', def: 'הפאי', g: 'm' },
  cupcake: { name: 'הקאפקייק המנצח', def: 'הקאפקייק', g: 'm' },
  mask: { name: 'מסכת הזהב', def: 'המסכה', g: 'f' },
  dinoegg: { name: 'ביצת הדינוזאור', def: 'ביצת הדינוזאור', g: 'f' },
  emerald: { name: 'הברקת הירוקה', def: 'הברקת', g: 'f' },
  map: { name: 'מפת האוצר', def: 'המפה', g: 'f' },
  coins: { name: 'תיבת המטבעות', def: 'תיבת המטבעות', g: 'f' },
  spyglass: { name: 'המשקפת של הקברניט', def: 'המשקפת', g: 'f' },
  scepter: { name: 'שרביט המלך', def: 'השרביט', g: 'm' },
  chalice: { name: 'גביע הזהב', def: 'הגביע', g: 'm' },
  key: { name: 'מפתח הזהב', def: 'המפתח', g: 'm' },
  crystal: { name: 'קריסטל החלל', def: 'הקריסטל', g: 'm' },
  moonrock: { name: 'אבן הירח', def: 'אבן הירח', g: 'f' },
  helmet: { name: 'קסדת החלל', def: 'הקסדה', g: 'f' },
};

// [name, definite, definite plural, gender, blocking, onVerb]
const F = (name, def, pl, g, block, on) => ({ name, def, pl, g, block, on: on || null });
export const FURNITURE = {
  table: F('שולחן', 'השולחן', 'השולחנות', 'm', true),
  desk: F('שולחן כתיבה', 'שולחן הכתיבה', 'שולחנות הכתיבה', 'm', true),
  plant: F('עציץ', 'העציץ', 'העציצים', 'm', true),
  bookshelf: F('ארון ספרים', 'ארון הספרים', 'ארונות הספרים', 'm', true),
  tv: F('טלוויזיה', 'הטלוויזיה', 'הטלוויזיות', 'f', true),
  fridge: F('מקרר', 'המקרר', 'המקררים', 'm', true),
  oven: F('תנור', 'התנור', 'התנורים', 'm', true),
  sink: F('כיור', 'הכיור', 'הכיורים', 'm', true),
  bathtub: F('אמבטיה', 'האמבטיה', 'האמבטיות', 'f', true),
  wardrobe: F('ארון בגדים', 'ארון הבגדים', 'ארונות הבגדים', 'm', true),
  dresser: F('שידה', 'השידה', 'השידות', 'f', true),
  barrel: F('חבית', 'החבית', 'החביות', 'f', true),
  crate: F('ארגז', 'הארגז', 'הארגזים', 'm', true),
  chest: F('תיבה', 'התיבה', 'התיבות', 'f', true),
  clock: F('שעון מטוטלת', 'שעון המטוטלת', 'שעוני המטוטלת', 'm', true),
  tree: F('עץ', 'העץ', 'העצים', 'm', true),
  flowerbed: F('ערוגה', 'הערוגה', 'הערוגות', 'f', true),
  sewing: F('מכונת תפירה', 'מכונת התפירה', 'מכונות התפירה', 'f', true),
  piano: F('פסנתר', 'הפסנתר', 'הפסנתרים', 'm', true),
  statue: F('פסל', 'הפסל', 'הפסלים', 'm', true),
  armor: F('שריון אביר', 'שריון האביר', 'שריונות האבירים', 'm', true),
  globe: F('גלובוס', 'הגלובוס', 'הגלובוסים', 'm', true),
  harp: F('נבל', 'הנבל', 'הנבלים', 'm', true),
  fireplace: F('אח', 'האח', 'האחים', 'f', true),
  umbrella: F('שמשייה', 'השמשייה', 'השמשיות', 'f', true),
  sandcastle: F('ארמון חול', 'ארמון החול', 'ארמונות החול', 'm', true),
  palm: F('דקל', 'הדקל', 'הדקלים', 'm', true),
  surfboard: F('גלשן', 'הגלשן', 'הגלשנים', 'm', true),
  boat: F('סירה', 'הסירה', 'הסירות', 'f', true),
  toybox: F('ארגז צעצועים', 'ארגז הצעצועים', 'ארגזי הצעצועים', 'm', true),
  // walkable (you may stand / sit / lie on them)
  armchair: F('כורסה', 'הכורסה', 'הכורסאות', 'f', false, 'sit'),
  sofa: F('ספה', 'הספה', 'הספות', 'f', false, 'sit'),
  bed: F('מיטה', 'המיטה', 'המיטות', 'f', false, 'lie'),
  rug: F('שטיח', 'השטיח', 'השטיחים', 'm', false, 'stand'),
  chair: F('כיסא', 'הכיסא', 'הכיסאות', 'm', false, 'sit'),
  bench: F('ספסל', 'הספסל', 'הספסלים', 'm', false, 'sit'),
  sunbed: F('כיסא נוח', 'כיסא הנוח', 'כיסאות הנוח', 'm', false, 'lie'),
  towel: F('מגבת', 'המגבת', 'המגבות', 'f', false, 'sit'),
  hammock: F('ערסל', 'הערסל', 'הערסלים', 'm', false, 'lie'),
  rocking: F('כיסא נדנדה', 'כיסא הנדנדה', 'כיסאות הנדנדה', 'm', false, 'sit'),
  // [EXPAND] new areas – blocking
  tent: F('אוהל', 'האוהל', 'האוהלים', 'm', true),
  campfire: F('מדורה', 'המדורה', 'המדורות', 'f', true),
  canoe: F('סירת קאנו', 'סירת הקאנו', 'סירות הקאנו', 'f', true),
  rock: F('סלע', 'הסלע', 'הסלעים', 'm', true),
  pine: F('עץ אורן', 'עץ האורן', 'עצי האורן', 'm', true),
  logpile: F('ערימת עצים', 'ערימת העצים', 'ערימות העצים', 'f', true),
  target: F('מטרה', 'המטרה', 'המטרות', 'f', true),
  hay: F('חבילת קש', 'חבילת הקש', 'חבילות הקש', 'f', true),
  pumpkin: F('דלעת', 'הדלעת', 'הדלעות', 'f', true),
  well: F('באר', 'הבאר', 'הבארות', 'f', true),
  wheelbarrow: F('מריצה', 'המריצה', 'המריצות', 'f', true),
  trough: F('שוקת', 'השוקת', 'השוקתות', 'f', true),
  corn: F('ערוגת תירס', 'ערוגת התירס', 'ערוגות התירס', 'f', true),
  chicken: F('תרנגולת', 'התרנגולת', 'התרנגולות', 'f', true),
  counter: F('דלפק', 'הדלפק', 'הדלפקים', 'm', true),
  pot: F('סיר', 'הסיר', 'הסירים', 'm', true),
  shelf: F('מדף', 'המדף', 'המדפים', 'm', true),
  dessertcart: F('עגלת קינוחים', 'עגלת הקינוחים', 'עגלות הקינוחים', 'f', true),
  column: F('עמוד', 'העמוד', 'העמודים', 'm', true),
  dino: F('שלד דינוזאור', 'שלד הדינוזאור', 'שלדי הדינוזאורים', 'm', true),
  vitrine: F('ויטרינה', 'הוויטרינה', 'הוויטרינות', 'f', true),
  painting: F('ציור', 'הציור', 'הציורים', 'm', true),
  obelisk: F('אובליסק', 'האובליסק', 'האובליסקים', 'm', true),
  vase: F('אגרטל', 'האגרטל', 'האגרטלים', 'm', true),
  weapons: F('מתלה נשק', 'מתלה הנשק', 'מתלי הנשק', 'm', true),
  cannon: F('תותח', 'התותח', 'התותחים', 'm', true),
  wheel: F('גלגל הגה', 'גלגל ההגה', 'גלגלי ההגה', 'm', true),
  mast: F('תורן', 'התורן', 'התרנים', 'm', true),
  ropes: F('סליל חבל', 'סליל החבל', 'סלילי החבל', 'm', true),
  anchor: F('עוגן', 'העוגן', 'העוגנים', 'm', true),
  torch: F('לפיד', 'הלפיד', 'הלפידים', 'm', true),
  cauldron: F('קדרה', 'הקדרה', 'הקדרות', 'f', true),
  anvil: F('סדן', 'הסדן', 'הסדנים', 'm', true),
  dummy: F('בובת אימונים', 'בובת האימונים', 'בובות האימונים', 'f', true),
  console: F('מחשב', 'המחשב', 'המחשבים', 'm', true),
  container: F('מכולה', 'המכולה', 'המכולות', 'f', true),
  telescope: F('טלסקופ', 'הטלסקופ', 'הטלסקופים', 'm', true),
  robot: F('רובוט', 'הרובוט', 'הרובוטים', 'm', true),
  // [EXPAND] new areas – walkable
  log: F('בול עץ', 'בול העץ', 'בולי העץ', 'm', false, 'sit'),
  stump: F('גדם', 'הגדם', 'הגדמים', 'm', false, 'sit'),
  sleepingbag: F('שק שינה', 'שק השינה', 'שקי השינה', 'm', false, 'lie'),
  sack: F('שק', 'השק', 'השקים', 'm', false, 'sit'),
  stool: F('שרפרף', 'השרפרף', 'השרפרפים', 'm', false, 'sit'),
  throne: F('כס מלכות', 'כס המלכות', 'כסאות המלכות', 'm', false, 'sit'),
};
const ON_VERB = { sit: ['ישב', 'ישבה'], lie: ['שכב', 'שכבה'], stand: ['עמד', 'עמדה'] };

// Room types per area: name, definite form, preferred furniture.
const RT = (name, def, furn) => ({ name, def, furn });
export const AREAS = [
  {
    key: 'grandma', name: 'בית סבתא', treasures: ['cake', 'cookies', 'teapot'],
    rooms: {
      kitchen: RT('מטבח', 'המטבח', ['fridge', 'oven', 'table', 'chair', 'sink']),
      living: RT('סלון', 'הסלון', ['sofa', 'armchair', 'tv', 'rug', 'plant']),
      bedroom: RT('חדר שינה', 'חדר השינה', ['bed', 'wardrobe', 'dresser', 'rug']),
      bathroom: RT('חדר אמבטיה', 'חדר האמבטיה', ['bathtub', 'sink', 'rug', 'plant']),
      pantry: RT('מזווה', 'המזווה', ['barrel', 'crate', 'chair']),
      hall: RT('מסדרון', 'המסדרון', ['clock', 'plant', 'rug', 'bench']),
      garden: RT('גינה', 'הגינה', ['tree', 'flowerbed', 'bench', 'plant']),
      sewing: RT('חדר תפירה', 'חדר התפירה', ['sewing', 'table', 'chair', 'armchair']),
      balcony: RT('מרפסת', 'המרפסת', ['plant', 'chair', 'rocking']),
      attic: RT('עליית גג', 'עליית הגג', ['chest', 'crate', 'rug', 'rocking']),
    },
  },
  {
    key: 'forest', name: 'אחוזת היער', treasures: ['crown', 'diamond', 'candlestick'],
    rooms: {
      library: RT('ספרייה', 'הספרייה', ['bookshelf', 'armchair', 'table', 'rug', 'globe']),
      ballroom: RT('אולם נשפים', 'אולם הנשפים', ['piano', 'statue', 'rug', 'chair']),
      dining: RT('חדר אוכל', 'חדר האוכל', ['table', 'chair', 'plant', 'clock']),
      study: RT('חדר עבודה', 'חדר העבודה', ['desk', 'chair', 'bookshelf', 'globe']),
      cellar: RT('מרתף', 'המרתף', ['barrel', 'crate', 'chest']),
      greenhouse: RT('חממה', 'החממה', ['plant', 'tree', 'bench', 'flowerbed']),
      music: RT('חדר מוזיקה', 'חדר המוזיקה', ['piano', 'harp', 'chair', 'armchair']),
      gallery: RT('גלריה', 'הגלריה', ['statue', 'armor', 'bench']),
      trophy: RT('חדר גביעים', 'חדר הגביעים', ['armor', 'chest', 'rug', 'armchair']),
      lobby: RT('לובי', 'הלובי', ['clock', 'fireplace', 'armchair', 'rug', 'plant']),
    },
  },
  {
    key: 'beach', name: 'חוף הים', treasures: ['pearl', 'shell', 'starfish'],
    rooms: {
      veranda: RT('מרפסת', 'המרפסת', ['sunbed', 'plant', 'table', 'chair']),
      kitchenette: RT('מטבחון', 'המטבחון', ['fridge', 'oven', 'table', 'chair']),
      shore: RT('חוף', 'החוף', ['umbrella', 'towel', 'sandcastle', 'sunbed', 'palm']),
      pool: RT('בריכה', 'הבריכה', ['sunbed', 'towel', 'umbrella', 'palm']),
      shed: RT('מחסן', 'המחסן', ['surfboard', 'crate', 'barrel', 'boat']),
      kids: RT('חדר הילדים', 'חדר הילדים', ['bed', 'rug', 'toybox']),
      shower: RT('מקלחת', 'המקלחת', ['sink', 'rug', 'plant', 'towel']),
      dock: RT('מזח', 'המזח', ['boat', 'barrel', 'crate', 'bench']),
      lounge: RT('טרקלין', 'הטרקלין', ['sofa', 'hammock', 'tv', 'rug']),
      surf: RT('פינת גלישה', 'פינת הגלישה', ['surfboard', 'bench', 'palm', 'hammock']),
    },
  },
  // [EXPAND] 7 new areas (order = play order; see mystery/levels.js AREA_ORDER)
  {
    key: 'camp', name: 'מחנה הקיץ', treasures: ['medal', 'compass', 'lantern'],
    rooms: {
      tents: RT('חניון האוהלים', 'חניון האוהלים', ['tent', 'sleepingbag', 'logpile', 'rock', 'stump']),
      fire: RT('פינת המדורה', 'פינת המדורה', ['campfire', 'log', 'stump', 'rock']),
      mess: RT('חדר האוכל', 'חדר האוכל', ['table', 'bench', 'barrel', 'crate']),
      lake: RT('שפת האגם', 'שפת האגם', ['canoe', 'rock', 'log', 'pine']),
      crafts: RT('חדר היצירה', 'חדר היצירה', ['table', 'chair', 'crate', 'toybox']),
      cabin: RT('בקתת המדריכים', 'בקתת המדריכים', ['bed', 'bookshelf', 'rug', 'chair']),
      trail: RT('שביל היער', 'שביל היער', ['pine', 'stump', 'rock', 'logpile']),
      field: RT('מגרש הספורט', 'מגרש הספורט', ['target', 'bench', 'crate', 'log']),
    },
  },
  {
    key: 'farm', name: 'החווה', treasures: ['goldegg', 'honey', 'bell'],
    rooms: {
      barn: RT('רפת', 'הרפת', ['hay', 'trough', 'sack', 'barrel']),
      coop: RT('לול', 'הלול', ['chicken', 'hay', 'sack', 'crate']),
      field: RT('שדה התירס', 'שדה התירס', ['corn', 'pumpkin', 'wheelbarrow', 'sack']),
      orchard: RT('מטע', 'המטע', ['tree', 'wheelbarrow', 'crate', 'bench']),
      patch: RT('גינת הדלעות', 'גינת הדלעות', ['pumpkin', 'flowerbed', 'wheelbarrow', 'bench']),
      yard: RT('חצר', 'החצר', ['well', 'chicken', 'bench', 'trough']),
      house: RT('בית החווה', 'בית החווה', ['table', 'chair', 'rocking', 'fireplace', 'rug']),
      store: RT('מחסן', 'המחסן', ['barrel', 'crate', 'sack', 'hay']),
    },
  },
  {
    key: 'restaurant', name: 'המסעדה', treasures: ['recipe', 'pie', 'cupcake'],
    rooms: {
      kitchen: RT('מטבח', 'המטבח', ['oven', 'fridge', 'counter', 'sink', 'pot']),
      hall: RT('אולם', 'האולם', ['table', 'chair', 'plant', 'dessertcart']),
      bar: RT('בר', 'הבר', ['counter', 'stool', 'shelf', 'plant']),
      pantry: RT('מזווה', 'המזווה', ['crate', 'barrel', 'shelf', 'sack']),
      terrace: RT('מרפסת', 'המרפסת', ['table', 'chair', 'plant', 'umbrella']),
      pastry: RT('פינת הקינוחים', 'פינת הקינוחים', ['dessertcart', 'counter', 'stool', 'fridge']),
      office: RT('משרד', 'המשרד', ['desk', 'chair', 'bookshelf', 'sofa']),
      cold: RT('חדר קירור', 'חדר הקירור', ['fridge', 'crate', 'shelf', 'pot']),
    },
  },
  {
    key: 'museum', name: 'המוזיאון', treasures: ['mask', 'dinoegg', 'emerald'],
    rooms: {
      dino: RT('אולם הדינוזאורים', 'אולם הדינוזאורים', ['dino', 'vitrine', 'bench', 'plant']),
      sculpt: RT('אולם הפסלים', 'אולם הפסלים', ['statue', 'column', 'bench', 'rug']),
      art: RT('גלריית הציורים', 'גלריית הציורים', ['painting', 'bench', 'plant', 'rug']),
      egypt: RT('אגף מצרים', 'אגף מצרים', ['obelisk', 'vase', 'vitrine', 'column']),
      knights: RT('אולם האבירים', 'אולם האבירים', ['armor', 'weapons', 'chest', 'rug']),
      shop: RT('חנות המזכרות', 'חנות המזכרות', ['shelf', 'counter', 'stool', 'plant']),
      lobby: RT('מבואה', 'המבואה', ['column', 'plant', 'bench', 'globe']),
      maps: RT('חדר המפות', 'חדר המפות', ['globe', 'desk', 'bookshelf', 'chair']),
    },
  },
  {
    key: 'ship', name: 'ספינת הפיראטים', treasures: ['map', 'coins', 'spyglass'],
    rooms: {
      deck: RT('סיפון', 'הסיפון', ['mast', 'cannon', 'barrel', 'ropes']),
      captain: RT('תא הקברניט', 'תא הקברניט', ['desk', 'chest', 'bed', 'rug', 'globe']),
      galley: RT('מטבח הספינה', 'מטבח הספינה', ['oven', 'barrel', 'table', 'stool']),
      hold: RT('מחסן הספינה', 'מחסן הספינה', ['crate', 'barrel', 'chest', 'ropes']),
      bunks: RT('תא השינה', 'תא השינה', ['hammock', 'chest', 'crate', 'stool']),
      bow: RT('חרטום', 'החרטום', ['anchor', 'cannon', 'ropes', 'bench']),
      stern: RT('ירכתיים', 'הירכתיים', ['wheel', 'bench', 'barrel', 'ropes']),
      guns: RT('חדר התותחים', 'חדר התותחים', ['cannon', 'barrel', 'crate']),
      maps: RT('חדר המפות', 'חדר המפות', ['table', 'globe', 'chair', 'bookshelf']),
    },
  },
  {
    key: 'castle', name: 'הטירה', treasures: ['scepter', 'chalice', 'key'],
    rooms: {
      throne: RT('אולם הכס', 'אולם הכס', ['throne', 'armor', 'rug', 'torch']),
      kitchen: RT('מטבח הטירה', 'מטבח הטירה', ['cauldron', 'table', 'barrel', 'stool']),
      armory: RT('חדר הנשק', 'חדר הנשק', ['weapons', 'armor', 'anvil', 'dummy']),
      tower: RT('מגדל', 'המגדל', ['bookshelf', 'globe', 'chair', 'chest']),
      cellar: RT('מרתף', 'המרתף', ['barrel', 'crate', 'torch', 'chest']),
      wizard: RT('חדר הקוסם', 'חדר הקוסם', ['cauldron', 'bookshelf', 'globe', 'rug']),
      queen: RT('חדר המלכה', 'חדר המלכה', ['bed', 'wardrobe', 'rug', 'armchair']),
      yard: RT('חצר הטירה', 'חצר הטירה', ['dummy', 'well', 'bench', 'tree']),
      stable: RT('אורווה', 'האורווה', ['hay', 'trough', 'barrel', 'stool']),
    },
  },
  {
    key: 'space', name: 'תחנת החלל', treasures: ['crystal', 'moonrock', 'helmet'],
    rooms: {
      bridge: RT('גשר הפיקוד', 'גשר הפיקוד', ['console', 'chair', 'telescope', 'robot']),
      lab: RT('מעבדה', 'המעבדה', ['console', 'table', 'stool', 'robot']),
      garden: RT('חממת החלל', 'חממת החלל', ['plant', 'flowerbed', 'bench', 'robot']),
      engine: RT('חדר המנועים', 'חדר המנועים', ['container', 'console', 'robot', 'stool']),
      quarters: RT('מגורי הצוות', 'מגורי הצוות', ['bed', 'rug', 'chair', 'wardrobe']),
      galley: RT('מטבחון', 'המטבחון', ['fridge', 'table', 'stool', 'oven']),
      cargo: RT('מחסן המטען', 'מחסן המטען', ['container', 'crate', 'robot']),
      dome: RT('כיפת התצפית', 'כיפת התצפית', ['telescope', 'sofa', 'rug', 'plant']),
      airlock: RT('תא הלחץ', 'תא הלחץ', ['container', 'rock', 'bench']),
    },
  },
];
export const AREA_BY_KEY = Object.fromEntries(AREAS.map(a => [a.key, a]));

// Precise definitions, for the tutorial / long-press help.
export const CLUE_HELP = {
  rules: [
    'בכל שורה ובכל עמודה יש בדיוק דמות אחת – החשודים והאוצר. אסור לשניים לחלוק שורה או עמודה.',
    'אי אפשר לעמוד על רהיט חוסם (שולחן, עציץ, ארון, חבית...). על מקומות ישיבה ושכיבה ועל דברים שטוחים מותר לעמוד: כיסא, כיסא נדנדה, כורסה, ספה, ספסל, מיטה, כיסא נוח, ערסל, שטיח, מגבת, שרפרף, שק, שק שינה, בול עץ, גדם וכס מלכות.',
    'בחדר יכולים להיות כמה חשודים – או אף אחד.',
    'הגנב הוא החשוד היחיד שהיה לבד עם האוצר באותו חדר.',
  ],
  room: 'בחדר X – המשבצת שלו נמצאת בתוך החדר הזה.',
  near: 'ליד חפץ – החפץ נמצא במשבצת שכנה: למעלה, למטה, ימינה או שמאלה (לא באלכסון), ובאותו חדר – לא מעבר לקיר.',
  on: 'על חפץ – עומד, יושב או שוכב בדיוק על המשבצת של החפץ.',
  dir: 'מעל ל… – בשורה כלשהי למעלה ממנו, כמו שרואים על הלוח (לא חייב צמוד). מתחת ל… = בשורה כלשהי למטה. מימין ל… = בעמודה כלשהי ימינה. משמאל ל… = בעמודה כלשהי שמאלה. הכיוונים כתובים בשולי הלוח.',
  same: 'באותו חדר עם… – שניהם באותו חדר. "לא באותו חדר" – בחדרים שונים.',
  row: 'באותה שורה / עמודה עם חפץ – בשורה (או בעמודה) שבה נמצא החפץ.',
  corner: 'בפינה של הבית – אחת מארבע הפינות של כל הלוח.',
  rcorner: 'בפינה של חדר – משבצת בחדר שיש לה קיר גם מלמעלה או מלמטה וגם מימין או משמאל.',
  edge: 'בשורה העליונה / התחתונה, בעמודה הימנית / השמאלית – בקצה של כל הלוח.',
  empty: 'חדר ריק – חדר שאין בו אף חשוד וגם לא את האוצר.',
  nobodyOn: 'אף אחד לא ישב על… – אף חשוד לא נמצא על המשבצת של החפץ הזה.',
};

// ---------------------------------------------------------------- Hebrew helpers
function prep(p, phrase) { // attach ב/ל/מ to a (possibly definite) phrase
  return phrase[0] === 'ה' ? p + phrase.slice(1) : p + phrase;
}
function roomInfo(level, roomId) {
  const room = level.rooms[roomId] || level.rooms.find(x => x.id === roomId);
  if (!room) return { name: '?', def: '?' };
  const a = AREA_BY_KEY[level.area];
  const t = a && a.rooms[room.type];
  return { name: room.name || (t && t.name) || '?', def: (t && t.def) || ('ה' + (room.name || '')) };
}
export function roomName(level, roomId) { return roomInfo(level, roomId).name; }

export function itemInfo(level, id) {
  if (id === 'T') {
    const t = TREASURES[level.treasure && level.treasure.type] || TREASURES.cake;
    return { name: t.name, ref: t.def, g: t.g, treasure: true };
  }
  const s = level.suspects.find(x => x.id === id);
  const c = (s && (s.name ? s : CAST_BY_KEY[s.charKey])) || { name: id, g: 'm' };
  return { name: c.name, ref: c.name, g: c.g || 'm', treasure: false };
}
export function itemName(level, id) { return itemInfo(level, id).name; }
const gv = (g, m, f) => (g === 'f' ? f : m);
const HAYA = g => gv(g, 'היה', 'הייתה');

function furnRef(level, type, mode) { // mode: 'any' (indefinite allowed) | 'def'
  const f = FURNITURE[type] || { name: type, def: 'ה' + type, pl: type };
  const count = (level.furniture || []).filter(x => x.type === type).length;
  return count > 1 && mode !== 'def' ? { one: f.name, unique: false, f } : { one: f.def, unique: true, f };
}
function countRooms(k) {
  if (k === 1) return 'בדיוק חדר אחד נשאר ריק';
  const nums = ['', '', 'שני', 'שלושה', 'ארבעה', 'חמישה', 'שישה'];
  return `בדיוק ${nums[k] || k} חדרים נשארו ריקים`;
}

export function clueText(level, clue) {
  if (!clue.who) return globalText(level, clue);
  const S = itemInfo(level, clue.who);
  const subj = S.ref;
  const not = clue.neg ? 'לא ' : '';
  const haya = HAYA(S.g);
  const other = clue.other ? itemInfo(level, clue.other) : null;
  switch (clue.kind) {
    case 'room': return `${subj} ${not}${haya} ${prep('ב', roomInfo(level, clue.room).def)}.`;
    case 'near': {
      const fr = furnRef(level, clue.f);
      return `${subj} ${not}${haya} ליד ${clue.neg && !fr.unique ? 'אף ' : ''}${fr.one}.`;
    }
    case 'on': {
      const fr = furnRef(level, clue.f);
      const verb = S.treasure ? haya : gv(S.g, ...(ON_VERB[fr.f.on] || ON_VERB.stand));
      return `${subj} ${not}${verb} על ${clue.neg && !fr.unique ? 'אף ' : ''}${fr.one}.`;
    }
    case 'dir': {
      // screen directions as the board is seen: N = up (row 0 is the top edge), E = right (larger column)
      const w = { N: 'מעל', S: 'מתחת', E: 'מימין', W: 'משמאל' }[clue.d];
      return `${subj} ${haya} ${w} ${prep('ל', other.ref)}.`;
    }
    case 'same': return `${subj} ${not}${haya} באותו חדר עם ${other.ref}.`;
    case 'row': return `${subj} ${haya} באותה שורה עם ${furnRef(level, clue.f).one}.`;
    case 'col': return `${subj} ${haya} באותה עמודה עם ${furnRef(level, clue.f).one}.`;
    case 'corner': return `${subj} ${not}${haya} באחת הפינות של הבית.`;
    case 'rcorner':
      return clue.room == null ? `${subj} ${haya} בפינה של אחד החדרים.`
        : `${subj} ${haya} בפינה של ${roomInfo(level, clue.room).def}.`;
    case 'edge': {
      const w = { top: 'בשורה העליונה', bottom: 'בשורה התחתונה', right: 'בעמודה הימנית', left: 'בעמודה השמאלית' }[clue.side];
      return `${subj} ${not}${haya} ${w}.`;
    }
  }
  return '?';
}
function globalText(level, g) {
  if (g.kind === 'empty') return g.count === 0 ? 'אף חדר לא נשאר ריק.' : countRooms(g.count) + '.';
  if (g.kind === 'nobodyOn') {
    const f = FURNITURE[g.f];
    const count = (level.furniture || []).filter(x => x.type === g.f).length;
    const verb = (ON_VERB[f.on] || ON_VERB.stand)[0];
    return `אף אחד לא ${verb} על ${count > 1 ? f.pl : f.def}.`;
  }
  return '?';
}
export function treasureCardText(level) {
  const t = itemInfo(level, 'T');
  return `הגנב ${gv(t.g, 'היה לבד איתו', 'היה לבד איתה')} בחדר.`;
}

// ---------------------------------------------------------------- compile geometry
const cache = new WeakMap();
const UNARY = new Set(['room', 'near', 'on', 'row', 'col', 'corner', 'rcorner', 'edge']);
const BINARY = new Set(['dir', 'same']);

export function compile(level) {
  let C = cache.get(level);
  if (C) return C;
  const n = level.n, N2 = n * n;
  const room = new Int16Array(N2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) room[r * n + c] = level.cells[r][c];
  const R = level.rooms.length;
  const fAt = new Array(N2).fill(null);
  const blocked = new Uint8Array(N2);
  const fRows = {}, fCols = {};
  for (const f of level.furniture || []) {
    const p = f.r * n + f.c;
    fAt[p] = f;
    const blk = f.block != null ? f.block : !!(FURNITURE[f.type] && FURNITURE[f.type].block);
    if (blk) blocked[p] = 1;
    (fRows[f.type] ||= new Set()).add(f.r);
    (fCols[f.type] ||= new Set()).add(f.c);
  }
  const near = [], rcorner = new Uint8Array(N2), roomCells = Array.from({ length: R }, () => []);
  for (let p = 0; p < N2; p++) {
    const r = (p / n) | 0, c = p % n, q = room[p];
    roomCells[q].push(p);
    const s = new Set();
    const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
    for (const [rr, cc] of nb) {
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const pp = rr * n + cc;
      if (room[pp] === q && fAt[pp]) s.add(fAt[pp].type);
    }
    near.push(s);
    const wall = (rr, cc) => rr < 0 || cc < 0 || rr >= n || cc >= n || room[rr * n + cc] !== q;
    if ((wall(r - 1, c) || wall(r + 1, c)) && (wall(r, c - 1) || wall(r, c + 1))) rcorner[p] = 1;
  }
  const items = level.suspects.map(s => s.id).concat(['T']);
  const idx = Object.fromEntries(items.map((id, i) => [id, i]));
  C = { n, N2, R, room, fAt, blocked, fRows, fCols, near, rcorner, roomCells, items, idx, T: items.length - 1 };
  cache.set(level, C);
  return C;
}

function unaryOk(C, cl, p) {
  const n = C.n, r = (p / n) | 0, c = p % n;
  let v;
  switch (cl.kind) {
    case 'room': v = C.room[p] === cl.room; break;
    case 'near': v = C.near[p].has(cl.f); break;
    case 'on': v = !!C.fAt[p] && C.fAt[p].type === cl.f; break;
    case 'row': v = !!(C.fRows[cl.f] && C.fRows[cl.f].has(r)); break;
    case 'col': v = !!(C.fCols[cl.f] && C.fCols[cl.f].has(c)); break;
    case 'corner': v = (r === 0 || r === n - 1) && (c === 0 || c === n - 1); break;
    case 'rcorner': v = !!C.rcorner[p] && (cl.room == null || C.room[p] === cl.room); break;
    case 'edge': v = cl.side === 'top' ? r === 0 : cl.side === 'bottom' ? r === n - 1 : cl.side === 'left' ? c === 0 : c === n - 1; break;
    default: return true;
  }
  return cl.neg ? !v : v;
}
function binaryOk(C, cl, a, b) { // a = who's cell, b = other's cell
  const n = C.n;
  if (cl.kind === 'dir') {
    const ra = (a / n) | 0, rb = (b / n) | 0, ca = a % n, cb = b % n;
    return cl.d === 'N' ? ra < rb : cl.d === 'S' ? ra > rb : cl.d === 'E' ? ca > cb : ca < cb;
  }
  if (cl.kind === 'same') { const v = C.room[a] === C.room[b]; return cl.neg ? !v : v; }
  return true;
}
// Exported so other modules (UI preview / generator) can test a single clue against a cell.
export function clueAllows(level, clue, cell, otherCell) {
  const C = compile(level);
  const p = cell[0] * C.n + cell[1];
  if (UNARY.has(clue.kind)) return unaryOk(C, clue, p);
  if (BINARY.has(clue.kind)) return otherCell ? binaryOk(C, clue, p, otherCell[0] * C.n + otherCell[1]) : true;
  return true;
}

// ---------------------------------------------------------------- thief + checker
function posOf(C, placement, id) {
  const v = placement && placement[id];
  if (!v || v.length < 2) return -1;
  const [r, c] = v;
  if (r < 0 || c < 0 || r >= C.n || c >= C.n) return -1;
  return r * C.n + c;
}
export function thiefOf(level, placement) {
  const C = compile(level);
  const t = posOf(C, placement, 'T');
  if (t < 0) return null;
  const inRoom = level.suspects.filter(s => { const p = posOf(C, placement, s.id); return p >= 0 && C.room[p] === C.room[t]; });
  return inRoom.length === 1 ? inRoom[0].id : null;
}

export function check(level, placement) {
  const C = compile(level), n = C.n;
  const conflicts = [];
  const pos = C.items.map(id => posOf(C, placement, id));
  const complete = pos.every(p => p >= 0);
  const byRow = {}, byCol = {};
  C.items.forEach((id, i) => {
    const p = pos[i]; if (p < 0) return;
    (byRow[(p / n) | 0] ||= []).push(id);
    (byCol[p % n] ||= []).push(id);
    if (C.blocked[p]) conflicts.push({ type: 'blocked', who: id });
  });
  for (const r in byRow) if (byRow[r].length > 1) conflicts.push({ type: 'row', row: +r, who: byRow[r] });
  for (const c in byCol) if (byCol[c].length > 1) conflicts.push({ type: 'col', col: +c, who: byCol[c] });
  (level.clues || []).forEach((cl, i) => {
    const a = pos[C.idx[cl.who]];
    if (a < 0) return;
    if (UNARY.has(cl.kind)) { if (!unaryOk(C, cl, a)) conflicts.push({ type: 'clue', clue: i, who: cl.who }); }
    else if (BINARY.has(cl.kind)) {
      const b = pos[C.idx[cl.other]];
      if (b >= 0 && !binaryOk(C, cl, a, b)) conflicts.push({ type: 'clue', clue: i, who: cl.who });
    }
  });
  (level.globals || []).forEach((g, gi) => {
    if (g.kind === 'nobodyOn') {
      level.suspects.forEach(s => { const p = pos[C.idx[s.id]]; if (p >= 0 && C.fAt[p] && C.fAt[p].type === g.f) conflicts.push({ type: 'global', global: gi, who: s.id }); });
    } else if (g.kind === 'empty' && complete) {
      const occ = new Set(pos.map(p => C.room[p]));
      if (C.R - occ.size !== g.count) conflicts.push({ type: 'global', global: gi });
    }
  });
  const t = pos[C.T];
  if (t >= 0) {
    const sus = level.suspects.filter(s => { const p = pos[C.idx[s.id]]; return p >= 0 && C.room[p] === C.room[t]; }).map(s => s.id);
    if (sus.length > 1 || (complete && sus.length !== 1)) conflicts.push({ type: 'thief', who: sus });
  }
  return { complete, ok: complete && conflicts.length === 0, conflicts };
}

// ---------------------------------------------------------------- shared constraint model
function model(level) {
  const C = compile(level), M = C.items.length;
  const clues = level.clues || [], globals = level.globals || [];
  const dom = [];
  const unaryBy = Array.from({ length: M }, () => []);
  const bins = []; // {a, b, cl, ci}
  clues.forEach((cl, ci) => {
    const a = C.idx[cl.who];
    if (a == null) return;
    if (UNARY.has(cl.kind)) unaryBy[a].push(ci);
    else if (BINARY.has(cl.kind)) bins.push({ a, b: C.idx[cl.other], cl, ci });
  });
  const nobody = [];
  globals.forEach((g, gi) => { if (g.kind === 'nobodyOn') nobody.push({ f: g.f, gi }); });
  const empty = globals.findIndex(g => g.kind === 'empty');
  for (let i = 0; i < M; i++) {
    const d = [];
    for (let p = 0; p < C.N2; p++) {
      if (C.blocked[p]) continue;
      if (unaryBy[i].some(ci => !unaryOk(C, clues[ci], p))) continue;
      if (i !== C.T && nobody.some(x => C.fAt[p] && C.fAt[p].type === x.f)) continue;
      d.push(p);
    }
    dom.push(d);
  }
  return { C, M, clues, globals, dom, unaryBy, bins, nobody, emptyIdx: empty, emptyCount: empty >= 0 ? globals[empty].count : -1 };
}

// ---------------------------------------------------------------- full solver
export function solve(level, opts = {}) {
  const cap = opts.cap || 2;
  const Mo = model(level), { C, M, dom, bins } = Mo, n = C.n;
  const binBy = Array.from({ length: M }, () => []);
  for (const b of bins) { binBy[b.a].push({ o: b.b, cl: b.cl, me: 'a' }); binBy[b.b].push({ o: b.a, cl: b.cl, me: 'b' }); }
  const pos = new Int16Array(M).fill(-1);
  const roomOcc = new Int16Array(C.R), roomSus = new Int16Array(C.R);
  let rows = 0, cols = 0, solutions = 0, first = null, nodes = 0;
  const need = Mo.emptyCount >= 0 ? C.R - Mo.emptyCount : -1;
  let occRooms = 0;
  const live = (i, p) => {
    if (rows & (1 << ((p / n) | 0)) || cols & (1 << (p % n))) return false;
    for (const b of binBy[i]) {
      const q = pos[b.o]; if (q < 0) continue;
      if (!(b.me === 'a' ? binaryOk(C, b.cl, p, q) : binaryOk(C, b.cl, q, p))) return false;
    }
    if (i === C.T) { if (roomSus[C.room[p]] > 1) return false; }
    else if (pos[C.T] >= 0 && C.room[pos[C.T]] === C.room[p] && roomSus[C.room[p]] >= 1) return false;
    if (need >= 0 && roomOcc[C.room[p]] === 0 && occRooms >= need) return false;
    return true;
  };
  const rec = (depth) => {
    nodes++;
    if (depth === M) {
      if (roomSus[C.room[pos[C.T]]] !== 1) return;
      if (need >= 0 && occRooms !== need) return;
      solutions++;
      if (!first) { first = {}; C.items.forEach((id, i) => { first[id] = [(pos[i] / n) | 0, pos[i] % n]; }); }
      return;
    }
    // MRV
    let best = -1, bestList = null;
    for (let i = 0; i < M; i++) {
      if (pos[i] >= 0) continue;
      const l = [];
      for (const p of dom[i]) if (live(i, p)) l.push(p);
      if (l.length === 0) return;
      if (!bestList || l.length < bestList.length) { best = i; bestList = l; if (l.length === 1) break; }
    }
    // remaining rooms must still be fillable for the "empty" rule
    if (need >= 0 && occRooms + (M - depth) < need) return;
    for (const p of bestList) {
      const q = C.room[p];
      pos[best] = p; rows |= 1 << ((p / n) | 0); cols |= 1 << (p % n);
      if (roomOcc[q]++ === 0) occRooms++;
      if (best !== C.T) roomSus[q]++;
      rec(depth + 1);
      if (best !== C.T) roomSus[q]--;
      if (--roomOcc[q] === 0) occRooms--;
      rows &= ~(1 << ((p / n) | 0)); cols &= ~(1 << (p % n)); pos[best] = -1;
      if (solutions >= cap) return;
    }
  };
  rec(0);
  return { solutions, solution: first, nodes };
}

// ---------------------------------------------------------------- deduction engine
// Technique levels: 1 basic (clues, row/col rule, hidden singles, relations to a placed person)
// 2 relations between unplaced people + thief rule + empty-room rule, 3 pairs/triples of rows/cols,
// 4 "what if" (trying a cell leads to a contradiction).
function newState(Mo) {
  const { C, M } = Mo;
  const cand = [];
  for (let i = 0; i < M; i++) { const a = new Uint8Array(C.N2); for (const p of Mo.dom[i]) a[p] = 1; cand.push(a); }
  return { cand, done: new Uint8Array(M) };
}
function cloneState(st) { return { cand: st.cand.map(a => a.slice()), done: st.done.slice() }; }
function cnt(a) { let k = 0; for (let i = 0; i < a.length; i++) k += a[i]; return k; }
function only(a) { for (let i = 0; i < a.length; i++) if (a[i]) return i; return -1; }

// remove cells from item i where pred(p) is true; returns removed list
function removeWhere(a, pred) {
  const out = [];
  for (let p = 0; p < a.length; p++) if (a[p] && pred(p)) { a[p] = 0; out.push(p); }
  return out;
}

function fullCheck(Mo, st) {
  const { C, M } = Mo;
  const pl = {};
  for (let i = 0; i < M; i++) { const p = only(st.cand[i]); pl[C.items[i]] = [(p / C.n) | 0, p % C.n]; }
  return check({ ...levelOf(Mo) }, pl).ok;
}
function levelOf(Mo) { return Mo.level; }

// returns false on contradiction
function propagate(Mo, st, maxLevel, trace) {
  const { C, M, clues, bins } = Mo, n = C.n, { cand, done } = st;
  const rowOf = p => (p / n) | 0, colOf = p => p % n;
  const log = (s) => { if (trace) trace.push(s); };
  for (let guard = 0; guard < 10000; guard++) {
    let changed = false;
    // L1: empty domain / singles
    for (let i = 0; i < M; i++) {
      const k = cnt(cand[i]);
      if (k === 0) return false;
      if (k === 1 && !done[i]) {
        done[i] = 1;
        const p = only(cand[i]);
        log({ lvl: 1, tech: 'fixed', who: C.items[i], cell: p });
        for (let j = 0; j < M; j++) {
          if (j === i) continue;
          const rem = removeWhere(cand[j], q => rowOf(q) === rowOf(p) || colOf(q) === colOf(p));
          if (rem.length) { changed = true; log({ lvl: 1, tech: 'single', who: C.items[j], by: C.items[i], removed: rem }); }
        }
      }
    }
    if (changed) continue;
    // L1: hidden singles in rows / cols
    for (let axis = 0; axis < 2 && !changed; axis++) {
      for (let x = 0; x < n && !changed; x++) {
        const f = axis === 0 ? rowOf : colOf;
        const who = [];
        for (let i = 0; i < M; i++) { for (let p = 0; p < C.N2; p++) if (cand[i][p] && f(p) === x) { who.push(i); break; } }
        if (who.length === 0) return false;
        if (who.length === 1) {
          const i = who[0];
          const rem = removeWhere(cand[i], p => f(p) !== x);
          if (rem.length) { changed = true; log({ lvl: 1, tech: axis ? 'hiddenCol' : 'hiddenRow', who: C.items[i], [axis ? 'col' : 'row']: x, removed: rem }); }
        }
      }
    }
    if (changed) continue;
    // L1/L2: binary relations (arc consistency, respecting distinct rows/cols)
    for (const b of bins) {
      for (const dir of [0, 1]) {
        const me = dir ? b.b : b.a, ot = dir ? b.a : b.b;
        const otFixed = cnt(cand[ot]) === 1;
        const lvl = otFixed ? 1 : 2;
        if (lvl > maxLevel) continue;
        const oc = cand[ot];
        const rem = removeWhere(cand[me], p => {
          for (let q = 0; q < C.N2; q++) {
            if (!oc[q] || rowOf(q) === rowOf(p) || colOf(q) === colOf(p)) continue;
            if (dir ? binaryOk(C, b.cl, q, p) : binaryOk(C, b.cl, p, q)) return false;
          }
          return true;
        });
        if (rem.length) { changed = true; log({ lvl, tech: 'rel', who: C.items[me], clue: b.ci, removed: rem }); }
      }
      if (changed) break;
    }
    if (changed) continue;
    if (maxLevel < 2) break;
    // L2: thief rule
    {
      const T = C.T, tc = cand[T];
      const susCanRoom = q => { const l = []; for (let i = 0; i < M; i++) if (i !== T && C.roomCells[q].some(p => cand[i][p])) l.push(i); return l; };
      const susFixedRoom = q => { const l = []; for (let i = 0; i < M; i++) if (i !== T && done[i] && C.room[only(cand[i])] === q) l.push(i); return l; };
      const rem = removeWhere(tc, p => { const q = C.room[p]; return susCanRoom(q).length === 0 || susFixedRoom(q).length > 1; });
      if (rem.length) { changed = true; log({ lvl: 2, tech: 'thief', who: 'T', removed: rem }); }
      if (!changed) {
        const rooms = new Set(); for (let p = 0; p < C.N2; p++) if (tc[p]) rooms.add(C.room[p]);
        if (rooms.size === 1) {
          const q = [...rooms][0];
          const fixed = susFixedRoom(q);
          if (fixed.length === 1) {
            for (let i = 0; i < M; i++) {
              if (i === T || i === fixed[0]) continue;
              const r2 = removeWhere(cand[i], p => C.room[p] === q);
              if (r2.length) { changed = true; log({ lvl: 2, tech: 'thief', who: C.items[i], room: q, removed: r2 }); }
            }
          } else {
            const can = susCanRoom(q);
            if (can.length === 1) {
              const r2 = removeWhere(cand[can[0]], p => C.room[p] !== q);
              if (r2.length) { changed = true; log({ lvl: 2, tech: 'thief', who: C.items[can[0]], room: q, removed: r2 }); }
            }
          }
        }
      }
    }
    if (changed) continue;
    // L2: empty-room rule
    if (Mo.emptyCount >= 0) {
      const need = C.R - Mo.emptyCount;
      const possible = new Set(), fixedOcc = new Set();
      for (let i = 0; i < M; i++) for (let p = 0; p < C.N2; p++) if (cand[i][p]) possible.add(C.room[p]);
      for (let i = 0; i < M; i++) if (done[i]) fixedOcc.add(C.room[only(cand[i])]);
      if (possible.size < need || fixedOcc.size > need) return false;
      if (fixedOcc.size === need) {
        for (let i = 0; i < M; i++) {
          const rem = removeWhere(cand[i], p => !fixedOcc.has(C.room[p]));
          if (rem.length) { changed = true; log({ lvl: 2, tech: 'empty', who: C.items[i], global: Mo.emptyIdx, removed: rem }); }
        }
      } else if (possible.size === need) {
        for (const q of possible) {
          if (fixedOcc.has(q)) continue;
          const can = [];
          for (let i = 0; i < M; i++) if (C.roomCells[q].some(p => cand[i][p])) can.push(i);
          if (can.length === 1) {
            const rem = removeWhere(cand[can[0]], p => C.room[p] !== q);
            if (rem.length) { changed = true; log({ lvl: 2, tech: 'empty', who: C.items[can[0]], global: Mo.emptyIdx, room: q, removed: rem }); break; }
          }
        }
      }
    }
    if (changed) continue;
    if (maxLevel < 3) break;
    // L3: naked pairs / triples of rows / cols
    outer3: for (let axis = 0; axis < 2; axis++) {
      const f = axis === 0 ? rowOf : colOf;
      const lines = [];
      for (let i = 0; i < M; i++) { let m = 0; for (let p = 0; p < C.N2; p++) if (cand[i][p]) m |= 1 << f(p); lines.push(m); }
      const free = []; for (let i = 0; i < M; i++) if (!done[i]) free.push(i);
      const tryGroup = (g) => {
        let m = 0; for (const i of g) m |= lines[i];
        let bits = 0; for (let x = m; x; x &= x - 1) bits++;
        if (bits < g.length) return 'contra';
        if (bits !== g.length) return false;
        let any = false;
        for (let j = 0; j < M; j++) {
          if (g.includes(j)) continue;
          const rem = removeWhere(cand[j], p => (m >> f(p)) & 1);
          if (rem.length) { any = true; log({ lvl: 3, tech: axis ? 'subsetCol' : 'subsetRow', who: C.items[j], group: g.map(i => C.items[i]), removed: rem }); }
        }
        return any;
      };
      for (let a = 0; a < free.length; a++) for (let b = a + 1; b < free.length; b++) {
        const r = tryGroup([free[a], free[b]]);
        if (r === 'contra') return false;
        if (r) { changed = true; break outer3; }
        for (let c = b + 1; c < free.length; c++) {
          const r3 = tryGroup([free[a], free[b], free[c]]);
          if (r3 === 'contra') return false;
          if (r3) { changed = true; break outer3; }
        }
      }
    }
    if (changed) continue;
    if (maxLevel < 4) break;
    // L4: contradiction ("what if")
    for (let i = 0; i < M && !changed; i++) {
      if (done[i]) continue;
      const rem = [];
      for (let p = 0; p < C.N2; p++) {
        if (!cand[i][p]) continue;
        const t = cloneState(st);
        t.cand[i].fill(0); t.cand[i][p] = 1;
        if (!propagate(Mo, t, 3, null)) rem.push(p);
      }
      if (rem.length) {
        for (const p of rem) cand[i][p] = 0;
        changed = true;
        log({ lvl: 4, tech: 'contra', who: C.items[i], removed: rem });
      }
    }
    if (!changed) break;
  }
  // full assignment must satisfy everything
  if (st.cand.every(a => cnt(a) === 1)) {
    for (let i = 0; i < M; i++) if (!done[i]) { done[i] = 1; log({ lvl: 1, tech: 'fixed', who: C.items[i], cell: only(cand[i]) }); }
    return fullCheck(Mo, st);
  }
  return true;
}

// analyze(level, {maxLevel=4, fixed:{id:[r,c]}, trace=true}) – runs pure deduction.
// → {solved, contradiction, maxUsed, steps, trace, cand(remaining candidate cell lists), score}
export function analyze(level, opts = {}) {
  const maxLevel = opts.maxLevel || 4;
  const Mo = model(level); Mo.level = level;
  const { C, M } = Mo;
  const st = newState(Mo);
  const trace = opts.trace === false ? null : [];
  // record clue-based initial eliminations (for hints)
  if (trace) {
    const base = Array.from({ length: M }, () => { const a = new Uint8Array(C.N2); return a; });
    for (let i = 0; i < M; i++) for (let p = 0; p < C.N2; p++) base[i][p] = C.blocked[p] ? 0 : 1;
    for (let i = 0; i < M; i++) {
      for (const ci of Mo.unaryBy[i]) {
        const rem = removeWhere(base[i], p => !unaryOk(C, Mo.clues[ci], p));
        if (rem.length) trace.push({ lvl: 1, tech: 'clue', who: C.items[i], clue: ci, removed: rem });
      }
      if (i !== C.T) for (const x of Mo.nobody) {
        const rem = removeWhere(base[i], p => C.fAt[p] && C.fAt[p].type === x.f);
        if (rem.length) trace.push({ lvl: 1, tech: 'global', who: C.items[i], global: x.gi, removed: rem });
      }
    }
  }
  if (opts.fixed) {
    for (const id in opts.fixed) {
      const i = C.idx[id]; if (i == null) continue;
      const [r, c] = opts.fixed[id]; const p = r * C.n + c;
      if (!st.cand[i][p]) return { solved: false, contradiction: true, maxUsed: 0, steps: 0, trace: trace || [] };
      st.cand[i].fill(0); st.cand[i][p] = 1;
    }
  }
  const ok = propagate(Mo, st, maxLevel, trace);
  const solved = ok && st.cand.every(a => cnt(a) === 1);
  let maxUsed = 0, steps = 0;
  if (trace) for (const s of trace) { if (s.removed) steps++; if (s.lvl > maxUsed) maxUsed = s.lvl; }
  let remaining = 0;
  const cand = {};
  C.items.forEach((id, i) => { const l = []; for (let p = 0; p < C.N2; p++) if (st.cand[i][p]) l.push([(p / C.n) | 0, p % C.n]); cand[id] = l; remaining += l.length; });
  return { solved, contradiction: !ok, maxUsed, steps, trace: trace || [], cand, remaining };
}

// Difficulty summary used by the generator / level map.
export function difficulty(level) {
  for (let L = 1; L <= 4; L++) {
    const a = analyze(level, { maxLevel: L });
    if (a.solved) {
      const lv = a.trace.filter(s => s.removed).map(s => s.lvl);
      const hard = lv.filter(x => x >= 2).length;
      return { level: L, steps: a.steps, hardSteps: hard, score: Math.round(L * 10 + a.steps * 0.5 + hard * 1.5 + level.n * 3) };
    }
  }
  return { level: 99, steps: 0, hardSteps: 0, score: 999 };
}

// ---------------------------------------------------------------- hints
// deduce(level, {placement, marks}) → next logical step for a hint:
//  {type:'wrong', who, cell, text}  – a placed piece is not where the solution has it
//  {type:'eliminate', who, cells:[[r,c]], xCells, clue?, global?, tech, text}  – highlight a clue + the cells it rules out
//     for `who` only. Store them as per-item notes (state.elim[who]); only `xCells` (ruled out for every unplaced item)
//     may become real ✕ marks.
// state = {placement, marks:['r,c'], elim:{id:['r,c',...]}}
//  {type:'place', who, cell:[r,c], text}  – an item is now forced
//  {type:'done'}
export function deduce(level, state = {}) {
  const C = compile(level), n = C.n;
  const placement = state.placement || {};
  const sol = level.solution || (solve(level).solution) || {};
  for (const id of C.items) {
    const v = placement[id];
    if (v && sol[id] && (v[0] !== sol[id][0] || v[1] !== sol[id][1])) {
      const I = itemInfo(level, id);
      return { type: 'wrong', who: id, cell: v, text: `${I.name} לא ${gv(I.g, 'נמצא', 'נמצאת')} במקום הנכון. נסו להזיז ${gv(I.g, 'אותו', 'אותה')}.` };
    }
  }
  const fixed = {};
  for (const id of C.items) if (placement[id]) fixed[id] = placement[id];
  if (C.items.every(id => fixed[id])) return { type: 'done', text: 'כל הדמויות במקום!' };
  const a = analyze(level, { maxLevel: 4, fixed });
  const marks = new Set(state.marks || []);
  const toRC = p => [(p / n) | 0, p % n];
  const key = p => `${(p / n) | 0},${p % n}`;
  // cells the player can already see are impossible
  const occRow = new Set(), occCol = new Set();
  for (const id in fixed) { occRow.add(fixed[id][0]); occCol.add(fixed[id][1]); }
  // per-item eliminations the player has already been shown (hint notes) – they only count for that item
  const elim = {};
  for (const id of C.items) elim[id] = new Set((state.elim && state.elim[id]) || []);
  const obviousAll = p => C.blocked[p] || marks.has(key(p)) || occRow.has((p / n) | 0) || occCol.has(p % n);
  const obvious = (p, who) => obviousAll(p) || elim[who].has(key(p));
  // a cell may become a real ✕ (nobody can stand there) only when every unplaced item has it ruled out
  const unplaced = C.items.filter(x => !fixed[x]);
  const xFor = (who, cells) => cells.filter(p => unplaced.every(x => x === who || obvious(p, x)));
  for (const s of a.trace) {
    if (s.tech === 'fixed') {
      if (fixed[s.who]) continue;
      const I = itemInfo(level, s.who);
      let open = 0;
      for (let p = 0; p < C.N2; p++) if (!obvious(p, s.who)) open++;
      const why = open <= 1 ? `זו המשבצת היחידה שנשארה ${gv(I.g, 'לו', 'לה')}!` : 'כל שאר המשבצות כבר נפסלו.';
      return { type: 'place', who: s.who, cell: toRC(s.cell), tech: 'fixed', text: `${I.name} ${gv(I.g, 'חייב', 'חייבת')} להיות כאן – ${why}` };
    }
    if (!s.removed || fixed[s.who]) continue;
    if (s.tech === 'single' && fixed[s.by]) continue;
    const fresh = s.removed.filter(p => !obvious(p, s.who));
    if (!fresh.length) continue;
    return { type: 'eliminate', who: s.who, cells: fresh.map(toRC), xCells: xFor(s.who, fresh).map(toRC), row: s.row, col: s.col, clue: s.clue, global: s.global, tech: s.tech, text: stepText(level, s) };
  }
  // fallback: reveal one item from the solution
  const id = C.items.find(x => !fixed[x]);
  const I = itemInfo(level, id);
  return { type: 'place', who: id, cell: sol[id], tech: 'reveal', text: `${I.name} ${gv(I.g, 'נמצא', 'נמצאת')} כאן.` };
}

export function stepText(level, s) {
  const I = itemInfo(level, s.who);
  const cant = `${I.name} לא ${gv(I.g, 'יכול', 'יכולה')} להיות במשבצות המסומנות`;
  switch (s.tech) {
    case 'clue': case 'rel': return `לפי הרמז: "${clueText(level, level.clues[s.clue])}" – ${cant}.`;
    case 'global': case 'empty': return `לפי הכלל: "${clueText(level, level.globals[s.global])}" – ${cant}.`;
    case 'single': { const B = itemInfo(level, s.by); return `${B.name} כבר ${gv(B.g, 'במקום', 'במקום')} – אף אחד אחר לא עומד בשורה או בעמודה ${gv(B.g, 'שלו', 'שלה')}. ${cant}.`; }
    case 'hiddenRow': return `בשורה המסומנת בכחול רק ${I.name} ${gv(I.g, 'יכול', 'יכולה')} לעמוד – אז ${gv(I.g, 'הוא חייב', 'היא חייבת')} להיות בשורה הזאת.`;
    case 'hiddenCol': return `בעמודה המסומנת בכחול רק ${I.name} ${gv(I.g, 'יכול', 'יכולה')} לעמוד – אז ${gv(I.g, 'הוא חייב', 'היא חייבת')} להיות בעמודה הזאת.`;
    case 'thief': return `הגנב היה לבד עם האוצר בחדר – ${cant}.`;
    case 'subsetRow': case 'subsetCol': {
      const names = s.group.map(id => itemName(level, id)).join(' ו');
      return `${names} תופסים יחד את ${s.tech === 'subsetRow' ? 'השורות' : 'העמודות'} האלה – ${cant}.`;
    }
    case 'contra': return `אם ${I.name} ${gv(I.g, 'היה', 'הייתה')} כאן, היינו מגיעים לסתירה – ${cant}.`;
  }
  return cant + '.';
}
