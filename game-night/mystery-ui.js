// "מי עשה את זה?" – shell / UI [UI]
// Screens: start → level map (by area) → game (flat top-down board + suspect cards) → win.
// Wires mystery-board.js (2D board; the old three.js mystery-scene.js is no longer loaded) and mystery-logic.js (rules, checker, hints).
import { AREAS as LEVEL_AREAS, ORDER, BY_ID, loadLevel as fetchLevel } from './mystery/levels.js?v=70';   // [EXPAND] index + per-chunk loader
import {
  check, deduce, clueText, thiefOf, itemInfo, itemName, roomName, treasureCardText,
  CLUE_HELP, FURNITURE, TREASURES,
} from './mystery-logic.js?v=70';
import { CHARACTERS, SFX, MUSIC, AREA_STYLE } from './mystery/manifest.js?v=70';
import { initCoop } from './mystery-coop.js?v=70';   // [COOP] online "ביחד" mode
import { createBoard, treasureSprite, furnSprite } from './mystery-board.js?v=70';   // [SIMPLE-UI] flat 2D board

export const VERSION = 70;
const params = new URLSearchParams(location.search);
const debugOn = params.get('debug') === '1';

fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
  .then(r => r.json())
  .then(({ version }) => {
    if (version <= VERSION) return;
    const key = `hathatul-reloaded-${version}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
    params.set('v', version);
    location.replace(`${location.pathname}?${params}${location.hash}`);
  })
  .catch(() => {});

// ---------------------------------------------------------------- helpers
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const gv = (g, m, f) => (g === 'f' ? f : m);
const wait = ms => new Promise(r => setTimeout(r, ms));
const key = (r, c) => `${r},${c}`;
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// UI-only area dressing (names / music come from the manifest + logic)
const AREA_UI = {
  grandma: { emoji: '🏡', a1: '#ffb46b', a2: '#d9573b', sub: 'בית חמים, עוגיות וסודות' },
  forest: { emoji: '🏰', a1: '#62b874', a2: '#24603f', sub: 'אחוזה עתיקה בלב היער' },
  beach: { emoji: '🏖️', a1: '#4cc8f0', a2: '#1d6fc4', sub: 'בית קיץ על החוף' },
  // [EXPAND]
  camp: { emoji: '🏕️', a1: '#8bd36b', a2: '#2f7d4f', sub: 'אוהלים, מדורה ואגם' },
  farm: { emoji: '🐔', a1: '#ffc861', a2: '#c26a24', sub: 'תרנגולות, דלעות ותירס' },
  restaurant: { emoji: '🍝', a1: '#ff9a8b', a2: '#b8394d', sub: 'מטבח עמוס ושפים מסתוריים' },
  museum: { emoji: '🏛️', a1: '#a9bbd6', a2: '#4b5873', sub: 'דינוזאורים, פסלים ואוצרות' },
  ship: { emoji: '🏴‍☠️', a1: '#5fd0e6', a2: '#1b5f8c', sub: 'יו־הו! אוצר על הסיפון' },
  castle: { emoji: '👑', a1: '#b49be8', a2: '#4d3a8f', sub: 'אבירים, מלכות וכס זהב' },
  space: { emoji: '🚀', a1: '#6a7bd8', a2: '#151a52', sub: 'תעלומה בין הכוכבים' },
};
const AREA_KEYS = LEVEL_AREAS.map(a => a.key);
const UNLOCK_NEED = 10;   // solved cases in an area that open the next one
const TREASURE_EMOJI = { cake: '🎂', cookies: '🍪', crown: '👑', diamond: '💎', pearl: '🦪', shell: '🐚', chest: '💰',
  teapot: '🫖', candlestick: '🕯️', starfish: '⭐', medal: '🏅', compass: '🧭', lantern: '🏮', goldegg: '🥚', honey: '🍯', bell: '🔔',
  recipe: '📜', pie: '🥧', cupcake: '🧁', mask: '🎭', dinoegg: '🥚', emerald: '💚', map: '🗺️', coins: '💰', spyglass: '🔭',
  scepter: '🪄', chalice: '🏆', key: '🔑', crystal: '🔮', moonrock: '🌑', helmet: '🧑‍🚀' };
const areaName = a => (AREA_STYLE[a] && AREA_STYLE[a].name) || a;

// ---------------------------------------------------------------- save / settings
const SAVE_KEY = 'mystery-save';
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1) return s; } catch {}
  return { v: 1, levels: {}, cur: null, tutDone: false, settings: {} };
}
let SAVE = loadSave();
let saveTimer = 0;
function persist(now) {
  clearTimeout(saveTimer);
  const doIt = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch {} };
  if (now) doIt(); else saveTimer = setTimeout(doIt, 300);
}
const SET = Object.assign({ sound: true, music: true, autoX: true }, SAVE.settings || {});
function saveSettings() { SAVE.settings = { ...SET }; persist(); }

const levelRec = id => SAVE.levels[id] || null;
// [EXPAND] 1000 levels: i = index into ORDER (play order: area by area). Level objects load per chunk (fetchLevel).
const isSolved = i => !!(ORDER[i] && levelRec(ORDER[i].id) && levelRec(ORDER[i].id).solved);
const areaFirst = ai => ORDER.findIndex(o => o.ai === ai);
const solvedIn = ai => LEVEL_AREAS[ai].ids.reduce((a, id) => a + ((levelRec(id) || {}).solved ? 1 : 0), 0);
const starsIn = ai => LEVEL_AREAS[ai].ids.reduce((a, id) => a + ((levelRec(id) || {}).stars || 0), 0);
// an area opens when the previous one has UNLOCK_NEED solved cases (or when something in it is already solved – old saves)
const areaUnlocked = ai => debugUnlocked || ai === 0 || solvedIn(ai - 1) >= UNLOCK_NEED || solvedIn(ai) > 0;
// inside an area: the next case opens when one of the two before it is solved (one hard case may be skipped)
const isUnlocked = i => {
  const o = ORDER[i]; if (!o) return false;
  if (debugUnlocked || isSolved(i)) return true;
  if (!areaUnlocked(o.ai)) return false;
  return o.j === 0 || isSolved(i - 1) || (o.j >= 2 && isSolved(i - 2));
};
const totalStars = () => Object.values(SAVE.levels).reduce((a, r) => a + (r.stars || 0), 0);
const totalSolved = () => ORDER.reduce((a, o) => a + ((levelRec(o.id) || {}).solved ? 1 : 0), 0);
const idxOf = id => { const o = BY_ID.get(+id); return o ? ORDER.indexOf(o) : -1; };
/** where "continue" goes: the board in progress, else the next open case after the last one solved, else the first open one */
function currentIndex() {
  if (SAVE.cur) { const i = idxOf(SAVE.cur.id); if (i >= 0 && isUnlocked(i) && !isSolved(i)) return i; }
  const firstOpenFrom = (from, ai) => { for (let i = from; i < ORDER.length && (ai == null || ORDER[i].ai === ai); i++) if (!isSolved(i) && isUnlocked(i)) return i; return -1; };
  const last = SAVE.last != null ? idxOf(SAVE.last) : -1;
  if (last >= 0) {
    let i = firstOpenFrom(last, ORDER[last].ai); if (i >= 0) return i;
    i = firstOpenFrom(areaFirst(ORDER[last].ai), ORDER[last].ai); if (i >= 0) return i;
    for (let ai = ORDER[last].ai + 1; ai < LEVEL_AREAS.length; ai++) if (areaUnlocked(ai)) { i = firstOpenFrom(areaFirst(ai), ai); if (i >= 0) return i; }
  }
  const i = firstOpenFrom(0, null);
  return i >= 0 ? i : ORDER.length - 1;
}
const levelNo = i => ORDER[i].j + 1;   // number shown to the player = position inside its area
let debugUnlocked = debugOn && params.has('unlock');

// ---------------------------------------------------------------- audio
let actx = null, sfxGain = null;
const sfxBuf = {};
function unlockAudio() {
  if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { actx = new AC(); } catch { return; }
  sfxGain = actx.createGain(); sfxGain.gain.value = 0.7; sfxGain.connect(actx.destination);
  for (const k in SFX) {
    fetch(SFX[k]).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => b && actx.decodeAudioData(b)).then(buf => { if (buf) sfxBuf[k] = buf; }).catch(() => {});
  }
}
function sfx(name, vol = 1, rate = 1) {
  if (!SET.sound || !actx || !sfxBuf[name]) return;
  try {
    const src = actx.createBufferSource(); src.buffer = sfxBuf[name]; src.playbackRate.value = rate;
    const g = actx.createGain(); g.gain.value = vol; src.connect(g); g.connect(sfxGain); src.start();
  } catch {}
}
let musicEl = null, musicKey = null, musicWanted = 'menu';
function playMusic(k) {
  musicWanted = k;
  if (!SET.music || !actx) { if (musicEl) musicEl.pause(); return; }
  if (musicKey === k && musicEl) { if (musicEl.paused) musicEl.play().catch(() => {}); return; }
  const old = musicEl;
  if (old) fadeOut(old);
  if (!MUSIC[k]) { musicEl = null; musicKey = null; return; }
  const a = new Audio(MUSIC[k]); a.loop = true; a.volume = 0; a.preload = 'auto';
  musicEl = a; musicKey = k;
  a.play().then(() => fadeTo(a, 0.32)).catch(() => {});
}
function fadeTo(a, v) { const t0 = performance.now(), v0 = a.volume; const step = () => { const t = Math.min(1, (performance.now() - t0) / 900); a.volume = v0 + (v - v0) * t; if (t < 1 && a === musicEl) requestAnimationFrame(step); }; step(); }
function fadeOut(a) { const t0 = performance.now(), v0 = a.volume; const step = () => { const t = Math.min(1, (performance.now() - t0) / 600); a.volume = v0 * (1 - t); if (t < 1) requestAnimationFrame(step); else a.pause(); }; step(); }
function stopMusic() { if (musicEl) musicEl.pause(); }
document.addEventListener('pointerdown', () => { const first = !actx; unlockAudio(); if (first) playMusic(musicWanted); }, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopMusic(); persist(true); } else if (SET.music && musicEl) musicEl.play().catch(() => {});
});

// ---------------------------------------------------------------- toast / confirm / modals
let toastTimer = 0, msgTimer = 0, instr = '';
// [SIMPLE-UI] on the game screen messages go to the fixed message line under the board (never over the board)
function toast(text, kind = '', ms = 2400) {
  if (curScreen === 'game') { say(text, kind, Math.max(ms, 3200)); return; }
  const t = $('#toast'); t.textContent = text; t.className = 'show' + (kind ? ' ' + kind : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, ms);
}
function say(text, kind = '', ms = 0) {
  const m = $('#msg'); m.textContent = text; m.className = 'msg' + (kind ? ' ' + kind : '');
  clearTimeout(msgTimer);
  if (ms) msgTimer = setTimeout(() => say(instr), ms);
}
function sayHTML(html, ms) {   // [FURNITURE-CLARITY] same line, with a small picture (long press "what is this?")
  const m = $('#msg'); m.innerHTML = html; m.className = 'msg info';
  clearTimeout(msgTimer); msgTimer = setTimeout(() => say(instr), ms);
}
/** the standing instruction of the message line (shown whenever no temporary message is up) */
function setInstr(text) { instr = text; if (!msgTimer || $('#msg').className === 'msg') say(text); }
const INSTR = 'בחרו חשוד (כרטיס), ואז לחצו על משבצת בלוח';
function confirmBox(text) {
  return new Promise(res => {
    $('#confirm-text').textContent = text; $('#confirm').hidden = false;
    const done = v => { $('#confirm').hidden = true; $('#confirm-yes').onclick = $('#confirm-no').onclick = null; res(v); };
    $('#confirm-yes').onclick = () => done(true); $('#confirm-no').onclick = () => done(false);
  });
}
const openModals = () => $$('.modal').some(m => !m.hidden);
for (const m of $$('.modal')) m.addEventListener('pointerdown', e => { if (e.target === m && m.id !== 'win' && m.id !== 'confirm') m.hidden = true; });

// ---------------------------------------------------------------- portraits
function portraitHTML(level, id) {
  if (id === 'T') return `<img src="${treasureSprite(level.treasure.type)}" alt="" draggable="false" class="tsp">`;
  const s = level.suspects.find(x => x.id === id);
  const ch = CHARACTERS[s && s.charKey] || CHARACTERS.char0;
  return `<img src="${ch.portrait}" alt="" draggable="false" data-ck="${s ? s.charKey : ''}">`;
}
function wirePortraitFallback(root) {
  root.querySelectorAll('img[data-ck]').forEach(img => {
    img.onerror = async () => {
      img.onerror = null;
      const ck = img.dataset.ck;
      try {
        throw ck;
      } catch { img.replaceWith(Object.assign(document.createElement('span'), { className: 'emo', textContent: '🙂' })); }
    };
  });
}
const colorOf = (level, id) => {
  if (id === 'T') return '#f2b630';
  const s = level.suspects.find(x => x.id === id);
  return (CHARACTERS[s && s.charKey] || {}).color || '#888';
};

// ---------------------------------------------------------------- routing
const screens = ['start', 'map', 'game', 'coop'];
let curScreen = 'start';
function show(name) {
  curScreen = name;
  for (const s of screens) $('#' + s).hidden = s !== name;
  document.body.dataset.screen = name;
  if (name !== 'game') { closeHint(); endCoach(true); $('#win').hidden = true; G.loadToken++; }
}
function route() {
  const h = location.hash;
  if (coop.route(h)) return;   // [COOP] #coop (lobby/room) and #coop-play (the shared puzzle)
  const m = /^#play-(\d+)$/.exec(h);
  if (m) {
    const i = idxOf(m[1]);
    if (i >= 0 && isUnlocked(i)) { openLevel(i); return; }
    location.replace(i >= 0 ? `#area-${ORDER[i].area}` : '#map'); return;
  }
  const am = /^#area-(\w+)$/.exec(h);
  if (am && AREA_KEYS.includes(am[1])) { renderArea(am[1]); show('map'); playMusic('menu'); return; }
  if (h === '#map') { renderMap(); show('map'); playMusic('menu'); return; }
  renderStart(); show('start'); playMusic('menu');
}
window.addEventListener('hashchange', route);
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

