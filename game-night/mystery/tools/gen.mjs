#!/usr/bin/env node
// Seeded level generator for "מי עשה את זה?" (offline, Node).
//   node gen.mjs --ship                 write ../levels.js with the 10 curated levels
//   node gen.mjs --bulk 1000 [--seed S] generate N levels in memory and print time / failure stats
//   node gen.mjs --one <n> <area> <maxLevel> <seed>   print one level as JSON
// Pipeline: floor plan (BSP rooms + L-shape perturbation) -> solution placement (thief rule) ->
// furniture -> clues added greedily (best deduction progress) until the deduction-only solver
// finishes -> redundant clues pruned -> uniqueness verified with the full solver.
import { AREAS, AREA_BY_KEY, FURNITURE, CAST, TREASURES, compile, analyze, solve, check, difficulty, clueText, thiefOf } from '../../mystery-logic.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// ---------------------------------------------------------------- rng
export function rngFrom(seed) {
  let a = (typeof seed === 'number' ? seed : [...String(seed)].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0, 1779033703)) >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = {
    next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: arr => arr[Math.floor(next() * arr.length)],
    shuffle: arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
    weighted: (arr, w) => { let s = 0; for (const x of arr) s += w(x); let t = next() * s; for (const x of arr) { t -= w(x); if (t <= 0) return x; } return arr[arr.length - 1]; },
  };
  return R;
}

