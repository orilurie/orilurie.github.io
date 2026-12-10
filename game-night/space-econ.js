// "תחנת החלל" — economy / game logic [ECONOMY]
// Pure, deterministic, no DOM. Works in the browser (ES module) and in node (import directly).
//
//   import { createGame, fmt } from './space-econ.js?v=61';
//   const g = createGame(localStorage.getItem('space-save'));   // string | object | null
//   g.onEvent((type, data) => …);                                // returns unsubscribe()
//   requestAnimationFrame loop → g.tick(dt_seconds)
//
// Events (onEvent cb(type, data)): buy {id,index,n,count} · milestone {id,index,count,mult} · unlock {kind:'machine'|'upgrade'|'gate',…}
//   achievement {id,name,icon,desc} · comet {phase:'spawn',ttl}|{phase:'miss'} · buff {type,name,icon,dur,mult?,amount?}|{type:'end'}
//   supernova {gain,galaxy,info, ngplus?} · gate {stage,name} · ending {time,play,challenge,stats} · upgrade {id,name} · shop · daily
//
// Big numbers: tiny own Decimal `D` (mantissa m in [1,10), integer exponent e). Values go far past 1e308.
// All money-ish values in state are D; they serialize as "1.234e567" strings.
// Every random choice (comet timing, buff type) uses a seeded RNG stored in the state, so a game is replayable.

// =====================================================================================================================
// Decimal
export class D {
  constructor(m = 0, e = 0) { this.m = m; this.e = e; }
  static from(x) {
    if (x instanceof D) return x;
    if (x == null) return ZERO;
    if (typeof x === 'number') return mk(x, 0);
    if (typeof x === 'object' && 'm' in x) return mk(+x.m, +x.e || 0);
    const s = String(x).trim().toLowerCase();
    if (s === 'infinity') return mk(1, 1e15);
    const i = s.indexOf('e');
    if (i < 0) return mk(parseFloat(s) || 0, 0);
    return mk(parseFloat(s.slice(0, i)) || 0, parseInt(s.slice(i + 1), 10) || 0);
  }
  static fromLog(l) {               // 10^l
    if (!isFinite(l)) return l > 0 ? mk(1, 1e15) : ZERO;
    const e = Math.floor(l);
    return mk(Math.pow(10, l - e), e);
  }
  get sign() { return Math.sign(this.m); }
  isZero() { return this.m === 0; }
  neg() { return new D(-this.m, this.e); }
  add(b) {
    b = D.from(b);
    if (this.m === 0) return b;
    if (b.m === 0) return this;
    const d = this.e - b.e;
    if (d > 17) return this;
    if (d < -17) return b;
    return d >= 0 ? mk(this.m + b.m * Math.pow(10, -d), this.e) : mk(this.m * Math.pow(10, d) + b.m, b.e);
  }
  sub(b) { return this.add(D.from(b).neg()); }
  mul(b) { b = D.from(b); return mk(this.m * b.m, this.e + b.e); }
  div(b) { b = D.from(b); return b.m === 0 ? mk(this.m === 0 ? 0 : Math.sign(this.m), 1e15) : mk(this.m / b.m, this.e - b.e); }
  pow(n) { if (this.m <= 0) return n === 0 ? ONE : ZERO; return D.fromLog(this.log10() * n); }
  log10() { return this.m <= 0 ? -Infinity : Math.log10(this.m) + this.e; }
  cmp(b) {
    b = D.from(b);
    const sa = Math.sign(this.m), sb = Math.sign(b.m);
    if (sa !== sb) return sa > sb ? 1 : -1;
    if (sa === 0) return 0;
    let r = this.e !== b.e ? (this.e > b.e ? 1 : -1) : (this.m === b.m ? 0 : (this.m > b.m ? 1 : -1));
    return sa < 0 ? -r : r;
  }
  gte(b) { return this.cmp(b) >= 0; }
  gt(b) { return this.cmp(b) > 0; }
  lte(b) { return this.cmp(b) <= 0; }
  lt(b) { return this.cmp(b) < 0; }
  eq(b) { return this.cmp(b) === 0; }
  max(b) { b = D.from(b); return this.gte(b) ? this : b; }
  min(b) { b = D.from(b); return this.lte(b) ? this : b; }
  floor() { return this.e >= 16 ? this : mk(Math.floor(this.toNumber()), 0); }
  toNumber() { return this.e > 308 ? (this.m > 0 ? Infinity : -Infinity) : this.e < -324 ? 0 : this.m * Math.pow(10, this.e); }
  toString() { return this.m === 0 ? '0' : `${this.m}e${this.e}`; }   // shortest exact form: saves round-trip bit-for-bit
  toJSON() { return this.toString(); }
}
function mk(m, e) {
  if (!m || Number.isNaN(m)) return new D(0, 0);
  if (!isFinite(m)) return new D(Math.sign(m), 1e15);
  const s = m < 0 ? -1 : 1;
  let a = Math.abs(m);
  let k = Math.floor(Math.log10(a));
  a = a / Math.pow(10, k);
  if (a >= 10) { a /= 10; k++; } else if (a < 1) { a *= 10; k--; }
  return new D(s * a, e + k);
}
const ZERO = new D(0, 0), ONE = new D(1, 0);
export const d = (x) => D.from(x);

// =====================================================================================================================
// Number / time formatting (Hebrew)
export const SUFFIXES = ['', 'אלף', 'מיליון', 'מיליארד', 'טריליון', 'קוודריליון', 'קווינטיליון', 'סקסטיליון',
  'ספטיליון', 'אוקטיליון', 'נוניליון', 'דציליון'];
function trunc(v, digits) { const p = Math.pow(10, digits); const t = (Math.floor(v * p + 1e-9) / p).toFixed(digits); return digits ? t.replace(/\.?0+$/, '') : t; }
// fmt(1234) → "1.23 אלף", fmt(5e40) → "5e40"; small values keep one decimal below 10 ("2.5"), two below 1 ("0.25").
const FMT_GROUPS = 6;   // suffixes up to קוודריליון (1e15–1e17); from 1e18 scientific (long Hebrew names are hard to compare)
export function fmt(x, opts = {}) {
  const v = D.from(x);
  if (v.m < 0) return '-' + fmt(v.neg(), opts);
  if (v.m === 0) return '0';
  if (v.e < 3) {
    const n = v.toNumber();
    if (n < 10 && !opts.int) return trunc(n, n < 1 ? 2 : 1);
    return String(Math.floor(n + 1e-9));
  }
  const g = Math.floor(v.e / 3);
  if (g < FMT_GROUPS) {
    const n = v.m * Math.pow(10, v.e - g * 3);
    return `${trunc(n, n < 10 ? 2 : n < 100 ? 1 : 0)} ${SUFFIXES[g]}`;
  }
  return `${trunc(v.m, 2)}e${v.e}`;
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const dd = Math.floor(sec / 86400), h = Math.floor(sec / 3600) % 24, m = Math.floor(sec / 60) % 60, s = sec % 60;
  if (dd) return `${dd} ימ׳ ${h} שע׳`;
  if (h) return `${h} שע׳ ${m} דק׳`;
  if (m) return `${m} דק׳ ${s} שנ׳`;
  return `${s} שנ׳`;
}