// ---------------------------------------------------------------- start screen
function renderStart() {
  const cast = ['char4', 'char2', 'char0', 'char3', 'char9'];
  $('#start-cast').innerHTML = cast.map(k => `<img src="${CHARACTERS[k].portrait}" alt="" draggable="false" onerror="this.remove()">`).join('');
  const solved = totalSolved();
  $('#start-progress').textContent = solved ? `פתרתם ${solved} מתוך ${ORDER.length} תעלומות · ⭐ ${totalStars()}` : `${ORDER.length} תעלומות ב־${LEVEL_AREAS.length} מקומות מחכות לבלש שלנו`;
  $('#btn-play').innerHTML = solved || SAVE.cur ? 'המשיכו לחקור <span aria-hidden="true">🕵️</span>' : 'שחקו <span aria-hidden="true">🕵️</span>';
}
$('#btn-play').onclick = () => {
  go(totalSolved() ? '#map' : `#play-${ORDER[0].id}`);
};
$('#btn-howto').onclick = () => openHowto();
$('#btn-coop').onclick = () => { sfx('select'); go('#coop'); };
$('#btn-settings-start').onclick = () => openSettings();
if (debugOn) $('#home-start').href = './?debug=1';

// ---------------------------------------------------------------- map
// [EXPAND] map = chapters (one card per area, locked until the previous area has UNLOCK_NEED solved cases);
// #area-<key> = that area's 100 cases in a scrollable grid. A "continue" banner jumps to the next open case.
let mapView = null;   // null = chapters, else area key
function continueHTML() {
  const i = currentIndex(), o = ORDER[i]; const ui = AREA_UI[o.area] || {};
  const label = SAVE.cur && SAVE.cur.id === o.id ? 'המשיכו את התעלומה' : isSolved(i) ? 'שחקו שוב' : 'לתעלומה הבאה';
  return `<button class="map-continue" type="button" data-go="${o.id}" style="--a1:${ui.a1};--a2:${ui.a2}">
    <span class="mc-emoji" aria-hidden="true">${ui.emoji || '🕵️'}</span>
    <span class="mc-txt"><b>${label}</b><small>${esc(areaName(o.area))} · שלב ${o.j + 1}</small></span>
    <span class="mc-go" aria-hidden="true">🕵️ ←</span></button>`;
}
function renderMap() {
  mapView = null;
  $('#map-title').textContent = 'מפת התעלומות';
  $('#star-total').textContent = `⭐ ${totalStars()}`;
  const cur = currentIndex();
  preloadSoon(cur);
  const cards = LEVEL_AREAS.map((a, ai) => {
    const ui = AREA_UI[a.key] || { emoji: '🏠', a1: '#8a6ad8', a2: '#4b2f99', sub: '' };
    const n = a.ids.length, done = solvedIn(ai), open = areaUnlocked(ai);
    const need = ai > 0 ? Math.max(0, UNLOCK_NEED - solvedIn(ai - 1)) : 0;
    const sizes = [...new Set(a.n)].sort(); const sz = sizes.length > 1 ? `${sizes[0]}×${sizes[0]} עד ${sizes[sizes.length - 1]}×${sizes[sizes.length - 1]}` : `${sizes[0]}×${sizes[0]}`;
    return `<button class="chapter${open ? '' : ' locked'}${ORDER[cur].ai === ai ? ' here' : ''}" type="button" data-area="${a.key}" style="--a1:${ui.a1};--a2:${ui.a2}"
      aria-label="${esc(areaName(a.key))}${open ? `, ${done} מתוך ${n} פתורות` : ' – נעול'}">
      <span class="ch-num">${ai + 1}</span>
      <span class="ch-emoji" aria-hidden="true">${open ? ui.emoji : '🔒'}</span>
      <span class="ch-body"><b>${esc(areaName(a.key))}</b>
        <small>${open ? esc(ui.sub) : `פותרים עוד ${need} ${need === 1 ? 'תעלומה' : 'תעלומות'} ב${esc(areaName(LEVEL_AREAS[ai - 1].key))} כדי לפתוח`}</small>
        <span class="ch-bar"><i style="width:${Math.round(done / n * 100)}%"></i></span>
        <small class="ch-meta"><span>${done}/${n} ✔</span><span>⭐ ${starsIn(ai)}/${n * 3}</span><span class="nowrap">${sz}</span></small></span>
    </button>`;
  }).join('');
  $('#map-scroll').innerHTML = continueHTML() + `<div class="chapters">${cards}</div>`;
  const here = $('#map-scroll .chapter.here');
  if (here) requestAnimationFrame(() => here.scrollIntoView({ block: 'nearest' }));
}
function renderArea(key) {
  mapView = key;
  const ai = AREA_KEYS.indexOf(key), a = LEVEL_AREAS[ai];
  if (!areaUnlocked(ai)) { location.replace('#map'); return; }
  const ui = AREA_UI[key] || {};
  $('#map-title').textContent = `${ui.emoji || ''} ${areaName(key)}`;
  $('#star-total').textContent = `⭐ ${starsIn(ai)}/${a.ids.length * 3}`;
  const cur = currentIndex();
  const first = areaFirst(ai);
  const btns = a.ids.map((id, j) => {
    const i = first + j, rec = levelRec(id) || {}, un = isUnlocked(i), n = +a.n[j];
    const st = [0, 1, 2].map(k => `<i class="${k < (rec.stars || 0) ? 'on' : ''}">★</i>`).join('');
    return `<button class="lvl${un ? '' : ' locked'}${rec.solved ? ' solved' : ''}${i === cur ? ' current' : ''}" data-i="${i}" type="button"
      aria-label="שלב ${j + 1}${un ? '' : ' – נעול'}${rec.stars ? `, ${rec.stars} כוכבים` : ''}">${un ? j + 1 : '🔒'}
      ${un ? `<span class="lsize">${n}×${n}</span>` : ''}${rec.solved ? `<span class="lstars">${st}</span>` : ''}</button>`;
  }).join('');
  const next = LEVEL_AREAS[ai + 1];
  const foot = next ? (areaUnlocked(ai + 1) ? `<button class="area-next" type="button" data-area="${next.key}">${(AREA_UI[next.key] || {}).emoji || ''} לאזור הבא: ${esc(areaName(next.key))} ←</button>`
    : `<p class="area-tip">🔓 עוד ${UNLOCK_NEED - solvedIn(ai)} תעלומות פתורות כאן יפתחו את ${esc(areaName(next.key))}</p>`) : '';
  $('#map-scroll').innerHTML = `<section class="area-block" style="--a1:${ui.a1};--a2:${ui.a2}">
      <div class="area-head"><span class="area-emoji" aria-hidden="true">${ui.emoji || '🏠'}</span>
        <div><h3>${esc(areaName(key))}</h3><small>${esc(ui.sub || '')} · <span class="nowrap">${solvedIn(ai)}/${a.ids.length} פתורות</span></small></div></div>
      <div class="area-grid">${btns}</div></section>${foot}`;
  const curBtn = $('#map-scroll .lvl.current') || $('#map-scroll .lvl:not(.solved):not(.locked)');
  if (curBtn) requestAnimationFrame(() => curBtn.scrollIntoView({ block: 'center' }));
  if (ORDER[cur] && ORDER[cur].ai === ai) preloadSoon(cur);
}
$('#map-scroll').addEventListener('click', e => {
  const c = e.target.closest('[data-go]');
  if (c) { sfx('select'); go(`#play-${c.dataset.go}`); return; }
  const ch = e.target.closest('[data-area]');
  if (ch) {
    const ai = AREA_KEYS.indexOf(ch.dataset.area);
    if (!areaUnlocked(ai)) { sfx('error', 0.6); toast(`🔒 פותרים עוד ${UNLOCK_NEED - solvedIn(ai - 1)} תעלומות ב${areaName(AREA_KEYS[ai - 1])} כדי לפתוח`); return; }
    sfx('select'); go(`#area-${ch.dataset.area}`); return;
  }
  const b = e.target.closest('.lvl'); if (!b) return;
  const i = +b.dataset.i;
  if (!isUnlocked(i)) { sfx('error', 0.6); toast('קודם פותרים את התעלומה הקודמת 🔒'); return; }
  sfx('select'); go(`#play-${ORDER[i].id}`);
});
$('#btn-map-back').onclick = () => go(mapView ? '#map' : '');
$('#btn-settings-map').onclick = () => openSettings();