// ---------------------------------------------------------------- floor plan
function contiguous(grid, n, id) {
  const cells = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (grid[r][c] === id) cells.push([r, c]);
  if (!cells.length) return false;
  const seen = new Set([cells[0].join()]), st = [cells[0]];
  while (st.length) {
    const [r, c] = st.pop();
    for (const [rr, cc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      if (rr < 0 || cc < 0 || rr >= n || cc >= n || grid[rr][cc] !== id || seen.has(rr + ',' + cc)) continue;
      seen.add(rr + ',' + cc); st.push([rr, cc]);
    }
  }
  return seen.size === cells.length;
}
export function floorPlan(rng, n, R, wobble = 1) {
  let rects = [{ r: 0, c: 0, h: n, w: n }];
  while (rects.length < R) {
    rects.sort((a, b) => b.h * b.w - a.h * a.w + (rng.next() - 0.5));
    const big = rects.find(x => x.h * x.w >= 4 && (x.h >= 2 || x.w >= 2));
    if (!big) break;
    rects = rects.filter(x => x !== big);
    const vertical = big.w > big.h ? true : big.h > big.w ? false : rng.next() < 0.5;
    if (vertical && big.w >= 2) {
      const k = rng.int(1, big.w - 1);
      rects.push({ r: big.r, c: big.c, h: big.h, w: k }, { r: big.r, c: big.c + k, h: big.h, w: big.w - k });
    } else {
      const k = rng.int(1, big.h - 1);
      rects.push({ r: big.r, c: big.c, h: k, w: big.w }, { r: big.r + k, c: big.c, h: big.h - k, w: big.w });
    }
  }
  const grid = Array.from({ length: n }, () => Array(n).fill(0));
  rects.forEach((x, i) => { for (let r = x.r; r < x.r + x.h; r++) for (let c = x.c; c < x.c + x.w; c++) grid[r][c] = i; });
  // perturb borders -> L / T shapes
  const moves = Math.round(n * 1.5 * wobble);
  for (let t = 0, done = 0; t < moves * 8 && done < moves; t++) {
    const r = rng.int(0, n - 1), c = rng.int(0, n - 1);
    const [rr, cc] = rng.pick([[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]);
    if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
    const from = grid[r][c], to = grid[rr][cc];
    if (from === to) continue;
    const size = grid.flat().filter(x => x === from).length;
    if (size <= 2) continue;
    grid[r][c] = to;
    if (!contiguous(grid, n, from)) { grid[r][c] = from; continue; }
    done++;
  }
  // renumber rooms in reading order
  const map = new Map();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (!map.has(grid[r][c])) map.set(grid[r][c], map.size); grid[r][c] = map.get(grid[r][c]); }
  return { grid, R: map.size };
}

// ---------------------------------------------------------------- profiles (difficulty knobs)
const W_EASY = { room: 6, roomNeg: 1, near: 4, nearNeg: 1, on: 4, onNeg: 0.5, edge: 3, corner: 2, rcorner: 1, row: 1, col: 1, dir: 1, same: 1, sameNeg: 0.5, empty: 0.5, nobodyOn: 0.5 };
const W_MED = { room: 3, roomNeg: 2, near: 3, nearNeg: 1.5, on: 3, onNeg: 1, edge: 2, corner: 1.5, rcorner: 2, row: 2, col: 2, dir: 2.5, same: 2, sameNeg: 1.5, empty: 1.5, nobodyOn: 1 };
const W_HARD = { room: 1.5, roomNeg: 3, near: 2.5, nearNeg: 2, on: 2, onNeg: 1.5, edge: 1.5, corner: 1, rcorner: 2.5, row: 2.5, col: 2.5, dir: 4, same: 3, sameNeg: 3, empty: 2, nobodyOn: 1.5 };
export function profileFor(n, maxLevel, extra = {}) {
  const R = { 4: [3, 4], 5: [4, 5], 6: [5, 6], 7: [5, 7], 8: [6, 8], 9: [7, 9] }[n];
  const weights = maxLevel <= 1 ? W_EASY : maxLevel <= 2 ? W_MED : W_HARD;
  return { n, R, maxLevel, minLevel: 1, weights, prune: true, density: 0.42, onBias: 0.35, sample: 24, ...extra };
}

// ---------------------------------------------------------------- level builder
function buildBase(rng, p, areaKey) {
  const area = AREA_BY_KEY[areaKey];
  const n = p.n;
  const R0 = Math.min(rng.int(p.R[0], p.R[1]), Object.keys(area.rooms).length);
  const { grid, R } = floorPlan(rng, n, R0, p.wobble ?? 1);
  const types = rng.shuffle(Object.keys(area.rooms)).slice(0, R);
  const rooms = types.map((t, i) => ({ id: i, type: t, name: area.rooms[t].name }));
  // [EXPAND] p.cast = {charKey: weight} → weighted pick without replacement (area-flavoured casts)
  let chars;
  if (p.cast) {
    const pool = CAST.map(c => c.key).filter(k => (p.cast[k] ?? 1) > 0);
    chars = [];
    while (chars.length < n - 1 && pool.length) { const k = rng.weighted(pool, x => p.cast[x] ?? 1); chars.push(k); pool.splice(pool.indexOf(k), 1); }
    rng.shuffle(chars);
  } else chars = rng.shuffle(CAST.map(c => c.key)).slice(0, n - 1);
  const suspects = chars.map((k, i) => ({ id: 's' + i, charKey: k }));
  const items = suspects.map(s => s.id).concat(['T']);
  // solution: one item per row / col, thief rule
  let solution = null;
  for (let t = 0; t < 300 && !solution; t++) {
    const cols = rng.shuffle([...Array(n).keys()]);
    const order = rng.shuffle(items.slice());
    const sol = {}; order.forEach((id, r) => { sol[id] = [r, cols[r]]; });
    const troom = grid[sol.T[0]][sol.T[1]];
    const inT = suspects.filter(s => grid[sol[s.id][0]][sol[s.id][1]] === troom).length;
    if (inT === 1) solution = sol;
  }
  if (!solution) return null;
  const occupied = new Set(items.map(id => solution[id].join()));
  // furniture
  const furniture = [];
  const taken = new Set();
  const roomCells = Array.from({ length: R }, () => []);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) roomCells[grid[r][c]].push([r, c]);
  const wallAt = (r, c, rr, cc) => rr < 0 || cc < 0 || rr >= n || cc >= n || grid[rr][cc] !== grid[r][c];
  const rotFor = (r, c) => {
    const opts = [];
    if (wallAt(r, c, r - 1, c)) opts.push(0); // wall to the north -> face south
    if (wallAt(r, c, r, c - 1)) opts.push(1);
    if (wallAt(r, c, r + 1, c)) opts.push(2);
    if (wallAt(r, c, r, c + 1)) opts.push(3);
    return opts.length ? opts[0] : rng.int(0, 3);
  };
  const add = (type, r, c) => { furniture.push({ type, r, c, block: FURNITURE[type].block, rot: rotFor(r, c) }); taken.add(r + ',' + c); };
  // walkables under some people (for "on" clues)
  for (const id of items) {
    if (rng.next() >= p.onBias) continue;
    const [r, c] = solution[id];
    const list = area.rooms[types[grid[r][c]]].furn.filter(f => !FURNITURE[f].block);
    if (list.length) add(rng.pick(list), r, c);
  }
  for (let q = 0; q < R; q++) {
    const list = area.rooms[types[q]].furn;
    const cells = rng.shuffle(roomCells[q].slice());
    const target = Math.max(1, Math.round(cells.length * p.density * (0.75 + rng.next() * 0.5)));
    let have = furniture.filter(f => grid[f.r][f.c] === q).length;
    const used = new Set(furniture.filter(f => grid[f.r][f.c] === q).map(f => f.type));
    for (const [r, c] of cells) {
      if (have >= target) break;
      if (taken.has(r + ',' + c)) continue;
      // prefer types not yet in this room; edge cells for big blocking items
      let opts = list.filter(f => !used.has(f));
      if (!opts.length) opts = list;
      if (occupied.has(r + ',' + c)) opts = opts.filter(f => !FURNITURE[f].block);
      if (!opts.length) continue;
      const type = rng.pick(opts);
      add(type, r, c); used.add(type); have++;
    }
  }
  const tkey = p.treasure || rng.pick(area.treasures);
  return { area: areaKey, n, rooms, cells: grid, furniture, suspects, treasure: { type: tkey }, clues: [], globals: [], solution };
}

