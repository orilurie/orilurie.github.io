// "מי עשה את זה?" – 3D board (three.js r160) [ASSETS+SCENE]
// Top-down 3/4 diorama: rooms with cut-away walls, CC0 furniture (Quaternius / Kenney), animated Quaternius
// characters, glowing treasure, X marks, highlights, win / wrong sequences. Credits: mystery/CREDITS.txt.
//
//   webglAvailable() → bool                      (UI: if false, or createScene rejects with err.code 'NO_WEBGL',
//                                                  use the 2D DOM fallback board)
//   createScene(el, {quality:'high'|'low', debug}) → Promise<api>
//   api.loadLevel(level, area?) → Promise          area = key ('grandma'|'forest'|'beach'), defaults to level.area
//   api.setPlacement({id:[r,c]})                  suspects 's0'.. + treasure 'T'; animates pop-in / walk / pop-out
//   api.setMarks(Set|Array of 'r,c')              little red X marks
//   api.highlightCells([[r,c],...], kind)         kind: 'hint' | 'error' | 'select' | 'ok' | 'hover'; [] clears that kind,
//                                                  highlightCells(null) clears all
//   api.setSelected(id|null)                      bouncing ring under a placed suspect
//   api.onCellTap(cb(r,c))  api.onCellDrag(cb(r,c,phase:'start'|'move'|'end'))   one finger / left mouse
//                                                  (two fingers / right mouse = orbit, pinch / wheel = zoom)
//   api.playWin(thiefId) → Promise   api.playWrong(whoIds?) → Promise
//   api.project(r,c) → {x,y} px in the container (tutorial arrows)    api.cellAt(clientX, clientY) → [r,c]|null
//   api.setLabels(bool)  api.resetView()  api.resize()  api.setQuality(q)  api.destroy()
//   api.renderPortrait(charKey, size) → Promise<dataURL>   (fallback if a portrait file is missing)
import { MODELS, CHAR_SCALE, ANIMS, CHARACTERS, FURNITURE_MODELS, TREASURE_MODELS, AREA_STYLE, DEFAULT_FLOOR } from './mystery/manifest.js?v=69';
import { buildProp, sharedPropResources } from './mystery/props.js?v=69';
import './mystery/props2.js?v=69';   // [EXPAND] extra procedural props (registers into props.js)

const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

let threePromise = null;
function loadThree() {
  if (threePromise) return threePromise;
  threePromise = (async () => {
    const mods = ['loaders/GLTFLoader.js', 'libs/meshopt_decoder.module.js', 'utils/SkeletonUtils.js', 'environments/RoomEnvironment.js'];
    let T, addons;
    try {
      T = await import('three');
      addons = await Promise.all(mods.map((m) => import('three/addons/' + m)));
    } catch {
      T = await import(CDN + '+esm');
      addons = await Promise.all(mods.map((m) => import(CDN + 'examples/jsm/' + m + '/+esm')));
    }
    return { THREE: T, GLTFLoader: addons[0].GLTFLoader, MeshoptDecoder: addons[1].MeshoptDecoder, SkeletonUtils: addons[2], RoomEnvironment: addons[3].RoomEnvironment };
  })();
  return threePromise;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5 >>> 0) / 4294967296); }