// ---------------------------------------------------------------- game state
const G = {
  i: -1, level: null, placement: {}, marks: new Set(), undo: [], sel: null, mode: 'place',
  hints: 0, time: 0, done: false, blocked: new Set(), fAt: {}, lastWrongKey: '', loadToken: 0,
};
let SC = null;          // scene api (3D or 2D fallback)
let scenePromise = null;

function ensureScene() {
  if (scenePromise) return scenePromise;
  const api = createBoard($('#stage'), { floorOf: (area, type) => ((AREA_STYLE[area] || {}).floors || {})[type] });
  api.onCellTap(onCellTap);
  api.onCellDrag(onCellDrag);
  api.onCellLongPress(onCellLong);
  SC = api;
  scenePromise = Promise.resolve(api);
  return scenePromise;
}

function snapshot() { return { p: JSON.stringify(G.placement), m: [...G.marks], e: JSON.stringify(G.elim || {}) }; }
function pushUndo() { G.undo.push(snapshot()); if (G.undo.length > 200) G.undo.shift(); updateTools(); }
function saveCur() {
  if (!G.level || G.done || G.coop) return;
  SAVE.cur = { id: G.level.id, placement: G.placement, marks: [...G.marks], elim: G.elim, hints: G.hints, time: Math.round(G.time) };
  persist();
}
const idAt = (r, c) => Object.keys(G.placement).find(id => G.placement[id][0] === r && G.placement[id][1] === c) || null;
const items = () => [...G.level.suspects.map(s => s.id), 'T'];

async function openLevel(i, pre = null) {
  const token = ++G.loadToken;
  show('game');
  // [EXPAND] the level object comes from its chunk file (cached after the first load)
  // `pre` = a level object given directly (debug only: a co-op pool level, ?debug=1&coop=c17) – not part of ORDER, never saved
  let level = null;
  if (!(G.level && G.level.id === (pre ? pre.id : ORDER[i].id))) $('#stage-load').classList.remove('gone');
  try { level = pre || await fetchLevel(ORDER[i].id); } catch (err) { console.warn('[mystery] level chunk failed', err); }
  if (token !== G.loadToken) return;
  if (!level) { toast('לא הצלחנו לטעון את התעלומה – בדקו את החיבור 🙏', 'bad', 3500); go('#map'); return; }
  closeHint(); endCoach(true);
  $('#win').hidden = true;
  Object.assign(G, { i, level, coop: !!pre, placement: {}, marks: new Set(), elim: {}, undo: [], sel: null, hints: 0, time: 0, done: false, lastWrongKey: '' });
  G.blocked = new Set(level.furniture.filter(f => f.block).map(f => key(f.r, f.c)));
  G.fAt = {}; for (const f of level.furniture) G.fAt[key(f.r, f.c)] = f;
  if (!G.coop && SAVE.cur && SAVE.cur.id === level.id) {
    G.placement = SAVE.cur.placement || {}; G.marks = new Set(SAVE.cur.marks || []); G.elim = SAVE.cur.elim || {}; G.hints = SAVE.cur.hints || 0; G.time = SAVE.cur.time || 0;
  }
  setMode('place', true);
  $('#g-area').textContent = G.coop && coop.isRoomLevel(level) ? coop.areaLabel(level) : G.coop ? `🤝 ${areaName(level.area)} · שיתופי ${level.id} (בדיקה)` : `${(AREA_UI[level.area] || {}).emoji || ''} ${areaName(level.area)} · שלב ${levelNo(i)}`;
  $('#g-name').textContent = level.title || 'מי עשה את זה?';
  $('#timer').textContent = fmtTime(G.time);
  renderCards();
  updateTools();
  playMusic((AREA_STYLE[level.area] || {}).music || 'menu');
  say(''); instr = '';
  const sc = await ensureScene();
  if (token !== G.loadToken) return;
  try { await sc.loadLevel(level, level.area); } catch (err) { console.warn('[mystery] loadLevel failed', err); }
  if (token !== G.loadToken) return;
  sc.resize();
  refresh(false);
  setInstr(INSTR);
  $('#stage-load').classList.add('gone');
  if (level.tutorial && !SAVE.tutDone && !Object.keys(G.placement).length) startCoach();
}
// [SIMPLE-UI] room names are small tags inside each room on the board (mystery-board.js)

// ---------------------------------------------------------------- display marks / live conflicts
// manual ✕ (player's own) and auto ✕ (row/col of placed pieces) – drawn in two styles
function marksSplit() {
  const manual = new Set(), auto = new Set();
  const occ = new Set(Object.values(G.placement).map(v => key(v[0], v[1])));
  for (const k of G.marks) if (!occ.has(k)) manual.add(k);
  if (SET.autoX) {
    const n = G.level.n;
    for (const id in G.placement) {
      const [r, c] = G.placement[id];
      for (let k = 0; k < n; k++) for (const kk of [key(r, k), key(k, c)]) if (!occ.has(kk) && !G.blocked.has(kk) && !manual.has(kk)) auto.add(kk);
    }
  }
  return { manual, auto };
}
function showMarks() { const { manual, auto } = marksSplit(); SC.setMarks(manual, auto); }
function displayMarks() {
  const out = new Set();
  const occ = new Set(Object.values(G.placement).map(v => key(v[0], v[1])));
  for (const k of G.marks) if (!occ.has(k)) out.add(k);
  if (SET.autoX) {
    const n = G.level.n;
    for (const id in G.placement) {
      const [r, c] = G.placement[id];
      for (let k = 0; k < n; k++) {
        for (const kk of [key(r, k), key(k, c)]) if (!occ.has(kk) && !G.blocked.has(kk)) out.add(kk);
      }
    }
  }
  return out;
}
function liveConflicts() {
  const res = check(G.level, G.placement);
  const bad = new Set();
  for (const cf of res.conflicts) if (cf.type === 'row' || cf.type === 'col') cf.who.forEach(w => bad.add(w));
  return { res, bad };
}