function cluePool(level) {
  const C = compile(level), n = level.n, sol = level.solution;
  const pool = [];
  const P = id => sol[id][0] * n + sol[id][1];
  const types = [...new Set(level.furniture.map(f => f.type))];
  const typeCount = t => level.furniture.filter(f => f.type === t).length;
  const items = C.items;
  for (const id of items) {
    const p = P(id), r = sol[id][0], c = sol[id][1], q = C.room[p];
    const isT = id === 'T';
    const add = (w, cl) => pool.push({ w, cl: { who: id, ...cl } });
    if (!isT) add('room', { kind: 'room', room: q });
    for (let o = 0; o < C.R; o++) if (o !== q) add('roomNeg', { kind: 'room', room: o, neg: true });
    for (const t of C.near[p]) add('near', { kind: 'near', f: t });
    for (const t of types) if (!C.near[p].has(t)) add('nearNeg', { kind: 'near', f: t, neg: true });
    const fa = C.fAt[p];
    if (fa && !FURNITURE[fa.type].block) add('on', { kind: 'on', f: fa.type });
    for (const t of types) if (!FURNITURE[t].block && !(fa && fa.type === t)) add('onNeg', { kind: 'on', f: t, neg: true });
    if (r === 0) add('edge', { kind: 'edge', side: 'top' });
    if (r === n - 1) add('edge', { kind: 'edge', side: 'bottom' });
    if (c === 0) add('edge', { kind: 'edge', side: 'left' });
    if (c === n - 1) add('edge', { kind: 'edge', side: 'right' });
    if ((r === 0 || r === n - 1) && (c === 0 || c === n - 1)) add('corner', { kind: 'corner' });
    if (C.rcorner[p]) add('rcorner', { kind: 'rcorner', room: q });
    for (const t of types) if (typeCount(t) === 1) {
      const f = level.furniture.find(x => x.type === t);
      if (f.r === r && f.c !== c) add('row', { kind: 'row', f: t });
      if (f.c === c && f.r !== r) add('col', { kind: 'col', f: t });
    }
    if (!isT) for (const o of items) {
      if (o === id) continue;
      const [ro, co] = sol[o];
      add('dir', { kind: 'dir', d: r < ro ? 'N' : 'S', other: o });
      add('dir', { kind: 'dir', d: c > co ? 'E' : 'W', other: o });
      if (o !== 'T') {
        const same = C.room[P(o)] === q;
        add(same ? 'same' : 'sameNeg', { kind: 'same', other: o, ...(same ? {} : { neg: true }) });
      }
    }
  }
  // globals
  const occ = new Set(items.map(id => C.room[P(id)]));
  const emptyCount = C.R - occ.size;
  if (C.R >= 4 && emptyCount <= 3) pool.push({ w: 'empty', global: true, cl: { kind: 'empty', count: emptyCount } });
  for (const t of types) {
    if (FURNITURE[t].block) continue;
    if (level.suspects.some(s => { const f = C.fAt[P(s.id)]; return f && f.type === t; })) continue;
    pool.push({ w: 'nobodyOn', global: true, cl: { kind: 'nobodyOn', f: t } });
  }
  return pool;
}

const capOf = id => (id === 'T' ? 1 : 2);
function sameClue(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

export function generateLevel(seed, p, areaKey, opts = {}) {
  const rng = rngFrom(seed);
  const maxAttempts = opts.maxAttempts || 30;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const level = buildBase(rng, p, areaKey);
    if (!level) continue;
    const pool = cluePool(level).filter(x => (p.weights[x.w] || 0) > 0);
    const counts = {};
    let globalsUsed = 0, stalls = 0, ok = false;
    // greedy phase uses a cheap deduction level; pruning then uses the full level cap (makes hard puzzles)
    const buildLevel = Math.min(p.maxLevel, p.buildLevel || 2);
    const usable = x => x.global ? globalsUsed < 1 : (counts[x.cl.who] || 0) < capOf(x.cl.who);
    for (let step = 0; step < 3 * level.n + 4; step++) {
      const a = analyze(level, { maxLevel: buildLevel, trace: false });
      if (a.solved) { ok = true; break; }
      const avail = pool.filter(x => usable(x) && !(x.global ? level.globals : level.clues).some(y => sameClue(y, x.cl)));
      if (!avail.length) break;
      const tried = new Set();
      let best = null, bestScore = -1;
      for (let k = 0; k < p.sample && tried.size < avail.length; k++) {
        const x = rng.weighted(avail, y => (tried.has(y) ? 0 : p.weights[y.w]) || 0.0001);
        if (tried.has(x)) continue;
        tried.add(x);
        const arr = x.global ? level.globals : level.clues;
        arr.push(x.cl);
        const b = analyze(level, { maxLevel: buildLevel, trace: false });
        arr.pop();
        if (b.contradiction) continue; // should never happen (sound deductions)
        const gain = (a.remaining - b.remaining) + (b.solved ? 1000 : 0);
        const score = gain * Math.sqrt(p.weights[x.w]) * (0.6 + 0.8 * rng.next());
        if (score > bestScore) { bestScore = score; best = x; }
      }
      if (!best || bestScore <= 0) {
        if (++stalls > 4) break;
        best = rng.weighted(avail, y => p.weights[y.w] || 0.0001);
      }
      (best.global ? level.globals : level.clues).push(best.cl);
      if (best.global) globalsUsed++; else counts[best.cl.who] = (counts[best.cl.who] || 0) + 1;
    }
    if (!ok) continue;
    if (p.prune) {
      for (const which of p.requireGlobal ? ['clues'] : ['globals', 'clues']) {
        const arr = level[which];
        for (const i of rng.shuffle([...arr.keys()]).sort((x, y) => y - x)) {
          const [rm] = arr.splice(i, 1);
          if (!analyze(level, { maxLevel: p.maxLevel, trace: false }).solved) arr.splice(i, 0, rm);
        }
      }
    }
    // order clues by suspect for display
    const order = compile(level).idx;
    level.clues.sort((x, y) => order[x.who] - order[y.who]);
    const s = solve(level);
    if (s.solutions !== 1) continue;
    const d = difficulty(level);
    if (d.level < p.minLevel || d.level > p.maxLevel) continue;
    if (p.requireGlobal && !level.globals.length) continue;
    if (p.minClues && level.clues.length + level.globals.length < p.minClues) continue;
    if (p.accept && !p.accept(level, d)) continue;
    level.difficulty = d;
    return { level, attempts: attempt };
  }
  return { level: null, attempts: maxAttempts };
}

// ---------------------------------------------------------------- titles
const TITLE_FORMS = [
  (t, g) => `מי לקח את ${t}?`,
  (t, g) => `${t} ${g === 'f' ? 'נעלמה' : 'נעלם'}!`,
  (t, g) => `איפה ${t}?`,
  (t, g) => `תעלומת ${t}`,
];
function titleFor(level, rng) {
  const t = TREASURES[level.treasure.type];
  return rng.pick(TITLE_FORMS)(t.def, t.g);
}

