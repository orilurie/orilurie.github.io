// "תחנת החלל" – PixiJS scene [VISUAL]
// PixiJS 7.4.2 (pinned, jsDelivr ESM, cdnjs fallback) + the atlases in space/ (see space/manifest.js and CREDITS.txt).
//
// createScene(container, {quality:'high'|'low', debug}) → Promise<{
//   setGalaxy(n), setMachines(counts), tapFx(x,y,text), flyCrystals(from,toEl,n), buyFx(id), comet(onCatch),
//   supernovaFx() → Promise, gateStage(n), endingFx() → Promise, onTap(cb), resize(), setQuality(q), destroy() }>
// All coordinates are container px. The composition is laid out under the HTML HUD (#hud) so the counter never
// covers the asteroid. Everything is pooled / capped so a mid phone keeps 60 fps.
import * as A from './space/manifest.js?v=59';

const PIXI_URLS = [
  'https://cdn.jsdelivr.net/npm/pixi.js@7.4.2/dist/pixi.min.mjs',
  'https://cdnjs.cloudflare.com/ajax/libs/pixi.js/7.4.2/pixi.min.mjs',
];
async function loadPixi() {
  if (window.PIXI && window.PIXI.Application && /^7\./.test(window.PIXI.VERSION || '')) return window.PIXI;
  let err;
  for (const u of PIXI_URLS) { try { const m = await import(u); if (m && m.Application) return m; } catch (e) { err = e; } }
  throw err || new Error('pixi unavailable');
}

// ---------------------------------------------------------------- small helpers
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const E = {
  lin: (t) => t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inQuad: (t) => t * t,
};
function lerpColor(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(lerp(ar, br, t)) << 16) | (Math.round(lerp(ag, bg, t)) << 8) | Math.round(lerp(ab, bb, t));
}
const BONUS_KEYS = Object.keys(A.BONUS); // galaxy order: cradle, comets, goldenHand, bargain, synergy, starburst, resonance
const MILESTONES = [10, 25, 50, 100, 150, 200];
const isMilestone = (c) => MILESTONES.includes(c) || (c >= 300 && c % 100 === 0);