function refresh(animateCheck = true) {
  if (!G.level || !SC) { renderCards(); return; }
  SC.setPlacement({ ...G.placement });
  showMarks();
  SC.setSelected(G.sel && G.placement[G.sel] ? G.sel : null);
  const { res, bad } = liveConflicts();
  SC.highlightCells([...bad].map(id => G.placement[id]), 'error');
  SC.highlightCells(G.sel && G.placement[G.sel] ? [G.placement[G.sel]] : [], 'select');
  const el = G.sel && !G.placement[G.sel] && G.elim && G.elim[G.sel];
  SC.highlightCells(el ? el.map(k => k.split(',').map(Number)).filter(([r, c]) => !idAt(r, c) && !G.marks.has(key(r, c))) : [], 'dim');
  renderCards(bad);
  updateTools();
  saveCur();
  if (G.coop) coop.onBoard();   // [COOP] my board → the room (status chip, 👁️ unlock, ghosts)
  if (animateCheck && res.complete) evaluate(res);
}

async function evaluate(res) {
  const k = JSON.stringify(G.placement);
  if (res.ok) { win(); return; }
  if (G.lastWrongKey === k) return;
  G.lastWrongKey = k;
  const L = G.level;
  const who = new Set();
  const lines = [];
  const badClues = new Set(), badGlobals = new Set();
  for (const cf of res.conflicts) {
    if (cf.type === 'clue') { who.add(cf.who); badClues.add(cf.clue); lines.push(`הרמז של ${itemName(L, cf.who)} לא מתקיים: "${clueText(L, L.clues[cf.clue])}"`); }
    else if (cf.type === 'global') { badGlobals.add(cf.global); if (cf.who) who.add(cf.who); lines.push(`הכלל "${clueText(L, L.globals[cf.global])}" לא מתקיים.`); }
    else if (cf.type === 'thief') {
      cf.who.forEach(w => who.add(w)); who.add('T');
      const T = itemInfo(L, 'T');
      lines.push(cf.who.length ? `${cf.who.map(w => itemName(L, w)).join(' ו')} ביחד עם ${T.ref} בחדר – אבל הגנב היה לבד ${gv(T.g, 'איתו', 'איתה')}!`
        : `אף חשוד לא נמצא באותו חדר עם ${T.ref} – חייב להיות שם גנב אחד!`);
    } else if (cf.type === 'row' || cf.type === 'col') { cf.who.forEach(w => who.add(w)); lines.push(cf.type === 'row' ? 'שתי דמויות באותה שורה!' : 'שתי דמויות באותה עמודה!'); }
  }
  sfx('wrong');
  closeHint();
  SC.highlightCells([...who].filter(w => G.placement[w]).map(w => G.placement[w]), 'error');
  renderCards(new Set(who), badClues, badGlobals);
  say(`🤔 משהו לא מסתדר… ${lines[0] || ''}`, 'bad', 6000);
}

// ---------------------------------------------------------------- cards
function renderCards(bad = new Set(), badClues = new Set(), badGlobals = new Set()) {
  const L = G.level; if (!L) return;
  const ids = items().sort((a, b) => (b === 'T') - (a === 'T'));   // the treasure card first
  const glob = (L.globals || []).length ? `<div class="globals" aria-label="כללי הבית">${L.globals.map((g, gi) =>
    `<div class="gl${badGlobals.has(gi) ? ' bad' : ''}" data-gi="${gi}">${esc(clueText(L, g))}</div>`).join('')}</div>` : '';
  const cards = ids.map(id => {
    const I = itemInfo(L, id);
    const cls = (L.clues || []).map((c, ci) => ({ c, ci })).filter(x => x.c.who === id);
    let lines = cls.map(x => `<span class="cl${badClues.has(x.ci) ? ' bad' : ''}" data-ci="${x.ci}">${esc(clueText(L, x.c))}</span>`).join('');
    if (id === 'T') lines += `<span class="cl">${esc(treasureCardText(L))}</span>`;
    if (!lines) lines = `<span class="cl none">אין רמז – ${gv(I.g, 'הוא', 'היא')} ${gv(I.g, 'שומר', 'שומרת')} על שתיקה</span>`;
    const c = [
      'card', id === 'T' ? 'treasure' : '', G.placement[id] ? 'placed' : '', G.sel === id ? 'sel' : '', bad.has(id) ? 'bad' : '',
    ].filter(Boolean).join(' ');
    // [SIMPLE-UI] a big portrait card: picture, name, the clue under it
    return `<button type="button" class="${c}" data-id="${id}" style="--c:${colorOf(L, id)}" aria-pressed="${G.sel === id}"
      aria-label="${esc(I.name)}${G.placement[id] ? ' – במקום' : ''}">
      <span class="pt">${portraitHTML(L, id)}${id === 'T' ? '<span class="stamp">האוצר</span>' : ''}</span><span class="badge" aria-hidden="true">${bad.has(id) ? '!' : '✓'}</span>
      <b class="nm">${esc(I.name)}</b><span class="ct">${lines}</span></button>`;
  }).join('');
  const box = $('#cards');
  const row0 = box.querySelector('.cardrow');
  const scroll = box.scrollTop, scrollX = row0 ? row0.scrollLeft : 0;
  box.innerHTML = `<div class="cardrow">${glob}${cards}</div>`;   // the house rules are the first "card" of the row
  box.scrollTop = scroll; box.querySelector('.cardrow').scrollLeft = scrollX;
  wirePortraitFallback(box);
}