// ---------------------------------------------------------------- curated set
// n, area, deduction level cap, extra knobs, seed base
export const CURATED = [
  { n: 4, area: 'grandma', maxLevel: 1, extra: { R: [3, 3], prune: false, weights: { room: 6, on: 4, near: 3, edge: 2 }, tutorial: true } },
  { n: 4, area: 'grandma', maxLevel: 1, extra: { R: [4, 4] } },
  { n: 5, area: 'grandma', maxLevel: 1, extra: { R: [4, 4] } },
  { n: 5, area: 'grandma', maxLevel: 2, extra: { R: [5, 5], minLevel: 2 } },
  { n: 5, area: 'forest', maxLevel: 2, extra: { R: [4, 5], minLevel: 2 } },
  { n: 6, area: 'forest', maxLevel: 2, extra: { R: [5, 6], minLevel: 2, requireGlobal: true } },
  { n: 6, area: 'forest', maxLevel: 3, extra: { R: [5, 6], minLevel: 3 } },
  { n: 6, area: 'beach', maxLevel: 3, extra: { R: [5, 6], minLevel: 3, requireGlobal: true } },
  { n: 7, area: 'beach', maxLevel: 3, extra: { R: [6, 7], minLevel: 3 } },
  { n: 7, area: 'beach', maxLevel: 4, extra: { R: [6, 7], minLevel: 4, requireGlobal: true } },
];

function variety(level) { return new Set(level.clues.map(c => c.kind + (c.neg ? '-' : ''))).size + (level.globals.length ? 1 : 0); }

export function buildCurated(seedBase = 'mystery-v62') {
  const out = [];
  const usedChars = [];
  CURATED.forEach((cfg, i) => {
    const p = profileFor(cfg.n, cfg.maxLevel, cfg.extra);
    // try several seeds, keep the one with the most varied clues (and no repeated cast if possible)
    let best = null, bestScore = -1;
    for (let k = 0; k < 40; k++) {
      const { level } = generateLevel(`${seedBase}-${i}-${k}`, p, cfg.area);
      if (!level) continue;
      const clueN = level.clues.length + level.globals.length;
      let score = variety(level) * 3 - Math.abs(clueN - (cfg.n + 1)) + (level.globals.length ? 1 : 0);
      if (cfg.extra.tutorial) score = 10 - Math.abs(clueN - 4) * 3 - level.clues.filter(c => c.neg || c.kind === 'dir').length * 5;
      if (score > bestScore) { bestScore = score; best = level; }
    }
    if (!best) throw new Error('curated level ' + (i + 1) + ' failed');
    best.id = i + 1;
    best.title = TITLE_FORMS[i % TITLE_FORMS.length](TREASURES[best.treasure.type].def, TREASURES[best.treasure.type].g);
    if (cfg.extra.tutorial) best.tutorial = true;
    out.push(best);
  });
  return out;
}

function serialize(levels) {
  const keys = ['id', 'area', 'n', 'title', 'tutorial', 'difficulty', 'rooms', 'cells', 'furniture', 'suspects', 'treasure', 'clues', 'globals', 'solution'];
  const lines = levels.map(l => {
    const o = {}; for (const k of keys) if (l[k] !== undefined) o[k] = l[k];
    return '  ' + JSON.stringify(o);
  });
  return `// Generated by mystery/tools/gen.mjs (node gen.mjs --ship). Hand-reviewed. Do not edit by hand –
// regenerate, or edit carefully and re-run the checks (unique + deducible).
export const LEVELS = [\n${lines.join(',\n')}\n];\n`;
}

// ---------------------------------------------------------------- [EXPAND] 1000 levels in 10 areas
// node gen.mjs --all [--v 62] [--only area] [--count 100]
//   writes ../levels.js (small index: areas, ids, sizes, chunk loader) + ../levels/<area>-<k>.js (25 levels each).
//   Levels 1–10 are copied verbatim from tools/curated.json (the hand-reviewed first levels: saves stay valid).
export const AREA_ORDER = ['grandma', 'forest', 'beach', 'camp', 'farm', 'restaurant', 'museum', 'ship', 'castle', 'space'];
export const PER_AREA = 100, CHUNK = 25;
// area-flavoured casts: these characters are 4× more likely in that area
const AREA_CAST = {
  grandma: ['char2', 'char3', 'char16', 'char0', 'char4', 'char9', 'char10', 'char13', 'char33'],
  forest: ['char3', 'char6', 'char7', 'char12', 'char13', 'char14', 'char26', 'char33'],
  beach: ['char4', 'char5', 'char8', 'char11', 'char15', 'char17', 'char19', 'char30'],
  camp: ['char27', 'char32', 'char11', 'char4', 'char5', 'char30', 'char31', 'char8', 'char1'],
  farm: ['char20', 'char31', 'char7', 'char9', 'char16', 'char30', 'char2', 'char0'],
  restaurant: ['char18', 'char6', 'char13', 'char10', 'char17', 'char33', 'char1', 'char26'],
  museum: ['char25', 'char26', 'char12', 'char3', 'char14', 'char22', 'char33', 'char10'],
  ship: ['char15', 'char19', 'char24', 'char32', 'char5', 'char11', 'char30', 'char17'],
  castle: ['char22', 'char23', 'char21', 'char14', 'char24', 'char27', 'char2', 'char16'],
  space: ['char29', 'char28', 'char12', 'char25', 'char1', 'char8', 'char30', 'char27'],
};
const AT = { grandma: 'בבית סבתא', forest: 'באחוזת היער', beach: 'בחוף הים', camp: 'במחנה הקיץ', farm: 'בחווה', restaurant: 'במסעדה',
  museum: 'במוזיאון', ship: 'על ספינת הפיראטים', castle: 'בטירה', space: 'בתחנת החלל' };