// =====================================================================================================================
// Data tables
export const MACHINES = [
  //  id           name              cost      prod     growth  icon
  { id: 'drone', name: 'רחפן כרייה', cost: 10, prod: 0.25, growth: 1.13, icon: '🛸', desc: 'רחפן קטן שמגרד גבישים מפני האסטרואיד' },
  { id: 'laser', name: 'מקדחת לייזר', cost: 110, prod: 1.6, growth: 1.14, icon: '🔦', desc: 'קרן ממוקדת שחותכת סלע וגבישים' },
  { id: 'robot', name: 'רובוט חופר', cost: 1300, prod: 10, growth: 1.14, icon: '🤖', desc: 'רובוט שצועד על האסטרואיד וחופר עמוק' },
  { id: 'refinery', name: 'מפעל זיקוק', cost: 16000, prod: 60, growth: 1.145, icon: '🏭', desc: 'מזקק אבק כוכבים לגבישים טהורים' },
  { id: 'cargo', name: 'ספינת משא', cost: 210000, prod: 360, growth: 1.145, icon: '🚀', desc: 'מביאה סלעים עשירים מכל החגורה' },
  { id: 'station', name: 'תחנת מסלול', cost: 3.2e6, prod: 2300, growth: 1.15, icon: '🛰️', desc: 'מפעל מסתובב במסלול סביב האסטרואיד' },
  { id: 'accel', name: 'מאיץ חלקיקים', cost: 3.5e7, prod: 14000, growth: 1.15, icon: '⚛️', desc: 'מנפץ אטומים ובונה מהם גבישים' },
  { id: 'reactor', name: 'כור כוכבי', cost: 4.5e8, prod: 8.5e4, growth: 1.15, icon: '☀️', desc: 'שמש קטנה שמתיכה גבישים מאור' },
  { id: 'blackhole', name: 'מכונת חור שחור', cost: 6e9, prod: 5.0e5, growth: 1.15, icon: '🕳️', desc: 'בולעת חומר ופולטת גבישים' },
  { id: 'reality', name: 'מנוע מציאות', cost: 4e10, prod: 1.5e6, growth: 1.15, icon: '🌀', desc: 'משכתב את חוקי הפיזיקה לטובתך' },
];
export const MACHINE_IDX = Object.fromEntries(MACHINES.map((m, i) => [m.id, i]));

// Milestones per machine type: count → production multiplier (×2/×3). After 200, every +100 → ×2.
export const MILESTONES = [[10, 2], [25, 2], [50, 2], [100, 3], [150, 2], [200, 3]];
export function milestoneList(upTo) {
  const out = MILESTONES.slice();
  for (let c = 300; c <= upTo; c += 100) out.push([c, 2]);
  return out;
}
export function nextMilestone(count) {
  for (const [c, x] of MILESTONES) if (c > count) return { count: c, mult: x };
  return { count: Math.max(300, Math.floor(count / 100) * 100 + 100), mult: 2 };
}
function milestoneMult(count, boost) {
  let m = 1;
  for (const [c, x] of MILESTONES) { if (count < c) return m; m *= x * boost; }
  const extra = Math.max(0, Math.floor((count - 200) / 100));
  return m * Math.pow(2 * boost, extra);
}

// ---- upgrades (reset at supernova). kind: machine | tap | global | comet
const TIER_NAMES = ['כיול', 'להבי יהלום', 'בינה מלאכותית', 'סגסוגת קוונטית', 'ננו־בוטים', 'אנרגיה אפלה', 'אלגוריתם אינסופי'];
const TIER_AT = [1, 10, 25, 50, 75, 100, 150];
const TIER_COST = [12, 60, 600, 9000, 2.5e5, 1e7, 5e8];
export const UPGRADES = [];
MACHINES.forEach((m, i) => TIER_AT.forEach((at, t) => UPGRADES.push({
  id: `m${i}_${t}`, kind: 'machine', machine: i, at, mult: t >= 4 ? 3 : 2, cost: m.cost * TIER_COST[t], icon: m.icon,
  name: `${TIER_NAMES[t]}: ${m.name}`, desc: `${m.name} מייצר פי ${t >= 4 ? 3 : 2}`,
})));
[
  ['tap0', 'כפפות מגנטיות', 60, 2, 0], ['tap1', 'פטיש פלזמה', 1200, 2, 0], ['tap2', 'אצבע כוכבית', 2.5e4, 1, 0.01],
  ['tap3', 'מגע גרביטציוני', 6e5, 2, 0.01], ['tap4', 'אגרוף נייטרונים', 3e7, 1, 0.02], ['tap5', 'הקשת סופרנובה', 2e9, 3, 0.02],
  ['tap6', 'יד הקוסמוס', 2e11, 1, 0.03], ['tap7', 'נגיעת אלוהים', 5e13, 5, 0.03], ['tap8', 'הקשה רב־ממדית', 2e15, 2, 0.05],
].forEach(([id, name, cost, mult, pct]) => UPGRADES.push({
  id, kind: 'tap', cost, tapMult: mult, tapPct: pct, icon: '👆', name,
  desc: [mult > 1 ? `הקשה חזקה פי ${mult}` : '', pct ? `+${Math.round(pct * 100)}% מהייצור לשנייה לכל הקשה` : ''].filter(Boolean).join(' · '),
}));
[
  ['g0', 'שמן מנועים קוסמי', 4000, 1.5], ['g1', 'רשת תקשורת', 1.5e5, 1.5], ['g2', 'סוללות פוטון', 5e6, 1.5],
  ['g3', 'מחשב על', 2e8, 2], ['g4', 'מפת כוכבים', 1e10, 2], ['g5', 'תאי דלק אפלים', 5e11, 2],
  ['g6', 'תודעה קיבוצית', 3e13, 1.5], ['g7', 'מנהרת זמן', 2e15, 2], ['g8', 'קריסטל אם', 1e15, 2],
  ['g9', 'חוקי טבע חדשים', 5e15, 2], ['g10', 'מנוע אינסוף', 2e16, 3], ['g11', 'כתר הגלקסיה', 1e17, 3],
].forEach(([id, name, cost, mult]) => UPGRADES.push({ id, kind: 'global', cost, mult, icon: '✨', name, desc: `כל הייצור פי ${mult}` }));
UPGRADES.push(
  { id: 'c0', kind: 'comet', cost: 2e5, icon: '☄️', name: 'זנב ארוך', dur: 1.5, desc: 'השפעות שביט נמשכות פי 1.5' },
  { id: 'c1', kind: 'comet', cost: 5e8, icon: '☄️', name: 'מכ״ם שביטים', freq: 0.75, desc: 'שביטים מופיעים ב־25% יותר' },
);
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

// ---- golden comet
export const COMET_TTL = 12;                 // seconds a comet stays catchable
export const COMET_MIN = 120, COMET_MAX = 300;
export const STORM_CAP_SECS = 15;           // a tapstorm tap is worth at most 15 s of production
export const BUFFS = {
  frenzy: { name: 'סערת ייצור', desc: 'ייצור פי 7', icon: '🔥', dur: 30, mult: 7, w: 40 },
  tapstorm: { name: 'אגרוף זהב', desc: 'הקשה פי 777', icon: '💥', dur: 10, mult: 777, w: 20 },
  bundle: { name: 'מטען גבישים', desc: '15 דקות ייצור מיד', icon: '🎁', dur: 0, secs: 900, w: 25 },
  rain: { name: 'גשם גבישים', desc: 'גבישים יורדים מהשמיים', icon: '🌧️', dur: 8, secs: 300, w: 15 },
};