// tap / long-press on cards
let pressTimer = 0, pressFired = false;
$('#cards').addEventListener('pointerdown', e => {
  const card = e.target.closest('.card'); if (!card) return;
  pressFired = false; clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { pressFired = true; showClueHelp(card.dataset.id, card); }, 520);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#cards').addEventListener(ev, () => clearTimeout(pressTimer));
$('#cards').addEventListener('scroll', () => clearTimeout(pressTimer), { passive: true, capture: true });   // also the horizontal card row
$('#cards').addEventListener('contextmenu', e => { const card = e.target.closest('.card'); if (card) { e.preventDefault(); showClueHelp(card.dataset.id, card); } });
$('#cards').addEventListener('click', e => {
  const card = e.target.closest('.card'); if (!card) return;
  if (pressFired) { pressFired = false; return; }
  selectItem(card.dataset.id);
});
function selectItem(id) {
  if (G.done) return;
  if (coach && !coach.allowCard(id)) { coachNudge(); return; }
  G.sel = G.sel === id ? null : id;
  if (G.sel && G.mode !== 'place') setMode('place');
  sfx('select', 0.8);
  refresh(false);
  if (G.sel) {
    const I = itemInfo(G.level, id);
    setInstr(G.placement[id] ? `לחצו על משבצת כדי להזיז את ${I.name}` : `לחצו על משבצת כדי להציב את ${I.name}`);
  } else setInstr(INSTR);
  coachEvent({ type: 'select', id: G.sel });
}
function showClueHelp(id, card) {
  const L = G.level;
  const kinds = [...new Set((L.clues || []).filter(c => c.who === id).map(c => c.kind))];
  const defs = kinds.map(k => CLUE_HELP[k]).filter(Boolean);
  if (id === 'T') defs.push(CLUE_HELP.rules[3]);
  if (!defs.length) defs.push('אין רמז – משתמשים בכללים ובשאר הרמזים.');
  const pop = $('#clue-pop');
  pop.innerHTML = `<b>${esc(itemName(L, id))}</b>${defs.map(d => `<p>${esc(d)}</p>`).join('')}`;
  pop.hidden = false;
  const r = card.getBoundingClientRect();
  pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 10)}px`;
  sfx('toggle', 0.6);
  const close = () => { pop.hidden = true; document.removeEventListener('pointerdown', close, true); };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 50);
}
// ---------------------------------------------------------------- board input
function place(id, r, c, { quiet = false } = {}) {
  const k = key(r, c);
  if (G.blocked.has(k)) {
    const f = G.fAt[k]; sfx('error', 0.7);
    toast(`אי אפשר לעמוד על ${(FURNITURE[f.type] || {}).def || 'הרהיט'} 🚫`, 'bad');
    return false;
  }
  pushUndo();
  const other = idAt(r, c);
  if (other && other !== id) delete G.placement[other];
  G.placement[id] = [r, c];
  G.marks.delete(k);
  if (!quiet) sfx('place');
  G.sel = null;
  setInstr(INSTR);
  refresh();
  coachEvent({ type: 'place', id, cell: [r, c] });
  return true;
}
function removeItem(id) {
  pushUndo();
  delete G.placement[id];
  sfx('remove');
  refresh();
}
function toggleMark(r, c, val) {
  const k = key(r, c);
  if (G.blocked.has(k) || idAt(r, c)) return false;
  const want = val == null ? !G.marks.has(k) : val;
  if (want === G.marks.has(k)) return false;
  if (want) G.marks.add(k); else G.marks.delete(k);
  return true;
}
let markTipShown = false;
function onCellTap(r, c, floor) {
  if (!G.level || G.done || openModals()) return;
  // placing: the floor tile under the finger wins over a character whose body overlaps it from the cell in front
  if (G.sel && G.mode === 'place' && Array.isArray(floor) && (floor[0] !== r || floor[1] !== c) && !idAt(floor[0], floor[1])) [r, c] = floor;
  closeClueHelp();
  if (coach && !coach.allowCell(r, c)) { coachNudge(); return; }
  if (curHint) closeHint();
  const occ = idAt(r, c);
  if (G.mode === 'x') {
    if (occ) { selectItem(occ); return; }
    pushUndo();
    if (toggleMark(r, c)) { sfx('x', 0.8); refresh(false); } else G.undo.pop();
    return;
  }
  if (G.sel) {
    if (occ === G.sel) { const id = G.sel; G.sel = null; removeItem(id); return; }
    place(G.sel, r, c);
    return;
  }
  if (occ) {
    // pick the piece up: it goes back "into your hand" (selected) – the next tap puts it down again
    removeItem(occ);
    G.sel = occ; refresh(false);
    const I = itemInfo(G.level, occ);
    toast(`${I.name} ${gv(I.g, 'הוצא', 'הוצאה')} מהלוח – לחצו על משבצת כדי להציב שוב`);
    return;
  }
  pushUndo();
  if (toggleMark(r, c)) {
    sfx('x', 0.8); refresh(false);
    if (!markTipShown) { markTipShown = true; toast('סימנתם ✕. כדי להציב – בחרו קודם כרטיס של חשוד'); }
  } else G.undo.pop();
}
let drag = null;
function onCellDrag(r, c, phase) {
  if (!G.level || G.done || openModals()) return;
  if (phase === 'start') {
    if (curHint) closeHint();
    const occ = idAt(r, c);
    if (occ && G.mode === 'place' && !coach) { drag = { kind: 'move', id: occ, from: [r, c], last: [r, c] }; SC.highlightCells([[r, c]], 'hover'); return; }
    if (coach && !coach.allowDrag()) { drag = null; return; }
    if (occ) { drag = null; return; }
    pushUndo();
    drag = { kind: 'paint', val: !G.marks.has(key(r, c)), changed: false };
    if (toggleMark(r, c, drag.val)) { drag.changed = true; sfx('x', 0.6); showMarks(); }
    return;
  }
  if (!drag) return;
  if (phase === 'move') {
    if (drag.kind === 'paint') {
      if (toggleMark(r, c, drag.val)) { drag.changed = true; sfx('x', 0.45, 1 + Math.random() * 0.15); showMarks(); }
    } else { drag.last = [r, c]; SC.highlightCells([[r, c]], 'hover'); }
    return;
  }
  // end
  const d = drag; drag = null;
  if (d.kind === 'paint') { if (!d.changed) G.undo.pop(); refresh(false); return; }
  SC.highlightCells([], 'hover');
  if (d.last[0] !== d.from[0] || d.last[1] !== d.from[1]) place(d.id, d.last[0], d.last[1]);
}
function closeClueHelp() { $('#clue-pop').hidden = true; }

// ---------------------------------------------------------------- [FURNITURE-CLARITY] "what is this?"
// long press (≈450 ms) / right-click on a board cell: its name in the message line. Never places or marks anything.
const ON_WORDS = { sit: 'לשבת', lie: 'לשכב', stand: 'לעמוד' };
/** 'אפשר לשבת עליו' / 'חוסם – אי אפשר לעמוד עליה' (from the logic data, so it always matches the rules) */
function furnStatus(type) {
  const F = FURNITURE[type]; if (!F) return '';
  const on = gv(F.g, 'עליו', 'עליה');
  return F.block ? `${gv(F.g, 'חוסם', 'חוסמת')}, אי אפשר לעמוד ${on}` : `אפשר ${ON_WORDS[F.on] || 'לעמוד'} ${on}`;
}
const furnIcon = type => `<img class="msg-ic" src="${furnSprite(type)}" alt="" draggable="false">`;
let longTimer = 0;
function onCellLong(r, c, info = {}) {
  if (!G.level || openModals() || curScreen !== 'game') return;
  closeClueHelp();
  const L = G.level, f = info.furniture || G.fAt[key(r, c)] || null, F = f && FURNITURE[f.type];
  const room = roomName(L, L.cells[r][c]);
  const who = [idAt(r, c), ...(info.ghosts || []).map(g => g.id)].filter((v, i, a) => v && a.indexOf(v) === i);
  let html, cells = [[r, c]], kind = 'hover';
  if (who.length) {
    const names = who.map(id => (id === 'T' ? `האוצר: ${esc(itemName(L, id))}` : esc(itemName(L, id)))).join(' · ');
    html = `<b>${names}</b>${F ? ` · על ${esc(F.def)}` : ''} · ${esc(room)}`;
  } else if (F) {
    html = `${furnIcon(f.type)}<b>${esc(F.name)}</b> – ${furnStatus(f.type)}`;
  } else {
    html = `<b>${esc(room)}</b>`;
    kind = 'room'; cells = [];
    for (let rr = 0; rr < L.n; rr++) for (let cc = 0; cc < L.n; cc++) if (L.cells[rr][cc] === L.cells[r][c]) cells.push([rr, cc]);
  }
  sfx('select', 0.4);
  sayHTML(html, 3400);
  SC.highlightCells([], 'hover'); SC.highlightCells([], 'room');
  SC.highlightCells(cells, kind);
  clearTimeout(longTimer);
  longTimer = setTimeout(() => { if (SC) { SC.highlightCells([], 'hover'); SC.highlightCells([], 'room'); } }, 1600);
}
// ☰ → מקרא: the furniture of THIS level, picture + name + blocking / walkable
function openLegend() {
  const L = G.level; if (!L) return;
  const types = [...new Set((L.furniture || []).map(f => f.type))].filter(t => FURNITURE[t]);
  types.sort((a, b) => (FURNITURE[a].block - FURNITURE[b].block) || FURNITURE[a].name.localeCompare(FURNITURE[b].name, 'he'));
  $('#legend-list').innerHTML = types.length ? types.map(t => {
    const F = FURNITURE[t];
    return `<li class="${F.block ? 'blk' : 'walk'}"><img src="${furnSprite(t)}" alt="" draggable="false"><span><b>${esc(F.name)}</b><small>${furnStatus(t)}</small></span></li>`;
  }).join('') : '<li class="none">אין רהיטים בתעלומה הזאת</li>';
  $('#legend').hidden = false;
}
$('#legend-close').onclick = $('#legend-x').onclick = () => { $('#legend').hidden = true; };


// ---------------------------------------------------------------- tools
function setMode(m, silent) {
  G.mode = m;
  $('#btn-mark').classList.toggle('on', m === 'x'); $('#btn-mark').setAttribute('aria-pressed', m === 'x');
  if (!silent) sfx('toggle', 0.7);
  if (G.level) setInstr(m === 'x' ? 'לחצו או החליקו על משבצות כדי לסמן ✕' : INSTR);
  if (m === 'x' && G.sel) { G.sel = null; refresh(false); }
}
// [SIMPLE-UI] one ✕ button: on = marking mode, off = placing
$('#btn-mark').onclick = () => { if (coach && !coach.allowTools()) { coachNudge(); return; } setMode(G.mode === 'x' ? 'place' : 'x'); };
function updateTools() {
  $('#btn-undo').disabled = !G.undo.length || G.done;
  $('#btn-hint').disabled = G.done;
  // badge: the next hint costs a star (a solved level always keeps at least one)
  const cost = !!G.level && !G.level.tutorial && G.hints < 2 && !G.done;
  $('#hint-cnt').textContent = cost ? '−⭐' : ''; $('#hint-cnt').hidden = !cost;
}
$('#btn-undo').onclick = () => {
  if (coach && !coach.allowTools()) { coachNudge(); return; }
  const s = G.undo.pop(); if (!s || G.done) return;
  G.placement = JSON.parse(s.p); G.marks = new Set(s.m); G.elim = s.e ? JSON.parse(s.e) : {}; G.lastWrongKey = '';
  sfx('undo'); refresh(false);
};
// [SIMPLE-UI] one ☰ menu holds the rest: start over, how to play, settings, back to the map
$('#btn-menu').onclick = () => {
  if (coach && !coach.allowTools()) { coachNudge(); return; }
  $('#menu-reset').disabled = G.done || (!Object.keys(G.placement).length && !G.marks.size);
  $('#menu-map').textContent = '';
  $('#menu-map').innerHTML = G.coop && coop.active ? '<span aria-hidden="true">🤝</span>לחדר של ביחד' : '<span aria-hidden="true">🗺️</span>למפת התעלומות';
  $('#menu').hidden = false;
};
$('#menu-close').onclick = () => { $('#menu').hidden = true; };
$('#menu-reset').onclick = async () => {
  $('#menu').hidden = true;
  if (!(await confirmBox('להתחיל את התעלומה מחדש? כל ההצבות והסימונים יימחקו.'))) return;
  pushUndo(); G.placement = {}; G.marks = new Set(); G.elim = {}; G.sel = null; G.lastWrongKey = '';
  closeHint(); sfx('undo'); refresh(false);
};
$('#menu-help').onclick = () => { $('#menu').hidden = true; openHowto(); };
$('#menu-legend').onclick = () => { $('#menu').hidden = true; openLegend(); };
$('#menu-settings').onclick = () => { $('#menu').hidden = true; openSettings(); };
$('#menu-map').onclick = () => { $('#menu').hidden = true; $('#btn-game-back').onclick(); };
$('#btn-hint').onclick = () => { if (coach && !coach.allowTools()) { coachNudge(); return; } giveHint(); };
$('#btn-game-back').onclick = () => { if (G.coop && coop.active) { coop.backFromGame(); return; } saveCur(); persist(true); go(G.level ? `#area-${G.level.area}` : '#map'); };