const hash01 = (...a) => { let h = 2166136261; for (const ch of a.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
/** Difficulty plan for position j (0..99) of area ai (0..9): grid size + deduction technique band. */
export function planFor(ai, j) {
  const t = ai / (AREA_ORDER.length - 1), u = j / (PER_AREA - 1);
  let d = 0.04 + 0.52 * t + 0.42 * u;
  const k = j % 10;
  if (j === 0) d -= 0.1;                      // a gentle first case in every new area
  if (k === 4) d -= 0.14; else if (k === 7) d -= 0.07; else if (k === 9) d += 0.07;   // breathers + a "boss" every 10
  d += (hash01('d', ai, j) - 0.5) * 0.12;
  d = Math.max(0, Math.min(1, d));
  const n = d < 0.12 ? 4 : d < 0.3 ? 5 : d < 0.52 ? 6 : d < 0.74 ? 7 : 8;
  let tech = d < 0.18 ? 1 : d < 0.42 ? 2 : d < 0.68 ? 3 : 4;
  tech = Math.min(tech, n <= 4 ? 2 : n === 5 ? 3 : 4);
  tech = Math.max(tech, n >= 8 ? 3 : n >= 7 ? 2 : 1);
  return { d: +d.toFixed(3), n, tech };
}
const KINDS = ['room', 'roomNeg', 'near', 'nearNeg', 'on', 'onNeg', 'edge', 'corner', 'rcorner', 'row', 'col', 'dir', 'same', 'sameNeg', 'empty', 'nobodyOn'];
const THEMES = [['room', 'roomNeg'], ['near', 'nearNeg'], ['dir'], ['same', 'sameNeg'], ['on', 'onNeg', 'nobodyOn'], ['row', 'col'], ['edge', 'corner', 'rcorner'], ['empty']];
function profileForPlan(areaKey, ai, j, plan, treasure) {
  const r = rngFrom(`prof-${areaKey}-${j}`);
  const base = profileFor(plan.n, plan.tech, { minLevel: plan.tech });
  // clue mix: jitter every weight and give each level a "theme" (2 boosted clue families) → neighbours feel different
  const w = {};
  for (const k of KINDS) w[k] = (base.weights[k] || 0) * (0.45 + r.next() * 1.1);
  const th = r.shuffle(THEMES.slice()).slice(0, 2);
  for (const fam of th) for (const k of fam) w[k] = (w[k] || 0.5) * 2.4;
  const R = base.R.slice();
  if (r.next() < 0.35) R[1] = Math.min(R[1] + 1, plan.n + 1);       // sometimes more, smaller rooms
  else if (r.next() < 0.3) R[0] = Math.max(2, R[0] - 1);           // sometimes fewer, bigger rooms
  const cast = {}; for (const c of CAST) cast[c.key] = 1;
  for (const k of AREA_CAST[areaKey] || []) cast[k] = 4;
  return { ...base, weights: w, R, wobble: 0.5 + r.next() * 1.2, density: 0.32 + r.next() * 0.18, onBias: 0.2 + r.next() * 0.3,
    requireGlobal: plan.tech >= 2 && r.next() < 0.18, cast, treasure, theme: th.map(f => f[0]) };
}
const TITLES = [
  (t, g, at) => `מי לקח את ${t}?`,
  (t, g, at) => `${t} ${g === 'f' ? 'נעלמה' : 'נעלם'}!`,
  (t, g, at) => `איפה ${t}?`,
  (t, g, at) => `תעלומת ${t}`,
  (t, g, at) => `גניבה ${at}!`,
  (t, g, at) => `${t} ${g === 'f' ? 'נעלמה' : 'נעלם'} ${at}`,
  (t, g, at) => `מי חטף את ${t}?`,
  (t, g, at) => `החיפוש אחר ${t}`,
  (t, g, at) => `בהלה ${at}!`,
  (t, g, at) => `הגנב של ${t}`,
  (t, g, at) => `${t} ${g === 'f' ? 'נעלמה' : 'נעלם'} שוב!`,
  (t, g, at) => `בלש ${at}`,
  (t, g, at) => `לילה ${at}`,
  (t, g, at) => `הסוד של ${t}`,
];
export function buildAll({ count = PER_AREA, only = null, seed = 'exp-v1', curated = [], log = () => {} } = {}) {
  const out = {};             // area -> levels (in play order)
  let nextId = 11;
  for (let ai = 0; ai < AREA_ORDER.length; ai++) {
    const areaKey = AREA_ORDER[ai];
    const area = AREA_BY_KEY[areaKey];
    const list = curated.filter(l => l.area === areaKey).sort((a, b) => a.id - b.id);
    const tr = rngFrom(`${seed}-treasure-${areaKey}`);
    let bag = [], lastT = list.length ? list[list.length - 1].treasure.type : null;
    const recentTitles = list.map(l => l.title);
    let lastTitleForm = -1;
    for (let j = list.length; j < count; j++) {
      const id = nextId++;
      if (only && only !== areaKey) continue;
      // treasure: shuffled bag per round, never the same as the previous level
      if (!bag.length) { bag = tr.shuffle(area.treasures.slice()); if (bag[0] === lastT && bag.length > 1) bag.push(bag.shift()); }
      const treasure = bag.shift(); lastT = treasure;
      const plan = planFor(ai, j);
      const p = profileForPlan(areaKey, ai, j, plan, treasure);
      let level = null;
      for (let k = 0; k < 24 && !level; k++) {
        // later retries: plain weights (no theme), then a looser band, then any room count – the run never stalls
        let pk = p;
        if (k >= 4) pk = { ...p, weights: profileFor(plan.n, plan.tech).weights, requireGlobal: false };
        if (k >= 10) pk = { ...pk, minLevel: Math.max(1, plan.tech - 1) };
        if (k >= 16) pk = { ...pk, R: profileFor(plan.n, plan.tech).R, wobble: 1 };
        level = generateLevel(`${seed}-${areaKey}-${j}-${k}`, pk, areaKey).level;
      }
      if (!level) throw new Error(`failed ${areaKey} #${j + 1} ${JSON.stringify(plan)}`);
      level.id = id;
      // title: rotate the forms, never repeat the previous form or a recent title
      const T = TREASURES[treasure];
      const seen = new Set(recentTitles.slice(-12));
      const order = rngFrom(`${seed}-title-${areaKey}-${j}`).shuffle([...TITLES.keys()]);
      let title = null;
      for (const f of order) {
        if (f === lastTitleForm) continue;
        if (f === 10 && !recentTitles.some(x => x.includes(T.def))) continue;   // "… שוב!" only after it went missing before
        const cand = TITLES[f](T.def, T.g, AT[areaKey]);
        if (seen.has(cand)) continue;
        title = cand; lastTitleForm = f; break;
      }
      level.title = title || `תיק מספר ${j + 1}`;
      recentTitles.push(level.title);
      list.push(level);
      log(`${areaKey} #${j + 1} id=${id} n=${level.n} tech=${level.difficulty.level}/${plan.tech} clues=${level.clues.length}+${level.globals.length} "${level.title}"`);
    }
    out[areaKey] = list;
  }
  return out;
}
function serializeChunk(levels) {
  const keys = ['id', 'area', 'n', 'title', 'tutorial', 'coop', 'difficulty', 'rooms', 'cells', 'furniture', 'suspects', 'treasure', 'clues', 'globals', 'solution'];
  const lines = levels.map(l => {
    const o = {}; for (const k of keys) if (l[k] !== undefined) o[k] = l[k];
    if (o.difficulty) o.difficulty = { level: o.difficulty.level, score: o.difficulty.score };
    return JSON.stringify(o);
  });
  return `// Generated by mystery/tools/gen.mjs --all. Every level: unique solution + solvable by pure deduction.\nexport default [\n${lines.join(',\n')}\n];\n`;
}
function serializeIndex(byArea, v) {
  const areas = AREA_ORDER.map(k => {
    const ls = byArea[k] || [];
    // ids as [from, to] runs (levels 1–10 keep their old ids, so saves stay valid)
    const runs = [];
    for (const l of ls) { const last = runs[runs.length - 1]; if (last && last[1] + 1 === l.id) last[1] = l.id; else runs.push([l.id, l.id]); }
    return `  { key: '${k}', ids: ${JSON.stringify(runs)}, n: '${ls.map(l => l.n).join('')}' }`;
  });
  return `// Generated by mystery/tools/gen.mjs --all – level index (small; the levels themselves load per chunk on demand).
// AREAS[a].ids = [from,to] id runs in play order, AREAS[a].n = grid size per level (one digit each).
// Level j (0-based, play order) of an area lives in mystery/levels/<area>-<floor(j/${CHUNK})>.js.
const V = '?v=${v}';
export const CHUNK = ${CHUNK};
export const AREAS = [
${areas.join(',\n')}
];
for (const a of AREAS) { const ids = []; for (const [x, y] of a.ids) for (let i = x; i <= y; i++) ids.push(i); a.ids = ids; }
/** Flat play order: [{id, area, ai, j, n}] */
export const ORDER = AREAS.flatMap((a, ai) => a.ids.map((id, j) => ({ id, area: a.key, ai, j, n: +a.n[j] })));
export const BY_ID = new Map(ORDER.map(o => [o.id, o]));
const chunks = new Map();
/** Promise of the level objects of one chunk (cached). */
export function loadChunk(area, k) {
  const key = area + '-' + k;
  if (!chunks.has(key)) {
    const p = import(\`./levels/\${key}.js\${V}\`).then(m => m.default);
    p.catch(() => chunks.delete(key));
    chunks.set(key, p);
  }
  return chunks.get(key);
}
/** Promise of the full level object with this id (null if unknown). */
export async function loadLevel(id) {
  const o = BY_ID.get(+id);
  if (!o) return null;
  const list = await loadChunk(o.area, Math.floor(o.j / CHUNK));
  return list.find(l => l.id === o.id) || null;
}
`;
}

// ---------------------------------------------------------------- [COOP] separate, harder pool for a future co-op mode
// node gen.mjs --coop [--count 300] [--seed coop-v1] [--v 64]
//   writes ../coop/index.js (small index + loader) and ../coop/<k>.js (25 levels each). The solo game never imports these.
//   ids are strings 'c1'..'c300' – they can never collide with the numeric solo ids 1..1000 (saves are keyed by id).
//   Sizes 7–9 (mostly 8 and 9), deduction band 3–4 (mostly 4 = needs a "what if" step), all 10 areas (30 each, interleaved).
export const COOP_CHUNK = 25;
export function coopPlan(i, count = 300) {
  const u = hash01('coop-n', i), w = hash01('coop-t', i);
  const n = u < 0.1 ? 7 : u < 0.5 ? 8 : 9;                 // 10% 7×7, 40% 8×8, 50% 9×9
  const tech = n === 7 ? 4 : w < 0.25 ? 3 : 4;             // 7×7 is always band 4; bigger boards 75% band 4
  return { n, tech, area: AREA_ORDER[i % AREA_ORDER.length] };
}
export function buildCoop({ count = 300, seed = 'coop-v1', log = () => {}, avoid = new Set() } = {}) {
  const out = [];
  const bags = {}, lastT = {}, recentTitles = {}, lastForm = {};
  const fp = l => JSON.stringify([l.cells, l.solution]);
  for (let i = 0; i < count; i++) {
    const plan = coopPlan(i, count), areaKey = plan.area, area = AREA_BY_KEY[areaKey], ai = AREA_ORDER.indexOf(areaKey);
    const j = Math.floor(i / AREA_ORDER.length);
    const tr = (bags[areaKey] ||= { rng: rngFrom(`${seed}-treasure-${areaKey}`), bag: [] });
    if (!tr.bag.length) { tr.bag = tr.rng.shuffle(area.treasures.slice()); if (tr.bag[0] === lastT[areaKey] && tr.bag.length > 1) tr.bag.push(tr.bag.shift()); }
    const treasure = tr.bag.shift(); lastT[areaKey] = treasure;
    const p = profileForPlan(areaKey, ai, 1000 + j, plan, treasure);
    let level = null, tries = 0;
    for (let k = 0; k < 24 && !level; k++) {
      let pk = p;
      if (k >= 4) pk = { ...pk, weights: profileFor(plan.n, plan.tech).weights, requireGlobal: false };
      if (k >= 16) pk = { ...pk, R: profileFor(plan.n, plan.tech).R, wobble: 1 };
      tries++;
      const g = generateLevel(`${seed}-${i}-${k}`, pk, areaKey).level;
      if (g && !avoid.has(fp(g))) level = g;
    }
    if (!level) throw new Error(`coop failed #${i + 1} ${JSON.stringify(plan)}`);
    avoid.add(fp(level));
    level.id = 'c' + (i + 1);
    level.coop = true;
    const T = TREASURES[treasure];
    const rt = (recentTitles[areaKey] ||= []);
    const order = rngFrom(`${seed}-title-${i}`).shuffle([...TITLES.keys()]);
    let title = null;
    for (const f of order) {
      if (f === lastForm[areaKey] || f === 10) continue;
      const cand = TITLES[f](T.def, T.g, AT[areaKey]);
      if (rt.slice(-8).includes(cand)) continue;
      title = cand; lastForm[areaKey] = f; break;
    }
    level.title = title || `תיק משותף ${i + 1}`;
    rt.push(level.title);
    out.push(level);
    log(`coop #${i + 1} ${level.id} ${areaKey} n=${level.n} tech=${level.difficulty.level}/${plan.tech} clues=${level.clues.length}+${level.globals.length} tries=${tries} "${level.title}"`);
  }
  return out;
}
function serializeCoopIndex(levels, v) {
  return `// Generated by mystery/tools/gen.mjs --coop – CO-OP level pool index (NOT used by the solo game).
// ${levels.length} levels, ids 'c1'..'c${levels.length}' (strings, so they never collide with the numeric solo ids 1..1000).
// LIST[i] = [id, area, n, deductionLevel]; level i (0-based) lives in mystery/coop/<floor(i/${COOP_CHUNK})>.js (default export = array).
const V = '?v=${v}';
export const CHUNK = ${COOP_CHUNK};
export const LIST = [
${levels.map(l => `  ['${l.id}','${l.area}',${l.n},${l.difficulty.level}]`).join(',\n')}
];
export const BY_ID = new Map(LIST.map((x, i) => [x[0], i]));
const chunks = new Map();
export function loadChunk(k) {
  if (!chunks.has(k)) { const p = import(\`./\${k}.js\${V}\`).then(m => m.default); p.catch(() => chunks.delete(k)); chunks.set(k, p); }
  return chunks.get(k);
}
/** Promise of the full co-op level object ('c17' or 17), or null. */
export async function loadLevel(id) {
  const i = BY_ID.get(typeof id === 'number' || /^\\d+$/.test(id) ? 'c' + id : String(id));
  if (i == null) return null;
  const list = await loadChunk(Math.floor(i / CHUNK));
  return list.find(l => l.id === LIST[i][0]) || null;
}
`;
}

// ---------------------------------------------------------------- CLI
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const here = dirname(fileURLToPath(import.meta.url));
  if (args[0] === '--ship') {
    // [EXPAND] levels.js is now the 1000-level index (see --all). The 10 hand-reviewed first levels are frozen in
    // tools/curated.json (built by buildCurated('mystery-v62') with the original 12-character cast / 3 areas; the
    // bigger cast and treasure lists change its random picks, so it is no longer re-run). --ship just prints them.
    const { readFileSync } = await import('node:fs');
    const levels = JSON.parse(readFileSync(join(here, 'curated.json'), 'utf8'));
    for (const l of levels) {
      console.log(`#${l.id} ${l.area} n=${l.n} rooms=${l.rooms.length} clues=${l.clues.length}+${l.globals.length} diff=${JSON.stringify(l.difficulty)} "${l.title}"`);
      for (const c of [...l.clues, ...l.globals]) console.log('    ' + clueText(l, c));
    }
  } else if (args[0] === '--bulk') {
    const total = +(args[1] || 1000);
    const seed = args.includes('--seed') ? args[args.indexOf('--seed') + 1] : 'bulk';
    const areas = AREAS.map(a => a.key);
    const stats = { ok: 0, fail: 0, attempts: 0, byN: {}, byLevel: {}, maxMs: 0, clues: 0 };
    const t0 = Date.now();
    for (let i = 0; i < total; i++) {
      const f = i / total;
      const n = f < 0.04 ? 4 : f < 0.2 ? 5 : f < 0.45 ? 6 : f < 0.75 ? 7 : 8;
      const maxLevel = f < 0.1 ? 1 : f < 0.4 ? 2 : f < 0.7 ? 3 : 4;
      // difficulty band: the level must really NEED technique `maxLevel` (minLevel = maxLevel), so the 1000-level
      // curve doesn't fall back to easy puzzles; --loose keeps the old "cap only" behaviour
      const p = profileFor(n, maxLevel, args.includes('--loose') ? {} : { minLevel: maxLevel });
      const t1 = Date.now();
      // a strict band can miss with one seed: retry with a derived seed (still deterministic)
      let level = null, attempts = 0;
      for (let k = 0; k < 4 && !level; k++) {
        const g = generateLevel(k ? `${seed}-${i}-r${k}` : `${seed}-${i}`, p, areas[Math.floor(i / 10) % 3]);
        level = g.level; attempts += g.attempts;
      }
      const ms = Date.now() - t1;
      stats.attempts += attempts;
      const b = (stats.byN[n] ||= { ok: 0, fail: 0, ms: 0, clues: 0 });
      b.ms += ms;
      if (ms > stats.maxMs) stats.maxMs = ms;
      if (!level) { stats.fail++; b.fail++; continue; }
      stats.ok++; b.ok++; b.clues += level.clues.length + level.globals.length;
      stats.byLevel[level.difficulty.level] = (stats.byLevel[level.difficulty.level] || 0) + 1;
      if (args.includes('--verify')) {
        const ch = check(level, level.solution);
        if (!ch.ok || !thiefOf(level, level.solution)) throw new Error('bad level ' + i);
        // independent re-checks: exactly one solution, and pure deduction (no guessing) reaches it
        const sv = solve(level);
        if (sv.solutions !== 1) throw new Error('not unique ' + i);
        const an = analyze(level, { maxLevel: 4, trace: false });
        if (!an.solved) throw new Error('not deducible ' + i);
        if (!args.includes('--loose') && level.difficulty.level !== maxLevel) throw new Error('band miss ' + i);
      }
      if ((i + 1) % 100 === 0) process.stderr.write(`${i + 1}/${total} ${(Date.now() - t0) / 1000}s\n`);
    }
    stats.totalSec = (Date.now() - t0) / 1000;
    for (const k in stats.byN) { const b = stats.byN[k]; b.avgMs = Math.round(b.ms / (b.ok + b.fail)); b.avgClues = +(b.clues / Math.max(1, b.ok)).toFixed(1); delete b.ms; delete b.clues; }
    console.log(JSON.stringify(stats, null, 1));
  } else if (args[0] === '--all') {
    const { readFileSync, mkdirSync, existsSync } = await import('node:fs');
    const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
    const curated = JSON.parse(readFileSync(join(here, 'curated.json'), 'utf8'));
    const t0 = Date.now();
    const only = opt('--only', null);
    const byArea = buildAll({ count: +opt('--count', PER_AREA), only, curated, log: s => process.stderr.write(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}\n`) });
    const dir = join(here, '..', 'levels');
    if (!existsSync(dir)) mkdirSync(dir);
    let bytes = 0;
    for (const k of AREA_ORDER) {
      const ls = byArea[k]; if (!ls || (only && only !== k)) continue;
      for (let c = 0; c * CHUNK < ls.length; c++) {
        const txt = serializeChunk(ls.slice(c * CHUNK, (c + 1) * CHUNK));
        writeFileSync(join(dir, `${k}-${c}.js`), txt); bytes += txt.length;
      }
    }
    if (!only) writeFileSync(join(here, '..', 'levels.js'), serializeIndex(byArea, opt('--v', '64')));
    console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s, chunk bytes ${bytes}`);
  } else if (args[0] === '--coop') {
    const { mkdirSync, existsSync, readFileSync, readdirSync } = await import('node:fs');
    const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
    const t0 = Date.now();
    // never reproduce a solo puzzle (same floor plan + solution)
    const avoid = new Set();
    const ldir = join(here, '..', 'levels');
    for (const f of readdirSync(ldir)) { const m = await import(join(ldir, f)); for (const l of m.default) avoid.add(JSON.stringify([l.cells, l.solution])); }
    const levels = buildCoop({ count: +opt('--count', 300), seed: opt('--seed', 'coop-v1'), avoid, log: s => process.stderr.write(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}\n`) });
    const dir = join(here, '..', 'coop');
    if (!existsSync(dir)) mkdirSync(dir);
    let bytes = 0;
    for (let c = 0; c * COOP_CHUNK < levels.length; c++) {
      const txt = serializeChunk(levels.slice(c * COOP_CHUNK, (c + 1) * COOP_CHUNK)).replace('--all.', '--coop (CO-OP pool, not used by the solo game).');
      writeFileSync(join(dir, `${c}.js`), txt); bytes += txt.length;
    }
    writeFileSync(join(dir, 'index.js'), serializeCoopIndex(levels, opt('--v', '64')));
    console.log(`coop done in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${levels.length} levels, chunk bytes ${bytes}`);
  } else if (args[0] === '--one') {
    const [n, area, ml, seed] = args.slice(1);
    const { level } = generateLevel(seed, profileFor(+n, +ml), area);
    console.log(JSON.stringify(level));
  } else {
    console.log('usage: node gen.mjs --ship | --all | --coop [--count 300] | --bulk N [--seed S] [--verify] [--loose] | --one n area maxLevel seed');
  }
}
