// "תחנת החלל" – shell: HUD, panels, popups, save/load, offline, daily gift, settings, ending screens [SHELL]
// Logic lives in space-econ.js (pure), rendering in space-scene.js (PixiJS). This file wires them to the HTML UI.
// Works without the scene too (CSS fallback asteroid + HTML comet), so the game is playable even if WebGL fails.
import * as E from './space-econ.js?v=61';
import * as A from './space/manifest.js?v=61';

export const VERSION = 61;
const params = new URLSearchParams(location.search);
const debugOn = params.get('debug') === '1';

// The save timestamp is read synchronously before anything can rewrite it (version reload, pagehide while loading…),
// so the offline time is never lost. It is a high-water mark: setting the clock back never moves it back.
const SAVE_T0 = 'space-save-t';
const BOOT_T = (() => { try { return +localStorage.getItem(SAVE_T0) || 0; } catch { return 0; } })();
let booted = false, versionCheckedAt = 0;
function checkVersion() {
  versionCheckedAt = Date.now();
  fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })
    .then(r => r.json())
    .then(({ version }) => {
      if (version <= VERSION) return;
      const key = `space-reloaded-${version}`;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
      if (booted) try { saveNow(); } catch {}
      params.set('v', version);
      location.replace(`${location.pathname}?${params}${location.hash}`);
    })
    .catch(() => {});
}
checkVersion();

const { D, fmt, fmtTime, MACHINES, GATE, CHALLENGES } = E;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

// ---------------------------------------------------------------- storage
const SAVE_KEY = 'space-save', SAVE_T = SAVE_T0, SET_KEY = 'space-settings', UI_KEY = 'space-ui';
const SET = { sound: true, music: true, vibrate: true, quality: 'high', amount: 1, cheats: false, cheatProd: 1e6, cheatTap: 1e6 };
try { Object.assign(SET, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch {}
for (const k of ['cheatProd', 'cheatTap']) if (![1, 1e3, 1e6, 1e9].includes(SET[k])) SET[k] = 1e6;
const saveSet = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch {} };
const UI = { tab: 'machines', achSeen: 0 };
try { Object.assign(UI, JSON.parse(localStorage.getItem(UI_KEY) || '{}')); } catch {}
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(UI)); } catch {} };

let game = null, endingOn = false;
// a save is only accepted if it parses AND actually runs (the econ sanitizes, this catches anything left)
function trySave(o) { const g = E.createGame(o); g.tick(0.01); g.machineInfo(0); g.upgradeList(); g.gateInfo(); g.serialize(); return g; }
let saveBroken = false;
function loadGame() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch {}
  if (raw) {
    try { game = trySave(JSON.parse(raw)); }
    catch (e) {
      console.warn('space: bad save, starting fresh (backup in space-save-bak)', e);
      try { localStorage.setItem('space-save-bak', raw); } catch {}
      saveBroken = true; raw = null;
    }
  }
  if (!game) game = E.createGame(null);
  return raw;
}
const saveHW = () => { try { return +localStorage.getItem(SAVE_T) || 0; } catch { return 0; } };
function saveNow() {
  if (!game || stopSaving) return;
  try { localStorage.setItem(SAVE_KEY, game.serialize()); localStorage.setItem(SAVE_T, String(Math.max(Date.now(), saveHW()))); } catch {}
}
// export code: "SPACE1:" + base64(utf-8 json)
const b64e = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64d = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
function exportCode() { saveNow(); return 'SPACE1:' + b64e(game.serialize()); }
function importCode(code) {
  code = String(code || '').trim().replace(/\s+/g, '');
  let json = null;
  if (code.startsWith('SPACE1:')) json = b64d(code.slice(7));
  else if (code.startsWith('{')) json = code;
  else json = b64d(code);
  const o = JSON.parse(json);
  if (!o || typeof o !== 'object' || !Array.isArray(o.machines)) throw new Error('not a save');
  return trySave(o).serialize();           // validates by running it; stores the sanitized save
}

// ---------------------------------------------------------------- icons (CSS-sized sprites from the icons atlas)
const SH = A.ICON_SHEET;
function icss(name) {
  const f = A.ICON_FRAMES[name] || A.ICON_FRAMES.crystal;
  return `background:url(${A.BASE}${SH.image}) no-repeat ${(f[0] / (SH.w - SH.cell)) * 100}% ${(f[1] / (SH.h - SH.cell)) * 100}% / ${(SH.w / SH.cell) * 100}% ${(SH.h / SH.cell) * 100}%;`;
}
const ic = (name, cls = '') => `<i class="ico ${cls}" style="${icss(name)}"></i>`;
function paintIcons(root = document) { for (const el of $$('[data-ic]', root)) el.style.cssText += icss(el.dataset.ic); }
const cost = (x, icon = 'crystal') => `<span class="cost">${ic(icon)}${fmt(x)}</span>`;

// ---------------------------------------------------------------- audio
let actx = null, sfxBus = null, audioReady = false;
const sfxBuf = {}, sfxLast = {};
// iOS: only touchend/click count as audio gestures (not pointerdown = touchstart); the context can also be
// 'interrupted' (calls, Siri, background), so every gesture re-resumes it and restarts paused music.
function unlockAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    sfxBus = actx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(actx.destination);
    audioReady = true;
    loadSfx();
  }
  if (actx.state !== 'running') actx.resume().catch(() => {});
  if (!unlockAudio.primed) {
    unlockAudio.primed = true;
    try { const b = actx.createBuffer(1, 1, 22050), s = actx.createBufferSource(); s.buffer = b; s.connect(actx.destination); s.start(0); } catch {}
    // two persistent <audio> elements, primed inside the gesture; later tracks just swap .src (no new Audio() outside a gesture)
    const src0 = `${A.BASE}${A.MUSIC[musicIndex()].src}?v=${A.ASSET_VERSION}`;
    for (const el of music.els) { if (!el.getAttribute('src')) el.src = src0; el.muted = true; el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; }); }
  }
  if (SET.music && (!music.el || music.el.paused)) syncMusic();
}
async function loadSfx() {
  const jobs = [];
  for (const [k, v] of Object.entries(A.SFX)) {
    const srcs = Array.isArray(v.src) ? v.src : [v.src];
    sfxBuf[k] = [];
    srcs.forEach((src, i) => jobs.push((async () => {
      try {
        const r = await fetch(`${A.BASE}${src}?v=${A.ASSET_VERSION}`);
        if (!r.ok) return;
        const ab = await r.arrayBuffer();
        sfxBuf[k][i] = await new Promise((res, rej) => actx.decodeAudioData(ab, res, rej));
      } catch {}
    })()));
  }
  await Promise.all(jobs);
}
const SFX_GAP = { tap: 35, crystal: 70, buy: 40, click: 30 };
function sfx(name, vol = 1, rate = 1) {
  if (!SET.sound || !actx || actx.state !== 'running') return;
  const t = now(); if (t - (sfxLast[name] || 0) < (SFX_GAP[name] ?? 60)) return; sfxLast[name] = t;
  const list = (sfxBuf[name] || []).filter(Boolean); if (!list.length) return;
  const b = list[Math.floor(Math.random() * list.length)];
  const s = actx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
  const g = actx.createGain(); g.gain.value = (A.SFX[name]?.vol ?? 0.6) * vol;
  s.connect(g).connect(sfxBus); s.start();
  return s;
}
const buzz = (p) => { if (!SET.vibrate || navigator.userActivation?.hasBeenActive === false) return; try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// music: two persistent <audio> elements, crossfaded on galaxy change by swapping their src
const music = { el: null, idx: -1, fadeT: 0, els: [0, 1].map(() => { const a = new Audio(); a.loop = true; a.preload = 'none'; a.volume = 0; return a; }), k: 0 };
function musicIndex() { const g = game.galaxy(); return (g.music ?? 0) % A.MUSIC.length; }
function syncMusic() {
  const want = SET.music && audioReady && !document.hidden && !endingOn;
  const idx = musicIndex();
  if (want && (!music.el || music.idx !== idx)) {
    const old = music.el;
    music.k ^= 1;
    const el = music.els[music.k];
    if (el === old) return;
    el.src = `${A.BASE}${A.MUSIC[idx].src}?v=${A.ASSET_VERSION}`; el.volume = 0; el.preload = 'auto';
    music.el = el; music.idx = idx;
    el.play().catch(() => {});
    fadeAudio(el, A.MUSIC_VOLUME * 0.7, 1600);
    if (old) fadeAudio(old, 0, 1200, () => { if (old !== music.el) old.pause(); });
  } else if (want && music.el.paused) { music.el.play().catch(() => {}); fadeAudio(music.el, A.MUSIC_VOLUME * 0.7, 800); }
  else if (!want && music.el && !music.el.paused) { const el = music.el; fadeAudio(el, 0, 500, () => el.pause()); }
}
function fadeAudio(el, to, ms, done) {
  const from = el.volume, t0 = now();
  const step = () => {
    const k = clamp((now() - t0) / ms, 0, 1);
    try { el.volume = clamp(from + (to - from) * k, 0, 1); } catch {}
    if (k < 1) requestAnimationFrame(step); else done && done();
  };
  step();
}
for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, unlockAudio, { capture: true });
// iOS Safari ignores user-scalable=no: block pinch zoom
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

// ---------------------------------------------------------------- DOM refs
const $play = $('#play'), $stage = $('#stage'), $fx = $('#fx'), $rock = $('#rock'), $cometFb = $('#comet-fb');
const $crystalVal = $('#crystal-val'), $crystalIco = $('#crystal-ico'), $rate = $('#rate-val'), $tapVal = $('#tap-val'), $tapWrap = $('#tap-val-wrap');
const $dust = $('#dust-val'), $galName = $('#gal-name'), $buffs = $('#buffs');
const $tabs = $('#tabs'), $views = $('#views'), $toasts = $('#toasts'), $modal = $('#modal'), $ending = $('#ending');
paintIcons();
const $home = $('#home-link'); $home.href = './' + (debugOn ? '?debug=1' : '');