// ---------------------------------------------------------------- hints
let curHint = null;
// "ל" + name: "השף פייר" → "לשף פייר", "דנה" → "לדנה"
const refName = (L, id) => { const n = itemName(L, id); return /^ה/.test(n) ? n.slice(1) : n; };
function giveHint() {
  if (!G.level || G.done) return;
  closeHint();
  const L = G.level;
  const h = deduce(L, { placement: G.placement, marks: [...displayMarks()], elim: G.elim });
  if (G.sel) { G.sel = null; setInstr(INSTR); refresh(false); }   // no stale dimmed cells under the hint
  curHint = h;
  if (h.type === 'done') { toast(h.text || 'כל הדמויות במקום!'); curHint = null; return; }
  if (!L.tutorial) G.hints++;
  sfx('hint');
  const box = $('#hintbox'), apply = $('#hb-apply');
  let text = h.text;
  apply.hidden = false;
  if (h.type === 'eliminate') {
    SC.highlightCells(h.cells, 'hint');
    if (h.row != null || h.col != null) {
      const line = []; for (let k = 0; k < L.n; k++) line.push(h.row != null ? [h.row, k] : [k, h.col]);
      SC.highlightCells(line, 'line');
    }
    // the ruled-out cells hold only for this item: they are kept as its own notes (shown dimmed when its card is selected);
    // cells that nobody unplaced can use any more also get a real ✕
    const nx = (h.xCells || []).length;
    apply.textContent = nx ? `רשמו ✕ (${nx})` : `רשמו ל${refName(L, h.who)}`;
    markHintClue(h);
  } else if (h.type === 'place') {
    SC.highlightCells([h.cell], 'hint');
    apply.textContent = `הציבו את ${itemName(L, h.who)}`;
    flashCard(h.who);
  } else if (h.type === 'wrong') {
    SC.highlightCells([h.cell], 'error');
    apply.textContent = `הוציאו את ${itemName(L, h.who)}`;
    flashCard(h.who);
  } else apply.hidden = true;
  const left = Math.max(1, 3 - G.hints);
  $('#hb-text').textContent = text + (L.tutorial ? '' : `  (נשארו ${'⭐'.repeat(left)})`);
  box.hidden = false;
  document.body.classList.add('hint-open');
  box.scrollIntoView && box.scrollIntoView({ block: 'nearest' });
  updateTools(); saveCur();
}
function markHintClue(h) {
  if (h.clue != null) {
    const el = $(`#cards .cl[data-ci="${h.clue}"]`);
    if (el) { el.classList.add('hint'); el.closest('.card').classList.add('hintc'); el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
  } else if (h.global != null) {
    const el = $(`#cards .gl[data-gi="${h.global}"]`); if (el) { el.classList.add('hint'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  } else flashCard(h.who);
}
function flashCard(id) {
  const el = $(`#cards .card[data-id="${id}"]`);
  if (el) { el.classList.add('hintc'); el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
}
function closeHint() {
  const was = !$('#hintbox').hidden;
  $('#hintbox').hidden = true; curHint = null;
  document.body.classList.remove('hint-open');
  if (SC && SC.highlightCells) { SC.highlightCells([], 'hint'); SC.highlightCells([], 'line'); }
  $$('#cards .hint').forEach(e => e.classList.remove('hint'));
  $$('#cards .hintc').forEach(e => e.classList.remove('hintc'));
}
$('#hb-close').onclick = () => { closeHint(); refresh(false); };
$('#hb-apply').onclick = () => {
  const h = curHint; closeHint();
  if (!h) return;
  if (h.type === 'eliminate') {
    pushUndo();
    const mine = new Set(G.elim[h.who] || []);
    for (const [r, c] of h.cells) mine.add(key(r, c));
    G.elim = { ...G.elim, [h.who]: [...mine] };
    for (const [r, c] of h.xCells || []) toggleMark(r, c, true);
    sfx('x');
    // show the item's notes right away: select it (its ruled-out cells are drawn dimmed)
    if (!G.placement[h.who]) {
      G.sel = h.who; if (G.mode !== 'place') setMode('place', true);
      setInstr(`משבצות כהות = נפסלו ל${refName(G.level, h.who)}`);
    }
    refresh(false);
  }
  else if (h.type === 'place') place(h.who, h.cell[0], h.cell[1]);
  else if (h.type === 'wrong') { G.sel = null; removeItem(h.who); }
};

// ---------------------------------------------------------------- timer
setInterval(() => {
  if (curScreen !== 'game' || !G.level || G.done || document.hidden || openModals() || !$('#stage-load').classList.contains('gone')) return;
  G.time += 1;
  $('#timer').textContent = fmtTime(G.time);
  if (G.time % 5 === 0) saveCur();
}, 1000);

// ---------------------------------------------------------------- win
async function win() {
  if (G.done) return;
  G.done = true;
  const L = G.level;
  closeHint(); endCoach(false);
  const thief = thiefOf(L, G.placement);
  if (G.coop && coop.active) {   // [COOP] online room: save to mystery-coop-save, tell the room, room win sheet
    updateTools(); SC.highlightCells(null); SC.setSelected(null);
    if (thief) { const el = $(`#cards .card[data-id="${thief}"]`); if (el) el.classList.add('thief'); }
    coop.onWin({ stars: Math.max(1, 3 - G.hints), thief, time: G.time, hints: G.hints });
    return;
  }
  if (G.coop) {   // debug preview of a co-op pool level: no save / unlocks / next level
    SC.highlightCells(null); SC.setSelected(null);
    try { await SC.playWin(thief); } catch {}
    say(`🤝 פתרתם את ${L.id}! (${itemName(L, thief || L.suspects[0].id)})`, 'good');
    return;
  }
  const stars = L.tutorial ? 3 : Math.max(1, 3 - G.hints);
  const prev = levelRec(L.id) || {};
  const best = prev.best ? Math.min(prev.best, Math.round(G.time)) : Math.round(G.time);
  const ai = ORDER[G.i].ai, wasOpen = LEVEL_AREAS[ai + 1] ? areaUnlocked(ai + 1) : true;
  SAVE.levels[L.id] = { solved: true, stars: Math.max(prev.stars || 0, stars), best };
  SAVE.last = L.id;   // [EXPAND] "continue" picks up after the last solved case
  const newArea = !wasOpen && areaUnlocked(ai + 1) ? LEVEL_AREAS[ai + 1].key : null;
  if (L.tutorial) SAVE.tutDone = true;
  SAVE.cur = null; persist(true);
  updateTools();
  SC.highlightCells(null);
  SC.setSelected(null);
  if (thief) { const el = $(`#cards .card[data-id="${thief}"]`); if (el) el.classList.add('thief'); }
  sfx('win');
  try { await SC.playWin(thief); } catch {}
  if (G.level !== L) return;
  // modal
  const I = itemInfo(L, thief || L.suspects[0].id), T = itemInfo(L, 'T');
  const tr = TREASURES[L.treasure.type] || {};
  const room = roomName(L, L.cells[G.placement.T[0]][G.placement.T[1]]);
  $('#win-portrait').innerHTML = portraitHTML(L, thief || L.suspects[0].id);
  wirePortraitFallback($('#win-portrait'));
  $('#win-text').innerHTML = `<b>${esc(I.name)}</b> ${gv(I.g, 'גנב', 'גנבה')} את ${esc(tr.def || T.ref)}! ${TREASURE_EMOJI[L.treasure.type] || ''}<br>
    <small>${gv(I.g, 'הוא היה', 'היא הייתה')} ${gv(I.g, 'היחיד', 'היחידה')} ב${esc(room.replace(/^ה/, ''))} עם ${esc(T.ref)}.</small>`;
  $('#win-meta').textContent = `⏱️ ${fmtTime(G.time)}${prev.best && best < prev.best ? ' · שיא חדש! 🎉' : prev.best ? ` · השיא: ${fmtTime(best)}` : ''}${G.hints && !L.tutorial ? ` · ${G.hints === 1 ? 'רמז אחד' : `${G.hints} רמזים`}` : ''}`;
  const tip = $('#win-tip');
  if (L.tutorial) { tip.hidden = false; tip.textContent = '🕵️ זכרו: הגנב הוא תמיד החשוד היחיד שהיה לבד עם האוצר באותו חדר. עכשיו אתם בלשים אמיתיים!'; }
  else tip.hidden = true;
  const hasNext = G.i + 1 < ORDER.length && ORDER[G.i + 1].ai === ai;   // next case in the same area
  $('#win-next').textContent = hasNext ? 'לתעלומה הבאה ←' : 'לכל התעלומות 🗺️';
  if (newArea) setTimeout(() => toast(`🎉 נפתח מקום חדש: ${(AREA_UI[newArea] || {}).emoji || ''} ${areaName(newArea)}!`, 'good', 4200), 1200);
  $('#win-map').hidden = !hasNext;       // on the last level the main button already goes to the map
  const starEls = $$('#win-stars i');
  starEls.forEach(s => s.classList.remove('on'));
  $('#win').hidden = false;
  if (hasNext) preloadSoon(G.i + 1);
  for (let k = 0; k < stars; k++) starEls[k].classList.add('on');
  sfx('star', 0.9);
}
// warm up the models of a level we're probably about to open (map screen / after a win)
function preloadSoon(i) {
  const o = ORDER[i]; if (!o) return;
  setTimeout(() => {
    fetchLevel(o.id).then(lv => {
      if (!lv) return;
      ensureScene().then(sc => sc.preloadLevel(lv)).catch(() => {});
    }).catch(() => {});
  }, 400);
}
$('#win-next').onclick = () => {
  $('#win').hidden = true;
  const n = G.i + 1;
  if (n < ORDER.length && ORDER[n].ai === ORDER[G.i].ai) go(`#play-${ORDER[n].id}`);
  else {
    const done = solvedIn(ORDER[G.i].ai) === LEVEL_AREAS[ORDER[G.i].ai].ids.length;
    toast(done ? `סיימתם את כל התעלומות ב${areaName(ORDER[G.i].area)}! 🎉` : 'עוד תעלומות מחכות לכם במפה 🗺️', 'good', 3500); go('#map');
  }
};
$('#win-replay').onclick = () => { $('#win').hidden = true; SAVE.cur = null; openLevel(G.i); };
$('#win-map').onclick = () => { $('#win').hidden = true; go(G.level ? `#area-${G.level.area}` : '#map'); };

// ---------------------------------------------------------------- how to play
function openHowto() {
  const defs = [
    ['בחדר / לא בחדר', CLUE_HELP.room], ['ליד', CLUE_HELP.near], ['על', CLUE_HELP.on], ['מעל / מתחת / מימין / משמאל', CLUE_HELP.dir],
    ['באותו חדר עם', CLUE_HELP.same], ['באותה שורה / עמודה עם חפץ', CLUE_HELP.row], ['בפינה של הבית', CLUE_HELP.corner],
    ['בפינה של חדר', CLUE_HELP.rcorner], ['בקצה הלוח', CLUE_HELP.edge], ['חדר ריק', CLUE_HELP.empty], ['אף אחד לא ישב על…', CLUE_HELP.nobodyOn],
  ];
  $('#howto-body').innerHTML = `
    <p>משהו יקר נעלם מהבית! כל חשוד עמד במשבצת אחת בלוח. קראו את הרמזים, הציבו כל אחד במקום הנכון – וגלו מי הגנב.</p>
    <h3>הכללים</h3><ol>${CLUE_HELP.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
    <h3>איך משחקים</h3><ul>
      <li>לוחצים על כרטיס של חשוד (או של האוצר), ואז על משבצת בלוח.</li>
      <li>לחיצה על דמות שכבר בלוח מוציאה אותה. אפשר גם לגרור אותה למשבצת אחרת.</li>
      <li>כשהכפתור <b>✕ סימון</b> דלוק, לוחצים או מחליקים אצבע על משבצות כדי לסמן שאי אפשר לעמוד שם.</li>
      <li>שם החדר כתוב בפינה שלו בלוח (לחיצה ארוכה על משבצת ריקה מראה את כל החדר).</li>
      <li>✕ אדום = סימון שלכם. ✕ אפור = סימון אוטומטי בשורה ובעמודה של מי שכבר הוצב.</li>
      <li>לחיצה ארוכה על כרטיס מסבירה בדיוק מה הרמז אומר.</li>
      <li>לא בטוחים מה יש במשבצת? <b>לחיצה ארוכה</b> עליה אומרת מה זה (כיסא, ספסל…) ואם אפשר לעמוד עליו.</li>
      <li>☰ תפריט: מקרא (כל הרהיטים בשלב), התחלה מחדש, הגדרות וחזרה למפה.</li>
      <li>💡 רמז מראה את הצעד ההגיוני הבא – אבל עולה כוכב. משבצות שרמז פסל רק לחשוד אחד נשמרות אצלו: בחרו את הכרטיס שלו והן יוצגו כהות.</li>
    </ul>
    <h3>מילון הרמזים</h3><dl>${defs.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>
    <p style="text-align:center;margin-top:14px"><button class="pill gold" id="howto-tut" type="button">🎓 הדרכה מודרכת (שלב 1)</button></p>`;
  $('#howto').hidden = false;
  $('#howto-tut').onclick = () => { $('#howto').hidden = true; SAVE.tutDone = false; if (SAVE.cur && SAVE.cur.id === ORDER[0].id) SAVE.cur = null; persist(); if (location.hash === `#play-${ORDER[0].id}`) openLevel(0); else go(`#play-${ORDER[0].id}`); };
}
$('#howto-close').onclick = $('#howto-x').onclick = () => { $('#howto').hidden = true; };

// ---------------------------------------------------------------- settings
function openSettings() {
  $('#set-sound').checked = SET.sound; $('#set-music').checked = SET.music;
  $('#set-autox').checked = SET.autoX;
  $('#version').textContent = `גרסה ${VERSION}${debugOn ? ' · debug' : ''}`;
  $('#settings').hidden = false;
}
$('#set-sound').onchange = e => { SET.sound = e.target.checked; saveSettings(); unlockAudio(); sfx('toggle'); };
$('#set-music').onchange = e => { SET.music = e.target.checked; saveSettings(); unlockAudio(); if (SET.music) { musicKey = null; playMusic(musicWanted); } else stopMusic(); };
$('#set-autox').onchange = e => { SET.autoX = e.target.checked; saveSettings(); if (G.level) refresh(false); };
$('#btn-wipe').onclick = async () => {
  if (!(await confirmBox('למחוק את כל ההתקדמות והכוכבים?'))) return;
  SAVE = { v: 1, levels: {}, cur: null, tutDone: false, settings: { ...SET } }; persist(true);
  $('#settings').hidden = true; toast('ההתקדמות נמחקה'); go('');
};
$('#settings-close').onclick = () => { $('#settings').hidden = true; };

// ---------------------------------------------------------------- guided tutorial (level 1)
let coach = null;
function buildCoachSteps(L) {
  const sol = L.solution;
  const firstClue = id => (L.clues || []).find(c => c.who === id);
  const onClue = (L.clues || []).find(c => c.kind === 'on' && c.who !== 'T');
  const nearClue = (L.clues || []).find(c => c.kind === 'near' && c.who !== 'T' && (!onClue || c.who !== onClue.who));
  const A = onClue ? onClue.who : L.suspects[0].id;
  const B = nearClue ? nearClue.who : L.suspects[1].id;
  const IA = itemInfo(L, A), IB = itemInfo(L, B), T = itemInfo(L, 'T');
  const rest = items().filter(id => id !== A && id !== B);
  const fName = c => (c && c.f && FURNITURE[c.f] ? FURNITURE[c.f].def : 'הרהיט');
  const card = id => () => $(`#cards .card[data-id="${id}"]`);
  const cell = id => () => ({ cell: sol[id] });
  const steps = [
    { text: `🔍 <b>${esc(T.ref)}</b> ${gv(T.g, 'נעלם', 'נעלמה')}! נגלה מי ${gv(T.g, 'לקח אותו', 'לקח אותה')} – בעזרת היגיון בלבד.`, next: true },
    { text: `<b>בכל שורה ובכל עמודה יש בדיוק אחד</b> (גם האוצר נחשב). במשבצת כהה יש רהיט חוסם – שם אי אפשר לעמוד. על כיסא, ספה, מיטה או שטיח – אפשר.`, target: () => $('#stage'), next: true, below: true },
    { text: `${esc(IA.name)}: "<b>${esc(clueText(L, firstClue(A)))}</b>". לחצו על הכרטיס של ${esc(IA.name)}.`, target: card(A), card: A, until: ev => ev.type === 'select' && ev.id === A },
    { text: `עכשיו לחצו על <b>${esc(fName(onClue))}</b> בלוח.`, target: cell(A), cell: sol[A], card: A, until: ev => ev.type === 'place' && ev.id === A },
    { text: SET.autoX ? `מעולה! בשורה ובעמודה של ${esc(IA.name)} אף אחד אחר לא יכול לעמוד – לכן הופיע שם <b>✕</b> אפור. בכפתור "✕ סימון" אפשר לסמן ✕ לבד.`
      : `מעולה! בשורה ובעמודה של ${esc(IA.name)} אף אחד אחר לא יכול לעמוד. בכפתור "✕ סימון" אפשר לסמן שם ✕.`, target: () => $('#tools'), next: true },
    { text: `"<b>${esc(clueText(L, nearClue || firstClue(B)))}</b>"<br><b>ליד</b> = משבצת צמודה (למעלה, למטה, ימינה או שמאלה) <b>באותו חדר</b>. לחצו על ${esc(IB.name)}.`, target: card(B), card: B, until: ev => ev.type === 'select' && ev.id === B },
    { text: `ליד ${esc(fName(nearClue))} נשארה רק משבצת אחת פנויה. הציבו שם את ${esc(IB.name)}.`, target: cell(B), cell: sol[B], card: B, until: ev => ev.type === 'place' && ev.id === B },
    { text: `🕵️ <b>הגנב הוא החשוד היחיד שנמצא באותו חדר עם ${esc(T.ref)}</b> – לא שניים ולא אף אחד.`, target: card('T'), next: true },
    { text: `עכשיו לבד: ${rest.map(id => esc(itemName(L, id))).join(' ו')}. תקועים? 💡 רמז.`, target: card(rest[rest.length - 1]), next: true, last: true },
  ];
  return steps;
}
function startCoach() {
  const L = G.level;
  coach = {
    steps: buildCoachSteps(L), k: 0,
    get step() { return this.steps[this.k]; },
    allowCard(id) { const s = this.step; return !s || s.next || !s.card || s.card === id; },
    allowCell(r, c) { const s = this.step; if (!s || s.next) return !s || !!s.last; return !!(s.cell && s.cell[0] === r && s.cell[1] === c && G.sel === s.card); },
    allowDrag() { return false; },
    allowTools() { const s = this.step; return !s || !!s.last; },
  };
  $('#coach').hidden = false;
  showCoachStep();
}
function showCoachStep() {
  const s = coach && coach.step;
  if (!s) { endCoach(false); return; }
  $('#coach-text').innerHTML = s.text;
  $('#coach-next').hidden = !s.next;
  $('#coach-next').textContent = s.last ? 'יאללה!' : 'הבא ←';
  $('#coach').classList.toggle('passthru', !s.next);
  positionCoach();
}
function positionCoach() {
  if (!coach || !coach.step) return;
  const s = coach.step;
  const ring = $('#coach-ring'), arrow = $('#coach-arrow'), bub = $('#coach-bubble');
  let rect = null;
  const t = s.target && s.target();
  if (t && t.cell && SC && SC.project) {
    const st = $('#stage').getBoundingClientRect();
    const p = SC.project(t.cell[0], t.cell[1], 0);
    const q = SC.project(t.cell[0], t.cell[1] + 1, 0);
    const sz = Math.max(36, Math.min(110, Math.abs(q.x - p.x) * 1.15));
    rect = { left: st.left + p.x - sz / 2, top: st.top + p.y - sz / 2, width: sz, height: sz };
  } else if (t && t.getBoundingClientRect) {
    if (t.closest && t.closest('#cards')) { const box = $('#cards').getBoundingClientRect(), tr = t.getBoundingClientRect(); if (tr.top < box.top || tr.bottom > box.bottom || tr.left < box.left || tr.right > box.right) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    const r = t.getBoundingClientRect(); rect = { left: r.left - 4, top: r.top - 4, width: r.width + 8, height: r.height + 8 };
  }
  const H = window.innerHeight;
  if (rect) {
    ring.classList.remove('none');
    Object.assign(ring.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
    $('#coach-dim').style.opacity = '0';
    const mid = rect.top + rect.height / 2;
    const arrowUp = mid < H * 0.3;
    arrow.hidden = (!!s.below && rect.height > H * 0.4) || rect.width > window.innerWidth * 0.6;   // the ring says enough on wide targets
    arrow.classList.toggle('up', arrowUp);
    arrow.style.left = (rect.left + rect.width / 2 - 19) + 'px';
    arrow.style.top = (arrowUp ? rect.top + rect.height + 4 : rect.top - 48) + 'px';
    // wide screens: put the bubble beside the target instead of over the board
    const W = window.innerWidth;
    Object.assign(bub.style, { left: '', right: '', width: '', margin: '' });
    if (W > H * 1.3) {
      const cx = rect.left + rect.width / 2;
      const room = cx > W / 2 ? rect.left - 24 : W - (rect.left + rect.width) - 24;
      if (room >= 250) {
        const w = Math.min(440, room);
        Object.assign(bub.style, { width: w + 'px', margin: '0', right: 'auto', left: (cx > W / 2 ? Math.max(12, rect.left - 12 - w) : rect.left + rect.width + 12) + 'px' });
        const bh2 = bub.offsetHeight || 150;
        bub.style.top = Math.max(10, Math.min(H - bh2 - 10, rect.top + rect.height / 2 - bh2 / 2)) + 'px';
        return;
      }
    }
    const bh = bub.offsetHeight || 150;
    let top;
    if (s.below || rect.height > H * 0.4) top = H - bh - 16;
    else if (mid > H * 0.5) top = Math.max(10, rect.top - bh - 60);
    else top = Math.min(H - bh - 10, rect.top + rect.height + 56);
    bub.style.top = top + 'px';
  } else {
    ring.classList.add('none'); arrow.hidden = true;
    Object.assign(bub.style, { left: '', right: '', width: '', margin: '' });
    $('#coach-dim').style.opacity = '1';
    bub.style.top = Math.max(10, H / 2 - (bub.offsetHeight || 150) / 2) + 'px';
  }
}
function coachEvent(ev) {
  if (!coach) return;
  const s = coach.step;
  if (s && s.until && s.until(ev)) { coach.k++; sfx('sparkle', 0.7); setTimeout(showCoachStep, 350); }
}
function coachNudge() {
  sfx('error', 0.5);
  const b = $('#coach-bubble'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = 'shake .4s';
}
function endCoach(silent) {
  if (!coach) return;
  coach = null;
  $('#coach').hidden = true;
  if (!silent) { SAVE.tutDone = true; persist(); }
}
$('#coach-next').onclick = () => { if (!coach) return; const s = coach.step; sfx('select', 0.7); if (s && s.last) { endCoach(false); return; } coach.k++; showCoachStep(); };
$('#coach-skip').onclick = () => { endCoach(false); };
window.addEventListener('resize', () => setTimeout(positionCoach, 120));
setInterval(() => { if (coach && coach.step && coach.step.cell) positionCoach(); }, 500);

// ---------------------------------------------------------------- debug
if (debugOn) {
  window.__mystery = {
    VERSION, ORDER, LEVEL_AREAS, fetchLevel, G, SET, get SAVE() { return SAVE; }, get scene() { return SC; },
    jump(n) { debugUnlocked = true; go(`#play-${n}`); },
    unlockAll() { debugUnlocked = true; if (mapView) renderArea(mapView); else renderMap(); },
    showSolution() { if (!G.level) return; SC.highlightCells(Object.values(G.level.solution), 'ok'); return G.level.solution; },
    solve(leaveOne = false) {
      if (!G.level) return;
      endCoach(true);
      const sol = G.level.solution; const ids = items();
      pushUndo();
      G.placement = {}; ids.slice(0, leaveOne ? -1 : ids.length).forEach(id => { G.placement[id] = [...sol[id]]; });
      refresh();
    },
    wrong() { // fill a complete but wrong board (swap the columns of two items)
      if (!G.level) return;
      endCoach(true);
      const sol = G.level.solution, ids = items();
      for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
        const pl = {}; ids.forEach(id => { pl[id] = [...sol[id]]; });
        const a = pl[ids[x]], b = pl[ids[y]]; const t = a[1]; a[1] = b[1]; b[1] = t;
        if (G.blocked.has(key(a[0], a[1])) || G.blocked.has(key(b[0], b[1]))) continue;
        if (check(G.level, pl).ok) continue;
        G.placement = pl; G.lastWrongKey = ''; refresh(); return [ids[x], ids[y]];
      }
    },
    hint: () => giveHint(),
    place(p) { G.placement = JSON.parse(JSON.stringify(p)); G.lastWrongKey = ''; refresh(); },
    coach: () => coach,
    wipe() { localStorage.removeItem(SAVE_KEY); SAVE = loadSave(); },
  };
  if (params.has('level')) { debugUnlocked = true; if (!location.hash) history.replaceState(null, '', `#play-${params.get('level')}`); }
  // ?debug=1&coop=c17 – open a level of the CO-OP pool (mystery/coop/, never loaded by the solo game) for testing
  window.__mystery.openCoop = async (id) => {
    const C = await import('./mystery/coop/index.js?v=70');
    const lv = await C.loadLevel(id);
    if (!lv) { toast('אין שלב שיתופי ' + id, 'bad'); return null; }
    await openLevel(-1, lv);
    return lv;
  };
}

// ---------------------------------------------------------------- co-op
const coop = initCoop({
  G, sc: () => SC, openLevel: lv => openLevel(-1, lv), show, go, toast, sfx, refresh: () => refresh(false), check, thiefOf, itemName,
  areaName, portraitHTML, wirePortraits: wirePortraitFallback, playWin: t => SC.playWin(t), playMenu: () => playMusic('menu'),
});

// ---------------------------------------------------------------- boot
$('#version').textContent = `גרסה ${VERSION}`;
window.addEventListener('pagehide', () => { saveCur(); persist(true); });
if (debugOn && params.has('coop')) window.__mystery.openCoop(params.get('coop'));
else route();