// ---- stardust shop (permanent through supernova; NG+ resets it)
export const SHOP = [
  { id: 'startDrones', name: 'צי פתיחה', icon: '🛸', max: 5, base: 3, grow: 1000, desc: 'כל גלקסיה מתחילה עם 10 רחפני כרייה נוספים' },
  { id: 'autoTap', name: 'כורה אוטומטי', icon: '🤖', max: 10, base: 5, grow: 300, desc: 'הקשה אוטומטית אחת נוספת בשנייה' },
  { id: 'offlineCap', name: 'מצברי לילה', icon: '🔋', max: 4, base: 25, grow: 1000, desc: '+4 שעות לתקרת הייצור כשלא משחקים' },
  { id: 'offlineRate', name: 'יעילות לילית', icon: '🌙', max: 5, base: 20, grow: 1000, desc: '+10% לקצב הייצור כשלא משחקים' },
  { id: 'cometFreq', name: 'מגנט שביטים', icon: '🧲', max: 5, base: 10, grow: 1000, desc: 'שביטים מופיעים ב־6% יותר' },
];
export const SHOP_BY_ID = Object.fromEntries(SHOP.map(s => [s.id, s]));
export const shopCost = (s, lvl) => Math.ceil(s.base * Math.pow(s.grow, lvl));

// ---- stardust / supernova
// stardust gained = floor((crystals earned this galaxy / SD_BASE) ^ SD_EXP); total earned stardust gives +10% each.
// Prices scale with that bonus ^ COST_BETA, so every galaxy is a fresh climb at a bigger scale (the gate costs are
// absolute, so a bigger bonus = later gate stages become reachable). With SD_EXP = COST_BETA = 1 the loop is neutral:
// it neither stalls nor runs away; tuned with scratchpad/space-work/sim.mjs (see the contract notes).
export const SD_BASE = 1e10;
export let SD_EXP = 1;
export const setSdExp = (x) => { SD_EXP = x; };     // tuning hook for the sim
export const SD_POWER = 0.1;       // each stardust ever earned: +10% production
export let COST_BETA = 1;           // prices × (stardust bonus)^COST_BETA (see costScale)
export const setCostBeta = (x) => { COST_BETA = x; };   // tuning hook for the sim
export let GATE_LOCK = true;       // galaxies 1–6: the galaxy's gate stage(s) must be built before supernova
export const setGateLock = (x) => { GATE_LOCK = x; };
export const OFFLINE_RATE = 0.5, OFFLINE_CAP = 8 * 3600;

// ---- galaxies
export const GALAXIES = [
  { id: 1, name: 'שביל החלב', tint: ['#140c33', '#5b3fa8', '#ff7ad9'], music: 0, bonus: 'cradle', bonusName: 'ערש הכרייה', bonusDesc: 'רחפני כרייה מייצרים פי 3' },
  { id: 2, name: 'אנדרומדה', tint: ['#06182e', '#1f7ab8', '#6ff0ff'], music: 1, bonus: 'comets', bonusName: 'סערת שביטים', bonusDesc: 'שביטי זהב מופיעים פי 2 יותר' },
  { id: 3, name: 'המערבולת', tint: ['#1e0730', '#9b2fc9', '#ffd36b'], music: 2, bonus: 'goldenHand', bonusName: 'יד הזהב', bonusDesc: 'הקשה חזקה פי 5 ומוסיפה 3% מהייצור לשנייה' },
  { id: 4, name: 'הסומבררו', tint: ['#2a1204', '#c46a1b', '#ffe08a'], music: 0, bonus: 'bargain', bonusName: 'מבצע חלל', bonusDesc: 'כל המכונות זולות ב־25%' },
  { id: 5, name: 'ענני מגלן', tint: ['#03241f', '#1fa88a', '#b6ffdf'], music: 1, bonus: 'synergy', bonusName: 'סינרגיה', bonusDesc: '+10% ייצור לכל סוג מכונה שבבעלותך' },
  { id: 6, name: 'הסיגר', tint: ['#2c0610', '#d23a4f', '#ffb36b'], music: 2, bonus: 'starburst', bonusName: 'התפרצות כוכבים', bonusDesc: 'השפעות שביט נמשכות פי 2 ומעניקות פי 2' },
  { id: 7, name: 'לב הקוסמוס', tint: ['#05051a', '#4b4bd8', '#e8e8ff'], music: 0, bonus: 'resonance', bonusName: 'תהודה', bonusDesc: 'אבני דרך של מכונות חזקות פי 1.5' },
];
export const ENDLESS_MULT = 3;     // endless galaxy N (∞N) gives ×3^N production
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}
export function galaxyInfo(n) {
  if (n <= 7) return { ...GALAXIES[n - 1], endless: false, index: n };
  const k = n - 7, base = GALAXIES[(k - 1) % 7];
  const h = (k * 137.508 + 40) % 360;
  return {
    ...base, id: n, index: n, endless: true, endlessN: k, name: `גלקסיה ∞ ${k}`, music: k % 3,
    tint: [hsl(h, 55, 9), hsl(h, 60, 42), hsl((h + 40) % 360, 90, 78)],
    bonusDesc: `${base.bonusDesc} · ייצור פי ${fmt(D.from(ENDLESS_MULT).pow(k))}`,
  };
}

// ---- the Intergalactic Gate (persists through supernova)
export const GATE = [
  { name: 'יסודות השער', galaxy: 1, cost: 2e7 },
  { name: 'טבעת התמך', galaxy: 1, cost: 1e12 },
  { name: 'סלילי הכבידה', galaxy: 2, cost: 1e16 },
  { name: 'מגני פלזמה', galaxy: 3, cost: 1e20 },
  { name: 'ליבת אנרגיה', galaxy: 4, cost: 1e22 },
  { name: 'מערך עדשות', galaxy: 5, cost: 5e23 },
  { name: 'מייצב חור תולעת', galaxy: 6, cost: 1.5e26 },
  { name: 'טבעת הקוונטים', galaxy: 7, cost: 1e38 },
  { name: 'מפתח הממדים', galaxy: 7, cost: 1e52 },
  { name: 'הצתת השער', galaxy: 7, cost: 1e66 },
];

// ---- NG+ challenges
export const CHALLENGES = {
  notap: { name: 'בלי ידיים', desc: 'אי אפשר להקיש על האסטרואיד', icon: '🙌' },
  three: { name: 'שלושה בלבד', desc: 'בכל גלקסיה אפשר לקנות רק 3 סוגי מכונות', icon: '3️⃣' },
  double: { name: 'מחיר פי 10', desc: 'כל המכונות עולות פי 10', icon: '💸' },
};

