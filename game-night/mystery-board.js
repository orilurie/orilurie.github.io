// "מי עשה את זה?" – flat top-down board (DOM + SVG walls) [SIMPLE-UI, v68]
// Replaces the three.js board (mystery-scene.js, still in the repo but no longer loaded). Same API as before, so the
// UI (mystery-ui.js) and the co-op mode (mystery-coop.js) did not have to change their calls:
//   createBoard(el) → api
//   api.loadLevel(level, area?) → Promise          api.preloadLevel(level)  (warms the level's sprites)
//   api.setPlacement({id:[r,c]})                    suspects 's0'.. + treasure 'T' (round tokens)
//   api.setMarks(manual, auto?)                     ✕ marks: manual = red, auto = grey (iterables of 'r,c' or [r,c])
//   api.highlightCells(list|null, kind)             kind: hint | error | select | ok | hover | line | dim; [] clears it, null clears all
//   api.setSelected(id|null)                        gold ring around a placed token
//   api.setGhosts(list, marks)                      [COOP] partners' pieces [{id,r,c,color}] + ✓/❓ badges [{r,c,ok,colors}]
//   api.onCellTap(cb(r,c))  api.onCellDrag(cb(r,c,phase:'start'|'move'|'end'))
//   api.onCellLongPress(cb(r,c,{ghosts}))   [FURNITURE-CLARITY] press ≈450 ms without moving, or right-click: "what is this?"
//                                           (never a tap: nothing is placed or marked)
//   api.playWin(thief) → Promise   api.playWrong(ids) → Promise   (calm: outlines only, no camera / confetti)
//   api.project(r,c) → {x,y} px in the container    api.cellAt(clientX, clientY) → [r,c]|null
//   api.roomColor(roomId) → css colour of the room's floor
// Room names: a small tag in the bottom-left corner of each room, moved to the next free cell when a piece stands there.
//   api.resize()  api.destroy()   (+ no-op setQuality / setLabels / resetView kept for old callers)
// Art: furniture + treasure sprites pre-rendered from the 3D models (mystery/sprites/*.webp, made offline by mystery/tools/sprites.cjs;
//   furniture = one 3/4-view icon per type, see mystery/tools/sprite-looks.js),
// characters = their portrait webp in a round token.
import { CHARACTERS, ASSET_VERSION } from './mystery/manifest.js?v=69';

const V = '?v=' + ASSET_VERSION;
const key = (r, c) => `${r},${c}`;
const norm = v => (Array.isArray(v) ? key(v[0], v[1]) : String(v));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));

/** sprite file of a furniture type. [FURNITURE-CLARITY v69] one look per type in every area (mystery/tools/sprite-looks.js),
 *  so a chair always looks like the same chair; the area argument is kept for old callers and ignored. */
export function furnSprite(type) { return `mystery/sprites/f-${type}.webp${V}`; }
export const treasureSprite = type => `mystery/sprites/t-${type}.webp${V}`;

// floors: our area textures (AREA_STYLE[area].floors[roomType] = {kind, a, b}), drawn flat with CSS patterns (mystery.css .fk-*)
// and washed out a little so pieces, ✕ and furniture stay easy to see
const hex = h => { h = String(h || '#ccc').replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0); };
const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const WHITE = [255, 255, 255];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const FALLBACK = [['wood', '#d2a777', '#b98d5f'], ['tiles', '#cfe3ef', '#a9c9dc'], ['carpet', '#d9c3e8', '#c8aedc'], ['stone', '#cfc6b6', '#b3a995'],
  ['grass', '#9ccc72', '#86b860'], ['checker', '#f1e6d2', '#c9b79a'], ['planks', '#c49a6c', '#a98258'], ['sand', '#ecd7a6', '#dcc083']];