export async function createScene(container, opts = {}) {
  const PIXI = await loadPixi();
  const { Application, Container, Sprite, TilingSprite, Text, Graphics, Texture, Assets, BLEND_MODES } = PIXI;
  let quality = opts.quality === 'low' ? 'low' : 'high';
  const lowQ = () => quality === 'low';

  const app = new Application({
    width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight),
    backgroundColor: A.GALAXIES[0].bg, antialias: false, autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 2), powerPreference: 'high-performance',
  });
  const canvas = app.view;
  canvas.style.touchAction = 'none';
  container.appendChild(canvas);

  // ---------------------------------------------------------------- assets
  const atlasUrls = [A.ATLASES.asteroid, A.ATLASES.sprites, A.ATLASES.fx].map((a) => A.BASE + a.json);
  const bgUrls = [...A.BG.nebulas, ...A.BG.stars.map((s) => s.src)].map((p) => A.BASE + p);
  const loaded = await Assets.load([...atlasUrls, ...bgUrls]);
  const TEX = {};
  for (const u of atlasUrls) Object.assign(TEX, loaded[u].textures);
  const NEB = A.BG.nebulas.map((p) => loaded[A.BASE + p]);
  const STARS = A.BG.stars.map((s) => loaded[A.BASE + s.src]);
  const T = (name) => TEX[name] || Texture.WHITE;
  const spr = (name, ax = 0.5, ay = 0.5) => { const s = new Sprite(T(name)); s.anchor.set(ax, ay); return s; };
  const addSpr = (name, tint = 0xffffff) => { const s = spr(name); s.blendMode = BLEND_MODES.ADD; s.tint = tint; return s; };
  const sizeTo = (s, px) => { const t = s.texture; s.scale.set(px / Math.max(t.width, t.height)); return s; };

  // radial vignette texture (canvas)
  function radialTex(size, stops) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return Texture.from(c);
  }
  const vignetteTex = radialTex(256, [[0, 'rgba(0,0,0,0)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.78)']]);

  // ---------------------------------------------------------------- scene graph
  const bg = new Container(), world = new Container(), top = new Container();
  const darken = new Graphics(); darken.alpha = 0;
  app.stage.addChild(bg, darken, world);
  const vignette = new Sprite(vignetteTex); app.stage.addChild(vignette);
  app.stage.addChild(top);
  const flash = new Graphics(); app.stage.addChild(flash); flash.alpha = 0;

  const bgSets = new Container(), starLayer = new Container(), bgRockLayer = new Container();
  bg.addChild(bgSets, bgRockLayer, starLayer);
  const stars = STARS.map((tx, i) => {
    const ts = new TilingSprite(tx, 10, 10); ts.alpha = A.BG.stars[i].alpha; starLayer.addChild(ts); return ts;
  });

  const backGlow = addSpr('glow'); world.addChild(backGlow);
  const gateC = new Container(); world.addChild(gateC);
  const farC = new Container(); world.addChild(farC);
  const mBack = new Container(); world.addChild(mBack);
  const fxBack = new Container(), fxBackAdd = new Container(); world.addChild(fxBack, fxBackAdd);
  const rockC = new Container(); world.addChild(rockC);          // at the asteroid centre, bobbing
  const rockInner = new Container(); const surfaceC = new Container();
  const halo = addSpr(A.ASTEROID.halo); rockC.addChild(halo);
  rockC.addChild(rockInner);
  const rock = spr(A.ASTEROID.base);
  const cracks = A.ASTEROID.cracks.map((n) => { const s = spr(n); s.alpha = 0; return s; });
  const crys = spr(A.ASTEROID.crystals);
  const crysGlow = addSpr(A.ASTEROID.crystalGlow);
  rockInner.addChild(rock, ...cracks, crys, crysGlow);
  const rockFlash = addSpr(A.ASTEROID.base, 0xffffff); rockFlash.alpha = 0; rockInner.addChild(rockFlash);
  rockC.addChild(surfaceC);
  const beamC = new Container(); world.addChild(beamC);
  const mFront = new Container(); world.addChild(mFront);
  const flyLayer = new Container(); world.addChild(flyLayer);
  const fxFront = new Container(), fxFrontAdd = new Container(); world.addChild(fxFront, fxFrontAdd);
  const cometC = new Container(); world.addChild(cometC);
  const topAdd = new Container(), texts = new Container();
  top.addChild(topAdd, texts);

  // ---------------------------------------------------------------- layout
  const L = { w: 1, h: 1, cx: 0, cy: 0, D: 200, R: 100, k: 1, hudB: 0, sx: 1 };
  function layout() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    let hudB = 0;
    const hud = document.getElementById('hud');
    if (hud && container.parentElement && container.parentElement.contains(hud)) {
      const cr = container.getBoundingClientRect(), hr = hud.getBoundingClientRect();
      hudB = clamp(hr.bottom - cr.top, 0, h * 0.4);
    }
    const avail = h - hudB;
    const D = Math.max(80, Math.min(w * 0.62, avail * 0.55, 520));
    Object.assign(L, { w, h, hudB, D, R: D / 2, cx: w / 2, cy: hudB + avail * 0.52, k: clamp(300 / D, 1.12, 1.5), sx: clamp((w / 2) / D, 1, 1.7) });
  }
  layout();

  function applyLayout() {
    app.renderer.resize(L.w, L.h);
    const s = L.D / (A.ASTEROID.radius * 2);
    rockInner.scale.set(s); halo.scale.set(s * 1.12); surfaceC.scale.set(1);
    backGlow.scale.set(L.D * 2.4 / 130); backGlow.position.set(L.cx, L.cy);
    gateC.position.set(L.cx, L.cy); gateC.scale.set(L.D * 0.82 / A.GATE.ringRadius);
    vignette.width = L.w * 1.25; vignette.height = L.h * 1.25; vignette.position.set(-L.w * 0.125, -L.h * 0.125);
    flash.clear().beginFill(0xffffff).drawRect(0, 0, L.w, L.h).endFill();
    darken.clear().beginFill(0x000000).drawRect(0, 0, L.w, L.h).endFill();
    for (const [i, ts] of stars.entries()) {
      ts.width = L.w + 4; ts.height = L.h + 4; ts.position.set(-2, -2);
      const sc = A.BG.stars[i].scale * clamp(Math.max(L.w, L.h) / 1100, 0.6, 1.4); ts.tileScale.set(sc);
    }
    for (const set of bgSets.children) layoutBgSet(set);
    for (const v of views) v.relayout && v.relayout();
    if (bonusView && bonusView.relayout) bonusView.relayout();
    layoutBgRocks();
  }

  // ---------------------------------------------------------------- tweens
  const tweens = [];
  function tween(dur, fn, ease = E.outCubic, delay = 0) {
    return new Promise((res) => tweens.push({ t: -delay, dur, fn, ease, res }));
  }
  function updTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i]; tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      try { tw.fn(tw.ease(k), k); } catch (e) { /* object destroyed */ }
      if (k >= 1) { tweens.splice(i, 1); tw.res(); }
    }
  }
  const timers = [];
  const after = (sec, fn) => timers.push({ t: sec, fn });
  const sleep = (sec) => new Promise((r) => after(sec, r));

  // ---------------------------------------------------------------- particles (pooled, capped)
  const CAP = () => (lowQ() ? 140 : 420);
  const parts = [], pool = [];
  function spawn(o) {
    if (parts.length >= CAP()) { if (!o.must) return null; const old = parts.shift(); recycle(old); }
    let sp = pool.pop();
    if (!sp) sp = new Sprite(Texture.WHITE);
    sp.texture = T(o.tex); sp.anchor.set(o.ax ?? 0.5, o.ay ?? 0.5);
    sp.blendMode = o.add ? BLEND_MODES.ADD : BLEND_MODES.NORMAL;
    sp.tint = o.tint ?? 0xffffff; sp.visible = true;
    const parent = o.layer || (o.add ? fxFrontAdd : fxFront);
    parent.addChild(sp);
    const base = 1 / Math.max(sp.texture.width, sp.texture.height);
    const p = {
      sp, x: o.x, y: o.y, vx: o.vx || 0, vy: o.vy || 0, ax: o.ax2 || 0, ay: o.ay2 || 0, drag: o.drag ?? 0,
      life: o.life || 1, age: -(o.delay || 0), s0: (o.s0 ?? 20) * base, s1: (o.s1 ?? o.s0 ?? 20) * base, sy: o.sy || 1,
      a0: o.a0 ?? 1, a1: o.a1 ?? 0, rot: o.rot ?? Math.random() * TAU, vr: o.vr || 0, alignVel: o.alignVel, upd: o.upd,
      fadeIn: o.fadeIn || 0, ease: o.ease || E.lin, tint1: o.tint1, tint0: o.tint ?? 0xffffff,
    };
    sp.visible = p.age >= 0; applyP(p, 0);
    parts.push(p);
    return p;
  }
  function applyP(p, k) {
    const sp = p.sp, e = p.ease(k), s = lerp(p.s0, p.s1, e);
    sp.position.set(p.x, p.y); sp.scale.set(s, s * p.sy);
    sp.rotation = p.alignVel ? Math.atan2(p.vy, p.vx) : p.rot;
    let a = lerp(p.a0, p.a1, e);
    if (p.fadeIn && k < p.fadeIn) a *= k / p.fadeIn;
    sp.alpha = a;
    if (p.tint1 !== undefined) sp.tint = lerpColor(p.tint0, p.tint1, k);
  }
  function recycle(p) { p.sp.visible = false; if (p.sp.parent) p.sp.parent.removeChild(p.sp); pool.push(p.sp); }
  function updParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt;
      if (p.age < 0) continue;
      p.sp.visible = true;
      if (p.upd) p.upd(p, dt);
      p.vx += p.ax * dt; p.vy += p.ay * dt;
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = p.age / p.life;
      if (k >= 1) { parts.splice(i, 1); recycle(p); continue; }
      applyP(p, k);
    }
  }
  const mul = () => (lowQ() ? 0.5 : 1);

  // ---------------------------------------------------------------- galaxy / background
  let pal = A.galaxyPalette(1), galaxyN = 0;
  function makeBgSet(p) {
    const set = new Container();
    const n1 = new TilingSprite(NEB[p.nebulaTex[0] % 3], 10, 10); n1.tint = p.nebula; n1.alpha = 0.85;
    const n2 = new TilingSprite(NEB[p.nebulaTex[1] % 3], 10, 10); n2.tint = p.nebula2; n2.alpha = 0.3; n2.blendMode = BLEND_MODES.ADD;
    const planetGlow = addSpr('glow', p.nebula2); planetGlow.alpha = 0.35;
    const planet = spr(p.planet); planet.alpha = 0.95;
    const shade = addSpr('glow', 0x000000); shade.blendMode = BLEND_MODES.NORMAL; shade.alpha = 0.55; // night side
    set.addChild(n1, n2, planetGlow, planet, shade);
    set.n1 = n1; set.n2 = n2; set.planet = planet; set.planetGlow = planetGlow; set.shade = shade; set.pal = p;
    set.seed = Math.random() * 1000;
    layoutBgSet(set);
    return set;
  }
  function layoutBgSet(set) {
    for (const n of [set.n1, set.n2]) { n.width = L.w + 4; n.height = L.h + 4; n.position.set(-2, -2); }
    const ns = clamp(Math.max(L.w, L.h) / 900, 0.7, 1.6);
    set.n1.tileScale.set(ns); set.n2.tileScale.set(ns * 1.35);
    const ps = clamp(L.D * 0.55, 80, 200);
    const left = galaxyN % 2 === 0;
    const px = left ? L.w * 0.1 : L.w * 0.9, py = Math.max(ps * 0.35, L.hudB * 0.55);
    sizeTo(set.planet, ps).position.set(px, py);
    set.planetGlow.scale.set(ps * 2.1 / 130); set.planetGlow.position.set(px, py);
    set.shade.scale.set(ps * 1.25 / 130); set.shade.position.set(px + (left ? ps * 0.32 : -ps * 0.32), py + ps * 0.22);
  }
  // drifting decor rocks (far, dim)
  const bgRocks = [];
  for (let i = 0; i < 5; i++) {
    const r = spr(A.ASTEROID.bgRocks[i % A.ASTEROID.bgRocks.length]); r.tint = 0x6a6680; r.alpha = 0.55;
    bgRockLayer.addChild(r); bgRocks.push({ sp: r, vx: rnd(-6, 6) || 3, vy: rnd(2, 8), vr: rnd(-0.2, 0.2), sz: rnd(0.06, 0.13) });
  }
  function layoutBgRocks() {
    for (const b of bgRocks) { sizeTo(b.sp, L.D * b.sz * 1.4); if (!b.placed) { b.sp.position.set(rnd(0, L.w), rnd(0, L.h)); b.placed = true; } }
  }

  let bgColor = pal.bg, bgFrom = pal.bg, bgTo = pal.bg;
  let warp = 0; // 0..1 extra star speed during galaxy transitions
  function setGalaxy(n) {
    n = Math.max(1, n | 0 || 1);
    const first = galaxyN === 0 || now < 0.6;
    if (n === galaxyN) return;
    galaxyN = n;
    const p = A.galaxyPalette(n); const old = pal; pal = p;
    const set = makeBgSet(p);
    const olds = bgSets.children.slice();
    bgSets.addChild(set);
    restoreFromEnding();
    setBonus(n);
    if (first) {
      for (const o of olds) o.destroy({ children: true });
      bgColor = p.bg; app.renderer.background.color = p.bg; applyTints(1, p, p);
      return;
    }
    set.alpha = 0; bgFrom = bgColor; bgTo = p.bg;
    tween(1.6, (k) => {
      set.alpha = k; bgColor = lerpColor(bgFrom, bgTo, k); app.renderer.background.color = bgColor; applyTints(k, old, p);
    }, E.inOutCubic).then(() => { for (const o of olds) if (!o.destroyed) o.destroy({ children: true }); });
    // hyperspace streaks
    warp = 1;
    tween(1.8, (k) => { warp = 1 - k; }, E.inQuad);
    const cnt = Math.round(46 * mul());
    for (let i = 0; i < cnt; i++) {
      const a = Math.random() * TAU, r0 = rnd(0.2, 0.9) * L.D, sp = rnd(600, 1300);
      spawn({ tex: 'trace', add: true, tint: Math.random() < 0.5 ? p.accent : 0xffffff, layer: fxBackAdd,
        x: L.cx + Math.cos(a) * r0, y: L.cy + Math.sin(a) * r0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ax2: Math.cos(a) * 900, ay2: Math.sin(a) * 900,
        alignVel: true, s0: 40, s1: 140, sy: 0.12, a0: 0.9, a1: 0, life: rnd(0.5, 1.0), delay: rnd(0, 0.6), fadeIn: 0.2 });
    }
  }
  function applyTints(k, a, b) {
    const acc = lerpColor(a.accent, b.accent, k);
    halo.tint = acc; backGlow.tint = lerpColor(a.nebula, b.nebula, k);
    crys.tint = lerpColor(a.crystal, b.crystal, k);
    crysGlow.tint = lerpColor(lerpColor(a.accent, 0x7f9cff, 0.5), lerpColor(b.accent, 0x7f9cff, 0.5), k);
    // the portal takes a deeper mix of accent + nebula (galaxy 7's accent is nearly white and read as a flat white disc)
    gateTint(acc, lerpColor(acc, lerpColor(a.nebula, b.nebula, k), 0.55));
  }

  // ---------------------------------------------------------------- machines
  const MDEF = A.MACHINES;
  const counts = new Array(MDEF.length).fill(0);
  const views = [];               // all machine sprite views
  const byType = MDEF.map(() => []);
  const spritesFor = (c, max) => (c <= 0 ? 0 : Math.min(max, 1 + Math.floor(Math.log2(c))));
  const msize = (i) => MDEF[i].scale * L.D * L.k;
  const tierOf = (c) => (c >= 200 ? 3 : c >= 100 ? 2 : c >= 25 ? 1 : 0);

  // fixed slots (D units, relative to the asteroid centre; x is stretched on wide screens for corner/far)
  const LASER_ANG = [200, 340, 160, 20, 250].map((d) => (d * Math.PI) / 180);
  const ROBOT_ANG = [-90, -145, -35, -118, -62].map((d) => (d * Math.PI) / 180);
  const REFINERY_ANG = [-112, -68, -165, -15].map((d) => (d * Math.PI) / 180);
  const SLOTS = {
    accel: [[-0.88, 0.7], [1.04, 0.04], [-0.5, 0.92]],
    reactor: [[0.88, 0.7], [-1.04, 0.04], [0.5, 0.92]],
    blackhole: [[-0.92, -0.58], [1.12, -0.95]],
    reality: [[0.92, -0.58], [-1.12, -0.95]],
  };
  function slotPos(type, idx) {
    const s = SLOTS[type][idx % SLOTS[type].length], sz = msize(MDEF.findIndex((m) => m.id === type));
    const x = L.cx + s[0] * L.D * L.sx, y = L.cy + s[1] * L.D;
    return [clamp(x, sz * 0.42, L.w - sz * 0.42), clamp(y, L.hudB + sz * 0.3, L.h - sz * 0.42)];
  }

  const fitX = (r, sz) => Math.max(L.R * 0.9, Math.min(r, L.w / 2 - sz * 0.5 - 6));
  function makeAura(size) { const a = addSpr('glow', 0xffd36b); a.scale.set(size * 1.9 / 130); a.alpha = 0; return a; }

  function makeView(ti, idx) {
    const def = MDEF[ti], id = def.id;
    const v = { ti, id, idx, t0: Math.random() * 100, root: new Container(), frozen: false };
    const size = () => msize(ti);
    const body = spr(def.frame);
    v.body = body;
    v.aura = makeAura(size()); v.root.addChild(v.aura);
    const fit = () => { sizeTo(body, size()); v.aura.scale.set(size() * 1.9 / 130); };
    v.relayout = fit;

    if (id === 'drone') {
      v.root.addChild(body); fit();
      const n = () => byType[ti].length;
      v.zapT = rnd(1, 3);
      v.update = (dt, t) => {
        const N = Math.max(1, n()), ang = (idx / N) * TAU + t * 0.55 + (idx % 2) * 0.3;
        const rx = 0.7 * L.D, ry = (0.22 + (idx % 3) * 0.03) * L.D;
        const x = L.cx + Math.cos(ang) * rx, y = L.cy + Math.sin(ang) * ry - 0.05 * L.D + Math.sin(t * 3 + idx) * 3;
        const depth = Math.sin(ang);
        v.root.position.set(x, y); v.root.scale.set(0.82 + 0.18 * (depth + 1) / 2);
        v.root.rotation = -Math.cos(ang) * 0.25;
        setDepth(v, depth > 0);
        v.zapT -= dt;
        if (v.zapT <= 0) { v.zapT = rnd(1.4, 3.6); zap(x, y, def.zap.tint, 0.16); }
      };
    } else if (id === 'laser') {
      v.root.addChild(body); fit();
      const beam = addSpr('beam_h', def.beam.tint); beam.anchor.set(0, 0.5);
      const core = addSpr('beam_h', 0xffffff); core.anchor.set(0, 0.5);
      const hit = addSpr('glow', def.beam.tint);
      beamC.addChild(beam, core, hit);
      v.extra = [beam, core, hit];
      v.cycle = rnd(0, 3);
      v.update = (dt, t) => {
        const a = LASER_ANG[idx % LASER_ANG.length], r = 0.7 * L.D;
        const x = L.cx + Math.cos(a) * fitX(r * Math.min(L.sx, 1.15), size()), y = L.cy + Math.sin(a) * r * 0.92 + Math.sin(t * 1.6 + idx) * 4;
        v.root.position.set(x, y);
        const dx = L.cx - x, dy = L.cy - y, th = Math.atan2(dy, dx), dist = Math.hypot(dx, dy);
        v.root.rotation = th + Math.PI / 2;
        const tip = size() * 0.42, sx = x + Math.cos(th) * tip, sy = y + Math.sin(th) * tip;
        const len = Math.max(4, dist - tip - L.R * 0.86);
        const ph = (t + v.cycle) % 3.2, on = ph < 2.5 ? Math.min(1, ph / 0.12, (2.5 - ph) / 0.12) : 0;
        const w = Math.max(0.16, size() * 0.009) * (0.85 + 0.3 * Math.sin(t * 40 + idx));
        for (const [b, mulW, al] of [[beam, 1, 1], [core, 0.4, 1]]) {
          b.position.set(sx, sy); b.rotation = th; b.scale.set(len / 128, w * mulW * on); b.alpha = al * on;
        }
        hit.position.set(sx + Math.cos(th) * len, sy + Math.sin(th) * len);
        hit.scale.set((size() * 0.5 / 130) * (0.8 + 0.3 * Math.sin(t * 30))); hit.alpha = on;
        v.sparkT = (v.sparkT || 0) - dt;
        if (on > 0.5 && v.sparkT <= 0) {
          v.sparkT = lowQ() ? 0.25 : 0.09;
          const hx = hit.x, hy = hit.y, back = th + Math.PI + rnd(-1, 1), sp = rnd(60, 160);
          spawn({ tex: 'spark', add: true, tint: Math.random() < 0.5 ? 0xffd0a0 : def.beam.tint, x: hx, y: hy, vx: Math.cos(back) * sp, vy: Math.sin(back) * sp,
            drag: 3, s0: size() * 0.22, s1: 2, life: rnd(0.25, 0.45), alignVel: true, sy: 0.35, a0: 1, a1: 0 });
        }
      };
    } else if (id === 'robot') {
      v.root.addChild(body); fit(); body.anchor.set(0.5, 0.92);
      surfaceC.addChild(v.root); v.surface = true;
      v.update = (dt, t) => {
        const w = 0.55 + (idx % 3) * 0.12, ph = t * w + v.t0;
        const a = ROBOT_ANG[idx % ROBOT_ANG.length] + Math.sin(ph) * 0.2, dir = Math.cos(ph) >= 0 ? 1 : -1;
        const hop = Math.abs(Math.sin(t * 9 + idx)) * L.R * 0.035;
        const r = L.R * 0.9 + hop;
        v.root.position.set(Math.cos(a) * r, Math.sin(a) * r); v.root.rotation = a + Math.PI / 2;
        body.scale.x = Math.abs(body.scale.y) * dir;
        if (hop < L.R * 0.004 && Math.random() < 0.25 * mul()) {
          const gx = L.cx + Math.cos(a) * L.R * 0.9, gy = L.cy + Math.sin(a) * L.R * 0.9;
          spawn({ tex: 'dust', tint: 0xb8a48c, x: gx, y: gy, vx: Math.cos(a) * 14 - dir * Math.sin(a) * -20, vy: Math.sin(a) * 14, drag: 2,
            s0: size() * 0.25, s1: size() * 0.55, a0: 0.5, a1: 0, life: 0.6 });
        }
      };
    } else if (id === 'refinery') {
      v.root.addChild(body); fit(); body.anchor.set(0.5, 0.88);
      surfaceC.addChildAt(v.root, 0); v.surface = true;
      v.smokeT = rnd(0, 0.6);
      v.update = (dt, t) => {
        const a = REFINERY_ANG[idx % REFINERY_ANG.length], r = L.R * 0.86;
        v.root.position.set(Math.cos(a) * r, Math.sin(a) * r); v.root.rotation = a + Math.PI / 2;
        const b = 1 + Math.sin(t * 2.2 + idx) * 0.03; body.scale.y = Math.abs(body.scale.x) * b;
        v.smokeT -= dt;
        if (v.smokeT <= 0) {
          v.smokeT = lowQ() ? 0.9 : 0.45;
          const hgt = size() * 0.75, gx = L.cx + Math.cos(a) * (r + hgt), gy = L.cy + Math.sin(a) * (r + hgt) + rockC.y - L.cy;
          spawn({ tex: Math.random() < 0.5 ? 'smoke' : 'smoke2', tint: 0xd8d0e8, layer: fxBack, x: gx + Math.cos(a + 1.57) * size() * 0.15, y: gy,
            vx: Math.cos(a) * 22, vy: Math.sin(a) * 22 - 10, drag: 0.6, s0: size() * 0.25, s1: size() * 0.9, a0: 0.5, a1: 0, life: 2, vr: rnd(-0.6, 0.6), fadeIn: 0.15 });
        }
      };
    } else if (id === 'cargo') {
      v.root.addChild(body); fit();
      const flame = spr(def.thruster, 0.5, 0); flame.blendMode = BLEND_MODES.ADD; v.root.addChildAt(flame, 0);
      const fl2 = addSpr('glow', 0xffa040); v.root.addChildAt(fl2, 0);
      v.state = 'wait'; v.st = idx * 1.3 + rnd(0.2, 1.2); v.prev = null;
      const route = () => {
        const parkA = [150, 30, 205, 335][idx % 4] * Math.PI / 180, pr = 0.95 * L.D;
        const P1 = [L.cx + Math.cos(parkA) * fitX(pr * Math.min(L.sx, 1.2), size()), clamp(L.cy + Math.sin(parkA) * pr * 0.75, L.hudB + 40, L.h - 30)];
        const fromLeft = Math.cos(parkA) < 0;
        const off = size() * 1.2;
        const P0 = [fromLeft ? -off : L.w + off, P1[1] + rnd(-0.6, 0.6) * L.D];
        const P2 = [fromLeft ? L.w * 0.3 - off - L.w * 0.6 : L.w * 0.7 + off + L.w * 0.6, P1[1] - rnd(0.6, 1.2) * L.D];
        return { P0, P1, P2, C0: [lerp(P0[0], P1[0], 0.5), P1[1] + 0.4 * L.D], C1: [lerp(P1[0], P2[0], 0.4), P1[1] + 0.1 * L.D] };
      };
      const bez = (a, c, b, k) => [lerp(lerp(a[0], c[0], k), lerp(c[0], b[0], k), k), lerp(lerp(a[1], c[1], k), lerp(c[1], b[1], k), k)];
      v.update = (dt, t) => {
        v.st -= dt;
        let p, thrust = 0;
        if (v.state === 'wait') { v.root.visible = false; if (v.st <= 0) { v.rt = route(); v.state = 'in'; v.st = 2.4; } }
        if (v.state === 'in') {
          const k = E.outCubic(1 - Math.max(0, v.st) / 2.4); p = bez(v.rt.P0, v.rt.C0, v.rt.P1, k); thrust = 1 - k * 0.8;
          if (v.st <= 0) { v.state = 'park'; v.st = rnd(2.2, 4); }
        } else if (v.state === 'park') {
          p = [v.rt.P1[0], v.rt.P1[1] + Math.sin(t * 2 + idx) * 3]; thrust = 0.2;
          if (Math.random() < 3 * dt * mul()) { // crystals beamed up into the hold
            const a = Math.atan2(p[1] - L.cy, p[0] - L.cx), sx = L.cx + Math.cos(a) * L.R * 0.8, sy = L.cy + Math.sin(a) * L.R * 0.8;
            const tx = p[0], ty = p[1];
            spawn({ tex: 'crystal_shard', tint: pal.crystal, x: sx, y: sy, vx: (tx - sx) / 0.7, vy: (ty - sy) / 0.7, s0: size() * 0.18, s1: size() * 0.08, a0: 1, a1: 0.6, life: 0.7, vr: 4 });
          }
          if (v.st <= 0) { v.state = 'out'; v.st = 2.2; }
        } else if (v.state === 'out') {
          const k = E.inCubic(1 - Math.max(0, v.st) / 2.2); p = bez(v.rt.P1, v.rt.C1, v.rt.P2, k); thrust = 0.4 + k;
          if (v.st <= 0) { v.state = 'wait'; v.st = rnd(0.8, 3); v.prev = null; v.root.visible = false; return; }
        }
        if (!p) return;
        v.root.visible = true;
        if (v.prev) {
          const dx = p[0] - v.prev[0], dy = p[1] - v.prev[1];
          if (Math.hypot(dx, dy) > 0.2) { const want = Math.atan2(dy, dx) + Math.PI / 2; v.rot = v.rot === undefined ? want : v.rot + angDiff(want, v.rot) * Math.min(1, dt * 6); }
        }
        if (v.state === 'park') v.rot = v.rot + angDiff(Math.atan2(L.cy - p[1], L.cx - p[0]) + Math.PI / 2 + Math.PI, v.rot) * Math.min(1, dt * 2);
        v.prev = p; v.root.position.set(p[0], p[1]); v.root.rotation = v.rot || 0;
        const fs = size() / 136;
        flame.position.set(0, size() * 0.42); flame.scale.set(fs * 1.1, fs * (0.6 + thrust * 1.3) * (0.85 + Math.random() * 0.3)); flame.alpha = 0.5 + thrust * 0.5;
        fl2.position.set(0, size() * 0.5); fl2.scale.set(size() * 0.5 / 130 * (0.5 + thrust)); fl2.alpha = 0.4 * (0.4 + thrust);
      };
      v.root.visible = false;
    } else if (id === 'station') {
      v.root.addChild(body); fit();
      const blink = addSpr('dot', 0xff4466); blink.scale.set(0.25); v.root.addChild(blink);
      const blink2 = addSpr('dot', 0x66ff99); blink2.scale.set(0.2); v.root.addChild(blink2);
      v.update = (dt, t) => {
        const N = Math.max(1, byType[ti].length), ang = (idx / N) * TAU + t * 0.16 + 0.8;
        const rx = fitX(1.0 * L.D * Math.min(L.sx, 1.25), size()), ry = 0.36 * L.D, tilt = -0.22;
        const ex = Math.cos(ang) * rx, ey = Math.sin(ang) * ry;
        const x = L.cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), y = L.cy + ex * Math.sin(tilt) + ey * Math.cos(tilt);
        const depth = Math.sin(ang);
        v.root.position.set(x, y); v.root.scale.set(0.8 + 0.2 * (depth + 1) / 2);
        body.rotation = t * 0.2 + idx;
        const s = size() * 0.45; blink.position.set(Math.cos(body.rotation) * s * 0.3, Math.sin(body.rotation) * s * 0.3 - s * 0.6 * Math.cos(body.rotation));
        blink.alpha = (t * 1.3 + idx) % 1 < 0.15 ? 1 : 0.1; blink2.position.set(-blink.x, -blink.y); blink2.alpha = (t * 1.3 + idx + 0.5) % 1 < 0.15 ? 1 : 0.1;
        setDepth(v, depth > 0);
      };
    } else if (id === 'accel') {
      const ring = addSpr('m_accel_ring', 0xffb36b), dot = addSpr('glow', 0xffe2b0), glow = addSpr('glow', 0xffb36b);
      v.root.addChild(glow, body, ring, dot); fit();
      farC.addChild(v.root); v.far = true;
      v.update = (dt, t) => {
        const [x, y] = slotPos(id, idx); v.root.position.set(x, y + Math.sin(t + idx) * 3);
        ring.scale.copyFrom(body.scale); ring.rotation = t * 3; ring.alpha = 0.6 + 0.4 * Math.sin(t * 6);
        glow.scale.set(size() * 1.6 / 130); glow.alpha = 0.25 + 0.1 * Math.sin(t * 6);
        const r = size() * 0.36, a = t * 9 + idx; dot.position.set(Math.cos(a) * r, Math.sin(a) * r); dot.scale.set(size() * 0.25 / 130);
        if (Math.random() < 8 * dt * mul()) spawn({ tex: 'dot', add: true, tint: 0xffb36b, layer: fxFrontAdd, x: x + dot.x, y: y + dot.y, s0: size() * 0.08, s1: 1, a0: 0.8, a1: 0, life: 0.35 });
      };
    } else if (id === 'reactor') {
      const glow = addSpr('glow', 0xffaa44), core = spr('m_reactor_core');
      v.root.addChild(glow, body, core); fit();
      farC.addChild(v.root); v.far = true;
      v.update = (dt, t) => {
        const [x, y] = slotPos(id, idx); v.root.position.set(x, y + Math.sin(t * 0.8 + idx) * 3);
        const p = 1 + Math.sin(t * 3 + idx) * 0.06;
        core.scale.set(body.scale.x * p); core.rotation = t * 0.15;
        glow.scale.set(size() * 2.2 / 130 * (0.95 + 0.08 * Math.sin(t * 3 + idx))); glow.alpha = 0.55;
        if (Math.random() < 1.2 * dt * mul()) spawn({ tex: 'flare', add: true, tint: 0xffcc66, layer: fxFrontAdd, x, y, s0: size() * 0.2, s1: size() * 1.1, a0: 0.7, a1: 0, life: 0.6, vr: 1 });
      };
    } else if (id === 'blackhole') {
      const base = spr(def.base), sw = addSpr('swirl', 0xb07cff), sw2 = addSpr('swirl2', 0xffaa55);
      v.root.addChild(sw, base, sw2); fit();
      v.relayout = () => { fit(); sizeTo(base, size()); sizeTo(sw, size() * 1.45); sizeTo(sw2, size() * 1.1); };
      v.relayout(); body.visible = false;
      farC.addChild(v.root); v.far = true;
      v.update = (dt, t) => {
        const [x, y] = slotPos(id, idx); v.root.position.set(x, y);
        sw.rotation = -t * 1.2; sw2.rotation = t * 0.8; sw.alpha = 0.8 + 0.2 * Math.sin(t * 2);
        if (Math.random() < 5 * dt * mul()) {
          const a0 = Math.random() * TAU, r0 = size() * rnd(0.8, 1.2);
          const st = { a: a0, r: r0 };
          spawn({ tex: Math.random() < 0.6 ? 'dot' : 'rock_tiny1', add: true, tint: Math.random() < 0.5 ? 0xd7b8ff : 0xffcc88, layer: fxFrontAdd,
            x: x + Math.cos(a0) * r0, y: y + Math.sin(a0) * r0, s0: size() * 0.07, s1: size() * 0.02, a0: 0.9, a1: 0.2, life: 1.4,
            upd: (p, dt2) => { st.a += dt2 * (2.5 + 60 / Math.max(10, st.r)); st.r = Math.max(0, st.r - dt2 * r0 / 1.3); p.vx = 0; p.vy = 0; p.x = x + Math.cos(st.a) * st.r; p.y = y + Math.sin(st.a) * st.r * 0.8; } });
        }
      };
    } else if (id === 'reality') {
      const core = spr('m_reality_core'), rune = addSpr('rune', 0x96f0ff);
      v.root.addChild(rune, body, core); fit();
      farC.addChild(v.root); v.far = true;
      v.ringT = rnd(1, 3);
      v.update = (dt, t) => {
        const [x, y] = slotPos(id, idx); v.root.position.set(x, y + Math.sin(t * 0.7 + idx) * 4);
        core.scale.set(body.scale.x * (1 + Math.sin(t * 2.4) * 0.05), body.scale.y * (1 + Math.cos(t * 2.4) * 0.05));
        sizeTo(rune, size() * 1.6); rune.rotation = t * 0.3; rune.alpha = 0.55 + 0.25 * Math.sin(t * 1.7);
        v.ringT -= dt;
        if (v.ringT <= 0) { v.ringT = rnd(2, 4); spawn({ tex: 'ring', add: true, tint: 0x96f0ff, layer: fxFrontAdd, x, y: v.root.y, s0: size() * 0.5, s1: size() * 2.4, a0: 0.8, a1: 0, life: 0.9, ease: E.outCubic }); }
      };
    }
    if (!v.root.parent) mFront.addChild(v.root);
    v.update(0, now);
    return v;
  }
  function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function setDepth(v, front) { const tgt = front ? mFront : mBack; if (v.root.parent !== tgt && !v.frozen) tgt.addChild(v.root); }
  function zap(x, y, tint, life) {
    const th = Math.atan2(L.cy - y, L.cx - x), dist = Math.hypot(L.cx - x, L.cy - y) - L.R * 0.85;
    if (dist < 5) return;
    spawn({ tex: 'beam_h', ax: 0, ay: 0.5, add: true, tint, layer: beamC, x, y, rot: th, s0: dist, sy: (L.D * 0.035 / 31) / (dist / 128), a0: 1, a1: 0, life });
    const hx = x + Math.cos(th) * dist, hy = y + Math.sin(th) * dist;
    spawn({ tex: 'spark', add: true, tint, x: hx, y: hy, s0: L.D * 0.08, s1: L.D * 0.02, a0: 1, a1: 0, life: 0.25 });
  }
  function viewGlobal(v) { const p = v.root.getGlobalPosition(); return [p.x - world.x, p.y - world.y]; }

  function setMachines(arr) {
    arr = Array.isArray(arr) ? arr : [];
    for (let ti = 0; ti < MDEF.length; ti++) {
      const c = Math.max(0, Math.floor(+arr[ti] || 0)), prev = counts[ti];
      counts[ti] = c;
      const want = spritesFor(c, MDEF[ti].max), list = byType[ti];
      while (list.length > want) killView(list.pop());
      while (list.length < want) { const v = makeView(ti, list.length); list.push(v); views.push(v); v.born = true; }
      const tier = tierOf(c);
      for (const v of list) v.tier = tier;
      // milestone glow when a threshold is crossed upward by a small step (a purchase, not a load)
      if (c > prev && c - prev <= 1000 && prev > 0) for (let m = prev + 1; m <= c; m++) if (isMilestone(m)) { milestoneFx(ti); break; }
    }
  }
  function killView(v) {
    const i = views.indexOf(v); if (i >= 0) views.splice(i, 1);
    if (v.extra) for (const e of v.extra) e.destroy();
    v.root.destroy({ children: true });
  }
  function clearViews() { for (const list of byType) while (list.length) killView(list.pop()); }

  const buyQueue = [];
  function buyFx(id) { const ti = MDEF.findIndex((m) => m.id === id); if (ti >= 0) buyQueue.push(ti); }
  function processBuys() {
    const once = [...new Set(buyQueue)]; buyQueue.length = 0;     // at most one fx per type per frame
    for (const ti of once) {
      const list = byType[ti];
      if (!list.length) continue;
      const fresh = list.find((v) => v.born);
      const v = fresh || list[(Math.random() * list.length) | 0];
      for (const x of list) x.born = false;
      if (fresh) landing(v);
      const [x, y] = viewGlobal(v), s = msize(ti);
      spawn({ tex: 'ring', add: true, tint: 0xffffff, x, y, s0: s * 0.4, s1: s * 2.4, a0: 0.9, a1: 0, life: 0.5, ease: E.outCubic, must: true });
      spawn({ tex: 'flare', add: true, tint: pal.accent, x, y, s0: s * 2.2, s1: s * 0.4, a0: 1, a1: 0, life: 0.45, vr: 2, must: true });
      for (let i = 0; i < 8 * mul(); i++) {
        const a = Math.random() * TAU, sp = rnd(60, 160);
        spawn({ tex: 'star', add: true, tint: Math.random() < 0.5 ? 0xffffff : pal.accent, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 3, s0: s * 0.3, s1: 2, life: 0.6, vr: 3 });
      }
    }
    for (const list of byType) for (const v of list) v.born = false;
  }
  function landing(v) {
    v.land = 0; // drives scale 1.6 → 1 (back-out) inside the frame loop
  }
  function milestoneFx(ti) {
    for (const v of byType[ti]) {
      const [x, y] = viewGlobal(v), s = msize(ti);
      spawn({ tex: 'light_ring', add: true, tint: 0xffd36b, x, y, s0: s * 0.5, s1: s * 3, a0: 1, a1: 0, life: 0.9, ease: E.outCubic, must: true });
      for (let i = 0; i < 6 * mul(); i++) spawn({ tex: 'star', add: true, tint: 0xffe08a, x: x + rnd(-s, s) * 0.5, y: y + rnd(-s, s) * 0.3, vy: rnd(-90, -40), vx: rnd(-15, 15), s0: s * 0.35, s1: s * 0.1, life: rnd(0.8, 1.3), vr: 2, delay: rnd(0, 0.3) });
      v.glowBoost = 1;
    }
  }

  // galaxy bonus piece
  let bonusView = null;
  function setBonus(n) {
    if (bonusView) { bonusView.root.destroy({ children: true }); bonusView = null; }
    const key = n <= 7 ? BONUS_KEYS[n - 1] : BONUS_KEYS[(n - 1) % BONUS_KEYS.length];
    const def = A.BONUS[key]; if (!def) return;
    const root = new Container(), body = spr(def.frame), glow = addSpr('glow', pal.accent);
    glow.alpha = 0.35; root.addChild(glow, body);
    const size = () => L.D * 0.17 * L.k;
    const fit = () => { sizeTo(body, size()); glow.scale.set(size() * 1.8 / 130); };
    fit();
    const bv = { root, relayout: fit, anim: def.anim, key };
    bv.update = (dt, t) => {
      if (def.anim === 'orbit') {
        const a = t * 0.3 + 2; root.position.set(L.cx + Math.cos(a) * L.D * 0.85, L.cy + Math.sin(a) * L.D * 0.5); root.rotation = Math.sin(t) * 0.15;
        setFront(Math.sin(a) > 0);
      } else if (def.anim === 'flyby') {
        const per = 14, k = (t % per) / per, x = lerp(-size(), L.w + size(), k), y = L.hudB + (L.h - L.hudB) * 0.12 + Math.sin(k * Math.PI) * 20;
        root.position.set(x, y); root.rotation = Math.PI / 2; setFront(false);
        if (Math.random() < dt * 10 * mul() && k > 0.02 && k < 0.98) spawn({ tex: 'fire', add: true, tint: 0xffa040, layer: fxBackAdd, x: x - size() * 0.5, y, vx: -40, s0: size() * 0.4, s1: 2, life: 0.4, a0: 0.8, a1: 0 });
      } else { // rotate / pulse: parked at the lower right of the asteroid
        const [x, y] = [clamp(L.cx - L.D * 0.62 * L.sx, size() * 0.6, L.w), L.cy + L.D * 0.5];
        root.position.set(x, y + Math.sin(t) * 3);
        if (def.anim === 'rotate') body.rotation = t * 0.3; else body.scale.set(Math.abs(body.scale.x) * (1 + 0.003 * Math.sin(t * 3)));
        glow.alpha = 0.25 + 0.2 * Math.sin(t * 2.5); setFront(false);
      }
    };
    const setFront = (f) => { const tg = f ? mFront : mBack; if (root.parent !== tg) tg.addChildAt(root, 0); };
    mBack.addChildAt(root, 0);
    bonusView = bv;
  }

  // ---------------------------------------------------------------- tapping
  let tapCb = null, heat = 0, tapN = 0;
  const squash = { s: 0, v: 0 }, knock = { x: 0, y: 0, vx: 0, vy: 0 };
  let glowKick = 0;
  function onPointer(e) {
    if (ended) return;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (cometObj && !cometObj.caught && Math.hypot(x - cometObj.x, y - cometObj.y) < Math.max(48, cometObj.size * 0.85)) { catchComet(); e.preventDefault(); return; }
    if (Math.hypot(x - L.cx, y - rockC.y) < L.R * 1.25) { e.preventDefault(); if (tapCb) tapCb(x, y); }
  }
  canvas.addEventListener('pointerdown', onPointer);

  // floating numbers (pooled Text)
  const textPool = [], liveTexts = [];
  function getText() {
    let t = textPool.pop();
    if (!t) {
      t = new Text('', { fontFamily: 'Rubik, system-ui, Arial, sans-serif', fontWeight: '900', fontSize: 26, fill: ['#ffffff', '#ffe6a0'], fillGradientStops: [0.35, 1],
        stroke: '#1a0b2a', strokeThickness: 5, dropShadow: true, dropShadowColor: '#000000', dropShadowAlpha: 0.5, dropShadowBlur: 6, dropShadowDistance: 2, lineJoin: 'round', padding: 8 });
      t.anchor.set(0.5);
    }
    texts.addChild(t); t.visible = true;
    return t;
  }
  function tapFx(x, y, text) {
    tapN++; heat = Math.min(40, heat + 1);
    squash.v += 18; glowKick = 1;
    const dx = x - L.cx, dy = y - rockC.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    knock.vx -= nx * 160; knock.vy -= ny * 160;
    // hit point on the surface
    const hr = Math.min(d, L.R * 0.95), hx = L.cx + nx * hr, hy = rockC.y + ny * hr;
    spawn({ tex: 'spark', add: true, tint: 0xffffff, x: hx, y: hy, s0: L.D * 0.35, s1: L.D * 0.05, a0: 0.9, a1: 0, life: 0.18, must: true });
    spawn({ tex: 'ring_soft', add: true, tint: pal.accent, x: hx, y: hy, s0: L.D * 0.08, s1: L.D * 0.45, a0: 0.7, a1: 0, life: 0.35, ease: E.outCubic });
    const chips = Math.round(rnd(4, 7) * mul());
    for (let i = 0; i < chips; i++) {
      const a = Math.atan2(ny, nx) + rnd(-1.1, 1.1), sp = rnd(140, 360);
      spawn({ tex: pick(A.ASTEROID.debris), x: hx, y: hy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay2: 260, drag: 1.2,
        s0: L.D * rnd(0.035, 0.07), s1: L.D * 0.02, a0: 1, a1: 0, life: rnd(0.5, 0.85), vr: rnd(-9, 9), ease: E.inQuad });
    }
    spawn({ tex: 'dust', tint: 0xc9b49a, x: hx, y: hy, vx: nx * 40, vy: ny * 40, drag: 2, s0: L.D * 0.12, s1: L.D * 0.32, a0: 0.55, a1: 0, life: 0.6 });
    if (tapN % 3 === 0) {
      const a = Math.atan2(ny, nx) + rnd(-0.6, 0.6), sp = rnd(160, 280);
      spawn({ tex: pick(A.ASTEROID.shards), tint: pal.crystal, x: hx, y: hy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, ay2: 420, drag: 0.8, s0: L.D * 0.09, s1: L.D * 0.05, a0: 1, a1: 0, life: 0.8, vr: rnd(-6, 6), ease: E.inQuad });
    }
    if (text) floatText(x, y, String(text));
  }
  function floatText(x, y, str, opt = {}) {
    if (liveTexts.length > 14) { const o = liveTexts.shift(); o.t.visible = false; texts.removeChild(o.t); textPool.push(o.t); }
    const t = getText();
    // the canvas draws LTR: put the Hebrew suffix on the left and the number on the right, like the HUD ("אלף +2.41")
    const m = /^([+\-]?[\d.,e+]+)\s+(.+)$/.exec(str);
    t.text = m ? `${m[2]} ${m[1]}` : str;
    t.style.fontSize = Math.round(opt.size || (opt.big ? 40 : 32));
    const o = { t, x: x + rnd(-22, 22), y: y - 12, age: 0, life: opt.life || 0.95 };
    liveTexts.push(o);
  }
  function updTexts(dt) {
    for (let i = liveTexts.length - 1; i >= 0; i--) {
      const o = liveTexts[i]; o.age += dt; const k = o.age / o.life;
      if (k >= 1) { o.t.visible = false; texts.removeChild(o.t); textPool.push(o.t); liveTexts.splice(i, 1); continue; }
      const tt = o.age;      // 0.6 → 1.25 → 1 over the first 0.18 s, then a slow shrink
      const pop = tt < 0.09 ? lerp(0.6, 1.25, E.outCubic(tt / 0.09)) : tt < 0.18 ? lerp(1.25, 1, (tt - 0.09) / 0.09) : lerp(1, 0.9, (k - 0.18) / 0.82);
      o.t.scale.set(pop); o.t.position.set(o.x, o.y - E.outCubic(k) * 80); o.t.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    }
  }

  // crystals flying to the HUD counter
  const flyers = [];
  function flyCrystals(from, toEl, n = 3) {
    if (!from) from = { x: L.cx, y: L.cy };
    const cr = canvas.getBoundingClientRect();
    let tx = L.w / 2, ty = 40;
    try { if (toEl) { const r = toEl.getBoundingClientRect(); tx = r.left + r.width / 2 - cr.left; ty = r.top + r.height / 2 - cr.top; } } catch {}
    n = clamp(n | 0 || 1, 1, 14);
    n = Math.min(n, Math.max(0, 12 + (n > 3 ? n : 0) - flyers.length));     // cap ~12 in flight (bigger bursts may add theirs)
    for (let i = 0; i < n; i++) {
      const sp = spr(i % 4 === 3 ? 'crystal_pink' : 'crystal'); sp.tint = pal.crystal === 0xffffff ? 0xffffff : lerpColor(0xffffff, pal.crystal, 0.5);
      const gl = addSpr('glow', pal.accent); gl.alpha = 0.7;
      topAdd.addChild(gl); top.addChildAt(sp, 1);
      const x0 = from.x + rnd(-24, 24), y0 = from.y + rnd(-24, 24);
      const side = (Math.random() < 0.5 ? -1 : 1) * rnd(60, 150);
      const mx = (x0 + tx) / 2, my = (y0 + ty) / 2;
      const ddx = tx - x0, ddy = ty - y0, dl = Math.hypot(ddx, ddy) || 1;
      const c = [mx - (ddy / dl) * side, my + (ddx / dl) * side + 30];
      flyers.push({ sp, gl, x0, y0, c, tx, ty, age: -i * Math.min(0.06, 0.22 / n), dur: rnd(0.5, 0.58), sz: clamp(L.D * 0.11, 24, 34), rot: rnd(-1, 1), pop: rnd(60, 120), el: toEl });
    }
  }
  function updFlyers(dt) {
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]; f.age += dt;
      if (f.age < 0) { f.sp.visible = f.gl.visible = false; continue; }
      f.sp.visible = f.gl.visible = true;
      const k = Math.min(1, f.age / f.dur);
      if (k >= 1) {
        spawn({ tex: 'star', add: true, tint: 0xffffff, layer: topAdd, x: f.tx, y: f.ty, s0: f.sz * 1.6, s1: f.sz * 0.3, a0: 1, a1: 0, life: 0.25, vr: 4, must: true });
        if (f.el && f.el.animate) try { f.el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 160 }); } catch {}
        f.sp.destroy(); f.gl.destroy(); flyers.splice(i, 1); continue;
      }
      const e = E.inCubic(k) * 0.85 + k * 0.15;
      const x = lerp(lerp(f.x0, f.c[0], e), lerp(f.c[0], f.tx, e), e), y = lerp(lerp(f.y0, f.c[1], e), lerp(f.c[1], f.ty, e), e) - Math.sin(k * Math.PI) * f.pop * (1 - k);
      const s = k < 0.12 ? E.outBack(k / 0.12) : lerp(1, 0.55, k);
      sizeTo(f.sp, f.sz * s).position.set(x, y); f.sp.rotation = f.rot + k * 6;
      f.gl.position.set(x, y); f.gl.scale.set(f.sz * 2 * s / 130);
      if (!lowQ() && Math.random() < 0.6) spawn({ tex: 'twinkle', add: true, tint: pal.accent, layer: topAdd, x, y, s0: f.sz * 0.6, s1: 1, a0: 0.8, a1: 0, life: 0.3 });
    }
  }

  // ---------------------------------------------------------------- comet
  let cometObj = null;
  function comet(onCatch) {
    if (cometObj) removeComet();
    const size = clamp(L.D * 0.4, 72, 120);
    const c = new Container();
    const glow = addSpr('glow', 0xffd36b), tail = addSpr(A.COMET.tail, A.COMET.tailTint), tail2 = addSpr(A.COMET.tail, 0xffffff), head = spr(A.COMET.head);
    const ring = addSpr('light_ring', 0xffe08a);
    tail.anchor.set(1, 0.5); tail2.anchor.set(1, 0.5);
    c.addChild(tail, tail2, glow, ring, head);
    sizeTo(head, size); glow.scale.set(size * 2.6 / 130);
    cometC.addChild(c);
    const ltr = Math.random() < 0.5;
    const y0 = L.hudB + (L.h - L.hudB) * rnd(0.08, 0.3), y1 = L.hudB + (L.h - L.hudB) * rnd(0.15, 0.45);
    cometObj = { c, head, tail, tail2, glow, ring, size, onCatch, age: 0, dur: 11, ltr, y0, y1, x: -999, y: -999, caught: false, px: null, py: null };
  }
  function updComet(dt, t) {
    const o = cometObj; if (!o) return;
    o.age += dt;
    const k = o.age / o.dur;
    if (k >= 1) { removeComet(); return; }
    const x0 = o.ltr ? -o.size : L.w + o.size, x1 = o.ltr ? L.w + o.size : -o.size;
    const x = lerp(x0, x1, k), y = lerp(o.y0, o.y1, k) + Math.sin(k * Math.PI * 2) * L.D * 0.12;
    const vx = o.px === null ? 1 : x - o.px, vy = o.py === null ? 0 : y - o.py;
    o.px = x; o.py = y; o.x = x; o.y = y;
    const ang = Math.atan2(vy, vx);
    o.c.position.set(x, y);
    o.head.rotation += dt * 2;
    for (const [tl, w, a] of [[o.tail, 1, 0.9], [o.tail2, 0.6, 0.7]]) {
      tl.rotation = ang; tl.scale.set(o.size * 4.5 * w / 384 * (0.9 + 0.1 * Math.sin(t * 20)), o.size * 0.9 * w / 96); tl.alpha = a;
    }
    o.glow.alpha = 0.7 + 0.3 * Math.sin(t * 8);
    const rp = (t * 1.4) % 1; o.ring.scale.set(o.size * (1.1 + rp * 1.2) / 130); o.ring.alpha = 0.9 * (1 - rp);
    if (Math.random() < 30 * dt * mul()) {
      spawn({ tex: Math.random() < 0.5 ? 'spark' : 'twinkle', add: true, tint: Math.random() < 0.7 ? 0xffd36b : 0xffffff, layer: fxFrontAdd,
        x: x - Math.cos(ang) * o.size * 0.3 + rnd(-8, 8), y: y - Math.sin(ang) * o.size * 0.3 + rnd(-8, 8), vx: -Math.cos(ang) * 30 + rnd(-20, 20), vy: -Math.sin(ang) * 30 + rnd(-20, 20),
        s0: o.size * rnd(0.2, 0.4), s1: 1, a0: 1, a1: 0, life: rnd(0.4, 0.8), vr: 3 });
    }
  }
  function catchComet() {
    const o = cometObj; if (!o || o.caught) return;
    o.caught = true;
    const { x, y, size } = o;
    removeComet();
    spawn({ tex: 'burst', add: true, tint: 0xffd36b, x, y, s0: size * 0.6, s1: size * 4, a0: 1, a1: 0, life: 0.6, ease: E.outCubic, vr: 1, must: true });
    spawn({ tex: 'ring', add: true, tint: 0xffffff, x, y, s0: size * 0.5, s1: size * 5, a0: 1, a1: 0, life: 0.7, ease: E.outCubic, must: true });
    spawn({ tex: 'light_ring', add: true, tint: 0xffd36b, x, y, s0: size, s1: size * 3, a0: 0.8, a1: 0, life: 0.9, ease: E.outCubic, must: true });
    for (let i = 0; i < 24 * mul(); i++) {
      const a = Math.random() * TAU, sp = rnd(120, 420);
      spawn({ tex: Math.random() < 0.5 ? 'spark' : 'star', add: true, tint: Math.random() < 0.6 ? 0xffd36b : 0xffffff, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2.5,
        s0: size * rnd(0.25, 0.5), s1: 2, a0: 1, a1: 0, life: rnd(0.6, 1.1), vr: rnd(-5, 5), alignVel: Math.random() < 0.5, sy: 0.5 });
    }
    flashTo(0.35, 0.35); shake(6, 0.35);
    try { o.onCatch && o.onCatch(); } catch (e) { console.warn(e); }
  }
  function removeComet() { if (cometObj) { cometObj.c.destroy({ children: true }); cometObj = null; } }

  // ---------------------------------------------------------------- screen fx
  let shakeAmp = 0, shakeT = 0, shakeDur = 1;
  function shake(amp, dur) { if (amp >= shakeAmp * (shakeT / shakeDur || 0)) { shakeAmp = amp; shakeT = dur; shakeDur = dur; } }
  function flashTo(a, fade, color = 0xffffff) {
    flash.tint = color; flash.alpha = Math.max(flash.alpha, a);
    flashFade = a / Math.max(0.05, fade);
  }
  let flashFade = 2, flashHold = 0;

  // ---------------------------------------------------------------- supernova
  let novaBusy = false, novaCharge = 0;
  function supernovaFx() {
    if (novaBusy) return sleep(2.75);
    novaBusy = true;
    const rays = addSpr('burst', lerpColor(pal.accent, 0xffffff, 0.5)), rays2 = addSpr('flare', pal.accent), core = addSpr('glow', 0xffffff), rays3 = addSpr('magic', pal.nebula2);
    for (const s of [rays3, rays2, rays, core]) { s.position.set(L.cx, L.cy); s.scale.set(0.01); world.addChildAt(s, world.getChildIndex(rockC) + 1); }
    const CH = 2.45;
    tween(CH, (k) => {
      novaCharge = k;
      rays.scale.set((L.D * 3.2 * k * k) / 258); rays.rotation = k * 3; rays.alpha = 0.3 + 0.7 * k;
      rays2.scale.set((L.D * 4.5 * k) / 130); rays2.rotation = -k * 2; rays2.alpha = k;
      rays3.scale.set((L.D * (1 + 3 * k)) / 130); rays3.rotation = k * 5; rays3.alpha = 0.8 * k;
      core.scale.set((L.D * (0.6 + 1.8 * k * k)) / 130); core.alpha = k;
      darken.alpha = 0.6 * Math.min(1, k * 2);
      shakeAmp = 1 + 7 * k * k; shakeT = shakeDur = 0.2;
      if (Math.random() < 0.7) {
        const a = Math.random() * TAU, r0 = L.D * rnd(1.0, 1.6);
        spawn({ tex: Math.random() < 0.5 ? 'spark' : 'dot', add: true, tint: Math.random() < 0.5 ? pal.accent : 0xffffff, x: L.cx + Math.cos(a) * r0, y: L.cy + Math.sin(a) * r0,
          vx: -Math.cos(a) * r0 / 0.5, vy: -Math.sin(a) * r0 / 0.5, alignVel: true, sy: 0.25, s0: L.D * 0.18, s1: L.D * 0.05, a0: 0, a1: 1, life: 0.5 });
      }
    }, E.lin);
    after(CH, () => {
      rays.destroy(); rays2.destroy(); rays3.destroy(); core.destroy();
      novaCharge = 0; darken.alpha = 0;
      flash.tint = 0xffffff; flash.alpha = 1; flashHold = 0.35; flashFade = 1 / 1.6;
      shake(22, 1.4);
      const x = L.cx, y = L.cy;
      for (let i = 0; i < 3; i++) {
        spawn({ tex: i === 1 ? 'shock' : 'ring', add: true, tint: i === 2 ? pal.accent : 0xffffff, x, y, s0: L.D * 0.4, s1: L.D * (5 + i * 1.5), a0: 1, a1: 0, life: 1.1 + i * 0.25, delay: i * 0.12, ease: E.outCubic, must: true });
      }
      spawn({ tex: 'light_ring', add: true, tint: pal.accent, x, y, s0: L.D * 0.5, s1: L.D * 6, a0: 1, a1: 0, life: 1.6, ease: E.outCubic, must: true });
      spawn({ tex: 'burst', add: true, tint: 0xffffff, x, y, s0: L.D, s1: L.D * 5, a0: 1, a1: 0, life: 1.2, ease: E.outCubic, must: true, vr: 0.5 });
      for (let i = 0; i < 14 * mul(); i++) {
        const a = Math.random() * TAU, sp = rnd(40, 160);
        spawn({ tex: 'smoke2', tint: lerpColor(pal.nebula, 0xffffff, 0.4), x: x + Math.cos(a) * L.R * 0.5, y: y + Math.sin(a) * L.R * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 0.8,
          s0: L.D * 0.4, s1: L.D * 1.4, a0: 0.6, a1: 0, life: rnd(1.8, 2.8), vr: rnd(-0.5, 0.5), fadeIn: 0.1 });
      }
      for (let i = 0; i < 40 * mul(); i++) {
        const a = Math.random() * TAU, sp = rnd(300, 900);
        spawn({ tex: Math.random() < 0.6 ? pick(A.ASTEROID.debris) : 'spark', add: false, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1.2,
          s0: L.D * rnd(0.04, 0.1), s1: L.D * 0.02, a0: 1, a1: 0, life: rnd(0.9, 1.6), vr: rnd(-8, 8) });
      }
    });
    return sleep(2.75).then(() => { novaBusy = false; });
  }

  // ---------------------------------------------------------------- gate
  const gate = { n: -1, ghost: spr(A.GATE.ghost), segs: [], nodes: [], scaf: [], portal: addSpr(A.GATE.portal), portal2: addSpr('swirl'), energy: [], portalOn: 0 };
  gate.ghost.scale.set(A.GATE.ghostScale); gate.ghost.alpha = 0.22;
  gate.portal.scale.set(A.GATE.portalScale); gate.portal.alpha = 0; gate.portal2.alpha = 0; gate.portal2.scale.set(A.GATE.portalScale * 384 / 258 * 0.9);
  const portalGlow = addSpr('glow'); portalGlow.alpha = 0; portalGlow.scale.set(700 / 130);
  const tunnel = addSpr('glow', 0x000000); tunnel.blendMode = BLEND_MODES.NORMAL; tunnel.alpha = 0;
  // the portal is a tinted translucent swirl (normal blend), a counter-rotating add swirl and a dark core for depth
  gate.portal.blendMode = BLEND_MODES.NORMAL;
  const portal3 = addSpr('swirl2'); portal3.alpha = 0;
  const pcore = addSpr('glow', 0x000000); pcore.blendMode = BLEND_MODES.NORMAL; pcore.alpha = 0;
  gateC.addChild(portalGlow, gate.portal, portal3, pcore, tunnel, gate.portal2, gate.ghost);
  const segLayer = new Container(), nodeLayer = new Container(); gateC.addChild(segLayer, nodeLayer);
  const RR = A.GATE.ringRadius, rad = (d) => (d * Math.PI) / 180;
  const ringPt = (deg, r = RR) => [Math.sin(rad(deg)) * r, -Math.cos(rad(deg)) * r];
  for (let i = 0; i < 10; i++) {
    const s = new Sprite(T(A.GATE.segment)); // atlas anchor = ring centre
    if (T(A.GATE.segment).defaultAnchor && !T(A.GATE.segment).defaultAnchor.y) s.anchor.set(A.GATE.segAnchor[0], A.GATE.segAnchor[1]);
    s.rotation = i * A.GATE.segAngle; s.visible = false; segLayer.addChild(s); gate.segs.push(s);
    const nd = spr(A.GATE.node); const [nx, ny] = ringPt(i * 36 - 18); nd.position.set(nx, ny); nd.rotation = rad(i * 36 - 18); nd.visible = false; nodeLayer.addChild(nd); gate.nodes.push(nd);
  }
  for (let i = 0; i < 2; i++) { const sc = spr(A.GATE.scaffold, 0.5, 0.7); sc.scale.set(0.75); sc.visible = false; const lt = addSpr('dot', 0xffcc44); lt.position.set(0, -70); lt.scale.set(0.5); sc.addChild(lt); sc.light = lt; nodeLayer.addChild(sc); gate.scaf.push(sc); }
  for (let i = 0; i < 2; i++) { const e = addSpr('glow'); e.scale.set(0.5); e.visible = false; gateC.addChild(e); gate.energy.push(e); }
  function gateTint(acc, pt = acc) { gate.ghost.tint = acc; gate.portal.tint = pt; gate.portal2.tint = pt; portal3.tint = acc; portalGlow.tint = pt; for (const e of gate.energy) e.tint = acc; }
  function gateStage(n) {
    n = clamp(n | 0, 0, 10);
    const prev = gate.n; gate.n = n;
    for (let i = 0; i < 10; i++) { gate.segs[i].visible = i < n; gate.segs[i].alpha = 1; gate.segs[i].scale.set(1); }
    for (let j = 0; j < 10; j++) gate.nodes[j].visible = n > 0 && (j < n || (j === n % 10 && n === 10) || j === n) && (j <= n);
    if (n === 10) for (const nd of gate.nodes) nd.visible = true;
    for (let i = 0; i < 2; i++) {
      const sc = gate.scaf[i];
      sc.visible = n > 0 && n < 10;
      if (n < 10) { const deg = n * 36 + (i ? 12 : -12); const [x, y] = ringPt(deg, RR + 6); sc.position.set(x, y); sc.rotation = rad(deg); }
    }
    gate.ghost.alpha = n >= 10 ? 0 : 0.16 + n * 0.012;
    const boot = now < 0.6;
    if (n === 10 && prev !== 10) { if (prev >= 0 && !boot) tween(1.2, (k) => { gate.portalOn = k; }); else tween(1.2, (k) => { gate.portalOn = k; }); }
    if (n < 10) gate.portalOn = 0;
    if (prev >= 0 && n === prev + 1 && !boot) buildFx(n - 1);
  }
  function buildFx(i) {
    const s = gate.segs[i];
    s.alpha = 0; s.scale.set(1.18);
    tween(0.7, (k) => { s.alpha = Math.min(1, k * 2); s.scale.set(lerp(1.18, 1, k)); }, E.outBack);
    const gs = gateC.scale.x, mid = i * 36;
    const [mx, my] = ringPt(mid);
    const gx = L.cx + mx * gs, gy = L.cy + my * gs;
    for (let j = 0; j < 7; j++) {
      const deg = mid - 18 + (j / 6) * 36, [px, py] = ringPt(deg);
      spawn({ tex: 'lightning', add: true, tint: j % 2 ? 0xffffff : pal.accent, layer: fxFrontAdd, x: L.cx + px * gs, y: L.cy + py * gs, s0: L.D * 0.28, s1: L.D * 0.18, a0: 1, a1: 0, life: 0.35, delay: j * 0.06, rot: rad(deg) + rnd(-0.5, 0.5), must: true });
    }
    for (const deg of [mid - 18, mid + 18]) {
      const [px, py] = ringPt(deg);
      for (let k = 0; k < 10 * mul(); k++) {
        const a = Math.random() * TAU, sp = rnd(60, 200);
        spawn({ tex: 'spark', add: true, tint: 0xffe2a0, x: L.cx + px * gs, y: L.cy + py * gs, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay2: 200, drag: 1.5, s0: L.D * 0.07, s1: 1, life: rnd(0.4, 0.8), alignVel: true, sy: 0.3, delay: 0.3 });
      }
    }
    spawn({ tex: 'light_ring', add: true, tint: pal.accent, x: gx, y: gy, s0: L.D * 0.1, s1: L.D * 0.9, a0: 1, a1: 0, life: 0.7, ease: E.outCubic, must: true });
    spawn({ tex: 'ring', add: true, tint: pal.accent, x: L.cx, y: L.cy, s0: L.D * 1.5, s1: L.D * 1.9, a0: 0.8, a1: 0, life: 0.8, delay: 0.25, ease: E.outCubic, must: true });
    shake(5, 0.4);
  }
  function updGate(dt, t) {
    const n = gate.n;
    const po = gate.portalOn * (1 + endBoost * 0.8);
    gate.portal.alpha = Math.min(0.55, po * (0.5 + 0.05 * Math.sin(t * 2))); gate.portal.rotation = t * (0.4 + endBoost * 3);
    gate.portal2.alpha = Math.min(0.45, po * 0.35);
    portal3.alpha = Math.min(0.35, po * 0.35); portal3.rotation = -t * (0.55 + endBoost * 3.5);
    pcore.alpha = Math.min(0.8, po * 0.8);
    tunnel.alpha = Math.min(0.92, endBoost) * (endBoost > 1.6 ? Math.max(0, 1 - (endBoost - 1.6) * 1.2) : 1);
    tunnel.scale.set((A.GATE.ringRadius * 1.7 / 130) * (0.9 + 0.05 * Math.sin(t * 3)));
    if (endBoost > 0.3 && Math.random() < 0.9) {
      const a = Math.random() * TAU, gs = gateC.scale.x, sp = rnd(120, 260) * gs * 2;
      spawn({ tex: 'trace', add: true, tint: Math.random() < 0.5 ? 0xffffff : pal.accent, layer: fxBackAdd, x: L.cx + Math.cos(a) * 20 * gs, y: L.cy + Math.sin(a) * 20 * gs,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, alignVel: true, s0: 10, s1: RR * gs * 0.5, sy: 0.15, a0: 0, a1: 0.9, life: (RR * gs * 0.85) / sp });
    } gate.portal2.rotation = -t * (0.7 + endBoost * 4);
    portalGlow.alpha = Math.min(0.4, po * 0.35);
    const ps = A.GATE.portalScale * (1 + endBoost * 0.18);
    gate.portal.scale.set(ps); gate.portal2.scale.set(ps * 384 / 258 * 0.9);
    portal3.scale.set(ps * 384 / 258 * 0.8);
    pcore.scale.set(RR * 0.45 * 2 * (1 + endBoost * 0.2) / 130);
    // energy pulses running along the built arc
    for (let i = 0; i < 2; i++) {
      const e = gate.energy[i];
      e.visible = n > 0 && !lowQ();
      if (!e.visible) continue;
      const span = n * 36, deg = -18 + ((t * 70 + i * span / 2) % Math.max(1, span));
      const [x, y] = ringPt(deg); e.position.set(x, y); e.alpha = 0.9; e.scale.set(0.55 + 0.1 * Math.sin(t * 10));
    }
    for (const sc of gate.scaf) if (sc.visible) sc.light.alpha = (t * 1.5) % 1 < 0.5 ? 1 : 0.15;
    for (const sc of gate.scaf) if (sc.visible && Math.random() < dt * 3 * mul()) {
      const gp = sc.getGlobalPosition();
      for (let k = 0; k < 3; k++) spawn({ tex: 'spark', add: true, tint: 0xffe2a0, x: gp.x - world.x, y: gp.y - world.y, vx: rnd(-90, 90), vy: rnd(-120, 20), ay2: 300, s0: L.D * 0.05, s1: 1, life: rnd(0.3, 0.6), alignVel: true, sy: 0.3 });
    }
  }

  // ---------------------------------------------------------------- ending
  let ended = false, endBoost = 0, rockHide = 0;
  async function endingFx() {
    if (ended) return sleep(1);
    ended = true;
    if (gate.n < 10) gateStage(10);
    gate.portalOn = 1;
    removeComet();
    tween(1.6, (k) => { endBoost = k; }, E.inOutCubic);
    const rays = addSpr('burst', pal.accent); rays.position.set(L.cx, L.cy); rays.alpha = 0; world.addChildAt(rays, world.getChildIndex(gateC) + 1);
    tween(8, (k, raw) => { rays.alpha = Math.min(0.35, raw * 3) * (1 - Math.max(0, raw - 0.85) / 0.15); rays.scale.set(L.D * (2.2 + raw) / 258); rays.rotation = raw * 4; }, E.lin);
    shake(4, 1.2);
    // 1) the asteroid is pulled into the gate
    await sleep(0.9);
    tween(1.4, (k) => { rockHide = k; }, E.inCubic);
    await sleep(1.3);
    spawn({ tex: 'light_ring', add: true, tint: pal.accent, x: L.cx, y: L.cy, s0: L.D * 0.2, s1: L.D * 2.5, a0: 1, a1: 0, life: 0.9, ease: E.outCubic, must: true });
    flashTo(0.4, 0.5);
    // 2) every machine flies through
    const list = views.slice().sort((a, b) => a.ti - b.ti);
    if (bonusView) list.push(bonusView);
    const span = 3.6, step = list.length ? Math.min(0.25, span / list.length) : 0;
    list.forEach((v, i) => {
      after(i * step, () => {
        if (!v.root || v.root.destroyed) return;
        const g = v.root.getGlobalPosition();
        v.frozen = true;
        flyLayer.addChild(v.root);
        const x0 = g.x - world.x, y0 = g.y - world.y, s0 = v.root.scale.x, r0 = v.root.rotation;
        const side = Math.random() < 0.5 ? -1 : 1;
        tween(1.1, (k) => {
          const e = k, cx = (x0 + L.cx) / 2 + side * (y0 - L.cy) * 0.4, cy = (y0 + L.cy) / 2 - side * (x0 - L.cx) * 0.4;
          v.root.position.set(lerp(lerp(x0, cx, e), lerp(cx, L.cx, e), e), lerp(lerp(y0, cy, e), lerp(cy, L.cy, e), e));
          v.root.scale.set(s0 * (1 - e * 0.95)); v.root.rotation = r0 + e * 6 * side; v.root.alpha = 1 - Math.max(0, e - 0.8) * 5;
          if (Math.random() < 0.5 * mul()) spawn({ tex: 'trace', add: true, tint: pal.accent, x: v.root.x, y: v.root.y, s0: L.D * 0.12, s1: 1, a0: 0.8, a1: 0, life: 0.3 });
        }, E.inCubic).then(() => {
          if (v.root && !v.root.destroyed) v.root.visible = false;
          spawn({ tex: 'star', add: true, tint: 0xffffff, x: L.cx, y: L.cy, s0: L.D * 0.5, s1: L.D * 0.1, a0: 1, a1: 0, life: 0.35, vr: 5, must: true });
        });
      });
    });
    await sleep(Math.max(1.2, list.length * step + 1.2));
    // 3) the gate flares white
    tween(1.0, (k) => { endBoost = 1 + k * 1.5; }, E.inCubic);
    await sleep(1.0);
    flash.tint = 0xffffff; flash.alpha = 1; flashHold = 0.5; flashFade = 1 / 1.4;
    shake(16, 1.2);
    for (let i = 0; i < 3; i++) spawn({ tex: 'ring', add: true, tint: i ? pal.accent : 0xffffff, x: L.cx, y: L.cy, s0: L.D, s1: L.D * 6, a0: 1, a1: 0, life: 1.4, delay: i * 0.15, ease: E.outCubic, must: true });
    await sleep(0.6);
    rays.destroy();
    restoreFromEnding();
    await sleep(0.4);
  }
  function restoreFromEnding() {
    if (!ended) return;
    ended = false; endBoost = 0; rockHide = 0;
    const c = counts.slice(); clearViews(); counts.fill(0); setMachines(c);
    if (bonusView) { bonusView.root.visible = true; bonusView.root.alpha = 1; bonusView.root.scale.set(1); bonusView.root.rotation = 0; }
  }

  // ---------------------------------------------------------------- frame loop
  let now = 0, fps = 60, fpsAcc = 0, fpsN = 0;
  let cpuMs = 0;
  function frame() {
    const c0 = performance.now();
    const dtMs = app.ticker.deltaMS; const dt = Math.min(0.05, dtMs / 1000), dtT = Math.min(0.2, dtMs / 1000); now += dt;
    fpsAcc += dtMs; fpsN++; if (fpsAcc > 500) { fps = Math.round(1000 * fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    // sequences (timers / tweens) follow wall-clock time even on slow frames, so the UI's waits line up
    for (let i = timers.length - 1; i >= 0; i--) { const tm = timers[i]; tm.t -= dtT; if (tm.t <= 0) { timers.splice(i, 1); tm.fn(); } }
    updTweens(dtT);
    processBuys();

    // background drift / parallax
    const wsp = 1 + warp * 40;
    for (const [i, ts] of stars.entries()) {
      ts.visible = !(lowQ() && i === 2);
      if (lowQ()) continue;
      const sp = A.BG.stars[i].speed * 14 * wsp;
      ts.tilePosition.x -= sp * dt * 0.6; ts.tilePosition.y += sp * dt * 0.35;
      ts.alpha = A.BG.stars[i].alpha * (0.85 + 0.15 * Math.sin(now * (0.7 + i) + i));
    }
    for (const set of bgSets.children) {
      set.n1.tilePosition.x -= dt * 3 * wsp * 0.3; set.n1.tilePosition.y += dt * 1.5;
      set.n2.tilePosition.x += dt * 2; set.n2.tilePosition.y -= dt * 1.2 * wsp * 0.3;
      set.n2.visible = !lowQ();
      set.planet.rotation += dt * 0.01;
    }
    for (const b of bgRocks) {
      if (lowQ()) break;
      b.sp.x += b.vx * dt; b.sp.y += b.vy * dt; b.sp.rotation += b.vr * dt;
      if (b.sp.y > L.h + 60 || b.sp.x < -60 || b.sp.x > L.w + 60) { b.sp.y = -50; b.sp.x = rnd(0, L.w); }
    }

    // asteroid: bob, squash spring, knock-back, cracks, glow
    heat = Math.max(0, heat - dt * 3);
    const k1 = 380, c1 = 16;
    squash.v += (-k1 * squash.s - c1 * squash.v) * dt; squash.s += squash.v * dt;
    knock.vx += (-300 * knock.x - 18 * knock.vx) * dt; knock.vy += (-300 * knock.y - 18 * knock.vy) * dt;
    knock.x += knock.vx * dt; knock.y += knock.vy * dt;
    const sq = clamp(squash.s, -0.6, 0.6) * 0.1;
    const rs = 1 - rockHide;
    rockC.position.set(L.cx + knock.x, L.cy + Math.sin(now * 0.9) * L.D * 0.012 + knock.y);
    rockC.scale.set(Math.max(0.0001, rs)); rockC.rotation = rockHide * 5;
    rockC.alpha = 1 - Math.max(0, rockHide - 0.7) / 0.3;
    const base = L.D / (A.ASTEROID.radius * 2);
    rockInner.scale.set(base * (1 + sq), base * (1 - sq));
    rockInner.rotation = Math.sin(now * 0.25) * 0.05;
    cracks[0].alpha = clamp((heat - 5) / 4, 0, 1); cracks[1].alpha = clamp((heat - 12) / 5, 0, 1); cracks[2].alpha = clamp((heat - 22) / 6, 0, 1);
    glowKick = Math.max(0, glowKick - dt * 4);
    crysGlow.alpha = clamp(0.22 + 0.12 * Math.sin(now * 2.2) + glowKick * 0.25 + heat * 0.005 + novaCharge, 0, 0.45 + novaCharge);
    halo.alpha = clamp(0.42 + 0.1 * Math.sin(now * 1.3) + novaCharge * 0.6 + glowKick * 0.15, 0, 1);
    halo.scale.set(base * (1.12 + novaCharge * 0.25 + 0.02 * Math.sin(now * 1.3)));
    rockFlash.alpha = Math.max(glowKick * 0.12, novaCharge * novaCharge * 0.9);
    backGlow.alpha = 0.5 + 0.08 * Math.sin(now * 0.8) + novaCharge * 0.5;

    // machines
    for (const v of views) {
      if (v.frozen) { if (v.extra) for (const e of v.extra) e.visible = false; continue; }
      v.update(dt, now);
      if (v.land !== undefined) {
        v.land += dt / 0.55;
        const e = v.land >= 1 ? 1 : E.outBack(v.land);
        v.body.alpha = Math.min(1, v.land * 3);
        const base2 = msize(v.ti) / Math.max(v.body.texture.width, v.body.texture.height);
        const sgn = Math.sign(v.body.scale.x) || 1;
        v.body.scale.set(sgn * base2 * lerp(1.7, 1, e), base2 * lerp(1.7, 1, e));
        if (v.land >= 1) v.land = undefined;
      }
      v.glowBoost = Math.max(0, (v.glowBoost || 0) - dt * 0.8);
      const au = [0, 0.12, 0.22, 0.32][v.tier || 0] * (0.8 + 0.2 * Math.sin(now * 2 + v.idx)) + v.glowBoost * (v.surface ? 0.4 : 0.7);
      v.aura.alpha = v.surface ? Math.min(0.18, au * 0.6) : au;   // surface auras overlap the rock: keep it from washing out
    }
    if (bonusView && !ended) bonusView.update(dt, now);

    updGate(dt, now);
    updComet(dt, now);
    updParts(dt);
    updTexts(dt);
    updFlyers(dt);

    // flash / shake
    if (flashHold > 0) flashHold -= dt; else if (flash.alpha > 0) flash.alpha = Math.max(0, flash.alpha - flashFade * dt);
    if (shakeT > 0) {
      shakeT -= dt; const a = shakeAmp * Math.max(0, shakeT / shakeDur);
      world.position.set(rnd(-a, a), rnd(-a, a)); bg.position.set(world.x * 0.3, world.y * 0.3);
    } else if (world.x || world.y) { world.position.set(0, 0); bg.position.set(0, 0); }
    cpuMs = cpuMs * 0.95 + (performance.now() - c0) * 0.05;
  }
  app.ticker.add(frame);

  // ---------------------------------------------------------------- public API
  setGalaxy(1);
  gateStage(0);
  applyLayout();

  function resize() {
    const res = Math.min(window.devicePixelRatio || 1, lowQ() ? 1 : 2);     // browser zoom / another monitor
    if (app.renderer.resolution !== res) { app.renderer.resolution = res; if (app.renderer.events) app.renderer.events.resolution = res; }
    layout(); applyLayout();
  }
  function setQuality(q) {
    quality = q === 'low' ? 'low' : 'high';
    const res = Math.min(window.devicePixelRatio || 1, lowQ() ? 1 : 2);
    if (app.renderer.resolution !== res) { app.renderer.resolution = res; if (app.renderer.events) app.renderer.events.resolution = res; }
    resize();
    while (parts.length > CAP()) recycle(parts.shift());
  }
  let destroyed = false;
  function destroy() {
    if (destroyed) return; destroyed = true;
    canvas.removeEventListener('pointerdown', onPointer);
    app.ticker.remove(frame);
    app.destroy(true, { children: true });
  }
  // the HUD can change height after fonts load: re-layout a few times early on
  setTimeout(resize, 300); setTimeout(resize, 1200);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed) resize(); });

  const api = {
    setGalaxy, setMachines, tapFx, flyCrystals, buyFx, comet, supernovaFx, gateStage, endingFx,
    onTap(cb) { tapCb = typeof cb === 'function' ? cb : null; }, resize, setQuality, destroy,
  };
  if (opts.debug) api._dbg = { app, L, get fps() { return fps; }, get particles() { return parts.length; }, get cpuMs() { return cpuMs; }, get quality() { return quality; }, views, catchComet, get comet() { return cometObj; } };
  return api;
}