// ---------------------------------------------------------------- theme
function hexHue(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
function applyTheme() {
  const g = game.galaxy(), [bg, neb, acc] = g.tint, st = document.documentElement.style;
  st.setProperty('--bg', bg); st.setProperty('--neb', neb); st.setProperty('--accent', acc);
  st.setProperty('--neb-hue', `${Math.round(hexHue(neb) - 40)}deg`);
  $('meta[name="theme-color"]').content = bg;
  $galName.textContent = galaxyLabel();
  $('#hud-galaxy').title = `${g.bonusName}: ${g.bonusDesc}`;
  const gi = $('#hud-galaxy .ico'); if (gi) gi.style.cssText = icss(A.BONUS_ICONS[g.bonus] || 'galaxy');
}

// ---------------------------------------------------------------- scene (or fallback)
let scene = null, fallback = false;
function withTimeout(p, ms) { return Promise.race([p, sleep(ms).then(() => { throw new Error('timeout'); })]); }
async function loadScene() {
  try {
    const mod = await withTimeout(import(`./space-scene.js?v=${VERSION}`), 15000);
    const s = await withTimeout(Promise.resolve(mod.createScene($stage, { quality: SET.quality, debug: debugOn })), 20000);
    if (!s) throw new Error('no scene');
    scene = s;
  } catch (e) {
    console.warn('space: scene unavailable, using the HTML fallback', e);
    scene = null;
  }
  if (scene) {
    try { scene.onTap((x, y) => doTap(x, y)); } catch (e) { console.warn(e); }
    sceneCall('setGalaxy', game.state.galaxy);
    sceneCall('setMachines', game.state.machines.slice());
    sceneCall('gateStage', game.state.gate);
  } else enableFallback();
}
function sceneCall(fn, ...args) {
  if (!scene || typeof scene[fn] !== 'function') return undefined;
  try { return scene[fn](...args); } catch (e) { console.warn(`space: scene.${fn} failed`, e); return undefined; }
}
async function enableFallback() {
  fallback = true;
  $rock.hidden = false;
  try {
    const j = await (await fetch(`${A.BASE}${A.ATLASES.asteroid.json}`)).json();
    const [W, H] = A.ATLASES.asteroid.size;
    const bgFor = (name) => {
      const f = j.frames[name].frame;
      return `background-image:url(${A.BASE}${A.ATLASES.asteroid.image});background-size:${W / f.w * 100}% ${H / f.h * 100}%;background-position:${f.x / (W - f.w) * 100}% ${f.y / (H - f.h) * 100}%`;
    };
    $rock.querySelector('.rk-body').style.cssText = bgFor('asteroid');
    $rock.querySelector('.rk-crys').style.cssText = bgFor('asteroid_crystals');
  } catch {}
  $rock.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = $play.getBoundingClientRect();
    doTap(e.clientX - r.left, e.clientY - r.top);
    $rock.classList.add('hit'); setTimeout(() => $rock.classList.remove('hit'), 80);
  });
  $cometFb.addEventListener('pointerdown', (e) => { e.preventDefault(); $cometFb.hidden = true; catchComet(); });
}
// floating number + flying crystals in HTML (fallback only)
function fxNumber(x, y, text, big) {
  const el = document.createElement('div');
  el.className = 'fnum' + (big ? ' big' : ''); el.textContent = text;
  el.style.left = `${x + (Math.random() - 0.5) * 40}px`; el.style.top = `${y - 10}px`;
  $fx.appendChild(el); setTimeout(() => el.remove(), 1000);
}
function flyCrystals(from, n = 3) {
  if (scene) { sceneCall('flyCrystals', from, $crystalIco, n); setTimeout(bumpCounter, 650); return; }
  const tr = $crystalIco.getBoundingClientRect(), pr = $play.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.className = 'fly'; el.style.cssText += icss('crystal');
    const x0 = from.x + (Math.random() - 0.5) * 50, y0 = from.y + (Math.random() - 0.5) * 50;
    el.style.left = `${x0}px`; el.style.top = `${y0}px`;
    $fx.appendChild(el);
    setTimeout(() => { el.style.transform = `translate(${tr.left - pr.left + 12 - x0}px, ${tr.top - pr.top + 12 - y0}px) scale(.6)`; el.style.opacity = '.4'; }, 30 + i * 60);
    setTimeout(() => { el.remove(); bumpCounter(); }, 760 + i * 60);
  }
}
let bumpT = 0;
function bumpCounter() {
  $crystalIco.classList.add('bump'); clearTimeout(bumpT); bumpT = setTimeout(() => $crystalIco.classList.remove('bump'), 120);
  sfx('crystal', 0.6);
}

// ---------------------------------------------------------------- tapping
let tapCount = 0, notapToastAt = 0;
function doTap(x, y) {
  unlockAudio();
  if (game.state.challenge === 'notap') {
    if (now() - notapToastAt > 4000) { notapToastAt = now(); toast({ icon: 'up_tap', title: 'אתגר "בלי ידיים"', text: 'בסבב הזה המכונות עושות את כל העבודה' }); }
    return;
  }
  const v = game.tap();
  if (!v || v.isZero?.()) return;
  tapCount++;
  const storm = game.state.buffs.some(b => b.type === 'tapstorm');
  sfx(storm ? 'crit' : 'tap', storm ? 0.7 : 1, storm ? 1 : 0.9 + Math.random() * 0.2);
  buzz(storm ? 12 : 5);
  const text = '+' + fmt(v);
  if (scene) sceneCall('tapFx', x, y, text);
  else fxNumber(x, y, text, storm);
  if (tapCount % 2 === 1 || storm) flyCrystals({ x, y }, storm || tapCount < 30 ? 3 : 2);
}

// ---------------------------------------------------------------- comets
let cometLive = false;
function spawnComet() {
  cometLive = true;
  sfx('cometAppear'); setTimeout(() => sfx('whoosh', 0.8), 300);
  if (scene) sceneCall('comet', () => catchComet());
  else { $cometFb.hidden = false; $cometFb.style.animation = 'none'; void $cometFb.offsetWidth; $cometFb.style.animation = ''; }
}
function catchComet() {
  if (!cometLive) return null;
  const r = game.catchComet();
  cometLive = false; $cometFb.hidden = true;
  if (!r) return null;
  sfx('comet'); buzz([20, 40, 30]);
  const pr = $play.getBoundingClientRect();
  if (r.type === 'bundle') {
    toast({ icon: A.BUFF_ICONS.bundle, title: `${r.name}!`, text: `קיבלת ${fmt(r.amount)} גבישים`, cls: 'buff' });
    flyCrystals({ x: pr.width / 2, y: pr.height * 0.4 }, 8);
  }
  return r;
}

// galaxy 7 is replayed several times before the last gate stages: show which cycle this is
function galaxyLabel() {
  const s = game.state, g = game.galaxy();
  return s.galaxy === 7 && s.supernovas > 6 ? `${g.name} · מחזור ${s.supernovas - 5}` : g.name;
}
// "+480 סקסטיליון" for RTL: the signed number is an LTR island, the Hebrew word stays on its left
function signed(x, opts) {
  const t = fmt(x, opts), i = t.indexOf(' ');
  return i < 0 ? `<bdi dir="ltr">+${t}</bdi>` : `<bdi dir="ltr">+${t.slice(0, i)}</bdi> ${t.slice(i + 1)}`;
}

// Hebrew "to <name>": ל + name, and the definite ה merges into it (לסומבררו, not להסומבררו)
const toName = (n) => 'ל' + (n.startsWith('ה') ? n.slice(1) : n);

// ---------------------------------------------------------------- toasts
const toastQ = [];
let toastHold = false, lastAch = null;
function toast({ icon = 'crystal', title = '', text = '', cls = '', ms = 3200, key = '', prio = false }) {
  // achievements that arrive within 1 s merge into one toast
  if (cls === 'tach') {
    const t = now();
    if (lastAch && t - lastAch.at < 1000 && toastQ.includes(lastAch.item)) {
      lastAch.n++; lastAch.at = t;
      Object.assign(lastAch.item, { cls: 'tach multi', title: `${lastAch.n} הישגים חדשים!`, text: `${lastAch.names.concat(title).slice(-3).join(' · ')} · +${lastAch.n}% ייצור` });
      lastAch.names.push(title);
      return;
    }
  }
  // a keyed toast replaces a queued one with the same key (e.g. only the newest "welcome to galaxy X")
  if (key) for (let i = toastQ.length - 1; i >= 0; i--) if (toastQ[i].key === key) toastQ.splice(i, 1);
  // keep the queue short: old achievement / milestone toasts are dropped first
  while (toastQ.length > 5) { const i = toastQ.findIndex(t => !t.key); toastQ.splice(i >= 0 ? i : 0, 1); }
  const item = { icon, title, text, cls, ms, key };
  toastQ[prio ? 'unshift' : 'push'](item);
  if (cls === 'tach') lastAch = { at: now(), item, n: 1, names: [title] };
  // hold a freshly queued toast a moment so a burst can merge
  setTimeout(pumpToasts, cls === 'tach' ? 250 : 0);
}
function pumpToasts() {
  if (endingOn || toastHold) return;
  while (toastQ.length && $toasts.children.length < 2) {
    const t = toastQ.shift();
    const el = document.createElement('div');
    el.className = `toast ${t.cls}`;
    el.innerHTML = `${ic(t.icon)}<div><b>${esc(t.title)}</b>${t.text ? `<small>${esc(t.text)}</small>` : ''}</div>`;
    $toasts.appendChild(el);
    let gone = false;
    const drop = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => { el.remove(); pumpToasts(); }, 340); };
    setTimeout(drop, t.ms);
  }
}

// ---------------------------------------------------------------- modal (queued)
const modalQ = [];
let modalOpen = false;
function modal(html, bind, { closable = true } = {}) {
  return new Promise((resolve) => { modalQ.push({ html, bind, closable, resolve }); pumpModal(); });
}
function pumpModal() {
  if (modalOpen || !modalQ.length) return;
  const m = modalQ.shift(); modalOpen = true;
  const card = $('.modal-card', $modal);
  card.innerHTML = (m.closable ? '<button class="x" data-close aria-label="סגירה">✕</button>' : '') + m.html;
  paintIcons(card);
  $modal.hidden = false; $modal.classList.remove('out');
  sfx('open');
  let done = false;
  const close = (val) => {
    if (done) return; done = true;
    sfx('close');
    $modal.classList.add('out');
    setTimeout(() => { $modal.hidden = true; modalOpen = false; m.resolve(val); pumpModal(); }, 200);
  };
  for (const b of $$('[data-close]', card)) b.addEventListener('click', () => close(null));
  $modal.onpointerdown = (e) => { if (m.closable && e.target === $modal) close(null); };
  m.bind && m.bind(card, close);
}
const confirmBox = (title, text, yes = 'כן', cls = 'gold') => modal(
  `<h2>${title}</h2><p>${text}</p><div class="btns row"><button class="btn ${cls}" data-yes>${yes}</button><button class="btn ghost" data-close>ביטול</button></div>`,
  (card, close) => { $('[data-yes]', card).onclick = () => close(true); });