export function createBoard(container, opts = {}) {
  const floorOf = opts.floorOf || (() => null);   // (area, roomType) → {kind} (from AREA_STYLE)
  container.innerHTML = '';
  const root = document.createElement('div'); root.className = 'bd';
  const frame = document.createElement('div'); frame.className = 'bd-frame';
  const grid = document.createElement('div'); grid.className = 'bd-grid';
  const svgNS = 'http://www.w3.org/2000/svg';
  const walls = document.createElementNS(svgNS, 'svg'); walls.setAttribute('class', 'bd-walls'); walls.setAttribute('aria-hidden', 'true');
  const tags = document.createElement('div'); tags.className = 'bd-tags'; tags.setAttribute('aria-hidden', 'true');
  frame.append(grid, walls, tags);
  // direction words of the clues (מעל / מתחת / מימין / משמאל), small and outside the frame
  const edges = {};
  for (const [k, t] of [['top', '▲ למעלה'], ['bottom', '▼ למטה'], ['right', '▶ ימין'], ['left', 'שמאל ◀']]) {
    const e = document.createElement('span'); e.className = 'bd-edge bd-edge-' + k; e.textContent = t; e.setAttribute('aria-hidden', 'true');
    edges[k] = e; frame.appendChild(e);
  }
  root.appendChild(frame); container.appendChild(root);

  let L = null, N = 0, cs = 40, area = 'grandma';
  let place = {}, prevPlace = {}, marks = new Set(), autoMarks = new Set(), sel = null, ghosts = [], gMarks = [];
  let tapCb = null, dragCb = null, longCb = null;
  const LONG_MS = 450;
  const hl = {};
  const fAt = new Map();
  const roomCol = new Map();
  let cells = [];

  function assignFloors() {
    roomCol.clear();
    const rooms = L.rooms || [];
    const adj = new Map(rooms.map(r => [r.id, new Set()]));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const a = L.cells[r][c];
      for (const [rr, cc] of [[r + 1, c], [r, c + 1]]) if (rr < N && cc < N && L.cells[rr][cc] !== a) { adj.get(a)?.add(L.cells[rr][cc]); adj.get(L.cells[rr][cc])?.add(a); }
    }
    rooms.forEach((room, i) => {
      const f = floorOf(area, room.type) || {};
      const fb = FALLBACK[i % FALLBACK.length];
      const kind = f.kind || fb[0];
      let A = mix(hex(f.a || fb[1]), WHITE, 0.32), B = mix(mix(hex(f.b || fb[2]), hex(f.a || fb[1]), kind === 'checker' ? 0.6 : 0.3), WHITE, 0.32);
      // a neighbour with the same floor and nearly the same colour: make this one clearly lighter
      for (const nb of adj.get(room.id) || []) {
        const o = roomCol.get(nb);
        if (o && o.kind === kind && dist(o.A, A) < 34) { A = mix(A, WHITE, 0.45); B = mix(B, WHITE, 0.45); }
      }
      roomCol.set(room.id, { kind: kind === 'ocean' ? 'water' : kind, A, B, a: toHex(A), b: toHex(B) });
    });
  }

  function buildWalls() {
    const S = N * cs;
    walls.setAttribute('viewBox', `0 0 ${S} ${S}`);
    walls.setAttribute('width', S); walls.setAttribute('height', S);
    let d = '';
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (c + 1 < N && L.cells[r][c] !== L.cells[r][c + 1]) d += `M${(c + 1) * cs} ${r * cs}V${(r + 1) * cs}`;
      if (r + 1 < N && L.cells[r][c] !== L.cells[r + 1][c]) d += `M${c * cs} ${(r + 1) * cs}H${(c + 1) * cs}`;
    }
    const w = Math.max(3, Math.round(cs * 0.09));
    // inner walls only (clipped to the board); the outer frame is the CSS outline of .bd-frame
    walls.innerHTML = `<defs><clipPath id="bdclip"><rect width="${S}" height="${S}"/></clipPath></defs>
      <path clip-path="url(#bdclip)" d="${d}" stroke="#3a2c26" stroke-width="${w}" stroke-linecap="square" fill="none"/>`;
  }

  function buildCells() {
    grid.innerHTML = '';
    cells = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const el = document.createElement('div');
      const fl = roomCol.get(L.cells[r][c]) || { kind: 'wood', a: '#e8d6c0', b: '#d6c0a6' };
      el.className = 'bd-cell';
      el.dataset.fk = fl.kind;
      el.style.setProperty('--a', fl.a); el.style.setProperty('--b', fl.b);
      const f = fAt.get(key(r, c));
      if (f) {
        el.classList.add(f.block ? 'blk' : 'walk');
        const im = document.createElement('img'); im.className = 'bd-f'; im.alt = ''; im.draggable = false; im.decoding = 'async';
        im.src = furnSprite(f.type);
        el.appendChild(im);
      }
      const dyn = document.createElement('div'); dyn.className = 'bd-dyn'; el.appendChild(dyn);
      grid.appendChild(el); cells.push(el);
    }
  }

  function tokenHTML(id, cls, color) {
    if (id === 'T') return `<span class="${cls} tok-t" style="--c:${color || '#f2b630'}"><img src="${treasureSprite(L.treasure.type)}" alt="" draggable="false"></span>`;
    const s = (L.suspects || []).find(x => x.id === id);
    const ch = CHARACTERS[s && s.charKey] || CHARACTERS.char0;
    return `<span class="${cls}" style="--c:${color || ch.color}"><img src="${ch.portrait}" alt="" draggable="false"></span>`;
  }

  function draw() {
    if (!L) return;
    const at = {};
    for (const id in place) at[key(place[id][0], place[id][1])] = id;
    const gAt = {};
    for (const g of ghosts) (gAt[key(g.r, g.c)] = gAt[key(g.r, g.c)] || []).push(g);
    const mAt = {};
    for (const m of gMarks) mAt[key(m.r, m.c)] = m;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const k = key(r, c), el = cells[r * N + c];
      const id = at[k];
      let cls = 'bd-cell fk-' + el.dataset.fk + (fAt.has(k) ? (fAt.get(k).block ? ' blk' : ' walk') : '') + (id ? ' occ' : '');
      for (const kind in hl) if (hl[kind].has(k)) cls += ' hl-' + kind;
      if (el.className !== cls) el.className = cls;
      let h = '';
      if (id) {
        const moved = !prevPlace[id] || prevPlace[id][0] !== r || prevPlace[id][1] !== c;
        h += tokenHTML(id, 'tok' + (sel === id ? ' sel' : '') + (moved && !reduced() ? ' new' : ''));
      } else if (marks.has(k)) h += '<span class="bd-x">✕</span>';
      else if (autoMarks.has(k)) h += '<span class="bd-x auto">✕</span>';
      const gs = gAt[k];
      if (gs) {
        const many = id || gs.length > 1;
        gs.slice(0, 4).forEach((g, i) => { h += tokenHTML(g.id, `gh${many ? ' gh-s gh-' + i : ''}`, g.color); });
      }
      const m = mAt[k];
      if (m) h += `<span class="gh-mark ${m.ok ? 'ok' : 'no'}">${m.ok ? '✓' : '?'}${(m.colors || []).map(cc => `<i style="background:${cc}"></i>`).join('')}</span>`;
      const dyn = el.lastChild;
      if (dyn.__h !== h) { dyn.innerHTML = h; dyn.__h = h; }
    }
    prevPlace = { ...place };
    layoutTags(at, gAt);
  }


  // ---------------------------------------------------------------- room name tags
  // one small opaque tag per room, inside its bottom-left corner; never over a piece or furniture: if the corner is taken,
  // the next free cell (bottom row first, then upwards); a long name may run over free cells of the same row
  const mctx = document.createElement('canvas').getContext('2d');
  let tagKey = '';
  function layoutTags(at, gAt) {
    if (!L || !cs) return;
    const fs = Math.max(9, Math.min(12, Math.round(cs * 0.2)));
    const busy = (r, c) => fAt.has(key(r, c)) || at[key(r, c)] || gAt[key(r, c)];
    mctx.font = `600 ${fs}px Rubik, system-ui, sans-serif`;
    const out = [];
    for (const room of L.rooms || []) {
      const list = [];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (L.cells[r][c] === room.id) list.push([r, c]);
      list.sort((p, q) => q[0] - p[0] || p[1] - q[1]);
      const w = Math.ceil(mctx.measureText(room.name).width) + 8;
      const span = Math.max(1, Math.ceil((w + 4) / cs));
      const fits = (r, c, k) => { for (let i = 0; i < k; i++) if (c + i >= N || L.cells[r][c + i] !== room.id || busy(r, c + i)) return false; return true; };
      let spot = null;
      for (const [r, c] of list) if (fits(r, c, span)) { spot = { r, c, k: span }; break; }
      if (!spot) for (const [r, c] of list) if (!busy(r, c)) { let k = 1; while (k < span && fits(r, c, k + 1)) k++; spot = { r, c, k }; break; }
      if (spot) out.push({ name: room.name, ...spot, wrap: spot.k < span });
    }
    const k = cs + '|' + out.map(t => `${t.r},${t.c},${t.k}`).join(';');
    if (k === tagKey) return;
    tagKey = k;
    tags.style.setProperty('--fs', fs + 'px');
    tags.innerHTML = out.map(t => `<span class="bd-tag${t.wrap ? ' wrap' : ''}" style="left:${t.c * cs + 2}px;bottom:${(N - 1 - t.r) * cs + 2}px;max-width:${t.k * cs - 4}px">${t.name.replace(/[&<>"]/g, ch => '&#' + ch.charCodeAt(0) + ';')}</span>`).join('');
  }

  function resize() {
    if (!L) return;
    const W = container.clientWidth, H = container.clientHeight;
    if (!W || !H) return;
    const padX = 10, padTop = 21, padBot = 21;   // room for the outer frame + the direction words
    cs = Math.floor(Math.min((W - 2 * padX) / N, (H - padTop - padBot) / N, 96));
    cs = Math.max(cs, 18);
    const S = cs * N;
    frame.style.width = S + 'px'; frame.style.height = S + 'px';
    frame.style.left = Math.round((W - S) / 2) + 'px';
    frame.style.top = Math.round(padTop + (H - padTop - padBot - S) / 2) + 'px';
    frame.style.setProperty('--cs', cs + 'px');
    grid.style.gridTemplateColumns = `repeat(${N}, ${cs}px)`;
    grid.style.gridTemplateRows = `repeat(${N}, ${cs}px)`;
    buildWalls();
    tagKey = '';
    draw();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(container); else window.addEventListener('resize', resize);

  // ---------------------------------------------------------------- input: tap = place / mark, drag = move a piece or paint ✕
  function cellAt(x, y) {
    if (!L) return null;
    const g = grid.getBoundingClientRect();
    const c = Math.floor((x - g.left) / cs), r = Math.floor((y - g.top) / cs);
    return r >= 0 && c >= 0 && r < N && c < N ? [r, c] : null;
  }
  let g = null;
  const ghostsAt = (r, c) => ghosts.filter(x => x.r === r && x.c === c);
  const fireLong = (cell) => { if (cell && longCb) longCb(cell[0], cell[1], { ghosts: ghostsAt(cell[0], cell[1]), furniture: fAt.get(key(cell[0], cell[1])) || null }); };
  grid.addEventListener('pointerdown', e => {
    if (!L || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { grid.setPointerCapture(e.pointerId); } catch {}
    if (g) clearTimeout(g.timer);
    g = { x: e.clientX, y: e.clientY, cell: cellAt(e.clientX, e.clientY), mode: 'tap', last: null, id: e.pointerId };
    // long press = "what is this?" (shows a name, never places / marks anything)
    const me = g;
    if (g.cell) g.timer = setTimeout(() => { if (g === me && me.mode === 'tap') { me.mode = 'long'; fireLong(me.cell); } }, LONG_MS);
  });
  grid.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (g.mode === 'tap' && g.cell && Math.hypot(e.clientX - g.x, e.clientY - g.y) > Math.min(10, cs * 0.25)) {
      clearTimeout(g.timer);
      g.mode = 'drag'; g.last = g.cell; dragCb && dragCb(g.cell[0], g.cell[1], 'start');
    }
    if (g.mode === 'drag') {
      const c = cellAt(e.clientX, e.clientY);
      if (c && (c[0] !== g.last[0] || c[1] !== g.last[1])) { g.last = c; dragCb && dragCb(c[0], c[1], 'move'); }
    }
  });
  const up = e => {
    if (!g || e.pointerId !== g.id) return;
    const s = g; g = null; clearTimeout(s.timer);
    if (s.mode === 'tap') { const c = s.cell; if (c && tapCb && e.type === 'pointerup') tapCb(c[0], c[1]); }
    else if (s.mode === 'drag') dragCb && dragCb(s.last[0], s.last[1], 'end');
    // mode 'long': the press only showed a name
  };
  grid.addEventListener('pointerup', up);
  grid.addEventListener('pointercancel', up);
  // desktop: right-click = the same "what is this?" as a long press (touch long presses are handled by the timer above)
  grid.addEventListener('contextmenu', e => { e.preventDefault(); if (e.button === 2 && (!e.pointerType || e.pointerType === 'mouse') && !(g && g.mode === 'long')) fireLong(cellAt(e.clientX, e.clientY)); });
  // the board handles touches itself (pointer events): no browser gestures, so a fast ✕ swipe can't start a fling
  // that would swallow the next tap on a button
  for (const t of ['touchstart', 'touchmove']) grid.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });

  const preloaded = new Set();
  function preloadLevel(lv) {
    if (!lv) return;
    const urls = (lv.furniture || []).map(f => furnSprite(f.type)).concat(lv.treasure ? [treasureSprite(lv.treasure.type)] : [])
      .concat((lv.suspects || []).map(s => (CHARACTERS[s.charKey] || CHARACTERS.char0).portrait));
    for (const u of urls) if (!preloaded.has(u)) { preloaded.add(u); const im = new Image(); im.decoding = 'async'; im.src = u; }
  }

  return {
    isFlat: true,
    async loadLevel(level, ar) {
      L = level; N = level.n; area = (typeof ar === 'string' ? ar : ar && ar.key) || level.area || 'grandma';
      place = {}; prevPlace = {}; marks = new Set(); autoMarks = new Set(); sel = null; ghosts = []; gMarks = [];
      for (const k in hl) delete hl[k];
      fAt.clear(); for (const f of level.furniture || []) fAt.set(key(f.r, f.c), f);
      root.dataset.area = area;
      assignFloors();
      preloadLevel(level);
      buildCells();
      resize();
      draw();
      // don't show a half-loaded board: wait (briefly) for the sprites of this level
      const imgs = [...grid.querySelectorAll('img')];
      await Promise.race([Promise.all(imgs.map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })))), wait(1500)]);
    },
    preloadLevel,
    setPlacement(m) { place = {}; for (const id in m) place[id] = [m[id][0], m[id][1]]; draw(); },
    setMarks(s, a) { marks = new Set([...(s || [])].map(norm)); autoMarks = new Set(a ? [...a].map(norm) : []); draw(); },
    highlightCells(list, kind = 'hint') {
      if (list == null) { for (const k in hl) delete hl[k]; draw(); return; }
      hl[kind] = new Set(list.filter(Boolean).map(norm)); draw();
    },
    setSelected(id) { sel = id; draw(); },
    setGhosts(list, m) { ghosts = list || []; gMarks = m || []; draw(); },
    onCellTap(cb) { tapCb = cb; },
    onCellDrag(cb) { dragCb = cb; },
    onCellLongPress(cb) { longCb = cb; },
    async playWin(thief) {
      // calm: outline the thief and the treasure for a moment, then the UI shows its dialog
      if (L && thief && place[thief] && place.T) { hl.ok = new Set([key(...place[thief]), key(...place.T)]); draw(); }
      await wait(reduced() ? 150 : 650);
    },
    async playWrong() { await wait(50); },
    project(r, c) {
      if (!L) return { x: 0, y: 0 };
      const cr = container.getBoundingClientRect(), gr = grid.getBoundingClientRect();
      return { x: gr.left - cr.left + (c + 0.5) * cs, y: gr.top - cr.top + (r + 0.5) * cs };
    },
    cellAt,
    cellSize: () => cs,
    roomColor: id => (roomCol.get(id) || {}).a || '#e8d6c0',
    resize, setQuality() {}, setLabels() {}, resetView() {},
    destroy() { if (ro) ro.disconnect(); container.innerHTML = ''; },
  };
}
