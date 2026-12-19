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
  const R = { 4: [3, 4], 5: [4, 5], 6: [5, 6], 7: [5, 7], 8: [6, 8] }[n];
  const weights = maxLevel <= 1 ? W_EASY : maxLevel <= 2 ? W_MED : W_HARD;
  return { n, R, maxLevel, minLevel: 1, weights, prune: true, density: 0.42, onBias: 0.35, sample: 24, ...extra };
}

// ---------------------------------------------------------------- level builder
function buildBase(rng, p, areaKey) {
  const area = AREA_BY_KEY[areaKey];
  const n = p.n;
  const R0 = rng.int(p.R[0], p.R[1]);
  const { grid, R } = floorPlan(rng, n, R0, p.wobble ?? 1);
  const types = rng.shuffle(Object.keys(area.rooms)).slice(0, R);
  const rooms = types.map((t, i) => ({ id: i, type: t, name: area.rooms[t].name }));
  const chars = rng.shuffle(CAST.map(c => c.key)).slice(0, n - 1);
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
  const tkey = rng.pick(area.treasures);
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

// ---------------------------------------------------------------- CLI
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const here = dirname(fileURLToPath(import.meta.url));
  if (args[0] === '--ship') {
    const levels = buildCurated(args[1] || 'mystery-v62');
    writeFileSync(join(here, '..', 'levels.js'), serialize(levels));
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
  } else if (args[0] === '--one') {
    const [n, area, ml, seed] = args.slice(1);
    const { level } = generateLevel(seed, profileFor(+n, +ml), area);
    console.log(JSON.stringify(level));
  } else {
    console.log('usage: node gen.mjs --ship | --bulk N [--seed S] [--verify] [--loose] | --one n area maxLevel seed');
  }
}