// count-up number inside popups
function countUp(el, target, ms = 1200) {
  const T = D.from(target), t0 = now();
  const step = () => {
    const k = clamp((now() - t0) / ms, 0, 1), e = 1 - Math.pow(1 - k, 3);
    const h = signed(k >= 1 ? T : T.mul(e)); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  step();
}

// ---------------------------------------------------------------- drawer / tabs
const TABS = [
  { id: 'machines', name: 'מכונות', icon: 'm_drone' },
  { id: 'upgrades', name: 'שדרוגים', icon: 'up_global' },
  { id: 'nova', name: 'סופרנובה', icon: 'supernova' },
  { id: 'gate', name: 'השער', icon: 'gate' },
  { id: 'ach', name: 'הישגים', icon: 'star_gold' },
  { id: 'stats', name: 'נתונים', icon: 'ach_prod' },
  { id: 'settings', name: 'הגדרות', icon: 'shop_autoTap' },
];
$tabs.innerHTML = TABS.map(t => `<button class="tab" role="tab" data-t="${t.id}" aria-label="${t.name}">${ic(t.icon)}<span>${t.name}</span><b class="badge" hidden></b></button>`).join('');
$views.innerHTML = TABS.map(t => `<section class="view" data-v="${t.id}" role="tabpanel"></section>`).join('');
const view = (id) => $(`.view[data-v="${id}"]`, $views);
const isSide = () => matchMedia('(min-aspect-ratio: 5/4) and (min-width: 600px)').matches;
// during the ending the panel stays collapsed (the gate ring and credits need the whole screen)
function setDrawer(st) { if (endingOn && st !== 'min') return; document.body.dataset.drawer = st; }
function openTab(id, { toggle = false } = {}) {
  if (!TABS.some(t => t.id === id)) id = 'machines';
  const same = UI.tab === id;
  if (!isSide()) {
    const st = document.body.dataset.drawer;
    if (st === 'min') setDrawer('half');
    else if (same && toggle) { setDrawer('min'); return; }
  }
  UI.tab = id; saveUI();
  for (const b of $$('.tab', $tabs)) { const on = b.dataset.t === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
  for (const v of $$('.view', $views)) v.classList.toggle('on', v.dataset.v === id);
  if (!same) sfx('click', 0.6);
  renderView(id, true);
}
$tabs.addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) openTab(b.dataset.t, { toggle: true }); });
for (const b of $$('[data-tab]')) b.addEventListener('click', () => openTab(b.dataset.tab));
// grip: tap toggles, swipe changes the state
(() => {
  const grip = $('#grip'); let y0 = null, moved = false;
  const order = ['min', 'half', 'full'];
  grip.addEventListener('pointerdown', (e) => { y0 = e.clientY; moved = false; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', (e) => { if (y0 != null && Math.abs(e.clientY - y0) > 12) moved = true; });
  grip.addEventListener('pointerup', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0; y0 = null;
    const i = order.indexOf(document.body.dataset.drawer);
    if (!moved) setDrawer(i === 0 ? 'half' : 'min');
    else setDrawer(order[clamp(i + (dy < 0 ? 1 : -1), 0, 2)]);
  });
  // swipe on the tab bar too (phones)
  let ty = null;
  $tabs.addEventListener('pointerdown', (e) => { ty = e.clientY; });
  $tabs.addEventListener('pointerup', (e) => {
    if (ty == null || isSide()) return; const dy = e.clientY - ty; ty = null;
    if (Math.abs(dy) < 40) return;
    const i = order.indexOf(document.body.dataset.drawer);
    setDrawer(order[clamp(i + (dy < 0 ? 1 : -1), 0, 2)]);
  });
})();
// keep the canvas sized to the play area
new ResizeObserver(() => { if (scene) requestAnimationFrame(() => sceneCall('resize')); }).observe($play);

// ---------------------------------------------------------------- views
const rendered = {};
function renderView(id, force) {
  const v = view(id);
  if (!v) return;
  const fn = VIEWS[id];
  if (fn) fn(v, force || !rendered[id]);
  rendered[id] = true;
}
const AMOUNTS = [1, 10, 100, 'next', 'max'];
const AMT_LABEL = { next: '✨הבא', max: 'מקס׳' };
const dynAmt = () => SET.amount === 'max' || SET.amount === 'next';
// 'max' = as many as you can afford; 'next' = up to the next ×bonus, or as many as you can afford if fewer
function wantAmount(info) {
  if (SET.amount === 'max') return Math.max(1, info.maxBuy);
  if (SET.amount === 'next') return Math.max(1, Math.min(info.maxBuy, info.next.count - info.count));
  return SET.amount;
}
// Keep the machine list still while the player reads or taps: dynamic amounts only refresh
// when the finger is up, nothing scrolled lately, and at most every 1.5 s (or right after this machine's count changes).
let panelBusy = false, quietUntil = 0;
{
  const p = document.getElementById('panel');
  if (p) {
    p.addEventListener('pointerdown', () => { panelBusy = true; }, true);
    for (const ev of ['pointerup', 'pointercancel']) p.addEventListener(ev, () => { panelBusy = false; quietUntil = now() + 900; }, true);
    p.addEventListener('scroll', () => { quietUntil = now() + 1200; }, true);
    p.addEventListener('wheel', () => { quietUntil = now() + 1200; }, { passive: true, capture: true });
  }
}
function rowAmount(row, info) {
  const t = now(), want = wantAmount(info);
  const fresh = row._amt == null || row._cnt !== info.count || row._mode !== SET.amount;
  if (fresh || (!panelBusy && t > quietUntil && t - (row._t || 0) > 1500 && want !== row._amt)) {
    row._amt = want; row._cnt = info.count; row._mode = SET.amount; row._t = t;
  }
  return row._amt;
}
let mKey = '';
const prevMilestone = (c) => c >= 300 ? Math.floor(c / 100) * 100 : ([...E.MILESTONES].reverse().find(([x]) => x <= c)?.[0] || 0);
// hold-to-repeat buttons
function holdRepeat(el, fn) {
  let t1 = 0, t2 = 0, n = 0;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault(); n = 0;
    fn(); stop();
    t1 = setTimeout(() => { t2 = setInterval(() => { if (!fn(++n)) stop(); }, 95); }, 380);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, stop);
  el.addEventListener('click', (e) => { if (e.detail === 0) fn(); });     // keyboard
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

const VIEWS = {
  machines(v, force) {
    const s = game.state;
    const showN = Math.min(MACHINES.length, s.seen.m + 2);
    const key = `${showN}|${s.seen.m}|${s.challenge}|${s.threeSet.join(',')}`;
    if (force || key !== mKey) {
      mKey = key;
      v.innerHTML = `<div class="v-head"><h2>מכונות</h2><div class="seg" id="amt">${AMOUNTS.map(a => `<button data-a="${a}">${AMT_LABEL[a] || '×' + a}</button>`).join('')}</div></div>
        ${MACHINES.slice(0, showN).map((m, i) => `<div class="mrow card" data-i="${i}">
          <div class="m-ico">${ic('m_' + m.id)}<span class="m-cnt">0</span></div>
          <div class="m-info"><div class="m-name"></div><div class="m-prod"></div>
            <div class="m-ms"><div class="bar gold"><i></i></div><span></span></div></div>
          <button class="btn mbuy"><small></small><span class="cost-wrap"></span></button></div>`).join('')}`;
      for (const b of $$('#amt button', v)) b.onclick = () => { SET.amount = AMT_LABEL[b.dataset.a] ? b.dataset.a : +b.dataset.a; saveSet(); sfx('click'); VIEWS.machines(v, false); };
      for (const row of $$('.mrow', v)) {
        const i = +row.dataset.i;
        holdRepeat($('.mbuy', row), (rep) => buyMachine(i, rep));
      }
    }
    for (const b of $$('#amt button', v)) b.classList.toggle('on', String(SET.amount) === b.dataset.a);
    for (const row of $$('.mrow', v)) {
      const i = +row.dataset.i, m = MACHINES[i];
      const locked = i >= s.seen.m;
      row.classList.toggle('locked', locked);
      const info = game.machineInfo(i);
      const amt = rowAmount(row, info);
      const c = game.cost(i, amt);
      const can = !locked && info.allowed && s.crystals.gte(c);
      row.classList.toggle('can', can);
      row.classList.toggle('blocked', !info.allowed);
      setText($('.m-cnt', row), info.count);
      setText($('.m-name', row), locked ? '? ? ?' : m.name);
      if (locked) {
        setHTML($('.m-prod', row), `ייפתח בקרוב · ${fmt(c)} ${ic('crystal')}`);
        setText($('.m-ms span', row), '');
        $('.m-ms .bar i', row).style.width = '0%';
      } else {
        if (!info.allowed) setHTML($('.m-prod', row), 'חסום באתגר "שלושה בלבד"');
        else {
          // now vs. after buying the chosen amount (per second): this machine, plus the whole station
          const af = game.machineIf(i, amt), tot = game.prodBase();
          const gain = af.machine.sub(info.prod);
          const msN = (n) => E.milestoneList(n).filter(([c]) => c <= n).length;
          const ms = msN(info.count + amt) > msN(info.count) ? ' <i class="ms">✨</i>' : '';
          setHTML($('.m-prod', row), `<div class="pp">
              <div class="pc"><small>עכשיו</small><b>${fmt(info.prod)}</b><small>אחד: ${fmt(info.each)}</small></div>
              <div class="pc after"><small>אחרי ×${amt}${ms}</small><b>${fmt(af.machine)}</b><small class="up">${signed(gain)}</small></div>
            </div>
            <div class="ptot">כל התחנה: ${fmt(tot)} ← <b>${fmt(af.total)}</b></div>`);
        }
        const prev = prevMilestone(info.count), nx = info.next;
        $('.m-ms .bar i', row).style.width = `${clamp((info.count - prev) / (nx.count - prev), 0, 1) * 100}%`;
        setText($('.m-ms span', row), `${info.count}/${nx.count} ← ×${nx.mult}`);
      }
      const b = $('.mbuy', row);
      b.disabled = locked || !info.allowed;
      b.classList.toggle('no', !can);
      b.classList.toggle('green', can);
      setText($('small', b), amt === 1 && !dynAmt() ? 'קנה' : `קנה ×${amt}`);
      setHTML($('.cost-wrap', b), cost(c));
    }
  },

  upgrades(v, force) {
    const list = game.upgradeList();
    const key = list.map(u => u.id).join(',');
    if (force || key !== v.dataset.key) {
      v.dataset.key = key;
      if (!UI.selU || !list.some(u => u.id === UI.selU)) UI.selU = list[0]?.id || null;
      v.innerHTML = `<div class="v-head"><h2>שדרוגים</h2><span class="sub">${list.length} זמינים</span>
          <button class="btn ghost buy-all" id="buy-all">קנה הכל</button></div>
        <div class="uinfo card" id="uinfo"></div>
        ${list.length ? `<div class="ugrid">${list.map(u => `<button class="utile" data-u="${u.id}" aria-label="${esc(u.name)}">
          ${u.kind === 'machine' || u.kind === 'global' ? `<span class="k">×${u.mult}</span>` : ''}${ic(A.upgradeIcon(u))}
          <span class="cost">${fmt(u.cost)}</span></button>`).join('')}</div>`
        : '<div class="empty">אין כרגע שדרוגים זמינים.<br>עוד מכונות ועוד גבישים יחשפו שדרוגים חדשים.</div>'}`;
      for (const t of $$('.utile', v)) t.onclick = () => {
        const id = t.dataset.u;
        if (UI.selU === id) buyUpgrade(id);
        else { UI.selU = id; sfx('click', 0.5); VIEWS.upgrades(v, false); }
      };
      $('#buy-all', v).onclick = () => {
        let n = 0;
        for (const u of game.upgradeList()) if (game.buyUpgrade(u.id)) n++;
        if (n) { sfx('upgrade'); buzz(20); toast({ icon: 'up_global', title: `נקנו ${n} שדרוגים`, ms: 1800 }); } else sfx('error');
        VIEWS.upgrades(v, true);
      };
    }
    // prices come from upgradeList(): they include the galaxy's cost scale (the raw table price does not)
    const byId = Object.fromEntries(list.map(u => [u.id, u]));
    for (const t of $$('.utile', v)) {
      const u = byId[t.dataset.u];
      t.classList.toggle('can', !!u && u.canBuy);
      t.classList.toggle('sel', t.dataset.u === UI.selU);
      if (u) setText($('.cost', t), fmt(u.cost));
    }
    $('#buy-all', v).disabled = !list.some(u => u.canBuy);
    const info = $('#uinfo', v), u = UI.selU && byId[UI.selU];
    if (!u) { info.hidden = true; return; }
    info.hidden = false;
    let gain = '';
    if (u.kind === 'machine' || u.kind === 'global') {
      const d = game.prodIf('upgrade', u.id).sub(game.prodBase());
      gain = `+${fmt(d)} לשנייה`;
    } else if (u.kind === 'tap') gain = `הקשה: ${fmt(game.tapIf(u.id))}`;
    const can = u.canBuy;
    const html = `${ic(A.upgradeIcon(u))}<div><b>${esc(u.name)}</b><small>${esc(u.desc)}</small>${gain ? `<small class="gain">${gain}</small>` : ''}</div>
      <button class="btn ${can ? 'gold' : 'no'}" data-buy style="min-width:96px">${cost(u.cost)}</button>`;
    if (info.dataset.h !== html) { info.dataset.h = html; info.innerHTML = html; $('[data-buy]', info).onclick = () => buyUpgrade(u.id); }
  },

  nova(v, force) {
    const s = game.state, g = game.galaxy();
    const pend = game.pendingStardust(), block = game.novaBlock();
    const mults = game.multipliers();
    const after = s.stardustEarned.add(pend).mul(E.SD_POWER).add(1);
    const nextN = s.endless ? s.galaxy + 1 : Math.min(7, s.galaxy + 1);
    const ng = E.galaxyInfo(nextN);
    const nextAt = D.from(E.SD_BASE).mul(pend.add(1).pow(1 / E.SD_EXP));
    const blockTxt = !block ? '' : block.gate ? `קודם צריך לבנות בשער את שלב ${block.gate}: ${block.name}`
      : `צריך לכרות ${fmt(block.need)} גבישים בגלקסיה הזאת (עד עכשיו ${fmt(s.galaxyLifetime)})`;
    const shop = game.shopList();
    // structure only re-renders on real changes; the live numbers are patched in place so the buttons
    // are never replaced between pointerdown and click (a constant re-render swallowed taps)
    const key = [!!block, block && block.gate, s.galaxy, s.endless, s.stardust.toString(), shop.map(x => x.level + ':' + x.canBuy).join()].join('|');
    if (!force && key === v.dataset.key) {
      setHTML($('[data-pend]', v), signed(pend, { int: true }));
      setText($('[data-next]', v), fmt(nextAt));
      setText($('[data-after]', v), '×' + fmt(after));
      setText($('[data-btxt]', v), '🔒 ' + blockTxt);
      return;
    }
    v.dataset.key = key;
    v.innerHTML = `<div class="v-head"><h2>סופרנובה</h2><span class="sub">${esc(galaxyLabel())} · ${s.supernovas} פיצוצים</span></div>
      <div class="card nova-hero">
        <div class="nova-gain">${ic('stardust')}<span data-pend>${signed(pend, { int: true })}</span></div>
        <p>אבק כוכבים שיתקבל · הבא ב־<b data-next>${fmt(nextAt)}</b> גבישים בגלקסיה</p>
        <p>מכפיל הייצור: <b>×${fmt(mults.stardust)}</b> ← <b style="color:var(--gold)" data-after>×${fmt(after)}</b></p>
        <div class="nova-next"><span class="swatch" style="background:radial-gradient(circle at 35% 35%, ${ng.tint[2]}, ${ng.tint[1]} 55%, ${ng.tint[0]});--sw2:${ng.tint[2]}"></span>
          <div><b>${s.galaxy === 7 && !s.endless ? 'נשארים ב' : 'הגלקסיה הבאה: '}${esc(ng.name)}</b><small>${ic(A.BONUS_ICONS[ng.bonus] || 'galaxy')} ${esc(ng.bonusName)} – ${esc(ng.bonusDesc)}</small></div></div>
        ${block ? `<div class="nova-block" data-btxt>🔒 ${esc(blockTxt)}</div>` : ''}
        <button class="btn gold big wide" id="nova-go" ${block ? 'disabled' : ''}>${ic('supernova')} סופרנובה!</button>
        <p style="font-size:12px">מאפס גבישים, מכונות ושדרוגים. נשארים: אבק כוכבים, הישגים והשער.</p>
      </div>
      <div class="shop-h">${ic('stardust')} חנות אבק הכוכבים <span class="sub muted" style="margin-inline-start:auto">יש לך ${fmt(s.stardust, { int: true })}</span></div>
      ${shop.map(it => `<div class="srow card"><span>${ic(A.SHOP_ICONS[it.id])}</span><div><b>${esc(it.name)}</b><small>${esc(it.desc)}</small>
        <div class="pips">${Array.from({ length: it.max }, (_, k) => `<i class="${k < it.level ? 'on' : ''}"></i>`).join('')}</div></div>
        ${it.maxed ? '<span class="muted" style="font-weight:800">מקסימום</span>' : `<button class="btn ${it.canBuy ? 'gold' : 'no'}" data-shop="${it.id}">${cost(it.cost, 'stardust')}</button>`}</div>`).join('')}`;
    $('#nova-go', v).onclick = askSupernova;
    for (const b of $$('[data-shop]', v)) b.onclick = () => {
      if (game.buyShop(b.dataset.shop)) { sfx('upgrade'); buzz(20); } else { sfx('error'); }
      VIEWS.nova(v, true);
    };
  },

  gate(v, force) {
    const s = game.state, gi = game.gateInfo();
    const cur = gi.find(g => !g.built);
    const pct = cur && cur.available ? clamp(s.crystals.div(cur.cost).toNumber(), 0, 1) : 0;
    const key = gi.map(g => `${g.built}${g.available}${g.canBuy}`).join() + s.completed + s.supernovas;
    if (force || key !== v.dataset.key) {
      v.dataset.key = key;
      const R = 42, C = 2 * Math.PI * R, segLen = C / 10;
      v.innerHTML = `<div class="v-head"><h2>השער הבין־גלקטי</h2><span class="sub">${s.gate}/10</span></div>
        <div class="card gate-top"><svg class="gate-ring" viewBox="0 0 104 104">${gi.map((g, k) =>
          `<circle class="seg ${g.built ? 'on' : g.available ? 'cur' : ''}" cx="52" cy="52" r="${R}" stroke-dasharray="${segLen - 3} ${C - segLen + 3}" stroke-dashoffset="${-k * segLen + C / 4}"/>`).join('')}
</svg>
          <div><b>${s.completed ? 'השער נפתח!' : s.gate === 0 ? 'בונים את השער' : `${s.gate} שלבים מוכנים`}</b>
          <small>${s.completed ? (s.endless ? 'מצב אינסופי: סופרנובה מובילה לגלקסיות חדשות' : '') : 'השער נשאר גם אחרי סופרנובה. כל שלב נפתח בגלקסיה אחרת, והשלב האחרון מסיים את המשחק.'}</small>
          ${s.completed && !s.endless ? '<button class="btn gold" id="end-choice" style="margin-top:8px">מה עכשיו?</button>' : ''}</div></div>
        ${gi.map(g => `<div class="grow card ${g.built ? 'built' : g.available ? 'cur' : g.locked ? 'locked' : ''}" data-s="${g.stage}">
          <span class="num">${g.built ? '✓' : g.stage}</span>
          <div><b>${esc(g.name)}</b><small>${g.built ? 'נבנה' : g.locked ? `🔒 נפתח בגלקסיה ${g.galaxy} (${esc(E.GALAXIES[g.galaxy - 1].name)})` : g.available ? `${fmt(g.cost)} גבישים` : 'אחרי השלב הקודם'}</small>
          ${g.available ? '<div class="bar gold"><i></i></div><small class="eta" data-eta></small>' : ''}</div>
          ${g.available ? `<button class="btn ${g.canBuy ? 'gold' : 'no'}" data-gate>${cost(g.cost)}</button>` : ''}</div>`).join('')}`;
      const gb = $('[data-gate]', v); if (gb) gb.onclick = buyGate;
      const ec = $('#end-choice', v); if (ec) ec.onclick = showChoice;
    }
    const bar = $('.grow.cur .bar i', v); if (bar) bar.style.width = `${pct * 100}%`;
    const eta = $('[data-eta]', v); if (eta && cur) setText(eta, gateEta(cur.cost));
  },

  ach(v, force) {
    const list = game.achievementList(), done = list.filter(a => a.done).length;
    if (UI.tab === 'ach' && UI.achSeen !== done) { UI.achSeen = done; saveUI(); }
    const key = list.map(a => +a.done).join('') + UI.selA;
    if (!force && key === v.dataset.key) return;
    v.dataset.key = key;
    const sel = list.find(a => a.id === UI.selA) || list.find(a => a.done) || list[0];
    v.innerHTML = `<div class="v-head"><h2>הישגים</h2><span class="sub">${done}/${list.length} · +${done}% ייצור</span></div>
      <div class="card ainfo">${sel ? `<b>${sel.done ? '🏅 ' : '🔒 '}${esc(sel.name)}</b><small>${esc(sel.desc)}${sel.done ? '' : ' · עדיין לא'}</small>` : ''}</div>
      <div class="agrid">${list.map(a => `<button class="ach ${a.done ? 'done' : ''} ${sel && a.id === sel.id ? 'sel' : ''}" data-a="${a.id}" aria-label="${esc(a.name)}">${ic(A.achievementIcon(a.id))}</button>`).join('')}</div>`;
    for (const b of $$('.ach', v)) b.onclick = () => { UI.selA = b.dataset.a; sfx('click', 0.5); VIEWS.ach(v, true); };
  },

  stats(v, force) {
    const st = game.stats(), m = game.multipliers(), g = game.galaxy();
    const rows = [
      ['זמן משחק', fmtTime(st.play)],
      ['זמן בסבב הנוכחי', fmtTime(st.run)],
      ['הקשות', fmt(st.taps, { int: true })],
      ['גבישים שנכרו (סה״כ)', fmt(st.total)],
      ['ייצור לשנייה עכשיו', fmt(st.prod)],
      ['שיא ייצור לשנייה', fmt(st.maxProd)],
      ['מכונות שנקנו', fmt(st.bought, { int: true })],
      ['שדרוגים שנקנו', fmt(st.upgrades, { int: true })],
      ['סופרנובות', st.supernovas],
      ['אבק כוכבים שנצבר', fmt(st.stardustEarned, { int: true })],
      ['שביטי זהב שנתפסו', `${st.comets} (פוספסו ${st.cometsMissed})`],
      ['גלקסיה הכי רחוקה', st.maxGalaxy > 7 ? `∞ ${st.maxGalaxy - 7}` : st.maxGalaxy],
      ['שלבי שער', `${st.gate}/10`],
      ['הישגים', `${st.achievements}/${E.ACHIEVEMENTS.length}`],
      ['משחק חדש+', st.ng],
      ['רצף מתנות יומיות', `${game.state.daily.streak} (שיא ${game.state.daily.best})`],
      ...(st.completionTime != null ? [['זמן סיום', fmtTime(st.completionTime)]] : []),
      ...Object.entries(st.best || {}).map(([k, t]) => [`שיא סיום ${k === 'normal' ? 'רגיל' : CHALLENGES[k]?.name || k}`, fmtTime(t)]),
    ];
    const mrows = [
      ['אבק כוכבים', `×${fmt(m.stardust)}`],
      ['הישגים', `×${m.achievements.toFixed(2)}`],
      ...(m.ng > 1 ? [['משחק חדש+', `×${m.ng}`]] : []),
      ['בונוס הגלקסיה', g.bonusName],
      ...(m.frenzy > 1 ? [['סערת ייצור', `×${m.frenzy}`]] : []),
    ];
    const html = `<div class="v-head"><h2>נתונים</h2></div>
      <table class="stats card"><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>
      <div class="shop-h">מכפילים</div>
      <table class="stats card"><tbody>${mrows.map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>`;
    if (v.dataset.h !== html) { v.dataset.h = html; v.innerHTML = html; }
  },

  settings(v, force) {
    if (!force) return;
    const cheatOk = isCheatName(playerName());
    const segOf = (k, opts) => `<div class="seg" data-cseg="${k}">${opts.map(x => `<button data-v="${x}" class="${SET[k] === x ? 'on' : ''}">${CHEAT_LABEL[x]}</button>`).join('')}</div>`;
    const cheatBox = !cheatOk ? '' : `<div class="cheat-box card"><div class="set-row"><div><b>🎮 צ׳יטים של אורי מורי</b><small>${SET.cheats ? 'פעילים' : 'כבויים'} · אפשר להדליק ולכבות מתי שרוצים</small></div>
        <button class="tog ${SET.cheats ? 'on' : ''}" data-set="cheats" role="switch" aria-checked="${!!SET.cheats}" aria-label="צ׳יטים"></button></div>
      ${SET.cheats ? `<div class="set-row"><div><b>ייצור</b></div>${segOf('cheatProd', CHEAT_STEPS)}</div>
        <div class="set-row"><div><b>הקשה</b></div>${segOf('cheatTap', CHEAT_STEPS)}</div>
        <div class="set-btns">
          <button class="btn ghost" data-dbg="cx">💎 ×1000 גבישים</button><button class="btn ghost" data-dbg="dust">✨ +100 אבק</button>
          <button class="btn ghost" data-dbg="comet">☄️ שביט עכשיו</button><button class="btn ghost" data-dbg="ff3600">⏩ +שעה</button>
          <button class="btn ghost" data-dbg="gate">🌀 שלב בשער</button><button class="btn ghost" data-dbg="gal">🌌 גלקסיה הבאה</button>
        </div>` : ''}</div>`;
    const tog = (k, name, sub) => `<div class="set-row card"><div><b>${name}</b>${sub ? `<small>${sub}</small>` : ''}</div><button class="tog ${SET[k] ? 'on' : ''}" data-set="${k}" role="switch" aria-checked="${!!SET[k]}" aria-label="${name}"></button></div>`;
    v.innerHTML = `<div class="v-head"><h2>הגדרות</h2></div>
      <div class="set-row card"><div><b>שם שחקן</b></div><input id="s-name" class="name-in" maxlength="16" placeholder="איך קוראים לך?" value="${esc(playerName())}"></div>
      ${cheatBox}
      ${tog('sound', 'צלילים')}${tog('music', 'מוזיקה')}${tog('vibrate', 'רטט')}
      <div class="set-row card"><div><b>איכות גרפיקה</b><small>נמוכה: פחות חלקיקים, בלי פרלקסה</small></div>
        <div class="seg" id="q"><button data-q="high">גבוהה</button><button data-q="low">נמוכה</button></div></div>
      <div class="set-btns">
        <button class="btn ghost" id="s-export">📤 ייצוא שמירה</button>
        <button class="btn ghost" id="s-import">📥 ייבוא שמירה</button>
        <button class="btn ghost" id="s-save">💾 שמירה עכשיו</button>
        <button class="btn red" id="s-reset">🗑️ התחלה מחדש</button>
      </div>
      ${debugOn ? `<div class="debug-box"><h3>דיבאג</h3><div class="set-btns">
        <button class="btn ghost" data-dbg="c6">+1 מיליון</button><button class="btn ghost" data-dbg="c12">+1 טריליון</button><button class="btn ghost" data-dbg="cx">×1000 גבישים</button>
        <button class="btn ghost" data-dbg="ff60">+1 דק׳</button><button class="btn ghost" data-dbg="ff3600">+1 שעה</button><button class="btn ghost" data-dbg="off">אופליין 3ש׳</button>
        <button class="btn ghost" data-dbg="comet">שביט</button><button class="btn ghost" data-dbg="dust">+100 אבק</button><button class="btn ghost" data-dbg="daily">מתנה יומית</button>
        <button class="btn ghost" data-dbg="gal">גלקסיה +1</button><button class="btn ghost" data-dbg="gate">שלב שער</button><button class="btn ghost" data-dbg="end">סיום</button>
      </div></div>` : ''}
      <div class="set-foot">גרסה ${VERSION}${debugOn ? ' · debug' : ''}<br>${esc(A.CREDITS_SHORT)}<br>
        <a class="foot-link" href="space/CREDITS.txt" target="_blank" rel="noopener">קרדיטים מלאים</a> · <a class="foot-link" href="./${debugOn ? '?debug=1' : ''}">לכל המשחקים</a></div>`;
    for (const b of $$('[data-set]', v)) b.onclick = () => {
      const k = b.dataset.set; SET[k] = !SET[k]; saveSet();
      b.classList.toggle('on', SET[k]); b.setAttribute('aria-checked', SET[k]);
      if (k === 'music') syncMusic();
      if (k === 'cheats') { applyCheats(); toast({ icon: 'crystal', title: SET.cheats ? '🎮 צ׳יטים פעילים' : 'צ׳יטים כבויים', ms: 1600 }); VIEWS.settings(v, true); return; }
      if (k === 'vibrate' && SET.vibrate) buzz(30);
      sfx('click');
    };
    const qb = () => { for (const b of $$('#q button', v)) b.classList.toggle('on', b.dataset.q === SET.quality); };
    qb();
    for (const b of $$('#q button', v)) b.onclick = () => {
      if (SET.quality === b.dataset.q) return;
      SET.quality = b.dataset.q; saveSet(); qb(); sfx('click');
      if (scene && typeof scene.setQuality === 'function') sceneCall('setQuality', SET.quality);
      else if (scene) { saveNow(); location.reload(); }
    };
    $('#s-export', v).onclick = () => {
      const code = exportCode();
      modal(`<h2>ייצוא שמירה</h2><p>העתיקו את הקוד ושמרו אותו במקום בטוח.</p><textarea readonly>${esc(code)}</textarea>
        <div class="btns"><button class="btn gold" data-copy>📋 העתקה</button></div>`, (card) => {
        const ta = $('textarea', card); ta.onfocus = () => ta.select();
        $('[data-copy]', card).onclick = async (e) => {
          try { await navigator.clipboard.writeText(code); e.target.textContent = '✓ הועתק'; }
          catch { ta.focus(); ta.select(); document.execCommand && document.execCommand('copy'); e.target.textContent = '✓ סומן'; }
        };
      });
    };
    $('#s-import', v).onclick = () => {
      modal(`<h2>ייבוא שמירה</h2><p>הדביקו קוד שמירה. ההתקדמות הנוכחית תוחלף.</p><textarea placeholder="SPACE1:..."></textarea>
        <p class="err" style="color:var(--bad)" hidden>הקוד לא תקין</p><div class="btns"><button class="btn gold" data-imp>ייבוא</button></div>`, (card, close) => {
        $('[data-imp]', card).onclick = () => {
          try {
            const json = importCode($('textarea', card).value);
            stopSaving = true;
            localStorage.setItem(SAVE_KEY, json); localStorage.setItem(SAVE_T, String(Math.max(Date.now(), saveHW())));
            close(true); location.reload();
          } catch (e) { $('.err', card).hidden = false; sfx('error'); }
        };
      });
    };
    $('#s-save', v).onclick = () => { saveNow(); toast({ icon: 'crystal', title: 'נשמר', ms: 1400 }); sfx('click'); };
    $('#s-reset', v).onclick = async () => {
      if (!await confirmBox('להתחיל מחדש?', 'כל ההתקדמות תימחק: גבישים, מכונות, אבק כוכבים, השער וההישגים. אין דרך חזרה.', 'למחוק הכל', 'red')) return;
      if (!await confirmBox('בטוח בטוח?', 'כדאי לייצא שמירה קודם.', 'כן, למחוק', 'red')) return;
      stopSaving = true;
      try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_T); localStorage.removeItem(UI_KEY); } catch {}
      location.reload();
    };
    for (const b of $$('[data-dbg]', v)) b.onclick = () => debugAct(b.dataset.dbg);
    for (const sg of $$('[data-cseg]', v)) for (const b of $$('button', sg)) b.onclick = () => {
      SET[sg.dataset.cseg] = +b.dataset.v; saveSet(); applyCheats(); sfx('click');
      for (const x of $$('button', sg)) x.classList.toggle('on', x === b);
    };
    const ni = $('#s-name', v);
    ni.oninput = () => {
      const was = isCheatName(playerName());
      try { localStorage.setItem(NAME_KEY, ni.value.trim().slice(0, 16)); } catch {}
      applyCheats();
      if (was !== isCheatName(playerName())) { VIEWS.settings(v, true); const n2 = $('#s-name', v); n2.focus(); n2.setSelectionRange(n2.value.length, n2.value.length); }
    };
  },
};