export async function createScene(container, opts = {}) {
  if (!webglAvailable()) { const e = new Error('WebGL is not available'); e.code = 'NO_WEBGL'; throw e; }
  const { THREE, GLTFLoader, MeshoptDecoder, SkeletonUtils, RoomEnvironment } = await loadThree();
  let quality = opts.quality === 'low' ? 'low' : 'high';

  // ------------------------------------------------------------------ renderer / scene
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.debug });
  } catch (err) { const e = new Error('WebGL context failed'); e.code = 'NO_WEBGL'; e.cause = err; throw e; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  canvas.setAttribute('aria-hidden', 'true');
  container.querySelectorAll('canvas, .mys-tags').forEach((c) => c.remove());
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  const hemi = new THREE.HemisphereLight('#ffffff', '#8a7a5a', 0.9);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.0);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
  scene.add(hemi, sun, sun.target);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  function applyQuality() {
    const HQ = quality === 'high';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, HQ ? 2 : 1.25));
    renderer.shadowMap.type = HQ ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const sz = HQ ? 1024 : 512;
    if (sun.shadow.mapSize.x !== sz) { sun.shadow.mapSize.set(sz, sz); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    scene.environment = HQ ? envTex : null;
    hemi.intensity = HQ ? 0.9 : 1.35;
    if (fx.sparkles) fx.sparkles.visible = HQ;
  }

  // ------------------------------------------------------------------ assets
  const sharedRes = new WeakSet();
  const markShared = (root) => root && root.traverse((o) => {
    if (o.geometry) sharedRes.add(o.geometry);
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { sharedRes.add(m); for (const k in m) if (m[k] && m[k].isTexture) sharedRes.add(m[k]); }
  });
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const furnPromise = loader.loadAsync(MODELS.furniture).then((g) => {
    const map = new Map();
    for (const n of g.scene.children) map.set(n.name, n);
    markShared(g.scene);
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const m = o.material; if (m) { m.envMapIntensity = m.metalness > 0.3 ? 0.8 : 0.22; m.userData.envSet = true; } } });
    return map;
  });
  const animPromise = loader.loadAsync(MODELS.anims).then((g) => {
    const clips = {};
    for (const c of g.animations) clips[c.name] = c;
    return clips;
  });
  // [EXPAND] per-area furniture GLBs, loaded on first use and merged into the furniture node map
  const areaFurn = new Map();
  function loadAreaFurn(key) {
    const st = AREA_STYLE[key];
    if (!st || !st.glb) return Promise.resolve(null);
    if (!areaFurn.has(key)) {
      const p = Promise.all([furnPromise, loader.loadAsync(MODELS.area(key))]).then(([map, g]) => {
        markShared(g.scene);
        g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const m = o.material; if (m) { m.envMapIntensity = m.metalness > 0.3 ? 0.8 : 0.22; m.userData.envSet = true; } } });
        for (const n of [...g.scene.children]) map.set(n.name, n);
        return map;
      });
      p.catch(() => areaFurn.delete(key));
      areaFurn.set(key, p);
    }
    return areaFurn.get(key);
  }
  const charCache = new Map();
  function loadChar(model) {
    if (!charCache.has(model)) {
      charCache.set(model, loader.loadAsync(MODELS.char(model)).then((g) => {
        g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.25; } });
        markShared(g.scene);
        return g.scene;
      }));
    }
    return charCache.get(model);
  }
  let FURN = null, CLIPS = null;
  const nodeClone = (key) => {
    const n = FURN && FURN.get(key); if (!n) return null;
    let skinned = false; n.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
    return skinned ? SkeletonUtils.clone(n) : n.clone(true);   // skinned props (chest) need their own bones
  };

  // ------------------------------------------------------------------ textures (procedural)
  const texCache = new Map();
  function canvasTexture(key, w, h, draw, repeat) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    texCache.set(key, t);
    return t;
  }
  function noise(x, w, h, a, n = 900, r = rng(7)) {
    for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${a * r()})`; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
  }
  /** One texture = one cell, with a soft border so the grid reads clearly. */
  function floorTexture(fl) {
    const key = 'floor:' + fl.kind + fl.a + fl.b;
    return canvasTexture(key, 256, 256, (x, w, h) => {
      const r = rng(hashStr(key));
      const { a, b } = fl;
      x.fillStyle = a; x.fillRect(0, 0, w, h);
      switch (fl.kind) {
        case 'wood': case 'planks': case 'deck': {
          const rows = fl.kind === 'deck' ? 4 : fl.kind === 'planks' ? 3 : 5;
          for (let i = 0; i < rows; i++) {
            const y0 = i * h / rows;
            x.fillStyle = i % 2 ? a : b; x.fillRect(0, y0, w, h / rows);
            x.globalAlpha = 0.18; for (let k = 0; k < 6; k++) { x.fillStyle = r() < 0.5 ? '#000' : '#fff'; x.fillRect(0, y0 + r() * h / rows, w, 1 + r() * 2); } x.globalAlpha = 1;
            x.fillStyle = 'rgba(40,20,5,.35)'; x.fillRect(0, y0, w, 2);
            const cut = (fl.kind === 'deck' ? 0.5 : r()) * w; x.fillRect(cut, y0, 2, h / rows);
            if (fl.kind === 'deck') { x.fillStyle = 'rgba(40,20,5,.4)'; x.fillRect(cut - 10, y0 + h / rows / 2 - 2, 3, 3); x.fillRect(cut + 8, y0 + h / rows / 2 - 2, 3, 3); }
          }
          break;
        }
        case 'tiles': case 'checker': case 'marble': {
          const n = fl.kind === 'tiles' ? 2 : fl.kind === 'checker' ? 2 : 1;
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            x.fillStyle = fl.kind === 'marble' ? a : (i + j) % 2 ? b : a;
            x.fillRect(i * w / n, j * h / n, w / n, h / n);
          }
          if (fl.kind === 'marble') { x.strokeStyle = b; x.lineWidth = 2; x.globalAlpha = 0.6; for (let k = 0; k < 5; k++) { x.beginPath(); x.moveTo(r() * w, 0); x.bezierCurveTo(r() * w, h * 0.3, r() * w, h * 0.6, r() * w, h); x.stroke(); } x.globalAlpha = 1; }
          x.fillStyle = 'rgba(255,255,255,.5)';
          for (let i = 1; i < n; i++) { x.fillRect(i * w / n - 1.5, 0, 3, h); x.fillRect(0, i * h / n - 1.5, w, 3); }
          noise(x, w, h, 0.05, 500, r);
          break;
        }
        case 'carpet': {
          x.fillStyle = b; x.fillRect(0, 0, w, h);
          x.fillStyle = a; x.fillRect(10, 10, w - 20, h - 20);
          noise(x, w, h, 0.08, 2500, r);
          break;
        }
        case 'grass': {
          x.fillStyle = a; x.fillRect(0, 0, w, h);
          for (let i = 0; i < 380; i++) { x.fillStyle = r() < 0.5 ? b : 'rgba(255,255,255,.12)'; const px = r() * w, py = r() * h; x.fillRect(px, py, 2, 5 + r() * 5); }
          for (let i = 0; i < 6; i++) { x.fillStyle = ['#fff6a8', '#ffffff', '#ffb3c7'][i % 3]; x.beginPath(); x.arc(r() * w, r() * h, 3, 0, 7); x.fill(); }
          break;
        }
        case 'sand': {
          x.fillStyle = a; x.fillRect(0, 0, w, h);
          noise(x, w, h, 0.12, 3000, r);
          x.strokeStyle = b; x.lineWidth = 3; x.globalAlpha = 0.5;
          for (let i = 0; i < 3; i++) { x.beginPath(); const y = (i + 0.5 + r() * 0.3) * h / 3; x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y - 12, w * 0.6, y + 12, w, y); x.stroke(); }
          x.globalAlpha = 1;
          break;
        }
        case 'stone': {
          x.fillStyle = '#6f675c'; x.fillRect(0, 0, w, h);
          const cells = [[0, 0, 0.55, 0.45], [0.55, 0, 0.45, 0.6], [0, 0.45, 0.4, 0.55], [0.4, 0.45, 0.6, 0.55]];
          for (const [cx, cy, cw, ch] of cells) { x.fillStyle = r() < 0.5 ? a : b; x.fillRect(cx * w + 3, cy * h + 3, cw * w - 6, ch * h - 6); }
          noise(x, w, h, 0.1, 1200, r);
          break;
        }
        case 'metal': {   // [EXPAND] riveted deck plates (space station)
          x.fillStyle = a; x.fillRect(0, 0, w, h);
          const gr2 = x.createLinearGradient(0, 0, w, h); gr2.addColorStop(0, 'rgba(255,255,255,.18)'); gr2.addColorStop(1, 'rgba(0,0,0,.12)'); x.fillStyle = gr2; x.fillRect(0, 0, w, h);
          x.fillStyle = b; x.fillRect(w / 2 - 2, 0, 4, h); x.fillRect(0, h / 2 - 2, w, 4);
          x.fillStyle = 'rgba(0,0,0,.28)'; for (const px of [16, w / 2 - 14, w / 2 + 14, w - 16]) for (const py of [16, h / 2 - 14, h / 2 + 14, h - 16]) { x.beginPath(); x.arc(px, py, 3, 0, 7); x.fill(); }
          x.strokeStyle = 'rgba(0,0,0,.14)'; x.lineWidth = 6; for (let i = -h; i < w; i += 40) { x.beginPath(); x.moveTo(i + 60, 70); x.lineTo(i + 90, 40); x.stroke(); }
          noise(x, w, h, 0.05, 600, r);
          break;
        }
        case 'water': {
          const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b); x.fillStyle = gr; x.fillRect(0, 0, w, h);
          x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 3;
          for (let i = 0; i < 5; i++) { x.beginPath(); const y = (i + 0.5) * h / 5; for (let k = 0; k <= 8; k++) x.lineTo(k * w / 8, y + Math.sin(k * 1.6 + i) * 5); x.stroke(); }
          break;
        }
        default: break;
      }
      // cell border (grid)
      x.strokeStyle = 'rgba(30,20,10,.28)'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, w - 3, h - 3);
      x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2; x.strokeRect(5, 5, w - 10, h - 10);
    });
  }
  function radialTexture(key, inner, outer) {
    return canvasTexture(key, 128, 128, (x, w) => {
      const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, inner); g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.45)')); g.addColorStop(1, outer);
      x.fillStyle = g; x.fillRect(0, 0, w, w);
    });
  }
  function skyTexture(top, bottom) {
    return canvasTexture('sky:' + top + bottom, 4, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(0.7, bottom); g.addColorStop(1, bottom);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
  }

  // ------------------------------------------------------------------ state
  let level = null, areaKey = 'grandma', style = AREA_STYLE.grandma, N = 4;
  let board = null;                       // THREE.Group of the current level (static)
  const dyn = new THREE.Group(); scene.add(dyn);     // characters, treasure, marks, highlights
  const items = new Map();                // id -> item {root, model, mixer, actions, cell, ...}
  const cellFurn = new Map();             // 'r,c' -> {type, def, group, tall, mats}
  const markMeshes = new Map();           // 'r,c' -> {r, c, y, t, out, auto} (drawn by 2 InstancedMeshes: manual + auto)
  const xInst = { manual: null, auto: null };
  const hl = {};                          // kind -> Map('r,c' -> mesh)
  const labels = [];
  const ticks = [];                       // per-frame callbacks of procedural props
  let selectedId = null;
  let tapCb = null, dragCb = null;
  let busy = null;                        // win/wrong sequence running
  const fx = { sparkles: null, confetti: null };
  let labelsOn = true;

  const cellX = (c) => c - (N - 1) / 2;
  const cellZ = (r) => r - (N - 1) / 2;
  const key = (r, c) => r + ',' + c;

  // ------------------------------------------------------------------ camera (fit + orbit)
  const view = { yaw: 0, tilt: 0, zoom: 1, tx: 0, tz: 0, cur: null, shake: 0, focus: null };
  // portrait phones: a steeper view so the cells are taller (bigger touch targets); labels are screen-space now
  // 8×8 / 9×9: a few degrees steeper (taller far cells; the fit is width-bound on phones anyway)
  const baseTilt = () => { const asp = camera.aspect, big = N >= 9 ? 4 : N >= 8 ? 3 : 0; return (asp < 0.8 ? 64 : asp < 1.3 ? 58 : 52) + big; };
  function viewParams() {
    const tilt = clamp(baseTilt() + view.tilt, 38, 80) * Math.PI / 180;
    const yaw = view.yaw * Math.PI / 180;
    return { tilt, yaw };
  }
  /** distance that fits the whole board (incl. walls) by bisection on its projected bounding box – including room outside
   *  each board edge for its direction label (למעלה / למטה / ימין / שמאל) – inside the free part of the stage (minus the
   *  --fit-inset-* CSS vars). The box is then centred in that free area with a screen-space view offset (fitOff), so no
   *  band of sky is wasted above the board. */
  let fitOff = { x: 0, y: 0 }, curOff = { x: 0, y: 0 };
  function fitBox(pts) {
    const W = Math.max(1, container.clientWidth), H = Math.max(1, container.clientHeight);
    const v = new THREE.Vector3();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    for (const p of pts) { v.copy(p).project(camera); add((v.x + 1) / 2 * W, (1 - v.y) / 2 * H); }
    const thick = edgeThick() + 3;
    for (const e of edgeDefs()) { const a = edgeAnchor(e); add(a.x + a.nx * thick, a.y + a.ny * thick); }
    return { x0, y0, x1, y1 };
  }
  function fitDistance(target, tilt, yaw) {
    const h = N / 2 + 0.1;
    const pts = [];
    for (const x of [-h, h]) for (const z of [-h, h]) for (const y of [-0.12, 0.7]) pts.push(new THREE.Vector3(x, y, z));
    const W = Math.max(1, container.clientWidth), H = Math.max(1, container.clientHeight);
    const ins = fitInsets, m = Math.max(3, Math.round(Math.min(W, H) * 0.012));
    const aw = W - ins.l - ins.r - 2 * m, ah = H - ins.t - ins.b - 2 * m;
    camera.clearViewOffset();
    let lo = 2, hi = 80;
    for (let i = 0; i < 28; i++) {
      const d = (lo + hi) / 2;
      placeCamera(target, tilt, yaw, d);
      camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      const bx = fitBox(pts);
      if (bx.x1 - bx.x0 <= aw && bx.y1 - bx.y0 <= ah) hi = d; else lo = d;
    }
    placeCamera(target, tilt, yaw, hi); camera.updateMatrixWorld();
    const bx = fitBox(pts);
    fitOff = { x: (bx.x0 + bx.x1) / 2 - (ins.l + (W - ins.r)) / 2, y: (bx.y0 + bx.y1) / 2 - (ins.t + (H - ins.b)) / 2 };
    return hi;
  }
  function applyViewOffset(dt, snap) {
    const W = Math.max(1, container.clientWidth), H = Math.max(1, container.clientHeight);
    const tx = view.focus ? 0 : fitOff.x, ty = view.focus ? 0 : fitOff.y;
    if (snap) { curOff.x = tx; curOff.y = ty; } else { curOff.x = damp(curOff.x, tx, 6, dt); curOff.y = damp(curOff.y, ty, 6, dt); }
    camera.setViewOffset(W, H, curOff.x, curOff.y, W, H);
  }
  function placeCamera(target, tilt, yaw, d) {
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(tilt) * d, target.y + Math.sin(tilt) * d, target.z + Math.cos(yaw) * Math.cos(tilt) * d);
    camera.lookAt(target);
  }
  let fitD = 10;
  function refit() {
    const { tilt, yaw } = viewParams();
    fitD = fitDistance(new THREE.Vector3(0, 0.1, 0), tilt, yaw);
  }
  const camState = { target: new THREE.Vector3(0, 0.1, 0), dist: 10, tilt: 1, yaw: 0 };
  function updateCamera(dt, snap) {
    const { tilt, yaw } = viewParams();
    let tgt = new THREE.Vector3(view.tx, 0.1, view.tz), dist = fitD / view.zoom;
    if (view.focus) { tgt = view.focus.target; dist = view.focus.dist; }
    const k = snap ? 1e9 : 6;
    camState.target.x = damp(camState.target.x, tgt.x, k, dt); camState.target.y = damp(camState.target.y, tgt.y, k, dt); camState.target.z = damp(camState.target.z, tgt.z, k, dt);
    camState.dist = damp(camState.dist, dist, k, dt); camState.tilt = damp(camState.tilt, tilt, k, dt); camState.yaw = damp(camState.yaw, yaw, k, dt);
    const t = camState.target.clone();
    if (view.shake > 0) { const s = view.shake * 0.09; t.x += (Math.random() - 0.5) * s; t.z += (Math.random() - 0.5) * s; view.shake = Math.max(0, view.shake - dt * 2.2); }
    placeCamera(t, camState.tilt, camState.yaw, camState.dist);
    applyViewOffset(dt, snap);
    // light follows the board size
    const s = N / 2 + 2;
    sun.position.set(-N * 0.35, N * 1.6 + 4, N * 0.9 + 2);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: N * 4 + 20 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  // parts of the stage covered by the UI (e.g. the bottom sheet's rounded top overlaps it by 12px): CSS vars --fit-inset-*
  let fitInsets = { t: 0, r: 0, b: 0, l: 0 };
  function readInsets() {
    const cs = getComputedStyle(container), v = (k) => parseFloat(cs.getPropertyValue('--fit-inset-' + k)) || 0;
    fitInsets = { t: v('t'), r: v('r'), b: v('b'), l: v('l') };
  }
  const FOV_CUT = { 8: 8, 9: 14 };
  function resize() {
    readInsets();
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // big boards: a longer lens (less perspective) so the far rows are not much smaller than the near ones
    camera.fov = (w / h < 0.7 ? 36 : 32) - (N >= 9 ? FOV_CUT[9] : N >= 8 ? FOV_CUT[8] : 0);
    camera.updateProjectionMatrix();
    refit();
    updateCamera(0, true);
  }
  function resetView() { Object.assign(view, { yaw: 0, tilt: 0, zoom: 1, tx: 0, tz: 0, focus: null }); }

  // ------------------------------------------------------------------ build level
  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.isMesh || o.isSprite) {
        if (o.userData.ownGeo) o.geometry.dispose();
        if (o.userData.ownMat) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map && m.userData.ownMap) m.map.dispose(); m.dispose(); }); }
      }
    });
  }
  // Free every per-level GPU resource (geometries, cloned materials, label textures) but keep the shared,
  // cached ones (model sources, procedural texture cache, prop material cache) – otherwise each level leaks.
  function disposeDeep(root) {
    const keepTex = new Set(texCache.values());
    for (const r of sharedPropResources()) sharedRes.add(r);
    if (xGeo) sharedRes.add(xGeo); if (xMat) sharedRes.add(xMat); if (xAutoMat) sharedRes.add(xAutoMat); if (hlGeo) sharedRes.add(hlGeo);
    const geos = new Set(), mats = new Set(), texs = new Set();
    const skels = new Set();
    root.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) skels.add(o.skeleton);
      if (o.geometry && !sharedRes.has(o.geometry)) geos.add(o.geometry);
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (sharedRes.has(m)) continue;
        mats.add(m);
        for (const k in m) { const t = m[k]; if (t && t.isTexture && !sharedRes.has(t) && !keepTex.has(t)) texs.add(t); }
      }
    });
    skels.forEach((k) => k.dispose()); geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
  }
  function clearLevel() {
    if (board) { scene.remove(board); disposeDeep(board); board = null; }
    for (const it of items.values()) {
      if (!it || !it.root) continue;          // still-loading promise
      dyn.remove(it.root);
      if (it.mixer) { it.mixer.stopAllAction(); it.mixer.uncacheRoot(it.model); }
      disposeDeep(it.root);
    }
    items.clear(); cellFurn.clear(); for (const l of labels) l.el.remove(); labels.length = 0; ticks.length = 0;
    markMeshes.clear(); for (const k of ['manual', 'auto']) if (xInst[k]) { dyn.remove(xInst[k]); xInst[k].dispose(); xInst[k] = null; }
    for (const k in hl) { for (const m of hl[k].values()) { dyn.remove(m); m.material.dispose(); } hl[k].clear(); }
    if (fx.confetti) { scene.remove(fx.confetti.mesh); fx.confetti = null; }
    selectedId = null; busy = null; resetView();
    clearGhosts();
  }

  function roomOf(r, c) { return level.cells[r][c]; }

  function buildParts(parts, seed) {
    const g = new THREE.Group();
    for (const [name, o = {}] of parts) {
      let obj = null;
      if (name.startsWith('proc:')) {
        const p = name.slice(5);
        if (p === 'armor') obj = buildArmor();
        else obj = buildProp(THREE, p, { node: nodeClone, seed });
        if (obj && obj.userData.tick) ticks.push(obj.userData.tick);
      } else obj = nodeClone(name);
      if (!obj) continue;
      if (o.s) obj.scale.multiplyScalar(o.s);
      if (o.sy) obj.scale.y *= o.sy;
      obj.position.x += o.x || 0; obj.position.y += o.y || 0; obj.position.z += o.z || 0;
      if (o.ry) obj.rotation.y += o.ry;
      g.add(obj);
    }
    return g;
  }
  function buildArmor() {
    const g = new THREE.Group();
    const base = buildProp(THREE, 'pedestal', {}); base.scale.set(0.9, 0.6, 0.9); g.add(base);
    const holder = new THREE.Group(); holder.position.y = 0.13; g.add(holder);
    loadChar('knight').then((src) => {
      const k = SkeletonUtils.clone(src); k.scale.setScalar(CHAR_SCALE * 1.05);
      holder.add(k);
      if (CLIPS && CLIPS[ANIMS.idle]) { const mx = new THREE.AnimationMixer(k); mx.clipAction(CLIPS[ANIMS.idle]).play(); mx.setTime(0.2); }
    }).catch(() => {});
    return g;
  }

  function addWalls(group) {
    const st = style;
    const wallMat = new THREE.MeshStandardMaterial({ color: st.wall, roughness: 0.85 });
    const capMat = new THREE.MeshStandardMaterial({ color: st.wallTop, roughness: 0.7 });
    const T = 0.09;
    const segs = [];                         // {x,z,len,horiz,h}
    const inner = 0.3, outer = 0.46, front = 0.14;
    const vertH = new Map();                 // grid vertex -> max wall height
    const vk = (i, j) => i + ':' + j;
    const bumpV = (i, j, h) => vertH.set(vk(i, j), Math.max(vertH.get(vk(i, j)) || 0, h));
    // horizontal edges (between row r-1 and r), r in 0..N
    for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) {
      const a = r > 0 ? roomOf(r - 1, c) : -1, b = r < N ? roomOf(r, c) : -1;
      if (a === b) continue;
      const h = r === N ? front : r === 0 ? outer : inner;
      segs.push({ x: cellX(c), z: cellZ(r) - 0.5, len: 1, horiz: true, h });
      bumpV(r, c, h); bumpV(r, c + 1, h);
    }
    for (let c = 0; c <= N; c++) for (let r = 0; r < N; r++) {
      const a = c > 0 ? roomOf(r, c - 1) : -1, b = c < N ? roomOf(r, c) : -1;
      if (a === b) continue;
      const outerSide = c === 0 || c === N;
      // side walls ramp down towards the camera for the cut-away look
      const h = outerSide ? lerp(outer, front + 0.08, r / Math.max(1, N - 1)) : inner;
      segs.push({ x: cellX(c) - 0.5, z: cellZ(r), len: 1, horiz: false, h });
      bumpV(r, c, h); bumpV(r + 1, c, h);
    }
    const geoBox = new THREE.BoxGeometry(1, 1, 1);
    const walls = new THREE.InstancedMesh(geoBox, wallMat, segs.length + vertH.size);
    const caps = new THREE.InstancedMesh(geoBox, capMat, segs.length + vertH.size);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let i = 0;
    for (const sg of segs) {
      s.set(sg.horiz ? sg.len - T : T, sg.h, sg.horiz ? T : sg.len - T); p.set(sg.x, sg.h / 2, sg.z);
      walls.setMatrixAt(i, m4.compose(p, q, s));
      s.set(sg.horiz ? sg.len - T : T + 0.03, 0.035, sg.horiz ? T + 0.03 : sg.len - T); p.set(sg.x, sg.h + 0.017, sg.z);
      caps.setMatrixAt(i, m4.compose(p, q, s)); i++;
    }
    for (const [k, h] of vertH) {
      const [r, c] = k.split(':').map(Number);
      s.set(T + 0.02, h + 0.01, T + 0.02); p.set(cellX(c) - 0.5, (h + 0.01) / 2, cellZ(r) - 0.5);
      walls.setMatrixAt(i, m4.compose(p, q, s));
      s.set(T + 0.05, 0.04, T + 0.05); p.set(cellX(c) - 0.5, h + 0.02, cellZ(r) - 0.5);
      caps.setMatrixAt(i, m4.compose(p, q, s)); i++;
    }
    walls.count = caps.count = i;
    walls.castShadow = true; walls.receiveShadow = true; caps.castShadow = true; caps.receiveShadow = true;
    walls.userData.ownMat = caps.userData.ownMat = true; walls.userData.ownGeo = true;
    group.add(walls, caps);
  }

  function addLabel(group, room) {
    // a little printed plaque on the floor of the room's top-right free cell, along its north edge
    const cells = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (roomOf(r, c) === room.id) cells.push([r, c]);
    if (!cells.length) return;
    const free = (r, c) => !cellFurn.has(key(r, c));
    cells.sort((a, b) => (a[0] - b[0]) || (b[1] - a[1]));
    const pick = cells.find(([r, c]) => free(r, c)) || cells[0];
    const [r, c] = pick;
    // may spread into the free neighbour on the left (same room, same row)
    const wide = c > 0 && roomOf(r, c - 1) === room.id && free(r, c - 1);
    const text = room.name || '';
    // Screen-space label (HTML) so it stays readable on phones (min 11px) – anchored on the room's top-right free cell,
    // hugging its right side (RTL); it may spread over the free neighbour on the left.
    const el = document.createElement('span');
    el.className = 'mys-tag'; el.textContent = text; el.dir = 'rtl';
    el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;font:800 12px Rubik,"Segoe UI",Arial,sans-serif;'
      + 'color:rgba(60,40,25,.9);background:rgba(255,250,238,.5);border:1.5px solid rgba(90,60,35,.3);border-radius:999px;padding:1px 7px;'
      + 'line-height:1.25;text-shadow:0 0 2px #fff,0 0 3px rgba(255,255,255,.9);will-change:transform,opacity;transition:opacity .2s;z-index:1;';
    el.hidden = !labelsOn;
    tagLayer.appendChild(el);
    labels.push({ el, x: cellX(c) + 0.5 - 0.05, z: cellZ(r) - 0.5 + 0.08, minX: cellX(wide ? c - 1 : c) - 0.5 + 0.05 });
  }
  // ------------------------------------------------------------------ board-edge direction labels (screen-space HTML)
  // The direction clues say מעל / מתחת / מימין / משמאל as the board is SEEN: row 0 (far side, -z) is "up", column 0 (-x) is "left".
  // Each label hugs the middle of its board edge, outside the walls, turned along the edge (so it follows orbit / zoom).
  const EDGE_TEXT = { top: '▲ למעלה', bottom: '▼ למטה', right: '▲ ימין', left: '▲ שמאל' };
  const edgeEls = {};
  const edgeThick = () => (Math.min(container.clientWidth, container.clientHeight) < 520 ? 12 : 14) * 1.3 + 2;
  function edgeDefs() {
    const e = N / 2, mid = lerp(0.46, 0.22, 0.5);   // outer wall height at the middle of the side walls
    return [
      { k: 'top', pts: [[0, 0.5, -e - 0.06], [0, 0, -e - 0.06]], a: [-e, 0, -e], b: [e, 0, -e], out: [0, 0, -1] },
      { k: 'bottom', pts: [[0, 0, e + 0.06], [0, 0.18, e + 0.06]], a: [-e, 0, e], b: [e, 0, e], out: [0, 0, 1] },
      { k: 'right', pts: [[e + 0.06, mid + 0.04, 0], [e + 0.06, 0, 0]], a: [e, 0, -e], b: [e, 0, e], out: [1, 0, 0] },
      { k: 'left', pts: [[-e - 0.06, mid + 0.04, 0], [-e - 0.06, 0, 0]], a: [-e, 0, e], b: [-e, 0, -e], out: [-1, 0, 0] },
    ];
  }
  const _ev = new THREE.Vector3();
  function toPx(x, y, z) {
    _ev.set(x, y, z).project(camera);
    return { x: (_ev.x + 1) / 2 * container.clientWidth, y: (1 - _ev.y) / 2 * container.clientHeight, behind: _ev.z > 1 };
  }
  /** screen anchor of an edge label: the outermost projected point of the edge middle, the outward screen normal and the edge angle */
  function edgeAnchor(e) {
    const a = toPx(...e.a), b = toPx(...e.b);
    let nx = -(b.y - a.y), ny = b.x - a.x;                      // perpendicular to the edge on screen
    const c0 = toPx(...e.pts[1]), o = toPx(e.pts[1][0] + e.out[0], e.pts[1][1], e.pts[1][2] + e.out[2]);
    const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
    if (nx * (o.x - c0.x) + ny * (o.y - c0.y) < 0) { nx = -nx; ny = -ny; }   // make it point away from the board
    let best = null;
    for (const p of e.pts) { const q = toPx(...p); const s = q.x * nx + q.y * ny; if (!best || s > best.s) best = { ...q, s }; }
    return { x: best.x, y: best.y, nx, ny, ang: Math.atan2(b.y - a.y, b.x - a.x), behind: best.behind };
  }
  function updateEdges() {
    if (!N) return;
    const W = container.clientWidth, H = container.clientHeight;
    const hide = !!view.focus || !level;
    const fs = Math.min(W, H) < 520 ? 12 : 14;
    for (const e of edgeDefs()) {
      let el = edgeEls[e.k];
      if (!el) {
        el = edgeEls[e.k] = document.createElement('span');
        el.className = 'mys-edge mys-edge-' + e.k; el.dir = 'rtl'; el.textContent = EDGE_TEXT[e.k];
        el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;font:800 12px Rubik,"Segoe UI",Arial,sans-serif;'
          + 'color:#fff;background:rgba(28,30,58,.72);border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:0 8px;line-height:1.3;'
          + 'letter-spacing:.2px;box-shadow:0 1px 3px rgba(0,0,0,.3);will-change:transform;transform-origin:50% 50%;';
        tagLayer.appendChild(el);
      }
      if (hide) { if (!el.hidden) el.hidden = true; continue; }
      const a = edgeAnchor(e);
      if (el._fs !== fs) { el._fs = fs; el.style.fontSize = fs + 'px'; el._w = el.offsetWidth; el._h = el.offsetHeight; }
      if (!el._w) { el.hidden = false; el._w = el.offsetWidth; el._h = el.offsetHeight; }
      // the label's centre sits just outside the edge; it only shows while that board edge is on screen
      const off = el._h / 2 + 2;
      const cx = a.x + a.nx * off, cy = a.y + a.ny * off;
      const vis = !a.behind && a.x > -4 && a.y > -4 && a.x < W + 4 && a.y < H + 4;
      if (el.hidden === vis) el.hidden = !vis;
      if (!vis) continue;
      let ang = a.ang;                                             // keep the text upright-ish (never upside down)
      if (e.k === 'bottom' || e.k === 'top') { if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI; }
      el.style.transform = `translate(${Math.round(cx - el._w / 2)}px, ${Math.round(cy - el._h / 2)}px) rotate(${(ang * 180 / Math.PI).toFixed(1)}deg)`;
    }
  }
  const tagLayer = document.createElement('div');
  tagLayer.className = 'mys-tags';
  tagLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1;';
  container.appendChild(tagLayer);
  const _tv = new THREE.Vector3(), _tw = new THREE.Vector3();
  // [COOP] ghost pieces (see setGhosts below) – declared here because updateTags reads them
  const ghostGroup = new THREE.Group(); scene.add(ghostGroup);
  const ghosts = new Map();       // `${owner}|${id}` -> { root, mats, geos, color, mixer } | 'loading'
  function updateTags() {
    if (!labels.length) return;
    const W = container.clientWidth, H = container.clientHeight;
    const hide = !labelsOn || !!view.focus;
    const placed = [];
    // screen points of placed pieces (body + badge height) – labels covering them fade out
    const pieceDots = [];
    for (const it of items.values()) if (it && it.root && it.cell && it.state !== 'out') {
      for (const yy of [0.45, 1.05]) { _tw.set(cellX(it.cell[1]), it.baseY + yy, cellZ(it.cell[0])).project(camera); pieceDots.push([(_tw.x + 1) / 2 * W, (1 - _tw.y) / 2 * H, 14]); }
    }
    for (const g of ghosts.values()) if (g !== 'loading' && g.root.visible) { _tw.set(g.root.position.x, g.root.position.y + 0.35, g.root.position.z).project(camera); pieceDots.push([(_tw.x + 1) / 2 * W, (1 - _tw.y) / 2 * H, 12]); }
    for (const l of labels) {
      if (hide) { if (!l.el.hidden) l.el.hidden = true; continue; }
      if (l.el.hidden) l.el.hidden = false;
      _tv.set(l.x, 0.01, l.z).project(camera);
      _tw.set(l.x - 1, 0.01, l.z).project(camera);
      const cell = Math.abs(_tv.x - _tw.x) / 2 * W;
      const fs = Math.round(clamp(cell * 0.2, 11, 16));
      if (l.fs !== fs) { l.fs = fs; l.el.style.fontSize = fs + 'px'; l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
      // keep labels apart: try the anchor, then the smallest sideways / downward / upward nudge that clears every earlier
      // label (sideways first – rooms are wider than a label is tall); fall back to stacking below
      const x0 = Math.round(((_tv.x + 1) / 2 * W) - l.w), y0 = Math.round((1 - _tv.y) / 2 * H);
      const hits = (x, y) => placed.some(o => x < o.x + o.w && x + l.w > o.x && y < o.y + o.h && y + l.h > o.y);
      let x = x0, y = y0;
      if (hits(x, y)) {
        const cands = [];
        for (const o of placed) {
          cands.push([o.x - l.w - 2, y0], [o.x + o.w + 2, y0], [x0, o.y + o.h + 1], [x0, o.y - l.h - 1]);
        }
        let best = null, bd = 1e9;
        const lim = cell * 1.6;           // never drift more than ~1.5 cells from the room's corner
        for (const [cx, cy] of cands) {
          const dd = Math.abs(cx - x0) + Math.abs(cy - y0) * 1.3;
          if (dd < bd && Math.abs(cx - x0) <= lim + l.w * 0.5 && Math.abs(cy - y0) <= lim && cx >= 0 && cx + l.w <= W && !hits(cx, cy)) { bd = dd; best = [cx, cy]; }
        }
        if (best) [x, y] = best;
        else for (const o of placed) if (x < o.x + o.w && x + l.w > o.x && y < o.y + o.h && y + l.h > o.y) y = o.y + o.h + 1;
      }
      placed.push({ x, y, w: l.w, h: l.h });
      l.el.style.transform = `translate(${x}px, ${y}px)`;
      // a label over a placed piece (or its ✓/❓ badge) fades further so it never hides it
      const over = pieceDots.some(([px, py, rr]) => px > x - rr && px < x + l.w + rr && py > y - rr && py < y + l.h + rr);
      const op = over ? '0.3' : '1';
      if (l.el.style.opacity !== op) l.el.style.opacity = op;
    }
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  function addSurroundings(group, seed) {
    const st = style, r = rng(seed);
    // ground
    const groundTex = canvasTexture('ground:' + areaKey, 256, 256, (x, w, h) => {
      const fl = st.ground; x.fillStyle = fl.a; x.fillRect(0, 0, w, h);
      const rr = rng(11);
      if (fl.kind === 'sand') { noise(x, w, h, 0.12, 4000, rr); }
      else if (fl.kind === 'moon') {   // [EXPAND] grey dust with craters
        noise(x, w, h, 0.14, 5000, rr);
        for (let i = 0; i < 9; i++) { const cx = rr() * w, cy = rr() * h, cr = 6 + rr() * 18; x.fillStyle = fl.b; x.beginPath(); x.arc(cx, cy, cr, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(cx + 1, cy + 1, cr, Math.PI * 0.1, Math.PI * 0.9); x.stroke(); }
      } else if (fl.kind === 'stone') {   // [EXPAND] paving
        for (let yy = 0; yy < h; yy += 32) for (let xx = (yy / 32) % 2 ? -16 : 0; xx < w; xx += 32) { x.fillStyle = rr() < 0.5 ? fl.a : fl.b; x.fillRect(xx + 1, yy + 1, 30, 30); }
        noise(x, w, h, 0.06, 1500, rr);
      } else if (fl.kind === 'ocean') {
        x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 3;
        for (let i = 0; i < 22; i++) { const cx = rr() * w, cy = rr() * h; x.beginPath(); x.arc(cx, cy, 10 + rr() * 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }
      }
      else for (let i = 0; i < 900; i++) { x.fillStyle = rr() < 0.6 ? fl.b : 'rgba(255,255,255,.1)'; x.fillRect(rr() * w, rr() * h, 2, 4 + rr() * 4); }
    }, true);
    groundTex.repeat.set(14, 14);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ map: groundTex, roughness: st.ocean ? 0.3 : 1, metalness: st.ocean ? 0.05 : 0 }));
    if (st.ocean) ticks.push((t) => { groundTex.offset.set(t * 0.012, Math.sin(t * 0.4) * 0.03); });
    // [EXPAND] night sky with stars (space)
    if (st.stars) {
      const n = 600, pos = new Float32Array(n * 3), sr = rng(99);
      for (let i = 0; i < n; i++) { const a = sr() * Math.PI * 2, e = 0.05 + sr() * 1.2, d = 60; pos[i * 3] = Math.cos(a) * Math.cos(e) * d; pos[i * 3 + 1] = Math.sin(e) * d; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * d; }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.9 }));
      stars.userData.ownGeo = stars.userData.ownMat = true; group.add(stars);
      const planet = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.MeshBasicMaterial({ color: '#6fa8ff', fog: false }));
      planet.position.set(-26, 16, -40); planet.userData.ownGeo = planet.userData.ownMat = true; group.add(planet);
      const ringM = new THREE.Mesh(new THREE.RingGeometry(6.5, 9, 40), new THREE.MeshBasicMaterial({ color: '#c9b6ff', side: THREE.DoubleSide, transparent: true, opacity: 0.6, fog: false }));
      ringM.position.copy(planet.position); ringM.rotation.set(1.2, 0.3, 0); ringM.userData.ownGeo = ringM.userData.ownMat = true; group.add(ringM);
    }
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.26; ground.receiveShadow = true;
    ground.userData.ownGeo = ground.userData.ownMat = true;
    group.add(ground);
    // slab under the house
    const slab = new THREE.Mesh(new THREE.BoxGeometry(N + 0.36, 0.26, N + 0.36), new THREE.MeshStandardMaterial({ color: st.wallBase, roughness: 0.9 }));
    slab.position.y = -0.136; slab.receiveShadow = true; slab.castShadow = true; slab.userData.ownGeo = slab.userData.ownMat = true;
    group.add(slab);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(N + 0.5, 0.06, N + 0.5), new THREE.MeshStandardMaterial({ color: new THREE.Color(st.wallBase).multiplyScalar(0.8), roughness: 0.9 }));
    lip.position.y = -0.23; lip.userData.ownGeo = lip.userData.ownMat = true; group.add(lip);
    // water for the beach (north + east side), gently moving
    if (st.water) {
      const wtex = canvasTexture('water', 256, 256, (x, w, h) => {
        x.fillStyle = st.water; x.fillRect(0, 0, w, h);
        x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 3;
        const rr = rng(5); for (let i = 0; i < 18; i++) { const cx = rr() * w, cy = rr() * h; x.beginPath(); x.arc(cx, cy, 10 + rr() * 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }
      }, true);
      wtex.repeat.set(10, 6);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(90, 40), new THREE.MeshStandardMaterial({ map: wtex, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.95 }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, -0.24, -(N / 2 + 3.2) - 20);
      water.userData.ownGeo = water.userData.ownMat = true; group.add(water);
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(90, 0.5), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }));
      foam.rotation.x = -Math.PI / 2; foam.position.set(0, -0.235, -(N / 2 + 3.2)); foam.userData.ownGeo = foam.userData.ownMat = true; group.add(foam);
      ticks.push((t) => { wtex.offset.set(t * 0.01, Math.sin(t * 0.5) * 0.02); foam.position.z = -(N / 2 + 3.2) + Math.sin(t * 0.8) * 0.15; foam.material.opacity = 0.55 + Math.sin(t * 0.8) * 0.15; });
    }
    // props in a ring around the house (never in front of the board, to keep the view clear)
    const list = st.surround || [];
    const R0 = N / 2 + 0.9;
    let placed = 0;
    for (let i = 0; i < 26 && list.length; i++) {
      const a = Math.PI + (r() - 0.5) * Math.PI * 1.55;   // mostly behind / beside (north = -z)
      const d = R0 + r() * 3.2 + (Math.abs(Math.cos(a)) < 0.4 ? 0.4 : 0);
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (st.water && z < -(N / 2 + 2.6)) continue;
      if (z > N / 2 - 0.5 && Math.abs(x) < N / 2 + 1.2) continue;
      if (z > -0.5 && Math.abs(x) < N / 2 + 2.6) continue;   // tall props beside the front half would cover cells
      const k = list[Math.floor(r() * list.length)];
      const n = nodeClone(k);
      if (!n) continue;
      n.position.set(x, -0.26, z); n.rotation.y = r() * Math.PI * 2; n.scale.multiplyScalar(0.8 + r() * 0.6);
      group.add(n); placed++;
    }
  }

  async function loadLevel(lv, area) {
    const areaK = (typeof area === 'string' ? area : area && area.key) || lv.area || 'grandma';
    const [furn, clips] = await Promise.all([furnPromise, animPromise, loadAreaFurn(areaK).catch((e) => console.warn('[mystery] area models', e))]);
    FURN = furn; CLIPS = clips;
    if (document.fonts && document.fonts.load) { try { await Promise.race([document.fonts.load('800 40px Rubik'), new Promise((r) => setTimeout(r, 1200))]); } catch {} }
    clearLevel();
    level = lv; N = lv.n;
    areaKey = (typeof area === 'string' ? area : area && area.key) || lv.area || 'grandma';
    style = AREA_STYLE[areaKey] || AREA_STYLE.grandma;
    // preload every character of the level in parallel
    const models = (lv.suspects || []).map((s) => (CHARACTERS[s.charKey] || CHARACTERS.char0).model);
    await Promise.all(models.map((m) => loadChar(m).catch(() => null)));

    // sky + light mood
    scene.background = skyTexture(style.sky[0], style.sky[1]);
    scene.fog = new THREE.Fog(style.fog, 22 + N * 2, 48 + N * 3);
    hemi.color.set(style.hemi[0]); hemi.groundColor.set(style.hemi[1]); sun.color.set(style.sun);

    board = new THREE.Group(); board.name = 'board';
    // floors: one mesh per room type material
    const roomType = new Map((lv.rooms || []).map((r) => [r.id, r]));
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const matFor = new Map(), cellsFor = new Map();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const room = roomType.get(roomOf(r, c));
      const fl = (room && style.floors[room.type]) || DEFAULT_FLOOR;
      const k = fl.kind + fl.a + fl.b;
      if (!matFor.has(k)) { const m = new THREE.MeshStandardMaterial({ map: floorTexture(fl), roughness: fl.kind === 'water' ? 0.3 : 0.88 }); m.userData = {}; matFor.set(k, m); cellsFor.set(k, []); }
      cellsFor.get(k).push([r, c]);
    }
    // one instanced draw call per floor material (instead of one mesh per tile – big boards on phones)
    const m4f = new THREE.Matrix4();
    for (const [k, list] of cellsFor) {
      const inst = new THREE.InstancedMesh(geo, matFor.get(k), list.length);
      list.forEach(([r, c], i) => inst.setMatrixAt(i, m4f.makeTranslation(cellX(c), 0, cellZ(r))));
      inst.instanceMatrix.needsUpdate = true; inst.receiveShadow = true; inst.computeBoundingSphere();
      board.add(inst);
    }
    for (const m of matFor.values()) m.userData.disposeLater = true;
    addWalls(board);
    addSurroundings(board, hashStr(String(lv.id || '') + areaKey));

    // furniture
    let fi = 0;
    for (const f of lv.furniture || []) {
      const def = FURNITURE_MODELS[f.type] || { parts: [['crate']] };
      const parts = (def.area && def.area[areaKey]) || def.parts;
      const g = buildParts(parts, hashStr(f.type + fi++));
      // keep every piece inside its own cell so nothing pokes through a wall
      const bb = new THREE.Box3().setFromObject(g); const span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
      if (span > 0.94 && isFinite(span)) g.scale.multiplyScalar(0.94 / span);
      g.position.set(cellX(f.c), 0, cellZ(f.r));
      g.rotation.y = ((f.rot || 0) % 4) * Math.PI / 2;
      if (def.recolor) recolorRug(g, fi);
      let mats = null;
      if (def.tall) { mats = []; g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.userData.ownMat = true; mats.push(o.material); } }); }
      board.add(g);
      cellFurn.set(key(f.r, f.c), { type: f.type, def, group: g, tall: !!def.tall, mats, fade: 1, block: f.block });
    }
    for (const room of lv.rooms || []) addLabel(board, room);
    board.traverse((o) => { if (o.isMesh && o.material && 'envMapIntensity' in o.material && !o.material.userData.envSet) { o.material.envMapIntensity = o.material.metalness > 0.3 ? 0.8 : 0.22; o.material.userData.envSet = true; } });
    scene.add(board);
    applyQuality();
    resize();
  }
  function recolorRug(g, i) {
    // no saturated reds: red is reserved for ✕ marks and errors
    const cols = { grandma: ['#7f9c6a', '#7aa6c2', '#d9a441'], forest: ['#4f7a5a', '#355c7d', '#6c5b7b'], beach: ['#4fb3bf', '#f6a04d', '#9b7fd1'],
      camp: ['#6b8e4e', '#3f7fbf', '#d9a441'], farm: ['#c9a24a', '#7aa6c2', '#6b8e4e'], restaurant: ['#d9a441', '#4f7a5a', '#355c7d'],
      museum: ['#355c7d', '#6c5b7b', '#4f7a5a'], ship: ['#355c7d', '#d9a441', '#4f7a5a'], castle: ['#6c3fa0', '#355c7d', '#c9a24a'],
      space: ['#3f51b5', '#00897b', '#6c5b7b'] }[areaKey] || ['#7aa6c2'];
    const col = new THREE.Color(cols[i % cols.length]);
    g.traverse((o) => {
      if (o.isMesh && o.material && /carpet/i.test(o.material.name)) {
        o.material = o.material.clone(); o.userData.ownMat = true;
        o.material.color.copy(col).multiplyScalar(/Darker/i.test(o.material.name) ? 0.6 : 1);
      }
    });
  }

  // ------------------------------------------------------------------ characters / treasure
  function makeRing(color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.34, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = 2;
    m.userData.ownGeo = m.userData.ownMat = true;
    return m;
  }
  function makeShadowBlob() {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.26, 20), new THREE.MeshBasicMaterial({ map: radialTexture('blob', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.008;
    return m;
  }
  async function createItem(id) {
    if (id === 'T') return createTreasure();
    const s = (level.suspects || []).find((x) => x.id === id);
    const ch = CHARACTERS[(s && s.charKey) || 'char0'] || CHARACTERS.char0;
    const src = await loadChar(ch.model);
    const model = SkeletonUtils.clone(src);
    model.scale.setScalar(CHAR_SCALE);
    const root = new THREE.Group(); root.name = 'item:' + id;
    const body = new THREE.Group(); body.add(model); root.add(body);
    const ring = makeRing(ch.color); root.add(ring);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.45; hit.userData.itemId = id; root.add(hit);
    const mixer = new THREE.AnimationMixer(model);
    const act = {};
    for (const [role, name] of Object.entries(ANIMS)) if (CLIPS[name]) act[role] = mixer.clipAction(CLIPS[name]);
    for (const r of ['sit', 'caught', 'hit', 'stand', 'pick']) if (act[r]) { act[r].setLoop(THREE.LoopOnce, 1); act[r].clampWhenFinished = true; }
    const it = { id, kind: 'char', ch, root, body, model, ring, hit, mixer, act, cell: null, state: 'none', anim: null, t: 0,
      seed: Math.random() * 10, path: null, popT: 0, pop: 0, yaw: 0, baseY: 0, pose: 'stand' };
    if (act.idle) { act.idle.play(); act.idle.time = Math.random() * 3; act.idle.timeScale = 0.9 + Math.random() * 0.2; it.anim = 'idle'; }
    root.visible = false;
    dyn.add(root);
    return it;
  }
  function createTreasure() {
    const type = (level.treasure && level.treasure.type) || 'cake';
    const def = TREASURE_MODELS[type] || TREASURE_MODELS.cake;
    const root = new THREE.Group(); root.name = 'item:T';
    const body = new THREE.Group(); root.add(body);
    const model = buildParts(def.parts, 3); model.scale.multiplyScalar(1.3); body.add(model);
    const glowCol = new THREE.Color(def.glow || '#ffd27a');
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({ map: radialTexture('glow', 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: glowCol, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.015; root.add(glow);
    glow.userData.ownGeo = glow.userData.ownMat = true;
    // a turning ring of little gold stars on the floor + a soft light beam: "this is the treasure"
    const ringTex = canvasTexture('tRing', 256, 256, (x, w) => {
      x.translate(w / 2, w / 2);
      for (let i = 0; i < 12; i++) {
        x.save(); x.rotate(i / 12 * Math.PI * 2); x.translate(0, -w * 0.4);
        x.fillStyle = i % 2 ? 'rgba(255,255,255,.95)' : 'rgba(255,240,180,1)';
        x.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? w * 0.022 : w * 0.055, a = k / 10 * Math.PI * 2; x.lineTo(Math.sin(a) * rr, -Math.cos(a) * rr); } x.closePath(); x.fill();
        x.restore();
      }
      x.strokeStyle = 'rgba(255,240,190,.75)'; x.lineWidth = w * 0.012; x.beginPath(); x.arc(0, 0, w * 0.4, 0, Math.PI * 2); x.stroke();
    });
    const starRing = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({ map: ringTex, color: glowCol.clone().lerp(new THREE.Color('#fff'), 0.3), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    starRing.rotation.x = -Math.PI / 2; starRing.position.y = 0.02; starRing.renderOrder = 2; root.add(starRing);
    starRing.userData.ownGeo = starRing.userData.ownMat = true;
    const beamTex = canvasTexture('tBeam', 4, 128, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.55)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.25, 20, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, color: glowCol, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 0.62; root.add(beam);
    beam.userData.ownGeo = beam.userData.ownMat = true;
    const light = new THREE.PointLight(glowCol, 0.0, 1.8, 2); light.position.y = 0.5; root.add(light);
    // sparkles
    const n = 14, pos = new Float32Array(n * 3), sp = [];
    for (let i = 0; i < n; i++) sp.push({ a: Math.random() * 6.28, r: 0.18 + Math.random() * 0.2, y: Math.random(), v: 0.25 + Math.random() * 0.3 });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: glowCol.clone().lerp(new THREE.Color('#fff'), 0.5), size: 0.07, map: radialTexture('spark', 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    root.add(pts); fx.sparkles = pts; pts.visible = quality === 'high';
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.3; hit.userData.itemId = 'T'; root.add(hit);
    const spin = model.getObjectByProperty('isMesh', true) && model.children[0] && model.children[0].userData.spin;
    const it = { id: 'T', kind: 'treasure', root, body, model, glow, light, hit, starRing, beam, sparks: { pts, sp, pos }, cell: null, state: 'none', pop: 0, popT: 0, seed: 0, spin, baseY: 0 };
    root.visible = false;
    dyn.add(root);
    return it;
  }
  async function getItem(id) {
    if (items.has(id)) return items.get(id);
    const p = createItem(id);
    items.set(id, p);                       // store the promise to avoid double creation
    const it = await p;
    items.set(id, it);
    return it;
  }
  function furnAt(r, c) { return cellFurn.get(key(r, c)); }
  function standInfo(r, c) {
    const f = furnAt(r, c);
    if (f && f.def.seat != null) return { y: f.def.seat, pose: f.def.pose || 'stand', yaw: f.group.rotation.y };
    if (f && !f.def.seat) return { y: 0.02, pose: 'stand', yaw: null };      // standing next to/inside blocked (should not happen)
    return { y: 0, pose: 'stand', yaw: null };
  }
  function play(it, role, fade = 0.25) {
    if (!it.act || !it.act[role] || it.anim === role) return it.act && it.act[role];
    const next = it.act[role], prev = it.anim && it.act[it.anim];
    next.reset(); next.enabled = true; next.setEffectiveWeight(1); next.play();
    if (prev) prev.crossFadeTo(next, fade, false);
    it.anim = role;
    return next;
  }
  function restPose(it) {
    if (it.kind !== 'char') return;
    if (it.pose === 'sit' && it.act.sit) { const a = play(it, 'sit', 0.3); if (a) a.time = Math.max(a.time, 0); }
    else play(it, 'idle', 0.3);
  }

  let placement = {};
  async function setPlacement(map) {
    placement = { ...(map || {}) };
    const ids = new Set([...Object.keys(placement), ...[...items.keys()]]);
    for (const id of ids) {
      const cell = placement[id];
      const it = await getItem(id);
      if (!it || !it.root) continue;
      if (!cell) { if (it.cell) popOut(it); continue; }
      const [r, c] = cell;
      if (it.cell && it.cell[0] === r && it.cell[1] === c && it.state !== 'out') continue;
      if (!it.cell || it.state === 'out' || it.state === 'none') popIn(it, r, c);
      else walkTo(it, r, c);
    }
    updateFades();
  }
  function cellPos(r, c) { return new THREE.Vector3(cellX(c), 0, cellZ(r)); }
  function popIn(it, r, c) {
    it.cell = [r, c]; it.state = 'in'; it.popT = 0;
    const si = it.kind === 'char' ? standInfo(r, c) : { y: (furnAt(r, c) && furnAt(r, c).def.seat) || 0, pose: 'stand', yaw: null };
    it.root.position.copy(cellPos(r, c)); it.baseY = si.y; it.pose = si.pose;
    it.yaw = si.yaw != null ? si.yaw : (Math.random() - 0.5) * 0.5;
    it.body.rotation.y = it.yaw;
    it.root.visible = true;
    it.path = null;
    if (it.kind === 'char') { if (it.pose === 'sit') play(it, 'sit', 0.05); else play(it, 'idle', 0.05); }
    puff(it.root.position, it.kind === 'treasure' ? '#ffe28a' : '#ffffff');
  }
  function popOut(it) { it.state = 'out'; it.popT = 0; it.cell = null; it.path = null; }
  function walkTo(it, r, c) {
    const from = it.root.position.clone(), to = cellPos(r, c);
    const si = it.kind === 'char' ? standInfo(r, c) : { y: (furnAt(r, c) && furnAt(r, c).def.seat) || 0, pose: 'stand', yaw: null };
    const dist = from.distanceTo(to);
    it.cell = [r, c];
    if (it.kind !== 'char' || dist > 4.5) { popIn(it, r, c); return; }
    it.path = { from, to, t: 0, dur: clamp(dist * 0.42, 0.35, 1.6), fromY: it.baseY, toY: si.y, pose: si.pose, endYaw: si.yaw };
    it.pose = 'walk';
    it.yaw = Math.atan2(to.x - from.x, to.z - from.z);
    play(it, 'walk', 0.15);
  }
  function updateItem(it, dt, t) {
    if (!it.root) return;
    // pop in / out
    if (it.state === 'in' && it.popT < 1) { it.popT = Math.min(1, it.popT + Math.min(dt, 1 / 30) / 0.5); }   // dt capped so a slow frame can't skip the pop
    if (it.state === 'out') { it.popT = Math.min(1, it.popT + dt / 0.25); if (it.popT >= 1) { it.root.visible = false; it.state = 'none'; } }
    let s = 1, lift = 0;
    if (it.state === 'in' && it.popT < 1) { const e = easeOutBack(it.popT); s = Math.max(0.001, e); lift = (1 - easeInOut(it.popT)) * 0.55; }
    if (it.state === 'out') { s = Math.max(0.001, 1 - easeInOut(it.popT)); lift = it.popT * 0.2; }
    // walking
    let y = it.baseY;
    if (it.path) {
      const p = it.path; p.t = Math.min(1, p.t + dt / p.dur);
      const e = easeInOut(p.t);
      it.root.position.lerpVectors(p.from, p.to, e);
      y = lerp(p.fromY, p.toY, e) + Math.sin(p.t * Math.PI) * 0.06;
      if (p.t >= 1) {
        it.path = null; it.baseY = p.toY; it.pose = p.pose;
        if (p.endYaw != null) it.yaw = p.endYaw; else it.yaw = (Math.random() - 0.5) * 0.4;
        restPose(it);
      }
    }
    // treasure: bob + spin + sparkles
    if (it.kind === 'treasure') {
      y += 0.05 + Math.sin(t * 2.2) * 0.035;
      it.body.rotation.y = Math.sin(t * 0.7) * 0.5;
      if (it.spin) it.spin.rotation.y = t * 1.2;
      it.glow.material.opacity = 0.75 + Math.sin(t * 3) * 0.2;
      it.glow.scale.setScalar(1 + Math.sin(t * 3) * 0.08);
      it.light.intensity = quality === 'high' ? 1.6 + Math.sin(t * 3) * 0.35 : 0;
      it.starRing.rotation.z = t * 0.6;
      it.starRing.position.y = 0.02 + (it.baseY > 0.05 ? it.baseY : 0);
      it.starRing.material.opacity = 0.75 + Math.sin(t * 2.4) * 0.2;
      it.beam.material.opacity = 0.4 + Math.sin(t * 2) * 0.12;
      const { sp, pos, pts } = it.sparks;
      if (pts.visible) {
        sp.forEach((q, i) => { q.y += dt * q.v; if (q.y > 1) { q.y = 0; q.a = Math.random() * 6.28; } pos[i * 3] = Math.cos(q.a + t * 0.6) * q.r; pos[i * 3 + 1] = 0.15 + q.y * 0.75; pos[i * 3 + 2] = Math.sin(q.a + t * 0.6) * q.r; });
        pts.geometry.attributes.position.needsUpdate = true;
        pts.material.opacity = 0.9;
      }
    }
    it.body.position.y = y + lift;
    it.body.scale.setScalar(s);
    if (it.ring) {
      const sel = selectedId === it.id;
      it.ring.material.opacity = sel ? 0.95 : 0.6;
      const k = sel ? 1.12 + Math.sin(t * 6) * 0.08 : 1;
      it.ring.scale.setScalar(k * s);
      it.ring.position.y = 0.012 + (it.baseY > 0.05 ? it.baseY : 0);
      if (sel && !it.path && it.pose !== 'sit') it.body.position.y += Math.abs(Math.sin(t * 6)) * 0.05;
    }
    if (it.body && it.kind === 'char') it.body.rotation.y = damp(it.body.rotation.y, it.yaw, 10, dt);
    if (it.mixer) it.mixer.update(dt);
  }
  /** Fade tall furniture that hides an item standing right behind it (north). */
  function updateFades() {
    const occupied = new Set();
    for (const it of items.values()) if (it && it.cell && it.state === 'in') occupied.add(key(it.cell[0], it.cell[1]));
    for (const [k, f] of cellFurn) {
      if (!f.tall) continue;
      const [r, c] = k.split(',').map(Number);
      f.target = occupied.has(key(r - 1, c)) ? 0.35 : 1;
    }
  }

  // ------------------------------------------------------------------ X marks
  let xGeo = null;
  // [EXPAND] all ✕ marks are drawn with two InstancedMeshes (manual red / auto grey) → 2 draw calls even on 8x8 boards.
  function xMesh(auto) {
    const k = auto ? 'auto' : 'manual';
    if (xInst[k] && xInst[k].count !== undefined && xInst[k].userData.cap >= N * N) return xInst[k];
    if (!xGeo) {
      const a = new THREE.BoxGeometry(0.42, 0.03, 0.085); a.rotateY(Math.PI / 4);
      const b = new THREE.BoxGeometry(0.42, 0.03, 0.085); b.rotateY(-Math.PI / 4);
      xGeo = mergeGeos([a, b]);
    }
    if (xInst[k]) { dyn.remove(xInst[k]); xInst[k].dispose(); }
    const m = new THREE.InstancedMesh(xGeo, xMaterial(auto), N * N);
    m.userData.cap = N * N; m.count = 0; m.castShadow = false; m.frustumCulled = false; m.renderOrder = auto ? 1 : 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    dyn.add(m); xInst[k] = m;
    return m;
  }
  const _xm = new THREE.Matrix4(), _xq = new THREE.Quaternion(), _xp = new THREE.Vector3(), _xs = new THREE.Vector3();
  function drawMarks() {
    const mm = markMeshes.size ? xMesh(false) : xInst.manual, am = markMeshes.size ? xMesh(true) : xInst.auto;
    let im = 0, ia = 0;
    for (const rec of markMeshes.values()) {
      const s = Math.max(0.001, rec.out ? 1 - rec.t : easeOutBack(rec.t));
      _xp.set(cellX(rec.c), rec.y, cellZ(rec.r)); _xs.set(s, s, s); _xm.compose(_xp, _xq, _xs);
      if (rec.auto) am.setMatrixAt(ia++, _xm); else mm.setMatrixAt(im++, _xm);
    }
    if (mm) { mm.count = im; mm.instanceMatrix.needsUpdate = true; }
    if (am) { am.count = ia; am.instanceMatrix.needsUpdate = true; }
  }
  let xMat = null, xAutoMat = null;
  // manual ✕ = the player's own (red); auto ✕ (row/col of a placed piece) = lighter, see-through grey
  function xMaterial(auto) {
    if (auto) return xAutoMat || (xAutoMat = new THREE.MeshStandardMaterial({ color: '#8d8a96', roughness: 0.8, transparent: true, opacity: 0.55, depthWrite: false }));
    return xMat || (xMat = new THREE.MeshStandardMaterial({ color: '#e53935', roughness: 0.5, emissive: '#5a0000', emissiveIntensity: 0.4 }));
  }
  function mergeGeos(gs) {
    const pos = [], nor = [], idx = []; let off = 0;
    for (const g of gs) {
      const gi = g.toNonIndexed ? g : g; const p = gi.attributes.position, n = gi.attributes.normal, ix = gi.index;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
      for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
      off += p.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    return g;
  }
  function setMarks(marks, autoMarks) {
    const norm = (v) => (Array.isArray(v) ? key(v[0], v[1]) : v);
    const want = new Set(marks ? [...marks].map(norm) : []);
    const auto = new Set(autoMarks ? [...autoMarks].map(norm).filter((k) => !want.has(k)) : []);
    for (const k of auto) want.add(k);
    for (const [k, m] of markMeshes) if (!want.has(k) && !m.out) { m.out = true; m.t = 0; }
    for (const k of want) {
      const isAuto = auto.has(k);
      const ex = markMeshes.get(k);
      if (ex) {
        if (ex.out) { ex.out = false; ex.t = 0; }
        ex.auto = isAuto;
        continue;
      }
      const [r, c] = k.split(',').map(Number);
      if (!(r >= 0 && r < N && c >= 0 && c < N)) continue;
      const f = furnAt(r, c);
      const y = f && f.def.seat ? f.def.seat + 0.03 : 0.02;
      markMeshes.set(k, { r, c, y, t: 0, out: false, auto: isAuto });
    }
    drawMarks();
  }
  function updateMarks(dt) {
    if (!markMeshes.size && !(xInst.manual && xInst.manual.count) && !(xInst.auto && xInst.auto.count)) return;
    let moving = false;
    for (const [k, m] of markMeshes) {
      if (m.t >= 1 && !m.out) continue;
      moving = true;
      m.t = Math.min(1, m.t + dt / (m.out ? 0.15 : 0.28));
      if (m.out && m.t >= 1) markMeshes.delete(k);
    }
    if (moving || !markMeshes.size) drawMarks();
  }

  // ------------------------------------------------------------------ highlights
  const HL = { hint: '#ffd23f', error: '#ff3b3b', select: '#5ab4ff', ok: '#5fd17a', hover: '#ffffff', line: '#4aa3ff', dim: '#1d2333' };
  const HL_NORMAL = { hover: 1, dim: 1, hint: 1 };   // hint: normal blend so it also shows on very light floors   // drawn with normal blending (dim darkens the tile)
  let hlGeo = null;
  function highlightCells(list, kind = 'hint') {
    if (list == null) { for (const k in hl) highlightCells([], k); return; }
    if (!hl[kind]) hl[kind] = new Map();
    const map = hl[kind];
    const want = new Set(list.map(([r, c]) => key(r, c)));
    for (const [k, m] of map) if (!want.has(k)) { dyn.remove(m); m.material.dispose(); map.delete(k); }
    if (!hlGeo) { hlGeo = new THREE.PlaneGeometry(0.96, 0.96); hlGeo.rotateX(-Math.PI / 2); }
    const tex = canvasTexture('hlTex', 128, 128, (x, w) => {
      const g = x.createRadialGradient(w / 2, w / 2, w * 0.15, w / 2, w / 2, w * 0.72);
      g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.75, 'rgba(255,255,255,0.65)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      x.fillStyle = g; x.fillRect(0, 0, w, w);
      x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, w - 8);
    });
    for (const k of want) {
      if (map.has(k)) continue;
      const [r, c] = k.split(',').map(Number);
      if (!(r >= 0 && r < N && c >= 0 && c < N)) continue;
      const m = new THREE.Mesh(hlGeo, new THREE.MeshBasicMaterial({ map: tex, color: HL[kind] || HL.hint, transparent: true, opacity: 0.0, depthWrite: false, blending: HL_NORMAL[kind] ? THREE.NormalBlending : THREE.AdditiveBlending }));
      m.position.set(cellX(c), 0.006 + (kind === 'error' ? 0.003 : kind === 'dim' ? 0.001 : 0), cellZ(r)); m.renderOrder = 1;
      m.userData = { kind, t: 0, ownMat: true };
      dyn.add(m); map.set(k, m);
    }
  }
  function updateHighlights(dt, t) {
    for (const k in hl) for (const m of hl[k].values()) {
      m.userData.t = Math.min(1, m.userData.t + dt / 0.25);
      const base = k === 'hover' ? 0.18 : k === 'dim' ? 0.42 : k === 'line' ? 0.3 + Math.sin(t * 3) * 0.1 : k === 'error' ? 0.55 + Math.sin(t * 6) * 0.2 : k === 'hint' ? 0.5 + Math.sin(t * 4) * 0.25 : 0.45;
      m.material.opacity = base * m.userData.t;
    }
  }

  // ------------------------------------------------------------------ particles: puffs + confetti
  const puffs = [];
  function puff(pos, color) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
      const a = i / n * Math.PI * 2;
      m.position.set(pos.x + Math.cos(a) * 0.12, 0.06, pos.z + Math.sin(a) * 0.12);
      m.userData = { v: new THREE.Vector3(Math.cos(a) * 0.9, 0.5 + Math.random() * 0.4, Math.sin(a) * 0.9), t: 0 };
      dyn.add(m); puffs.push(m);
    }
  }
  function updatePuffs(dt) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const m = puffs[i]; const u = m.userData; u.t += dt / 0.45;
      m.position.addScaledVector(u.v, dt); u.v.multiplyScalar(0.9);
      m.scale.setScalar(1 + u.t * 1.5); m.material.opacity = 0.8 * (1 - u.t);
      if (u.t >= 1) { dyn.remove(m); m.geometry.dispose(); m.material.dispose(); puffs.splice(i, 1); }
    }
  }
  function startConfetti(center) {
    const count = quality === 'high' ? 220 : 90;
    const geo = new THREE.PlaneGeometry(0.08, 0.13);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: false });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const cols = ['#ff5a5f', '#ffd54f', '#4fc3f7', '#81c784', '#ba68c8', '#ff8a65', '#ffffff'];
    const parts = [];
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, c.set(cols[i % cols.length]));
      const a = Math.random() * Math.PI * 2, s = 0.5 + Math.random() * 2.2;
      parts.push({ p: new THREE.Vector3(center.x + (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.4, center.z + (Math.random() - 0.5) * 0.6),
        v: new THREE.Vector3(Math.cos(a) * s, 3.5 + Math.random() * 3, Math.sin(a) * s), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), w: (Math.random() - 0.5) * 14 });
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    fx.confetti = { mesh, parts, t: 0 };
  }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
  function updateConfetti(dt) {
    const cf = fx.confetti; if (!cf) return;
    cf.t += dt;
    cf.parts.forEach((q, i) => {
      q.v.y -= 6.5 * dt; q.v.multiplyScalar(1 - 1.6 * dt); if (q.v.y < -1.1) q.v.y = -1.1;
      q.p.addScaledVector(q.v, dt);
      q.r.x += q.w * dt; q.r.y += q.w * 0.7 * dt;
      if (q.p.y < 0.02) { q.p.y = 0.02; q.v.set(0, 0, 0); q.w = 0; }
      _q.setFromEuler(q.r); _m4.compose(q.p, _q, _s); cf.mesh.setMatrixAt(i, _m4);
    });
    cf.mesh.instanceMatrix.needsUpdate = true;
    if (cf.t > 9) { cf.mesh.material.transparent = true; cf.mesh.material.opacity = Math.max(0, 1 - (cf.t - 9)); }
    if (cf.t > 10) { scene.remove(cf.mesh); cf.mesh.geometry.dispose(); cf.mesh.material.dispose(); fx.confetti = null; }
  }

  // ------------------------------------------------------------------ win / wrong
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function playWin(thiefId) {
    const thief = items.get(thiefId);
    const tr = items.get('T');
    busy = 'win';
    selectedId = null;
    // focus the thief's room
    let target = new THREE.Vector3(0, 0.1, 0), dist = fitD * 0.75;
    if (thief && thief.cell) {
      const room = roomOf(thief.cell[0], thief.cell[1]);
      let sx = 0, sz = 0, n = 0, minx = 9, maxx = -9, minz = 9, maxz = -9;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (roomOf(r, c) === room) { sx += cellX(c); sz += cellZ(r); n++; minx = Math.min(minx, cellX(c)); maxx = Math.max(maxx, cellX(c)); minz = Math.min(minz, cellZ(r)); maxz = Math.max(maxz, cellZ(r)); }
      target = new THREE.Vector3(sx / n, 0.25, sz / n);
      const span = Math.max(maxx - minx, maxz - minz) + 1.6;
      dist = clamp(span * 2.6, 3.2, fitD * 0.8);
    }
    view.focus = { target, dist };
    await wait(700);
    for (const it of items.values()) {
      if (!it || !it.root || it.kind !== 'char' || it.state !== 'in') continue;
      if (it.id === thiefId) {
        it.yaw = 0; play(it, 'caught', 0.2);
        addAlert(it);
      } else {
        it.yaw = Math.atan2((thief ? thief.root.position.x : 0) - it.root.position.x, (thief ? thief.root.position.z : 0) - it.root.position.z) * 0.5;
        const a = it.act.cheer; if (a) { a.setLoop(THREE.LoopRepeat, Infinity); a.timeScale = 0.9 + Math.random() * 0.25; }
        setTimeout(() => play(it, 'cheer', 0.2), Math.random() * 350);
      }
    }
    if (tr && tr.root) { tr.popT = 0.4; }
    startConfetti(thief ? thief.root.position : target);
    await wait(2600);
    busy = null;
  }
  function addAlert(it) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.stroke();
    g.fillStyle = '#fff'; g.font = '900 84px Rubik, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 64, 70);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.setScalar(0.32); sp.position.y = 1.15 + it.baseY; sp.renderOrder = 10;
    sp.userData = { t: 0, alert: true, ownMat: true };
    it.root.add(sp); it.alert = sp;
    // spotlight ring
    const ring = makeRing('#ff3b3b'); ring.scale.setScalar(1.25); it.root.add(ring); it.alertRing = ring;
  }
  async function playWrong(who) {
    view.shake = 1;
    const ids = who && who.length ? who : [...items.keys()];
    for (const id of ids) {
      const it = items.get(id);
      if (!it || !it.root || it.kind !== 'char' || it.state !== 'in') continue;
      const a = play(it, 'hit', 0.1);
      if (a) setTimeout(() => { if (it.anim === 'hit') restPose(it); }, 650);
    }
    const tr = items.get('T'); if (tr && tr.body) tr.popT = 0.6;
    await wait(700);
  }

  // ------------------------------------------------------------------ picking + gestures
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** board-plane point under a screen point (for focal pinch zoom) */
  function floorPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, p) ? p : null;
  }
  function cellAt(clientX, clientY, floorOnly = false) {
    if (!level) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // characters / treasure first (their bodies cover the cell behind them)
    const hits = [];
    for (const it of items.values()) if (it && it.hit && it.root.visible && it.state === 'in') hits.push(it.hit);
    const h = floorOnly ? null : ray.intersectObjects(hits, false)[0];
    if (h) { const it = items.get(h.object.userData.itemId); if (it && it.cell) return [...it.cell]; }
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return null;
    const c = Math.round(p.x + (N - 1) / 2), r = Math.round(p.z + (N - 1) / 2);
    if (r < 0 || r >= N || c < 0 || c >= N) return null;
    return [r, c];
  }
  const pointers = new Map();
  let gesture = null;   // {mode:'tap'|'drag'|'orbit'|'pinch', ...}
  function onDown(e) {
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (busy === 'win') return;
    if (pointers.size === 1 && (e.button === 0 || e.pointerType !== 'mouse')) {
      gesture = { mode: 'tap', cell: cellAt(e.clientX, e.clientY), id: e.pointerId, last: null };
    } else if (e.button === 2 || pointers.size === 2) {
      if (gesture && gesture.mode === 'drag' && dragCb) dragCb(gesture.last[0], gesture.last[1], 'end');
      const pts = [...pointers.values()];
      gesture = { mode: pointers.size === 2 ? 'pinch' : 'orbit', d0: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0, zoom0: view.zoom, yaw0: view.yaw, tilt0: view.tilt,
        mx0: pts.reduce((a, p) => a + p.x, 0) / pts.length, my0: pts.reduce((a, p) => a + p.y, 0) / pts.length };
      if (gesture.mode === 'pinch') { gesture.fp = floorPoint(gesture.mx0, gesture.my0); gesture.tx0 = view.tx; gesture.tz0 = view.tz; }
    }
  }
  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) { hover(e); return; }
    p.x = e.clientX; p.y = e.clientY;
    if (!gesture) return;
    if (gesture.mode === 'tap' || gesture.mode === 'drag') {
      if (gesture.mode === 'tap' && Math.hypot(p.x - p.x0, p.y - p.y0) > 9 && gesture.cell) {
        gesture.mode = 'drag'; gesture.last = gesture.cell;
        dragCb && dragCb(gesture.cell[0], gesture.cell[1], 'start');
      }
      if (gesture.mode === 'drag') {
        const c = cellAt(e.clientX, e.clientY, true);   // floor under the finger – a body in front must not steal the drop
        if (c && (c[0] !== gesture.last[0] || c[1] !== gesture.last[1])) { gesture.last = c; dragCb && dragCb(c[0], c[1], 'move'); }
      }
    } else {
      const pts = [...pointers.values()];
      const mx = pts.reduce((a, q) => a + q.x, 0) / pts.length, my = pts.reduce((a, q) => a + q.y, 0) / pts.length;
      view.yaw = clamp(gesture.yaw0 - (mx - gesture.mx0) * 0.25, -40, 40);
      view.tilt = clamp(gesture.tilt0 + (my - gesture.my0) * 0.15, -16, 18);
      if (gesture.mode === 'pinch' && pts.length === 2) {
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        view.zoom = clamp(gesture.zoom0 * d / Math.max(20, gesture.d0), 0.75, 2.6);
        // zoom toward the fingers: the board point under the pinch moves toward the screen centre (big boards on phones)
        if (gesture.fp) {
          const k = clamp((view.zoom - 1) / 1.6, 0, 1), lim = N / 2 - 0.5;
          view.tx = clamp(gesture.tx0 + (gesture.fp.x - gesture.tx0) * k, -lim, lim);
          view.tz = clamp(gesture.tz0 + (gesture.fp.z - gesture.tz0) * k, -lim, lim);
          if (view.zoom <= 1) { view.tx = 0; view.tz = 0; }
        }
      }
    }
  }
  function onUp(e) {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p || !gesture) return;
    if (gesture.mode === 'tap' && gesture.id === e.pointerId) {
      const c = cellAt(e.clientX, e.clientY) || gesture.cell;
      const fl = cellAt(e.clientX, e.clientY, true);
      if (c && tapCb && busy !== 'win') tapCb(c[0], c[1], fl);
      gesture = null;
    } else if (gesture.mode === 'drag' && gesture.id === e.pointerId) {
      dragCb && dragCb(gesture.last[0], gesture.last[1], 'end');
      gesture = null;
    } else if (pointers.size === 0) gesture = null;
  }
  function hover(e) {
    if (e.pointerType !== 'mouse' || !level) return;
    const c = cellAt(e.clientX, e.clientY);
    highlightCells(c ? [c] : [], 'hover');
    canvas.style.cursor = c ? 'pointer' : 'default';
  }
  function onWheel(e) {
    e.preventDefault();
    const z0 = view.zoom;
    view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.0012), 0.75, 2.6);
    const fp = floorPoint(e.clientX, e.clientY), lim = N / 2 - 0.5;
    if (view.zoom <= 1) { view.tx = 0; view.tz = 0; }
    else if (fp && view.zoom > z0) { const k = 1 - z0 / view.zoom; view.tx = clamp(view.tx + (fp.x - view.tx) * k, -lim, lim); view.tz = clamp(view.tz + (fp.z - view.tz) * k, -lim, lim); }
  }
  const onCtx = (e) => e.preventDefault();
  const onLeave = () => highlightCells([], 'hover');
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onCtx);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(container); else window.addEventListener('resize', resize);

  // ------------------------------------------------------------------ co-op ghosts [COOP]
  // setGhosts(list, marks): list = [{id, r, c, color, owner}] other players' pieces → translucent, tinted copies (smaller, offset
  // inside the cell so several fit); marks = [{id, r, c, ok, colors}] → a screen-space ✓ / ❓ badge above MY piece on that cell.
  let ghostWant = new Map(), ghostMarks = [];
  async function makeGhost(id, color) {
    const root = new THREE.Group(), col = new THREE.Color(color), mats = [], geos = [];
    const mk = () => { const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, roughness: 0.7, transparent: true, opacity: 0.5, depthWrite: false }); mats.push(m); return m; };
    let mixer = null;
    if (id === 'T') {
      const g = new THREE.OctahedronGeometry(0.17); geos.push(g);
      const m = new THREE.Mesh(g, mk()); m.position.y = 0.32; m.scale.y = 1.3; root.add(m);
    } else {
      const s = ((level && level.suspects) || []).find((x) => x.id === id);
      const ch = CHARACTERS[(s && s.charKey) || 'char0'] || CHARACTERS.char0;
      const src = await loadChar(ch.model);
      const model = SkeletonUtils.clone(src); model.scale.setScalar(CHAR_SCALE * 0.8);
      model.traverse((o) => { if (o.isMesh) { o.material = mk(); o.castShadow = false; o.receiveShadow = false; o.renderOrder = 3; } });
      if (CLIPS && CLIPS[ANIMS.idle]) { mixer = new THREE.AnimationMixer(model); mixer.clipAction(CLIPS[ANIMS.idle]).play(); mixer.setTime(0.4); }
      root.add(model);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.21, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.014; ring.renderOrder = 2; root.add(ring); geos.push(ring.geometry); mats.push(ring.material);
    return { root, mats, geos, color, mixer };
  }
  function dropGhost(g) {
    ghostGroup.remove(g.root);
    if (g.mixer) g.mixer.stopAllAction();
    for (const m of g.mats) m.dispose();
    for (const x of g.geos) x.dispose();
  }
  function layoutGhosts() {
    const byCell = new Map();
    for (const [k, w] of ghostWant) { const ck = key(w.r, w.c); if (!byCell.has(ck)) byCell.set(ck, []); byCell.get(ck).push(k); }
    for (const [ck, keys] of byCell) {
      const [r, c] = ck.split(',').map(Number);
      const mineThere = Object.values(placement).some((v) => v && v[0] === r && v[1] === c);
      const y = standInfo(r, c).y;
      keys.sort();
      keys.forEach((k, i) => {
        const g = ghosts.get(k); if (!g || g === 'loading') return;
        const n = keys.length + (mineThere ? 1 : 0), j = i + (mineThere ? 1 : 0);
        const rad = n > 1 ? 0.27 : 0, a = -Math.PI * 0.75 + (j / n) * Math.PI * 2;
        g.root.position.set(cellX(c) + Math.cos(a) * rad, y, cellZ(r) + Math.sin(a) * rad);
        g.root.visible = true;
      });
    }
  }
  function setGhosts(list, marks) {
    ghostWant = new Map();
    for (const g of list || []) ghostWant.set(`${g.owner}|${g.id}`, g);
    for (const [k, g] of ghosts) if (g !== 'loading' && (!ghostWant.has(k) || ghostWant.get(k).color !== g.color)) { dropGhost(g); ghosts.delete(k); }
    for (const [k, w] of ghostWant) {
      if (ghosts.has(k)) continue;
      ghosts.set(k, 'loading');
      const lv = level;
      makeGhost(w.id, w.color).then((g) => {
        if (level !== lv || !ghostWant.has(k) || ghostWant.get(k).color !== w.color) { ghosts.delete(k); dropGhost(g); if (ghostWant.has(k) && level === lv) setGhosts([...ghostWant.values()], null); return; }
        ghosts.set(k, g); g.root.visible = false; ghostGroup.add(g.root); layoutGhosts();
      }).catch(() => ghosts.delete(k));
    }
    layoutGhosts();
    if (marks) {
      for (const m of ghostMarks) m.el.remove();
      ghostMarks = marks.map((m) => {
        const el = document.createElement('span');
        el.className = 'gh-mark ' + (m.ok ? 'ok' : 'no');
        el.innerHTML = (m.ok ? '✓' : '❓') + (m.colors || []).map((cc) => `<i style="background:${cc}"></i>`).join('');
        tagLayer.appendChild(el);
        return { ...m, el };
      });
    }
  }
  function clearGhosts() {
    for (const g of ghosts.values()) if (g !== 'loading') dropGhost(g);
    ghosts.clear(); ghostWant = new Map();
    for (const m of ghostMarks) m.el.remove(); ghostMarks = [];
  }
  const _gv = new THREE.Vector3();
  function updateGhostMarks() {
    if (!ghostMarks.length) return;
    const hide = !!view.focus;
    for (const m of ghostMarks) {
      if (hide) { m.el.hidden = true; continue; }
      m.el.hidden = false;
      _gv.set(cellX(m.c), standInfo(m.r, m.c).y + 1.05, cellZ(m.r)).project(camera);
      const x = (_gv.x + 1) / 2 * container.clientWidth, y = (1 - _gv.y) / 2 * container.clientHeight;
      m.el.style.transform = `translate(${Math.round(x - m.el.offsetWidth / 2)}px, ${Math.round(y - m.el.offsetHeight / 2)}px)`;
    }
  }

  // ------------------------------------------------------------------ loop
  const clock = new THREE.Clock();
  let raf = 0, alive = true, time = 0;
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    time += dt;
    for (const it of items.values()) if (it && it.root) {
      updateItem(it, dt, time);
      if (it.alert) { it.alert.userData.t += dt; it.alert.scale.setScalar(0.32 * Math.min(1, easeOutBack(Math.min(1, it.alert.userData.t * 2.5)))); it.alert.position.y = 1.15 + it.baseY + Math.sin(time * 5) * 0.04; }
    }
    for (const f of cellFurn.values()) if (f.tall && f.mats) {
      const tgt = f.target ?? 1; if (Math.abs(f.fade - tgt) > 0.005) { f.fade = damp(f.fade, tgt, 8, dt); for (const m of f.mats) { m.opacity = f.fade; m.depthWrite = f.fade > 0.95; } }
    }
    for (const tk of ticks) tk(time);
    updateMarks(dt); updateHighlights(dt, time); updatePuffs(dt); updateConfetti(dt);
    updateCamera(dt);
    renderer.render(scene, camera);
    updateTags();
    updateEdges();
    updateGhostMarks();
  }

  applyQuality();
  resize();
  frame();

  // ------------------------------------------------------------------ portraits (fallback when the WebP is missing)
  async function renderPortrait(charKey, size = 256) {
    const ch = CHARACTERS[charKey] || CHARACTERS.char0;
    const [src, clips] = await Promise.all([loadChar(ch.model), animPromise]);
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(size, size); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    const sc = new THREE.Scene(); sc.environment = envTex;
    sc.add(new THREE.HemisphereLight('#ffffff', '#8a7a5a', 1.6)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(1, 2, 3); sc.add(d);
    const m = SkeletonUtils.clone(src); m.scale.setScalar(CHAR_SCALE); sc.add(m);
    const mx = new THREE.AnimationMixer(m); if (clips[ANIMS.idle]) { mx.clipAction(clips[ANIMS.idle]).play(); mx.setTime(0.5); }
    m.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(m); const hgt = Math.max(0.3, bb.max.y - bb.min.y);
    const fy = bb.min.y + hgt * 0.74, cam = new THREE.PerspectiveCamera(24, 1, 0.05, 20); cam.position.set(0.06 * hgt, fy + hgt * 0.1, hgt * 1.75); cam.lookAt(0, fy, 0);
    r.render(sc, cam);
    const url = r.domElement.toDataURL('image/png');
    r.dispose();
    return url;
  }

  // ------------------------------------------------------------------ api
  const api = {
    THREE, scene, camera, renderer,
    loadLevel,
    /** warm the caches for a level (its characters' models) in the background – e.g. the next level from the map */
    preloadLevel(lv) {
      if (!lv) return Promise.resolve();
      const models = (lv.suspects || []).map((x) => (CHARACTERS[x.charKey] || CHARACTERS.char0).model);
      return Promise.all([furnPromise, animPromise, loadAreaFurn(lv.area).catch(() => null), ...models.map((m) => loadChar(m).catch(() => null))]).catch(() => null);
    },
    setPlacement: (m) => { setPlacement(m).then(layoutGhosts); },
    setGhosts,
    setMarks,
    highlightCells,
    setSelected(id) { selectedId = id || null; },
    onCellTap(cb) { tapCb = cb; },
    onCellDrag(cb) { dragCb = cb; },
    playWin, playWrong,
    project(r, c, y = 0) {
      const v = new THREE.Vector3(cellX(c), y, cellZ(r)).project(camera);
      return { x: (v.x + 1) / 2 * container.clientWidth, y: (1 - v.y) / 2 * container.clientHeight };
    },
    cellAt,
    setLabels(on) { labelsOn = !!on; labels.forEach((l) => { l.el.hidden = !labelsOn; }); },
    resetView() { resetView(); },
    resize,
    setQuality(q) { quality = q === 'low' ? 'low' : 'high'; applyQuality(); resize(); },
    get quality() { return quality; },
    renderPortrait,
    destroy() {
      alive = false; cancelAnimationFrame(raf);
      ro ? ro.disconnect() : window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('contextmenu', onCtx);
      clearLevel();
      renderer.dispose(); pmrem.dispose(); envTex.dispose();
      for (const t of texCache.values()) t.dispose();
      canvas.remove(); tagLayer.remove();
    },
  };
  if (opts.debug) window.__mysteryScene = api;
  return api;
}