// ---- achievements (+1% production each)
const A = [];
const ach = (id, icon, name, desc, check) => A.push({ id, icon, name, desc, check });
const FIRST_NAMES = ['הרחפן הראשון', 'קרן ראשונה', 'רובוט בשטח', 'זיקוק ראשון', 'משלוח ראשון', 'תחנה במסלול', 'המאיץ מתניע', 'שמש בכיס', 'אופק אירועים', 'מציאות חדשה'];
MACHINES.forEach((m, i) => ach(`first_${m.id}`, m.icon, FIRST_NAMES[i], `לקנות ${m.name}`, (s) => s.machines[i] >= 1));
[[10, 'צי קטן'], [50, 'צי בינוני'], [100, 'ארמדה'], [250, 'צי גלקטי'], [500, 'אימפריית מכונות']].forEach(([n, name]) =>
  ach(`fleet${n}`, '⚙️', name, `${n} מכונות בבת אחת`, (s) => s.machines.reduce((a, b) => a + b, 0) >= n));
[[1e3, 'אלף גבישים', '💎'], [1e6, 'מיליונר חלל', '💰'], [1e12, 'טריליון נצנוצים', '🌟'], [1e18, 'שליט החגורה', '👑'],
 [1e24, 'אוצר הגלקסיה', '🏆'], [1e36, 'עושר קוסמי', '🌌'], [1e50, 'יותר מכוכבים בשמיים', '♾️'], [1e66, 'כל אוצרות הקוסמוס', '💠']]
  .forEach(([n, name, icon]) => ach(`total${n.toExponential(0)}`, icon, name, `לכרות ${fmt(n)} גבישים בסך הכל`, (s) => s.stats.total.gte(n)));
[[100, 'אצבע זריזה'], [1000, 'אצבע פלדה'], [5000, 'מכונת הקשות'], [20000, 'אגדת ההקשה']].forEach(([n, name]) =>
  ach(`taps${n}`, '👆', name, `${fmt(n)} הקשות`, (s) => s.stats.taps >= n));
[[1, 'צייד שביטים'], [10, 'לוכד כוכבים'], [25, 'שומר השמיים'], [50, 'אדון השביטים']].forEach(([n, name]) =>
  ach(`comets${n}`, '☄️', name, `לתפוס ${n} שביטי זהב`, (s) => s.stats.comets >= n));
[[1, 'בום ראשון'], [3, 'נוסע בין גלקסיות'], [6, 'לב הקוסמוס'], [10, 'מפוצץ סדרתי']].forEach(([n, name]) =>
  ach(`nova${n}`, '💥', name, `${n} סופרנובות`, (s) => s.stats.supernovas >= n));
[[1, 'אבן פינה'], [5, 'חצי שער'], [10, 'השער נפתח']].forEach(([n, name]) =>
  ach(`gate${n}`, '🌀', name, `לבנות ${n} שלבים בשער`, (s) => s.gate >= n || s.stats.gateEver >= n));
[[1e6, 'מפעל מזמזם'], [1e30, 'תעשייה גלקטית']].forEach(([n, name]) =>
  ach(`prod${n.toExponential(0)}`, '📈', name, `ייצור של ${fmt(n)} לשנייה`, (s) => s.stats.maxProd.gte(n)));
[[10, 'משדרג'], [50, 'מהנדס ראשי']].forEach(([n, name]) =>
  ach(`ups${n}`, '🔧', name, `לקנות ${n} שדרוגים`, (s) => s.stats.upgrades >= n));
ach('daily3', '🎁', 'אורח קבוע', 'רצף של 3 ימים של מתנה יומית', (s) => s.daily.best >= 3);
ach('daily7', '📅', 'שבוע בחלל', 'רצף של 7 ימים של מתנה יומית', (s) => s.daily.best >= 7);
ach('offline', '😴', 'עובדים גם בלילה', 'לחזור למשחק ולגלות שהמכונות עבדו', (s) => s.stats.offlineReturns >= 1);
ach('hundred', '💯', 'מאה מאותו סוג', '100 מכונות מאותו סוג', (s) => s.machines.some(c => c >= 100));
ach('allbuffs', '🌈', 'אספן הכוחות', 'לקבל את כל ארבעת סוגי השביטים', (s) => Object.keys(BUFFS).every(b => s.stats.buffsSeen[b]));
ach('endless', '♾️', 'מעבר לאופק', 'להגיע לגלקסיה ∞ 1', (s) => s.galaxy >= 8);
[[10, 'נווט אינסופי'], [25, 'מעבר לכל מפה'], [50, 'אין סוף באופק']].forEach(([n, name]) =>
  ach(`endless${n}`, '♾️', name, `להגיע לגלקסיה ∞ ${n}`, (s) => s.galaxy >= 7 + n));
ach('ngplus', '🔁', 'מההתחלה, חזק יותר', 'להתחיל משחק חדש+', (s) => s.ng >= 1);
ach('challenge', '🏅', 'אלוף האתגרים', 'לסיים משחק חדש+ עם אתגר', (s) => !!s.stats.challengeDone);
export const ACHIEVEMENTS = A;
export const ACH_BY_ID = Object.fromEntries(A.map(a => [a.id, a]));
export const ACH_POWER = 0.01;