// ---------------------------------------------------------------- cheats (only for the player named "אורי מורי")
const CHEAT_STEPS = [1, 1e3, 1e6, 1e9];
const CHEAT_LABEL = { 1: 'רגיל', 1000: '×אלף', 1000000: '×מיליון', 1000000000: '×מיליארד' };
const NAME_KEY = 'hathatul-name';   // shared with the other games
function playerName() { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } }
function isCheatName(n) { const k = String(n).toLowerCase().replace(/[\s'"׳״\-_.]/g, ''); return k === 'אורימורי' || k === 'orimori'; }
function applyCheats() {
  const on = !!SET.cheats && isCheatName(playerName());
  game.cheat.prod = on ? SET.cheatProd : 1;
  game.cheat.tap = on ? SET.cheatTap : 1;
  game.invalidate();
  document.body.classList.toggle('cheating', on);
}

// "עוד ~X דק׳" while the stage is within reach of this galaxy's income; otherwise (galaxy 7: the big last
// stages) roughly how many more supernovas – each one lifts the galaxy's scale by about 5 orders of magnitude
function gateEta(c) {
  const s = game.state, p = game.prodBase();
  if (s.crystals.gte(c)) return 'אפשר לבנות!';
  const sec = p.m > 0 ? c.sub(s.crystals).div(p).toNumber() : Infinity;
  if (sec < 90 * 60) return `עוד ~${sec < 60 ? 'דקה' : Math.ceil(sec / 60) + ' דק׳'} בקצב הנוכחי`;
  if (s.galaxy >= 7) {
    const n = Math.max(1, Math.round((c.log10() - s.galaxyLifetime.max(s.crystals).max(1).log10()) / 5));
    return `עוד ~${n} ${n === 1 ? 'סופרנובה' : 'סופרנובות'} עד שהשלב יהיה בהישג יד`;
  }
  return 'עוד הרבה זמן – כדאי לשדרג קודם';
}

// tiny DOM helpers that avoid needless writes
function setText(el, t) { t = String(t); if (el && el.textContent !== t) el.textContent = t; }
function setHTML(el, h) { if (el && el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }

// ---------------------------------------------------------------- actions
let threeAsk = false;
function buyAmount(i) {
  if (!dynAmt()) return SET.amount;
  const row = document.querySelector(`.mrow[data-i="${i}"]`);
  return row && row._amt != null ? row._amt : wantAmount(game.machineInfo(i));
}
function buyMachine(i, rep = 0) {
  const s = game.state;
  if (s.challenge === 'three' && !s.threeSet.includes(i) && s.threeSet.length === 2) {
    if (rep || threeAsk) return false;
    if (!game.machineInfo(i).canBuy) { sfx('error'); return false; }
    threeAsk = true;
    confirmBox('הסוג השלישי והאחרון', `${esc(MACHINES[i].name)} יהיה הסוג השלישי והאחרון בגלקסיה הזאת. אחריו אי אפשר לקנות סוגים אחרים עד הסופרנובה הבאה.`, 'כן, לקנות')
      .then(ok => { threeAsk = false; if (ok && !game.buy(i, buyAmount(i))) sfx('error'); });
    return false;
  }
  // buy exactly what the button shows; if that is no longer affordable, fall back to a fresh amount
  let got = game.buy(i, buyAmount(i));
  if (!got && dynAmt()) got = game.buy(i, wantAmount(game.machineInfo(i)));
  if (!got) { if (!rep) { sfx('error'); buzz(30); } return false; }
  return true;
}
function buyUpgrade(id) {
  if (!game.buyUpgrade(id)) { sfx('error'); buzz(30); return; }
  const v = view('upgrades'), t = $(`.utile[data-u="${id}"]`, v);
  if (t) t.classList.add('gone');
  setTimeout(() => VIEWS.upgrades(v, true), 160);
}
function buyGate() {
  if (!game.buyGate()) { sfx('error'); buzz(30); }
}
async function askSupernova() {
  if (!game.canSupernova()) { sfx('error'); return; }
  const pend = game.pendingStardust();
  const ok = await modal(`${ic('supernova', 'hero-ico')}<h2>לפוצץ את הכוכב?</h2>
    <div class="amount">${ic('stardust')}<span>${signed(pend, { int: true })}</span></div>
    <p>הגבישים, המכונות והשדרוגים יתאפסו. אבק הכוכבים מגדיל את הייצור לתמיד.</p>
    <div class="btns"><button class="btn gold big" data-yes>💥 סופרנובה!</button><button class="btn ghost" data-close>עוד לא</button></div>`,
  (card, close) => { $('[data-yes]', card).onclick = () => close(true); });
  if (ok) runSupernova();
}
let novaBusy = false;
async function runSupernova() {
  if (novaBusy || !game.canSupernova()) return;
  novaBusy = true;
  saveNow();
  sfx('supernovaCharge'); buzz([30, 60, 30, 60, 30, 60, 200]);
  toastHold = true;
  for (const t of [...$toasts.children]) t.remove();      // a clean screen for the charge and the boom
  if (!isSide()) setDrawer('min');
  const fx = scene ? sceneCall('supernovaFx') : null;
  setTimeout(() => { sfx('supernova'); buzz(300); }, 2450);
  if (!scene) {
    await sleep(2400);
    document.body.classList.add('shake');
    const f = document.createElement('div'); f.className = 'whiteflash'; document.body.appendChild(f);
    setTimeout(() => { f.remove(); document.body.classList.remove('shake'); }, 1700);
    await sleep(300);
  } else {
    // the scene's promise resolves right after its boom (~2.75 s); on a struggling device we do not wait past 3.6 s,
    // so the reset always lands close to the boom sound
    await Promise.all([sleep(2700), withTimeout(Promise.resolve(fx), 3600).catch(() => {})]);
  }
  toastHold = true;
  for (const t of [...$toasts.children]) t.remove();
  game.supernova();
  novaBusy = false;
  // the flash fades and the new galaxy fades in on the full screen; then the toasts (welcome first), then the panel
  setTimeout(() => { toastHold = false; pumpToasts(); }, 1800);
  setTimeout(() => { if (!novaBusy && !endingOn && !isSide() && document.body.dataset.drawer === 'min') setDrawer('half'); }, 2000);
}

// ---------------------------------------------------------------- game events
function onGameEvent(type, d) {
  switch (type) {
    case 'buy': {
      sfx(d.count === d.n ? 'buyBig' : 'buy'); buzz(12);
      sceneCall('buyFx', d.id);
      sceneCall('setMachines', game.state.machines.slice());
      const row = $(`.mrow[data-i="${d.index}"]`);
      if (row) { row.classList.remove('flash', 'bought'); void row.offsetWidth; row.classList.add('flash', 'bought'); setTimeout(() => row.classList.remove('bought'), 250); }
      dirtyAll();
      break;
    }
    case 'milestone':
      sfx('milestone'); buzz([20, 30, 20]);
      toast({ icon: 'm_' + d.id, title: `${MACHINES[d.index].name}: ${d.count}!`, text: `הייצור שלהם פי ${d.mult}`, cls: 'unlock', ms: 2600 });
      break;
    case 'unlock':
      if (d.kind === 'machine') {
        sfx('unlock');
        toast({ icon: 'm_' + d.id, title: `מכונה חדשה: ${MACHINES[d.index].name}`, text: MACHINES[d.index].desc, cls: 'unlock' });
        mKey = '';
      } else if (d.kind === 'gate') {
        toast({ icon: 'gate', title: `שלב ${d.stage} בשער זמין`, text: GATE[d.stage - 1].name, cls: 'unlock' });
      }
      dirtyAll();
      break;
    case 'upgrade':
      sfx('upgrade'); buzz(15);
      dirtyAll();
      break;
    case 'achievement':
      sfx('achievement'); buzz([30, 50, 30]);
      toast({ icon: A.achievementIcon(d.id), title: d.name, text: `${d.desc} · +1% ייצור`, cls: 'tach', ms: 3800 });
      break;
    case 'comet':
      if (d.phase === 'spawn') spawnComet();
      else if (d.phase === 'miss') { cometLive = false; $cometFb.hidden = true; }
      break;
    case 'buff':
      if (d.type === 'end') { sfx('buffEnd'); break; }
      if (d.type !== 'bundle') {
        sfx('buff');
        toast({ icon: A.BUFF_ICONS[d.type], title: `${d.name}!`, text: `${E.BUFFS[d.type].desc} · ${Math.round(d.dur)} שניות`, cls: 'buff' });
      }
      break;
    case 'supernova':
      applyTheme();
      sceneCall('setGalaxy', d.galaxy);
      sceneCall('setMachines', game.state.machines.slice());
      sceneCall('gateStage', game.state.gate);
      syncMusic();
      mKey = ''; shownC = game.state.crystals;
      if (!d.debug) toast({ icon: A.BONUS_ICONS[d.info.bonus] || 'galaxy', title: d.ngplus ? `משחק חדש+ ${d.ngplus}` : `ברוכים הבאים ${toName(d.info.name)}`,
        text: `${d.info.bonusName}: ${d.info.bonusDesc}`, cls: 'unlock', ms: 5000, key: 'galaxy', prio: true });
      dirtyAll(true); saveNow();
      break;
    case 'gate':
      sfx('gate'); buzz([40, 40, 80]);
      sceneCall('gateStage', d.stage);
      if (d.stage < GATE.length) toast({ icon: 'gate', title: `שלב ${d.stage} נבנה: ${d.name}`, text: `${d.stage}/10 שלבים בשער`, cls: 'unlock' });
      dirtyAll(true); saveNow();
      break;
    case 'ending':
      saveNow();
      endingSequence(d);
      break;
    case 'daily':
      sfx('daily');
      break;
    case 'shop':
      sceneCall('setMachines', game.state.machines.slice());
      dirtyAll();
      break;
  }
}
let dirtyT = 0;
function dirtyAll(force) { dirtyT = 0; if (force) for (const k in rendered) rendered[k] = false; }

// ---------------------------------------------------------------- HUD update + badges
let shownC = D.from(0);
let hudT = 0, lastBuffKey = '';
function updateHud(dt) {
  const s = game.state, target = s.crystals;
  if (target.gte(shownC)) {
    const diff = target.sub(shownC);
    shownC = diff.lte(target.mul(1e-6)) ? target : shownC.add(diff.mul(clamp(dt * 9, 0.05, 1)));
  } else shownC = target;
  setText($crystalVal, fmt(shownC));
  hudT -= dt;
  if (hudT > 0) return;
  hudT = 0.2;
  const p = game.prod();
  setText($rate, fmt(p));
  $rate.parentElement.classList.toggle('frenzy', game.multipliers().frenzy > 1);
  $tapWrap.hidden = s.challenge === 'notap';
  setText($tapVal, fmt(game.tapValue()));
  setText($dust, fmt(s.stardust, { int: true }));
  $('#hud-dust').classList.toggle('pulse', game.canSupernova());
  // buffs
  const bl = game.buffs();
  const key = bl.map(b => b.type).join();
  if (key !== lastBuffKey) {
    lastBuffKey = key;
    $buffs.innerHTML = bl.map((b, k) => `<div class="buff" data-k="${k}"><span class="ring">${ic(A.BUFF_ICONS[b.type])}</span><span class="t"></span></div>`).join('');
  }
  bl.forEach((b, k) => {
    const el = $(`.buff[data-k="${k}"]`, $buffs); if (!el) return;
    el.style.setProperty('--p', clamp(b.t / b.dur, 0, 1));
    setHTML($('.t', el), `${b.type === 'rain' ? 'גשם' : `<bdi dir="ltr">×${b.mult}</bdi>`} · ${Math.ceil(b.t)} שנ׳`);
  });
  // crystal rain visuals
  if (bl.some(b => b.type === 'rain')) {
    const pr = $play.getBoundingClientRect();
    flyCrystals({ x: Math.random() * pr.width, y: pr.height * (0.15 + Math.random() * 0.3) }, 2);
  }
  updateBadges();
}
function badge(tab, val) {
  const b = $(`.tab[data-t="${tab}"] .badge`, $tabs);
  if (!val) { b.hidden = true; return; }
  b.hidden = false;
  if (val === true) { b.className = 'badge dot'; b.textContent = ''; }
  else { b.className = 'badge'; setText(b, val > 99 ? '99+' : val); }
}
function updateBadges() {
  const s = game.state;
  badge('upgrades', game.upgradeList().filter(u => u.canBuy).length);
  badge('nova', game.canSupernova());
  badge('gate', game.gateInfo().some(g => g.canBuy));
  const done = Object.keys(s.achievements).length;
  if (UI.tab === 'ach' && document.body.dataset.drawer !== 'min') UI.achSeen = done;
  badge('ach', Math.max(0, done - (UI.achSeen || 0)));
}

// ---------------------------------------------------------------- offline + daily
const dayNumber = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 864e5);
// the daily gift counts days on the save's time high-water mark, and is refused while the clock is behind it
const clockBack = () => Date.now() < Math.max(BOOT_T, saveHW()) - 60000;
const giftDay = () => dayNumber(Math.max(Date.now(), BOOT_T, saveHW()));
async function offlinePopup(seconds) {
  const r = game.offline(seconds);
  if (r.gain.isZero() || seconds < 60) return;
  sfx('daily', 0.6);
  await modal(`${ic('crystal', 'hero-ico')}<h2>בזמן שלא היית…</h2>
    <p>המכונות עבדו ${fmtTime(r.seconds)}${r.capped ? ` (נספרו ${fmtTime(r.effective)} – זו התקרה)` : ''} בקצב ${Math.round(r.rate * 100)}%</p>
    <div class="amount">${ic('crystal')}<span data-cnt>+0</span></div>
    <div class="btns"><button class="btn gold big" data-close>אסוף!</button></div>`,
  (card) => countUp($('[data-cnt]', card), r.gain));
  const pr = $play.getBoundingClientRect();
  flyCrystals({ x: pr.width / 2, y: pr.height / 2 }, 10);
}
async function dailyPopup() {
  const day = giftDay();
  if (clockBack() || !game.canDaily(day)) return;
  const dl = game.state.daily;
  const streak = dl.last != null && day === dl.last + 1 ? dl.streak + 1 : 1;
  const pos = ((streak - 1) % 7) + 1;
  await modal(`${ic('buff_bundle', 'hero-ico')}<h2>מתנה יומית!</h2><p>${streak > 1 ? `יום ${streak} ברצף – המתנה גדלה` : 'חוזרים כל יום והמתנה גדלה'}</p>
    <div class="streak">${Array.from({ length: 7 }, (_, k) => `<i class="${k + 1 < pos ? 'done' : k + 1 === pos ? 'today' : ''}">${ic(k === 6 ? 'buff_frenzy' : 'crystal')}יום ${k + 1}</i>`).join('')}</div>
    <div class="amount" data-amt hidden>${ic('crystal')}<span data-cnt></span></div>
    <div class="btns"><button class="btn gold big" data-claim>🎁 פתח</button></div>`,
  (card, close) => {
    const b = $('[data-claim]', card);
    b.onclick = () => {
      if (b.dataset.done) { close(true); return; }
      const r = clockBack() ? null : game.claimDaily(giftDay());
      if (!r) { close(null); return; }
      b.dataset.done = '1'; b.textContent = r.buff ? 'תודה! (+סערת ייצור)' : 'תודה!';
      $('[data-amt]', card).hidden = false; countUp($('[data-cnt]', card), r.amount);
      buzz([30, 40, 60]); saveNow();
    };
  }, { closable: true });
}

// ---------------------------------------------------------------- ending
async function endingSequence(d) {
  if (endingOn) return;
  endingOn = true; syncMusic();
  for (const t of [...$toasts.children]) t.remove();
  setDrawer('min');
  await sleep(450);                 // let the drawer collapse (and the canvas resize) before the portal opens
  sfx('gateOpen'); buzz([80, 60, 120, 60, 300]);
  const fx = scene ? sceneCall('endingFx') : null;
  if (scene) await withTimeout(Promise.all([sleep(4000), Promise.resolve(fx)]), 16000).catch(() => {});
  else {
    const f = document.createElement('div'); f.className = 'whiteflash'; document.body.appendChild(f);
    await sleep(1500); f.remove();
  }
  showCredits(d && d.stats || game.stats());
}
function showCredits(st) {
  endingOn = true; syncMusic();
  sfx('fanfare');
  const best = st.best || {};
  const tm = st.completionTime ?? st.run;
  $ending.hidden = false;
  $ending.innerHTML = `<div class="roll">
      <h1>השער נפתח!</h1><p>הצי שלך עבר אל מעבר לגלקסיות</p>
      <div class="gate-art">${ic('gate')}</div>
      <h3>המסע שלך</h3>
      <p class="big">${fmtTime(tm)}</p><p>מההתחלה ועד השער${st.completionPlay != null ? ` (${fmtTime(st.completionPlay)} משחק פעיל)` : ''}</p>
      <p>${fmt(st.total)} גבישים נכרו</p><p>${fmt(st.taps, { int: true })} הקשות · ${fmt(st.bought, { int: true })} מכונות</p>
      <p>${st.supernovas} סופרנובות · ${st.comets} שביטי זהב</p><p>${st.achievements}/${E.ACHIEVEMENTS.length} הישגים</p>
      ${Object.keys(best).length ? `<h3>שיאים</h3>${Object.entries(best).map(([k, t]) => `<p>${k === 'normal' ? 'רגיל' : esc(CHALLENGES[k]?.name || k)}: ${fmtTime(t)}</p>`).join('')}` : ''}
      <h3>תחנת החלל</h3><p>משחק של ערב משחקים</p>
      <h3>גרפיקה</h3><p>Kenney · Screaming Brain Studios · JellyCat</p><p>(CC0)</p>
      <h3>צלילים ומוזיקה</h3><p>Kenney · yd · Umplix · Adiutorium · Bobjt</p><p>(CC0, OpenGameArt)</p>
      <h3>תודה ששיחקת!</h3><p style="height:30vh"></p>
    </div>
    <button class="btn ghost end-skip">דלג ←</button>`;
  paintIcons($ending);
  const roll = $('.roll', $ending);
  let shown = false;
  const next = () => { if (shown) return; shown = true; showChoice(); };
  roll.addEventListener('animationend', next);
  $('.end-skip', $ending).onclick = next;
}
const CHAL_ICONS = { notap: 'up_tap', three: 'shield_silver', double: 'shop_offlineCap' };
function showChoice() {
  endingOn = true; syncMusic();
  const s = game.state;
  let ch = null;
  $ending.hidden = false;
  $ending.innerHTML = `<div class="choice">
    ${ic('gate', 'hero-ico')}<h1>מה עכשיו?</h1><p>השער פתוח. אפשר להמשיך לגלקסיות אינסופיות, או להתחיל מחדש חזקים יותר.</p>
    <div class="card opt"><h2>${ic('galaxy')} המשך אינסופי</h2><p>ממשיכים מאותה נקודה. כל סופרנובה מובילה לגלקסיה ∞ חדשה, וכל אחת מכפילה את הייצור פי ${E.ENDLESS_MULT}.</p>
      <button class="btn green wide" id="c-endless">המשך אינסופי</button></div>
    <div class="card opt"><h2>${ic('supernova')} משחק חדש+ ${s.ng + 1}</h2><p>הכל מתאפס חוץ מההישגים, ומקבלים ×${Math.pow(2, s.ng + 1)} ייצור לתמיד. אפשר לבחור אתגר:</p>
      <div class="chal"><button data-c="" class="on"><span>${ic('star_gold')}</span><span><b>בלי אתגר</b><small>משחק רגיל</small></span></button>
      ${Object.entries(CHALLENGES).map(([k, c]) => `<button data-c="${k}"><span>${ic(CHAL_ICONS[k] || 'star_silver')}</span><span><b>${esc(c.name)}</b><small>${esc(c.desc)}${s.stats.best[k] != null ? ` · שיא ${fmtTime(s.stats.best[k])}` : ''}</small></span></button>`).join('')}</div>
      <button class="btn gold wide" id="c-ng">משחק חדש+</button></div>
  </div>`;
  paintIcons($ending);
  for (const b of $$('.chal button', $ending)) b.onclick = () => { ch = b.dataset.c || null; for (const x of $$('.chal button', $ending)) x.classList.toggle('on', x === b); sfx('click'); };
  $('#c-endless', $ending).onclick = () => {
    game.continueEndless(); closeEnding();
    toast({ icon: 'galaxy', title: 'מצב אינסופי!', text: 'סופרנובה תוביל אותך לגלקסיה ∞ 1', cls: 'unlock', ms: 5000 });
  };
  $('#c-ng', $ending).onclick = async () => {
    const ok = await confirmBox('משחק חדש+?', `גבישים, מכונות, אבק כוכבים, החנות והשער יתאפסו. ההישגים נשארים, ומקבלים ×${Math.pow(2, s.ng + 1)} לתמיד.${ch ? ` אתגר: ${CHALLENGES[ch].name}.` : ''}`, 'יאללה!');
    if (!ok) return;
    game.newGamePlus(ch); closeEnding();
  };
}
function closeEnding() {
  $ending.hidden = true; $ending.innerHTML = '';
  endingOn = false; saveNow(); syncMusic(); dirtyAll(true); if (!isSide()) setDrawer('half');
  for (const t of [...$toasts.children]) t.remove();
  toastQ.splice(0, Math.max(0, toastQ.length - 2)); pumpToasts();
}

// ---------------------------------------------------------------- loop, save, visibility
let last = now(), saveT = 0, stopSaving = false, panelT = 0, frameWarned = false;
function frame() {
  requestAnimationFrame(frame);
  try { frameBody(); } catch (e) { if (!frameWarned) { frameWarned = true; console.warn('space: frame error', e); } }
}
function frameBody() {
  const t = now();
  let dt = (t - last) / 1000; last = t;
  if (dt > 0) {
    if (dt > 30) { /* came back from a long stall without visibilitychange */ offlinePopup(dt); }
    else if (!endingOn) game.tick(dt);
    updateHud(dt);
    panelT -= dt;
    if (panelT <= 0 || dirtyT === 0) {
      panelT = 0.12; dirtyT = 1;
      if (document.body.dataset.drawer !== 'min' || isSide()) renderView(UI.tab, !rendered[UI.tab]);
    }
    saveT += dt;
    if (saveT >= 5) { saveT = 0; if (booted) saveNow(); }
  }
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (!booted) return;
  if (document.hidden) { hiddenAt = Date.now(); saveNow(); syncMusic(); return; }
  const gap = hiddenAt ? Math.max(0, Date.now() - hiddenAt) / 1000 : 0;
  hiddenAt = 0; last = now();
  if (actx && actx.state !== 'running') actx.resume().catch(() => {});
  if (Date.now() - versionCheckedAt > 30 * 60000) checkVersion();
  if (gap > 60) offlinePopup(gap).then(() => dailyPopup());
  else if (gap > 0 && !endingOn) game.tick(gap);
  syncMusic();
});
addEventListener('pagehide', () => { if (booted) saveNow(); });
// another tab saved the game: stop this one, or the two tabs would overwrite each other's progress
addEventListener('storage', (e) => {
  if (e.key !== SAVE_KEY || !e.newValue || stopSaving || !booted) return;
  stopSaving = true;
  modal(`${ic('galaxy', 'hero-ico')}<h2>המשחק פתוח בלשונית אחרת</h2><p>כדי לא לדרוס את ההתקדמות, הלשונית הזאת עצרה. אפשר לטעון אותה מחדש.</p>
    <div class="btns"><button class="btn gold big" data-yes>טעינה מחדש</button></div>`, (card) => { $('[data-yes]', card).onclick = () => location.reload(); }, { closable: false });
});

// ---------------------------------------------------------------- debug
function debugAct(k) {
  const dbg = game.debug;
  if (k === 'c6') dbg.addCrystals(1e6);
  else if (k === 'c12') dbg.addCrystals(1e12);
  else if (k === 'cx') dbg.addCrystals(game.state.crystals.mul(999).max(1000));
  else if (k.startsWith('ff')) fastForward(+k.slice(2));
  else if (k === 'off') offlinePopup(3 * 3600);
  else if (k === 'comet') dbg.spawnComet();
  else if (k === 'dust') dbg.addStardust(100);
  else if (k === 'daily') { game.state.daily.last = dayNumber() - 1; dailyPopup(); }
  else if (k === 'gal') dbg.setGalaxy(game.state.galaxy + 1);
  else if (k === 'gate') { const c = game.gateCost(); if (c) { dbg.addCrystals(c); if (!game.buyGate()) toast({ icon: 'gate', title: 'השלב עוד נעול בגלקסיה הזאת' }); } }
  else if (k === 'end') dbg.complete();
  sfx('click');
  dirtyAll(true);
}
function fastForward(sec) { let left = sec; while (left > 0) { const h = Math.min(left, 3600); game.tick(h); left -= h; } }
if (debugOn) {
  window.__space = {
    VERSION, E, A, SET, UI, get game() { return game; }, get scene() { return scene; }, get fallback() { return fallback; },
    addCrystals: (x) => game.debug.addCrystals(x), addStardust: (x) => game.debug.addStardust(x),
    ff: fastForward, offline: offlinePopup, galaxy: (n) => game.debug.setGalaxy(n), comet: () => game.debug.spawnComet(),
    ending: () => game.debug.complete(), credits: () => showCredits(game.stats()), choice: showChoice, daily: () => debugAct('daily'),
    save: saveNow, exportCode, importCode, openTab, setDrawer, toast,
    reset() { stopSaving = true; localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_T); location.reload(); },
  };
}

// ---------------------------------------------------------------- boot
(async function boot() {
  const raw = loadGame();
  game.onEvent(onGameEvent);
  applyCheats();
  try { applyTheme(); } catch (e) { console.warn(e); }
  shownC = game.state.crystals;
  if (isSide()) setDrawer('half');
  try { openTab(UI.tab); } catch (e) { console.warn(e); }
  const t0 = now();
  await loadScene();
  await sleep(Math.max(0, 500 - (now() - t0)));
  $('#loading').classList.add('done'); setTimeout(() => $('#loading').remove(), 700);
  last = now();
  requestAnimationFrame(frame);
  // offline earnings, then the daily gift; a finished game without a choice goes to the choice screen
  const away = raw && BOOT_T ? Math.max(0, Date.now() - BOOT_T) / 1000 : 0;
  if (saveBroken) toast({ icon: 'shield_bronze', title: 'השמירה הייתה פגומה', text: 'התחלנו משחק חדש. העותק הישן נשמר בגיבוי (space-save-bak).', ms: 7000 });
  if (game.state.completed && !game.state.endless) { booted = true; showChoice(); return; }
  const off = away > 60 ? offlinePopup(away) : (away > 0 && game.tick(away), null);   // credited synchronously
  booted = true; saveNow();
  if (off) await off;
  if (raw) await dailyPopup();
  else {
    toast({ icon: 'crystal', title: 'ברוכים הבאים לתחנת החלל!', text: 'הקישו על האסטרואיד כדי לכרות גבישים', ms: 6000 });
    await dailyPopup();
  }
})();