// =====================================================================================================================
// RNG (mulberry32)
function rand(s) {
  let t = (s.rng = (s.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// =====================================================================================================================
// State
export const SAVE_VERSION = 1;
function newStats() {
  return {
    play: 0, offline: 0, run: 0, runPlay: 0, taps: 0, autoTaps: 0, total: ZERO, supernovas: 0, comets: 0, cometsMissed: 0,
    buffsSeen: {}, bought: 0, upgrades: 0, maxProd: ZERO, offlineReturns: 0, gateEver: 0,
    completionTime: null, completionPlay: null, best: {}, challengeDone: false, completions: 0, maxGalaxy: 1,
  };
}
function freshRun(s) {           // everything reset by NG+ (and by a new game)
  s.crystals = ZERO; s.galaxyLifetime = ZERO;
  s.machines = MACHINES.map(() => 0);
  s.upgrades = {};
  s.stardust = ZERO; s.stardustEarned = ZERO; s.shop = {};
  s.galaxy = 1; s.supernovas = 0; s.gate = 0; s.completed = false; s.endless = false;
  s.threeSet = []; s.buffs = [];
  s.comet = { next: 90, active: 0 };
  s.seen = { m: 1, u: {} };
}
export function newState(seed) {
  const s = { v: SAVE_VERSION, rng: (seed ?? 12345) >>> 0, ng: 0, challenge: null, achievements: {},
    daily: { last: null, streak: 0, best: 0 }, stats: newStats() };
  freshRun(s);
  return s;
}

const DKEYS = ['crystals', 'galaxyLifetime', 'stardust', 'stardustEarned'];
const DSTATS = ['total', 'maxProd'];
function migrate(o) {
  if (!o || typeof o !== 'object') return newState();
  const base = newState(o.rng);
  let v = o.v | 0;
  // v0 (pre-release / hand-made saves): flat numbers, `dust` instead of stardust.
  if (v < 1) {
    if (o.dust != null && o.stardust == null) o.stardust = o.dust;
    if (o.dustEarned != null && o.stardustEarned == null) o.stardustEarned = o.dustEarned;
    if (Array.isArray(o.machines) && o.machines.length < MACHINES.length) o.machines = [...o.machines, ...Array(MACHINES.length - o.machines.length).fill(0)];
    v = 1;
  }
  // Everything below sanitizes: a corrupt / hand-edited / imported save must never throw, hang or poison the state.
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const num = (x, def, lo = -Infinity, hi = Infinity) => { const n = +x; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
  const flags = (x) => Object.fromEntries(Object.entries(obj(x)).filter(([, v]) => v));
  const s = { ...base, ...o, v: SAVE_VERSION };
  s.stats = { ...base.stats, ...obj(o.stats) };
  s.daily = { ...base.daily, ...obj(o.daily) };
  s.comet = { ...base.comet, ...obj(o.comet) };
  s.seen = { ...base.seen, ...obj(o.seen) };
  const safeD = (x) => { const v = D.from(x); return v.m > 0 && v.e < 1e14 ? v : v.m > 0 ? D.fromLog(1e14 - 1) : ZERO; };
  for (const k of DKEYS) s[k] = safeD(s[k]);
  for (const k of DSTATS) s.stats[k] = safeD(s.stats[k]);
  s.rng = (+o.rng >>> 0) || 12345;
  s.ng = Math.floor(num(o.ng, 0, 0, 1000));
  s.challenge = CHALLENGES[o.challenge] ? o.challenge : null;
  s.achievements = Object.fromEntries(Object.keys(flags(o.achievements)).filter(k => ACH_BY_ID[k]).map(k => [k, 1]));
  s.upgrades = Object.fromEntries(Object.keys(flags(o.upgrades)).filter(k => UPGRADE_BY_ID[k]).map(k => [k, 1]));
  s.shop = Object.fromEntries(SHOP.filter(it => o.shop && o.shop[it.id]).map(it => [it.id, Math.floor(num(o.shop[it.id], 0, 0, it.max))]));
  s.seen = { m: Math.floor(num(s.seen.m, 1, 1, MACHINES.length)), u: flags(s.seen.u) };
  s.stats.best = Object.fromEntries(Object.entries(obj(s.stats.best)).filter(([k, v]) => (k === 'normal' || CHALLENGES[k]) && Number.isFinite(+v) && v >= 0));
  s.stats.buffsSeen = Object.fromEntries(Object.keys(flags(s.stats.buffsSeen)).filter(k => BUFFS[k]).map(k => [k, 1]));
  for (const k of ['play', 'offline', 'run', 'runPlay', 'taps', 'autoTaps', 'supernovas', 'comets', 'cometsMissed', 'bought', 'upgrades', 'offlineReturns', 'gateEver', 'completions'])
    s.stats[k] = num(s.stats[k], 0, 0, 1e15);
  s.stats.maxGalaxy = Math.floor(num(s.stats.maxGalaxy, 1, 1, 1e6));
  for (const k of ['completionTime', 'completionPlay']) s.stats[k] = s.stats[k] == null ? null : num(s.stats[k], null, 0, 1e15);
  s.daily = { last: s.daily.last == null ? null : num(s.daily.last, null) == null ? null : Math.floor(+s.daily.last),
    streak: Math.floor(num(s.daily.streak, 0, 0, 1e6)), best: Math.floor(num(s.daily.best, 0, 0, 1e6)) };
  s.comet = { next: num(s.comet.next, 90, 0, 3600), active: num(s.comet.active, 0, 0, COMET_TTL) };
  s.machines = MACHINES.map((_, i) => Math.floor(num(Array.isArray(s.machines) ? s.machines[i] : 0, 0, 0, 1e6)));
  s.threeSet = (Array.isArray(o.threeSet) ? o.threeSet : []).map(x => x | 0).filter((x, i, a) => x >= 0 && x < MACHINES.length && a.indexOf(x) === i).slice(0, 3);
  s.buffs = (Array.isArray(o.buffs) ? o.buffs : []).filter(b => b && typeof b === 'object' && BUFFS[b.type] && Number.isFinite(+b.t) && b.t > 0)
    .map(b => {
      const B = BUFFS[b.type], dur = num(b.dur, B.dur, 0.1, 3600), out = { type: b.type, dur, t: Math.min(+b.t, dur) };
      if (b.type === 'rain') { out.amount = safeD(b.amount); out.rate = 1 / dur; } else out.mult = B.mult;
      return out;
    }).filter(b => b.type !== 'bundle');
  s.galaxy = Math.floor(num(o.galaxy, 1, 1, 1e6));
  s.gate = Math.floor(num(o.gate, 0, 0, GATE.length));
  s.completed = !!o.completed; s.endless = !!o.endless && s.completed;
  s.supernovas = Math.floor(num(o.supernovas, 0, 0, 1e9));
  return s;
}

// =====================================================================================================================
// Game
export function createGame(save, opts = {}) {
  const cheat = { prod: 1, tap: 1 };   // player cheats (set by the UI, never saved)
  let s;
  if (save == null) s = newState(opts.seed ?? (Date.now() >>> 0));
  else {
    let o = save;
    if (typeof save === 'string') { try { o = JSON.parse(save); } catch { o = null; } }
    s = migrate(o);
  }
  const listeners = new Set();
  const emit = (type, data = {}) => { for (const cb of listeners) cb(type, data); };

  let cache = null;              // {base: D (no frenzy), perMachine: D[]}
  const dirty = () => { cache = null; };

  // ---- multipliers
  const gx = () => galaxyInfo(s.galaxy);
  const bonus = () => gx().bonus;
  const achCount = () => Object.keys(s.achievements).length;
  // Deeper galaxies are pricier: machine & upgrade prices scale with the stardust bonus ^ COST_BETA, so stardust
  // always helps (net ×bonus^(1-β)) but a galaxy never collapses into a 1-minute replay.
  // Endless galaxy ∞N also multiplies prices by ENDLESS_MULT^N, so its ×3^N production does not make the loop run away.
  const scaleLog = () => { const g = gx(); return COST_BETA * s.stardustEarned.mul(SD_POWER).add(1).log10() + (g.endless ? g.endlessN * Math.log10(ENDLESS_MULT) : 0); };
  const costScale = () => D.fromLog(scaleLog());
  function costMod() { let m = 1; if (bonus() === 'bargain') m *= 0.75; if (s.challenge === 'double') m *= 10; return m; }
  function machineMultNum(i, count, ups) {
    let m = milestoneMult(count, bonus() === 'resonance' ? 1.5 : 1);
    for (let t = 0; t < TIER_AT.length; t++) if (ups[`m${i}_${t}`]) m *= UPGRADE_BY_ID[`m${i}_${t}`].mult;
    if (i === 0 && bonus() === 'cradle') m *= 3;
    return m;
  }
  function globalMult(machines, ups) {
    let m = 1;
    for (const u of UPGRADES) if (u.kind === 'global' && ups[u.id]) m *= u.mult;
    m *= 1 + ACH_POWER * achCount();
    if (bonus() === 'synergy') m *= 1 + 0.1 * machines.filter(c => c > 0).length;
    let dm = s.stardustEarned.mul(SD_POWER).add(1).mul(m).mul(Math.pow(2, s.ng));
    const g = gx();
    if (g.endless) dm = dm.mul(D.from(ENDLESS_MULT).pow(g.endlessN));
    return dm;
  }
  function calcProd(machines = s.machines, ups = s.upgrades) {
    const cm = cheat.prod;
    let sum = ZERO;
    const per = [];
    for (let i = 0; i < MACHINES.length; i++) {
      const c = machines[i];
      const p = c ? D.from(MACHINES[i].prod * c * machineMultNum(i, c, ups)) : ZERO;
      per.push(p); sum = sum.add(p);
    }
    const gm = globalMult(machines, ups);
    const g2 = cm !== 1 ? gm.mul(cm) : gm;                      // player cheat: real income, not just the label
    return { base: sum.mul(g2), per: per.map(p => p.mul(g2)) };
  }
  function getCache() { if (!cache) cache = calcProd(); return cache; }
  const buffMult = (type) => s.buffs.filter(b => b.type === type).reduce((a, b) => a * b.mult, 1);
  const prodBase = () => getCache().base;                        // per second, without comet buffs
  const prod = () => prodBase().mul(buffMult('frenzy'));       // per second, current
  function tapParts(ups = s.upgrades) {
    let mult = 1, pct = 0;
    for (const u of UPGRADES) if (u.kind === 'tap' && ups[u.id]) { mult *= u.tapMult; pct += u.tapPct; }
    if (bonus() === 'goldenHand') { mult *= 5; pct += 0.03; }
    return { mult, pct };
  }
  // storm = false → the value without the tapstorm buff (auto-taps / offline never get the storm).
  // A storm tap is ×777 but at most 15 s of base production (or the plain tap, if that is already bigger).
  function tapValue(ups = s.upgrades, prodPS = null, storm = true) {
    const { mult, pct } = tapParts(ups);
    const pp = prodPS ?? prod();
    const v = globalMult(s.machines, ups).mul(mult).add(pp.mul(pct));
    const st = storm ? buffMult('tapstorm') : 1;
    return st > 1 ? v.mul(st).min(prodBase().mul(STORM_CAP_SECS).max(v)) : v;
  }

  // ---- costs
  function cost(id, n = 1) {
    const i = typeof id === 'number' ? id : MACHINE_IDX[id];
    const m = MACHINES[i], k = s.machines[i], r = m.growth;
    const c0 = D.fromLog(Math.log10(m.cost * costMod()) + k * Math.log10(r) + scaleLog());
    if (n === 1) return c0;
    return c0.mul(D.fromLog(n * Math.log10(r)).sub(1)).div(r - 1);
  }
  function maxBuy(id, money = s.crystals) {
    const i = typeof id === 'number' ? id : MACHINE_IDX[id];
    if (!machineAllowed(i)) return 0;
    const r = MACHINES[i].growth, c0 = cost(i);
    if (money.lt(c0)) return 0;
    let n = Math.min(1e5, Math.floor(money.mul(r - 1).div(c0).add(1).log10() / Math.log10(r)));
    while (n > 0 && cost(i, n).gt(money)) n--;      // guard float error
    return Math.max(0, n);
  }
  function machineAllowed(i) {
    if (s.challenge !== 'three') return true;
    return s.threeSet.includes(i) || s.threeSet.length < 3;
  }
  const machineVisible = (i) => i < s.seen.m;

  // ---- earning
  function earn(x) {
    if (x.m <= 0) return;
    s.crystals = s.crystals.add(x); s.galaxyLifetime = s.galaxyLifetime.add(x); s.stats.total = s.stats.total.add(x);
  }

  // ---- unlock / achievements
  function checkUnlocks() {
    while (s.seen.m < MACHINES.length) {
      const i = s.seen.m;
      const c = costScale().mul(MACHINES[i].cost * costMod());
      if (s.machines[i] > 0 || s.galaxyLifetime.gte(c.mul(0.5)) || s.machines[i - 1] > 0 && s.galaxyLifetime.gte(c.mul(0.25))) {
        s.seen.m++; emit('unlock', { kind: 'machine', id: MACHINES[i].id, index: i });
      } else break;
    }
    for (const u of UPGRADES) {
      if (s.seen.u[u.id] || s.upgrades[u.id]) continue;
      if (upgradeVisible(u)) { s.seen.u[u.id] = 1; emit('unlock', { kind: 'upgrade', id: u.id }); }
    }
  }
  function upgradeVisible(u) {
    if (u.kind === 'machine') return s.machines[u.machine] >= u.at;
    if (u.kind === 'tap' && s.challenge === 'notap') return false;
    return s.galaxyLifetime.gte(costScale().mul(u.cost * 0.15));
  }
  function checkAchievements() {
    let got = false;
    for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      if (a.check(s)) { s.achievements[a.id] = 1; got = true; emit('achievement', { id: a.id, name: a.name, icon: a.icon, desc: a.desc }); }
    }
    if (got) dirty();
  }

  // ---- comets / buffs
  function scheduleComet() {
    let t = COMET_MIN + (COMET_MAX - COMET_MIN) * rand(s);
    t *= 1 - 0.06 * (s.shop.cometFreq || 0);
    if (s.upgrades.c1) t *= 0.75;
    if (bonus() === 'comets') t *= 0.5;
    s.comet.next = t; s.comet.active = 0;
  }
  function addBuff(type, scale = 1) {
    const B = BUFFS[type];
    s.stats.buffsSeen[type] = 1;
    let durM = (s.upgrades.c0 ? 1.5 : 1) * (bonus() === 'starburst' ? 2 : 1);
    const amtM = bonus() === 'starburst' ? 2 : 1;
    if (type === 'bundle') {
      const amount = prodBase().mul(B.secs * amtM * scale).max(tapValue().mul(50));
      earn(amount);
      emit('buff', { type, name: B.name, icon: B.icon, dur: 0, amount });
      return { type, amount };
    }
    const dur = B.dur * durM;
    const b = { type, dur, t: dur };
    if (type === 'rain') { b.amount = prodBase().mul(B.secs * amtM * scale).max(tapValue().mul(80)); b.rate = 1 / dur; }
    else b.mult = B.mult;
    s.buffs.push(b);
    emit('buff', { type, name: B.name, icon: B.icon, dur, mult: b.mult, amount: b.amount });
    return b;
  }
  function pickBuff() {
    const tot = Object.values(BUFFS).reduce((a, b) => a + b.w, 0);
    let r = rand(s) * tot;
    for (const [k, b] of Object.entries(BUFFS)) { r -= b.w; if (r <= 0) return k; }
    return 'frenzy';
  }

  // ---- main step
  let achT = 0;
  function step(dt) {
    // production with frenzy partially active within dt
    const base = prodBase();
    let fr = 0;
    for (const b of s.buffs) if (b.type === 'frenzy') fr = Math.max(fr, Math.min(dt, b.t));
    const fm = buffMult('frenzy');
    earn(base.mul(dt - fr).add(base.mul(fm * fr)));
    // auto tap
    const at = s.challenge === 'notap' ? 0 : (s.shop.autoTap || 0);
    if (at) { earn(tapValue(s.upgrades, null, false).mul(at * dt)); s.stats.autoTaps += at * dt; }
    // rain
    for (const b of s.buffs) if (b.type === 'rain') earn(b.amount.mul(Math.min(dt, b.t) / b.dur));
    // buffs expire
    const before = s.buffs.length;
    for (const b of s.buffs) b.t -= dt;
    s.buffs = s.buffs.filter(b => b.t > 0);
    if (s.buffs.length !== before) emit('buff', { type: 'end' });
    // comet
    if (s.comet.active > 0) {
      s.comet.active -= dt;
      if (s.comet.active <= 0) { s.stats.cometsMissed++; scheduleComet(); emit('comet', { phase: 'miss' }); }
    } else {
      s.comet.next -= dt;
      if (s.comet.next <= 0) { s.comet.active = COMET_TTL; emit('comet', { phase: 'spawn', ttl: COMET_TTL }); }
    }
    s.stats.play += dt; s.stats.run += dt; s.stats.runPlay += dt;
    const p = prod();
    if (p.gt(s.stats.maxProd)) s.stats.maxProd = p;
  }
  function tick(dt) {
    if (!(dt > 0)) return;
    let left = Math.min(dt, 3600);
    while (left > 0) { const h = Math.min(left, 1); step(h); left -= h; }
    achT += dt;
    if (achT >= 0.5) { achT = 0; checkUnlocks(); checkAchievements(); }
  }

  // ---- actions
  function tap() {
    if (s.challenge === 'notap') return ZERO;
    const v = tapValue().mul(cheat.tap);
    earn(v); s.stats.taps++;
    return v;
  }
  function buy(id, n = 1) {
    const i = typeof id === 'number' ? id : MACHINE_IDX[id];
    if (i == null || !MACHINES[i] || !machineAllowed(i)) return 0;
    if (n === 'max') n = maxBuy(i);
    n = Math.floor(n);
    if (n <= 0) return 0;
    const c = cost(i, n);
    if (c.gt(s.crystals)) return 0;
    s.crystals = s.crystals.sub(c).max(ZERO);
    const before = s.machines[i];
    s.machines[i] += n;
    if (s.challenge === 'three' && !s.threeSet.includes(i)) s.threeSet.push(i);
    s.stats.bought += n;
    dirty();
    emit('buy', { id: MACHINES[i].id, index: i, n, count: s.machines[i] });
    for (let m = nextMilestone(before), k = 0; m.count <= s.machines[i] && k < 20; m = nextMilestone(m.count), k++) emit('milestone', { id: MACHINES[i].id, index: i, count: m.count, mult: m.mult });
    checkUnlocks(); checkAchievements();
    return n;
  }
  function upgradeCost(id) { return costScale().mul(UPGRADE_BY_ID[id].cost); }
  function buyUpgrade(id) {
    const u = UPGRADE_BY_ID[id];
    if (!u || s.upgrades[id] || !upgradeVisible(u)) return false;
    const c = upgradeCost(id);
    if (c.gt(s.crystals)) return false;
    s.crystals = s.crystals.sub(c).max(ZERO);
    s.upgrades[id] = 1; s.stats.upgrades++;
    dirty();
    emit('upgrade', { id, name: u.name });
    checkUnlocks(); checkAchievements();
    return true;
  }
  function pendingStardust() {
    if (s.galaxyLifetime.lt(SD_BASE)) return ZERO;
    return s.galaxyLifetime.div(SD_BASE).pow(SD_EXP).floor();
  }
  // In galaxies 1–6 the galaxy's own gate stage(s) must be built before you may go supernova (keeps the story in order).
  function novaBlock() {
    if (s.galaxy < 7 && GATE_LOCK) for (let k = s.gate; k < GATE.length; k++) if (GATE[k].galaxy <= s.galaxy) return { gate: k + 1, name: GATE[k].name };
    if (pendingStardust().lt(1)) return { need: D.from(SD_BASE) };
    return null;
  }
  const canSupernova = () => !novaBlock();
  function supernova() {
    if (!canSupernova()) return null;
    const gain = pendingStardust();
    s.stardust = s.stardust.add(gain); s.stardustEarned = s.stardustEarned.add(gain);
    s.supernovas++; s.stats.supernovas++;
    s.galaxy = s.endless ? s.galaxy + 1 : Math.min(7, s.galaxy + 1);
    s.stats.maxGalaxy = Math.max(s.stats.maxGalaxy, s.galaxy);
    s.crystals = ZERO; s.galaxyLifetime = ZERO;
    s.machines = MACHINES.map(() => 0);
    s.machines[0] = 10 * (s.shop.startDrones || 0);
    s.threeSet = [];             // 'three' challenge: a fresh choice of 3 types every galaxy (start drones don't count)
    s.upgrades = {}; s.buffs = [];
    s.seen = { m: 1, u: {} };
    dirty();
    scheduleComet();
    emit('supernova', { gain, galaxy: s.galaxy, info: gx() });
    checkUnlocks(); checkAchievements();
    if (gateAvailable()) emit('unlock', { kind: 'gate', stage: s.gate + 1 });
    return gain;
  }
  function gateAvailable() { return s.gate < GATE.length && s.galaxy >= GATE[s.gate].galaxy; }
  function gateCost() { return s.gate < GATE.length ? D.from(GATE[s.gate].cost) : null; }
  function buyGate() {
    if (!gateAvailable()) return false;
    const c = gateCost();
    if (c.gt(s.crystals)) return false;
    s.crystals = s.crystals.sub(c).max(ZERO);
    s.gate++; s.stats.gateEver = Math.max(s.stats.gateEver, s.gate);
    emit('gate', { stage: s.gate, name: GATE[s.gate - 1].name });
    if (s.gate === GATE.length && !s.completed) {
      s.completed = true; s.stats.completions++;
      s.stats.completionTime = s.stats.run; s.stats.completionPlay = s.stats.runPlay;
      const key = s.challenge || 'normal';
      if (s.stats.best[key] == null || s.stats.run < s.stats.best[key]) s.stats.best[key] = s.stats.run;
      if (s.challenge) s.stats.challengeDone = true;
      emit('ending', { time: s.stats.run, play: s.stats.runPlay, challenge: s.challenge, stats: stats() });
    } else if (gateAvailable()) emit('unlock', { kind: 'gate', stage: s.gate + 1 });
    checkAchievements();
    return true;
  }
  function catchComet() {
    if (!(s.comet.active > 0)) return null;
    s.stats.comets++;
    scheduleComet();
    const type = pickBuff();
    const b = addBuff(type);
    checkAchievements();
    return { type, ...BUFFS[type], ...b };
  }
  function buyShop(id) {
    const it = SHOP_BY_ID[id];
    if (!it) return false;
    const lvl = s.shop[id] || 0;
    if (lvl >= it.max) return false;
    const c = shopCost(it, lvl);
    if (s.stardust.lt(c)) return false;
    s.stardust = s.stardust.sub(c);
    s.shop[id] = lvl + 1;
    if (id === 'startDrones' && s.machines[0] < 10 * (lvl + 1)) { s.machines[0] = 10 * (lvl + 1); dirty(); checkUnlocks(); }
    emit('shop', { id, level: lvl + 1 });
    return true;
  }
  const offlineRate = () => OFFLINE_RATE + 0.1 * (s.shop.offlineRate || 0);
  const offlineCap = () => OFFLINE_CAP + 4 * 3600 * (s.shop.offlineCap || 0);
  function offline(seconds) {
    seconds = Math.max(0, +seconds || 0);
    const eff = Math.min(seconds, offlineCap());
    const at = s.challenge === 'notap' ? 0 : (s.shop.autoTap || 0);
    const rate = prodBase().add(at ? tapValue(s.upgrades, prodBase(), false).mul(at) : ZERO);
    const gain = rate.mul(eff * offlineRate());
    earn(gain);
    s.stats.offline += seconds; s.stats.run += seconds;
    if (seconds >= 60) s.stats.offlineReturns++;
    // buffs run out while away; the comet clock keeps its place
    for (const b of s.buffs) b.t -= seconds;
    s.buffs = s.buffs.filter(b => b.t > 0);
    if (s.comet.active > 0) scheduleComet();
    checkUnlocks(); checkAchievements();
    return { seconds, effective: eff, capped: seconds > eff, rate: offlineRate(), cap: offlineCap(), gain };
  }
  function canDaily(day) { return s.daily.last == null || day > s.daily.last; }
  function claimDaily(day) {          // day = integer local day number (e.g. Math.floor((Date.now()-tzOffset)/864e5))
    if (!canDaily(day)) return null;
    s.daily.streak = s.daily.last != null && day === s.daily.last + 1 ? s.daily.streak + 1 : 1;
    s.daily.last = day;
    s.daily.best = Math.max(s.daily.best, s.daily.streak);
    const k = Math.min(s.daily.streak, 7);
    const amount = prodBase().mul(300 * k).max(D.from(100 * k).mul(tapValue()));
    earn(amount);
    let buff = null;
    if (s.daily.streak % 7 === 0) buff = addBuff('frenzy');
    emit('daily', { streak: s.daily.streak, amount, buff: !!buff });
    checkAchievements();
    return { streak: s.daily.streak, amount, buff: buff ? 'frenzy' : null };
  }
  function continueEndless() {
    if (!s.completed) return false;
    s.endless = true;
    return true;
  }
  function newGamePlus(challenge = null) {
    if (!s.completed) return false;
    if (challenge && !CHALLENGES[challenge]) challenge = null;
    s.ng++; s.challenge = challenge;
    freshRun(s);
    s.stats.run = 0; s.stats.runPlay = 0; s.stats.completionTime = null; s.stats.completionPlay = null;
    dirty();
    emit('supernova', { gain: ZERO, galaxy: 1, info: gx(), ngplus: s.ng });
    checkAchievements();
    return true;
  }

  // ---- read helpers for the UI
  function machineInfo(id) {
    const i = typeof id === 'number' ? id : MACHINE_IDX[id];
    const m = MACHINES[i], c = getCache();
    const count = s.machines[i];
    return {
      ...m, index: i, count, visible: machineVisible(i), allowed: machineAllowed(i), cost: cost(i), canBuy: machineAllowed(i) && s.crystals.gte(cost(i)),
      prod: c.per[i], each: count ? c.per[i].div(count) : unitProd(i), next: nextMilestone(count), maxBuy: maxBuy(i),
    };
  }
  function unitProd(i) {            // production of the next unit (after buying 1)
    const mm = s.machines.slice(); mm[i]++;
    return calcProd(mm).per[i].sub(getCache().per[i]);
  }
  function prodIf(kind, id, n = 1) {   // hypothetical production after a purchase (for "+X/s" labels and the sim)
    if (kind === 'machine') { const mm = s.machines.slice(); mm[typeof id === 'number' ? id : MACHINE_IDX[id]] += n; return calcProd(mm).base; }
    if (kind === 'upgrade') return calcProd(s.machines, { ...s.upgrades, [id]: 1 }).base;
    return prodBase();
  }
  function machineIf(id, n = 1) {     // { machine, total } production per second after buying n more of machine id
    const i = typeof id === 'number' ? id : MACHINE_IDX[id];
    const mm = s.machines.slice(); mm[i] += n;
    const r = calcProd(mm);
    return { machine: r.per[i], total: r.base };
  }
  function tapIf(id) { return tapValue({ ...s.upgrades, [id]: 1 }, prodBase(), false); }
  function upgradeList() {
    return UPGRADES.filter(u => !s.upgrades[u.id] && upgradeVisible(u))
      .map(u => { const c = upgradeCost(u.id); return { ...u, cost: c, canBuy: s.crystals.gte(c) }; })
      .sort((a, b) => a.cost.cmp(b.cost));
  }
  function gateInfo() {
    return GATE.map((g, i) => ({ ...g, stage: i + 1, cost: D.from(g.cost), built: i < s.gate,
      available: i === s.gate && s.galaxy >= g.galaxy, locked: s.galaxy < g.galaxy,
      canBuy: i === s.gate && s.galaxy >= g.galaxy && s.crystals.gte(g.cost) }));
  }
  function shopList() {
    return SHOP.map(it => { const lvl = s.shop[it.id] || 0; return { ...it, level: lvl, maxed: lvl >= it.max,
      cost: lvl >= it.max ? null : shopCost(it, lvl), canBuy: lvl < it.max && s.stardust.gte(shopCost(it, lvl)) }; });
  }
  function achievementList() { return ACHIEVEMENTS.map(a => ({ id: a.id, icon: a.icon, name: a.name, desc: a.desc, done: !!s.achievements[a.id] })); }
  function stats() {
    return { ...s.stats, galaxy: s.galaxy, supernovasRun: s.supernovas, gate: s.gate, achievements: achCount(), ng: s.ng,
      stardustEarned: s.stardustEarned, prod: prod() };
  }
  function multipliers() {
    return { stardust: s.stardustEarned.mul(SD_POWER).add(1), achievements: 1 + ACH_POWER * achCount(), ng: Math.pow(2, s.ng),
      galaxy: gx(), frenzy: buffMult('frenzy'), tap: buffMult('tapstorm') };
  }
  function serialize() { return JSON.stringify(s); }

  checkUnlocks();
  return {
    get state() { return s; },
    onEvent(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    tick, tap, buy, buyUpgrade, canSupernova, novaBlock, supernova, pendingStardust, buyGate, gateAvailable, gateCost, catchComet, buyShop,
    offline, offlineRate, offlineCap, canDaily, claimDaily, continueEndless, newGamePlus, serialize,
    cheat, prod, prodBase, tapValue: () => tapValue().mul(cheat.tap), cost, maxBuy, upgradeCost, machineInfo, upgradeList, gateInfo, shopList,
    achievementList, stats, multipliers, galaxy: gx, prodIf, machineIf, tapIf, invalidate: dirty,
    cometActive: () => s.comet.active > 0, buffs: () => s.buffs.map(b => ({ ...b, ...BUFFS[b.type] })),
    // debug helpers (?debug=1)
    debug: {
      addCrystals(x) { earn(D.from(x)); checkUnlocks(); },
      addStardust(x) { s.stardust = s.stardust.add(x); s.stardustEarned = s.stardustEarned.add(x); dirty(); },
      setGalaxy(n) { s.galaxy = Math.max(1, n | 0); s.supernovas = Math.max(s.supernovas, s.galaxy - 1); dirty(); emit('supernova', { gain: ZERO, galaxy: s.galaxy, info: gx(), debug: true }); },
      spawnComet() { s.comet.active = COMET_TTL; emit('comet', { phase: 'spawn', ttl: COMET_TTL }); },
      complete() { s.gate = GATE.length - 1; s.galaxy = Math.max(s.galaxy, 7); const c = gateCost(); earn(c); return buyGate(); },
    },
  };
}
