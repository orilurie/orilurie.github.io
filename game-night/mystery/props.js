// "מי עשה את זה?" – procedural low-poly props [ASSETS+SCENE]
// Things the CC0 packs do not have (grandfather clock, piano, harp, globe, beach umbrella, sand castle…).
// Built from three.js primitives in the same flat-shaded low-poly style as the Quaternius models.
// Every builder returns an Object3D that fits one cell (1×1), stands on y=0 and faces +z (south).
//   buildProp(THREE, name, {node(key) → clone of a furniture.glb node | null, seed}) → Object3D | null

export function buildProp(THREE, name, ctx = {}) {
  const f = BUILDERS[name];
  if (!f) return null;
  const g = f(THREE, ctx);
  g.name = 'proc:' + name;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

const matCache = new Map();
function M(THREE, color, o = {}) {
  const key = color + JSON.stringify(o);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.78, metalness: o.m ?? 0, flatShading: o.flat ?? true,
      transparent: !!o.op, opacity: o.op ?? 1, emissive: o.e || '#000000', emissiveIntensity: o.ei ?? 1, side: o.ds ? THREE.DoubleSide : THREE.FrontSide });
    matCache.set(key, m);
  }
  return m;
}
function box(THREE, w, h, d, color, x = 0, y = 0, z = 0, o) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(THREE, color, o));
  m.position.set(x, y + h / 2, z);
  return m;
}
function cyl(THREE, rt, rb, h, color, seg = 8, x = 0, y = 0, z = 0, o) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), M(THREE, color, o));
  m.position.set(x, y + h / 2, z);
  return m;
}
function canvasTex(THREE, w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const texCache = new Map();
/** Cached materials/textures shared between props – the scene must not dispose these. */
export function sharedPropResources() { return [...matCache.values(), ...texCache.values()]; }
function cachedTex(key, make) { let t = texCache.get(key); if (!t) { t = make(); texCache.set(key, t); } return t; }

/** [EXPAND] extra builders (props2.js) register here; helpers are shared so they match this file's style. */
export function registerProps(b) { Object.assign(BUILDERS, b); }
export const PROP_HELPERS = { M: (...a) => M(...a), box: (...a) => box(...a), cyl: (...a) => cyl(...a), canvasTex: (...a) => canvasTex(...a), cachedTex: (...a) => cachedTex(...a) };

const BUILDERS = {
  clock(THREE) {
    const g = new THREE.Group();
    const wood = '#6b4228', dark = '#4a2c1a';
    g.add(box(THREE, 0.42, 0.08, 0.3, dark));
    g.add(box(THREE, 0.34, 0.7, 0.24, wood, 0, 0.08));
    g.add(box(THREE, 0.4, 0.3, 0.28, wood, 0, 0.78));
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.25, 0.14, 4, 1), M(THREE, dark));
    roof.rotation.y = Math.PI / 4; roof.scale.z = 0.75; roof.position.y = 1.15; g.add(roof);
    const faceTex = cachedTex('clockface', () => canvasTex(THREE, 128, 128, (x, w) => {
      x.fillStyle = '#fbf3df'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
      x.strokeStyle = '#3a2a1a'; x.lineWidth = 6; x.stroke();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.fillStyle = '#3a2a1a'; x.fillRect(64 + Math.sin(a) * 48 - 3, 64 - Math.cos(a) * 48 - 3, 6, 6); }
      x.lineCap = 'round'; x.lineWidth = 7; x.beginPath(); x.moveTo(64, 64); x.lineTo(64, 28); x.stroke();
      x.lineWidth = 5; x.beginPath(); x.moveTo(64, 64); x.lineTo(92, 74); x.stroke();
    }));
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.6 }));
    face.position.set(0, 0.93, 0.142); g.add(face);
    // pendulum window + swinging pendulum
    g.add(box(THREE, 0.22, 0.46, 0.01, '#2c1a10', 0, 0.2, 0.121));
    const pend = new THREE.Group(); pend.position.set(0, 0.64, 0.13);
    const rod = box(THREE, 0.015, 0.34, 0.01, '#d4af37', 0, -0.34, 0, { m: 0.8, r: 0.3 });
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 16), M(THREE, '#e8c24a', { m: 0.8, r: 0.3 }));
    bob.rotation.x = Math.PI / 2; bob.position.y = -0.36;
    pend.add(rod, bob); g.add(pend);
    g.userData.tick = (t) => { pend.rotation.z = Math.sin(t * 3.1) * 0.28; };
    return g;
  },

  flowerbed(THREE, ctx) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.86, 0.12, 0.86, '#8a5a3b'));
    g.add(box(THREE, 0.78, 0.13, 0.78, '#5b3b26', 0, 0.0));
    const keys = ['flower_r', 'flower_y', 'flower_p'];
    let i = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const n = ctx.node && ctx.node(keys[(i++ + (a + 2) * 7) % 3]);
      if (!n) continue;
      n.position.set(a * 0.24 + (b % 2) * 0.03, 0.13, b * 0.24); n.scale.multiplyScalar(0.85 + ((a * 3 + b * 5 + 9) % 4) * 0.08);
      n.rotation.y = (a + b) * 1.3; g.add(n);
    }
    return g;
  },

  sewing(THREE) {
    const g = new THREE.Group();
    // little table
    g.add(box(THREE, 0.7, 0.04, 0.46, '#a8744a', 0, 0.42));
    for (const [x, z] of [[-0.31, -0.19], [0.31, -0.19], [-0.31, 0.19], [0.31, 0.19]]) g.add(box(THREE, 0.04, 0.42, 0.04, '#7a5235', x, 0, z));
    // machine
    const body = '#2f5f73';
    g.add(box(THREE, 0.42, 0.05, 0.2, body, 0, 0.46));
    g.add(box(THREE, 0.08, 0.2, 0.14, body, 0.15, 0.51));
    g.add(box(THREE, 0.34, 0.07, 0.12, body, 0.0, 0.69));
    g.add(box(THREE, 0.04, 0.1, 0.04, '#cfd6da', -0.15, 0.6, 0, { m: 0.7, r: 0.3 }));
    const wheel = cyl(THREE, 0.06, 0.06, 0.03, '#cfd6da', 12, 0, 0, 0, { m: 0.6, r: 0.35 });
    wheel.rotation.z = Math.PI / 2; wheel.position.set(0.23, 0.62, 0); g.add(wheel);
    // fabric + spool
    g.add(box(THREE, 0.26, 0.01, 0.2, '#e57373', -0.18, 0.46, 0.08));
    g.add(cyl(THREE, 0.03, 0.03, 0.06, '#ffca28', 8, 0.27, 0.46, 0.12));
    return g;
  },

  piano(THREE) {
    const g = new THREE.Group();
    const c = '#2b2230', c2 = '#3a2f40';
    g.add(box(THREE, 0.86, 0.72, 0.3, c, 0, 0, -0.14));
    g.add(box(THREE, 0.86, 0.06, 0.24, c2, 0, 0.4, 0.1));             // key bed
    const keyTex = cachedTex('keys', () => canvasTex(THREE, 256, 32, (x, w, h) => {
      x.fillStyle = '#fbfaf5'; x.fillRect(0, 0, w, h);
      const n = 21; for (let i = 0; i < n; i++) { x.fillStyle = '#9b958c'; x.fillRect(i * w / n, 0, 1.5, h); }
      for (let i = 0; i < n - 1; i++) { if ([2, 6, 9, 13, 16, 20].includes(i % 21) && i % 7 !== 2) continue; if (i % 7 === 2 || i % 7 === 6) continue; x.fillStyle = '#1d1a20'; x.fillRect((i + 0.65) * w / n, 0, w / n * 0.7, h * 0.62); }
    }));
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.16), new THREE.MeshStandardMaterial({ map: keyTex, roughness: 0.4 }));
    keys.rotation.x = -Math.PI / 2; keys.position.set(0, 0.461, 0.12); g.add(keys);
    for (const x of [-0.4, 0.4]) g.add(box(THREE, 0.05, 0.4, 0.06, c, x, 0, 0.17));
    g.add(box(THREE, 0.5, 0.18, 0.02, '#e9dcc0', 0, 0.55, 0.01));      // music sheet
    // stool
    g.add(box(THREE, 0.4, 0.05, 0.18, '#7b2d3a', 0, 0.26, 0.36));
    for (const x of [-0.17, 0.17]) g.add(box(THREE, 0.04, 0.26, 0.14, c, x, 0, 0.36));
    return g;
  },

  pedestal(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.5, 0.06, 0.5, '#bdb5a8'));
    g.add(box(THREE, 0.4, 0.12, 0.4, '#d7d0c4', 0, 0.06));
    g.add(box(THREE, 0.46, 0.04, 0.46, '#bdb5a8', 0, 0.18));
    return g;
  },

  globe(THREE) {
    const g = new THREE.Group();
    const wood = '#7a4b2c';
    g.add(cyl(THREE, 0.16, 0.2, 0.05, wood, 10));
    g.add(cyl(THREE, 0.03, 0.04, 0.34, wood, 8, 0, 0.05));
    const tex = cachedTex('globe', () => canvasTex(THREE, 256, 128, (x, w, h) => {
      x.fillStyle = '#5aa9d6'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#8bc34a';
      const blobs = [[40, 40, 26, 18], [70, 78, 16, 26], [130, 38, 30, 16], [150, 70, 18, 22], [200, 50, 24, 20], [215, 95, 14, 10], [100, 110, 40, 8]];
      for (const [cx, cy, rx, ry] of blobs) { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0.4, 0, 7); x.fill(); }
      x.fillStyle = '#e9f4f8'; x.fillRect(0, 0, w, 7); x.fillRect(0, h - 7, w, 7);
    }));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 14), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }));
    ball.position.y = 0.62; ball.rotation.z = 0.4; g.add(ball);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 6, 32, Math.PI * 1.3), M(THREE, '#d4af37', { m: 0.8, r: 0.3 }));
    ring.position.y = 0.62; ring.rotation.set(0, Math.PI / 2, 0.4 + Math.PI * 0.85); g.add(ring);
    g.userData.tick = (t) => { ball.rotation.y = t * 0.4; };
    return g;
  },

  harp(THREE) {
    const g = new THREE.Group();
    const gold = M(THREE, '#d8a93a', { m: 0.6, r: 0.35 });
    g.add(box(THREE, 0.32, 0.06, 0.22, '#7a4b2c'));
    // column + neck (curved) + soundboard
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.95, 8), gold); col.position.set(-0.13, 0.5, 0); g.add(col);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.13, 0.98, 0), new THREE.Vector3(0.05, 1.02, 0), new THREE.Vector3(0.17, 0.82, 0));
    const neck = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.03, 6), gold); g.add(neck);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.09), M(THREE, '#a0663a'));
    board.position.set(0.05, 0.44, 0); board.rotation.z = 0.39; g.add(board);
    const sMat = new THREE.MeshBasicMaterial({ color: '#f6efe0' });
    for (let i = 0; i < 7; i++) {
      const x = -0.1 + i * 0.038, top = 0.98 - i * 0.01 - Math.max(0, (x - 0.02)) * 1.3;
      const bot = 0.1 + (x + 0.13) * 1.6;
      if (top - bot < 0.05) continue;
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.006, top - bot, 0.006), sMat); s.position.set(x, (top + bot) / 2, 0); g.add(s);
    }
    return g;
  },

  fire(THREE) {
    const g = new THREE.Group();
    const flames = [];
    const cols = ['#ff7a1a', '#ffb02e', '#ffd95a'];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.07 - i * 0.015, 0.2 - i * 0.04, 6), new THREE.MeshBasicMaterial({ color: cols[i], transparent: true, opacity: 0.92 }));
      m.position.set((i - 1) * 0.07, 0.1, 0); g.add(m); flames.push(m);
    }
    const light = new THREE.PointLight('#ff9a3c', 0.6, 1.6, 2); light.position.set(0, 0.2, 0.15); g.add(light);
    g.userData.tick = (t) => {
      flames.forEach((m, i) => { const k = 1 + Math.sin(t * (9 + i * 3) + i) * 0.15; m.scale.set(1, k, 1); });
      light.intensity = 0.5 + Math.sin(t * 13) * 0.12;
    };
    g.userData.light = light;
    return g;
  },

  umbrella(THREE) {
    const g = new THREE.Group();
    g.add(cyl(THREE, 0.1, 0.12, 0.04, '#e9e2d0', 8));
    g.add(cyl(THREE, 0.018, 0.018, 1.0, '#f4f1ea', 6, 0, 0.02));
    const seg = 8, canopy = new THREE.Group();
    for (let i = 0; i < seg; i++) {
      const geo = new THREE.ConeGeometry(0.5, 0.22, seg, 1, true, (i / seg) * Math.PI * 2, Math.PI * 2 / seg);
      const m = new THREE.Mesh(geo, M(THREE, i % 2 ? '#ffffff' : '#ff5a5f', { ds: true }));
      canopy.add(m);
    }
    canopy.position.y = 1.0; g.add(canopy);
    g.add(cyl(THREE, 0.03, 0.03, 0.05, '#ff5a5f', 6, 0, 1.1));
    g.position.x = 0;
    return g;
  },

  sandcastle(THREE) {
    const g = new THREE.Group();
    const sand = '#e8c98a', sand2 = '#d9b672';
    g.add(box(THREE, 0.62, 0.16, 0.62, sand));
    for (const [x, z] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) {
      g.add(cyl(THREE, 0.09, 0.1, 0.3, sand2, 8, x, 0, z));
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.12, 8), M(THREE, sand)); c.position.set(x, 0.36, z); g.add(c);
    }
    g.add(cyl(THREE, 0.13, 0.15, 0.34, sand, 8, 0, 0.16));
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.16, 8), M(THREE, sand2)); top.position.y = 0.58; g.add(top);
    g.add(box(THREE, 0.008, 0.18, 0.008, '#8d6e63', 0, 0.62));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), M(THREE, '#ff5a5f', { ds: true })); flag.position.set(0.05, 0.76, 0); g.add(flag);
    g.add(box(THREE, 0.12, 0.1, 0.02, '#c9a060', 0, 0.0, 0.31));
    // bucket
    g.add(cyl(THREE, 0.07, 0.05, 0.1, '#42a5f5', 8, 0.34, 0, 0.34));
    g.userData.tick = (t) => { flag.rotation.y = Math.sin(t * 4) * 0.3; };
    return g;
  },

  surfboard(THREE) {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.42); shape.quadraticCurveTo(0.16, -0.3, 0.14, 0.1); shape.quadraticCurveTo(0.1, 0.4, 0, 0.46);
    shape.quadraticCurveTo(-0.1, 0.4, -0.14, 0.1); shape.quadraticCurveTo(-0.16, -0.3, 0, -0.42);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 8 });
    const tex = cachedTex('surf', () => canvasTex(THREE, 64, 128, (x, w, h) => {
      x.fillStyle = '#29b6f6'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff59d'; x.fillRect(0, h * 0.42, w, h * 0.12); x.fillStyle = '#ff7043'; x.fillRect(w * 0.46, 0, w * 0.08, h);
    }));
    geo.computeBoundingBox();
    const uv = geo.attributes.uv; const p = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + 0.17) / 0.34, (p.getY(i) + 0.44) / 0.92);
    const board = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
    board.rotation.x = -0.25; board.position.set(0, 0.47, -0.12); g.add(board);
    g.add(box(THREE, 0.5, 0.06, 0.1, '#8d6e63', 0, 0, -0.2));      // little rack
    g.add(box(THREE, 0.04, 0.2, 0.04, '#8d6e63', -0.2, 0, -0.2));
    g.add(box(THREE, 0.04, 0.2, 0.04, '#8d6e63', 0.2, 0, -0.2));
    return g;
  },

  toybox(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.62, 0.34, 0.42, '#ef6c6c'));
    g.add(box(THREE, 0.64, 0.04, 0.44, '#ffca28', 0, 0.34));
    const lid = box(THREE, 0.62, 0.04, 0.42, '#42a5f5'); lid.position.set(0, 0.55, -0.16); lid.rotation.x = -1.2; g.add(lid);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), M(THREE, '#66bb6a')); ball.position.set(-0.12, 0.42, 0.02); g.add(ball);
    g.add(box(THREE, 0.1, 0.1, 0.1, '#ffee58', 0.1, 0.34, 0.05));
    const bear = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M(THREE, '#a1887f')); b1.position.set(0, 0.07, 0); bear.add(b1);
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M(THREE, '#a1887f')); b2.position.set(0, 0.15, 0); bear.add(b2);
    bear.position.set(0.17, 0.34, -0.06); g.add(bear);
    return g;
  },

  sunbed(THREE) {
    const g = new THREE.Group();
    const frame = '#f5f5f5', pad = '#4fc3f7';
    g.add(box(THREE, 0.42, 0.04, 0.62, frame, 0, 0.14, 0.12));
    g.add(box(THREE, 0.38, 0.04, 0.56, pad, 0, 0.18, 0.12));
    const back = new THREE.Group();
    back.add(box(THREE, 0.42, 0.04, 0.34, frame, 0, 0, 0.17));
    back.add(box(THREE, 0.38, 0.04, 0.3, pad, 0, 0.04, 0.17));
    back.position.set(0, 0.16, -0.2); back.rotation.x = -0.75; g.add(back);
    for (const [x, z] of [[-0.18, -0.15], [0.18, -0.15], [-0.18, 0.4], [0.18, 0.4]]) g.add(box(THREE, 0.04, 0.14, 0.04, frame, x, 0, z));
    return g;
  },

  towel(THREE, ctx) {
    const g = new THREE.Group();
    const cols = [['#ff7043', '#ffffff'], ['#29b6f6', '#fff59d'], ['#ab47bc', '#ffffff']][(ctx.seed || 0) % 3];
    const tex = canvasTex(THREE, 64, 128, (x, w, h) => {
      for (let i = 0; i < 8; i++) { x.fillStyle = cols[i % 2]; x.fillRect(0, i * h / 8, w, h / 8 + 1); }
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.82), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    m.position.y = 0.006; m.rotation.y = 0.08; g.add(m);
    return g;
  },

  hammock(THREE) {
    const g = new THREE.Group();
    const post = '#8d6e63';
    g.add(box(THREE, 0.06, 0.62, 0.06, post, 0, 0, -0.42));
    g.add(box(THREE, 0.06, 0.62, 0.06, post, 0, 0, 0.42));
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.52, -0.4), new THREE.Vector3(0, 0.0, 0), new THREE.Vector3(0, 0.52, 0.4));
    const pts = curve.getPoints(12);
    const geo = new THREE.BufferGeometry(); const pos = [], idx = [];
    pts.forEach((p, i) => { pos.push(-0.2, p.y, p.z, 0.2, p.y, p.z); if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const tex = cachedTex('hammock', () => canvasTex(THREE, 64, 64, (x, w, h) => { for (let i = 0; i < 6; i++) { x.fillStyle = ['#ff8a65', '#fff176', '#4dd0e1'][i % 3]; x.fillRect(i * w / 6, 0, w / 6 + 1, h); } }));
    const uvs = []; pts.forEach((p, i) => { uvs.push(0, i / 12, 1, i / 12); }); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }));
    g.add(cloth);
    g.userData.tick = (t) => { cloth.rotation.z = Math.sin(t * 1.3) * 0.05; };
    return g;
  },

  rockers(THREE) {
    const g = new THREE.Group();
    for (const x of [-0.12, 0.12]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.05, -0.28), new THREE.Vector3(x, -0.02, 0), new THREE.Vector3(x, 0.05, 0.28));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.018, 5), M(THREE, '#5d4030')));
    }
    g.position.y = 0.02;
    return g;
  },

  cookiejar(THREE, ctx) {
    const g = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0, depthWrite: false });
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.32, 16, 1, true), glass); jar.position.y = 0.17; g.add(jar);
    g.add(cyl(THREE, 0.15, 0.15, 0.015, '#dff3ff', 16, 0, 0.0, 0, { op: 0.5 }));
    g.add(cyl(THREE, 0.17, 0.17, 0.05, '#e57373', 16, 0, 0.33));
    g.add(cyl(THREE, 0.05, 0.06, 0.05, '#ef9a9a', 10, 0, 0.38));
    for (let i = 0; i < 7; i++) {
      const n = ctx.node && ctx.node(i % 2 ? 'cookie' : 'cookie2');
      if (!n) continue;
      n.position.set(Math.sin(i * 2.1) * 0.06, 0.02 + i * 0.035, Math.cos(i * 2.1) * 0.05); n.rotation.set(0.3 * Math.sin(i), i, 0.3 * Math.cos(i * 1.7));
      g.add(n);
    }
    return g;
  },

  diamond(THREE) {
    const g = new THREE.Group();
    // brilliant-ish cut: lathe profile, flat shaded
    const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.2, 0.2), new THREE.Vector2(0.17, 0.25), new THREE.Vector2(0.1, 0.28), new THREE.Vector2(0.001, 0.28)];
    const gem = new THREE.Mesh(new THREE.LatheGeometry(pts, 8), new THREE.MeshStandardMaterial({ color: '#7fd3ff', roughness: 0.05, metalness: 0.1, flatShading: true, emissive: '#1a5f9a', emissiveIntensity: 0.35, transparent: true, opacity: 0.92 }));
    gem.position.y = 0.16; g.add(gem);
    // velvet cushion
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34, 2, 1, 2), M(THREE, '#8e24aa', { flat: false }));
    cushion.position.y = 0.04; g.add(cushion);
    g.userData.spin = gem;
    return g;
  },

  pearl(THREE) {
    const g = new THREE.Group();
    const shellMat = M(THREE, '#f3d9e6', { r: 0.5 });
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellMat);
    lower.scale.y = 0.45; lower.position.y = 0.09; g.add(lower);
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
    upper.scale.y = 0.45; upper.position.set(0, 0.09, -0.2); upper.rotation.x = -1.0; upper.geometry.translate(0, 0, 0.2); g.add(upper);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshStandardMaterial({ color: '#fffaf4', roughness: 0.15, metalness: 0.25, emissive: '#ffe9f5', emissiveIntensity: 0.2 }));
    pearl.position.y = 0.13; g.add(pearl);
    return g;
  },

  shell(THREE) {
    // a golden clam shell, opened like a treasure box, with a big shiny pearl inside (faceted = scallop ribs)
    const g = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: '#f5bd2e', metalness: 0.7, roughness: 0.3, flatShading: true, side: THREE.DoubleSide, emissive: '#5a3a00', emissiveIntensity: 0.35 });
    const geo = new THREE.SphereGeometry(0.25, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    const cup = new THREE.Mesh(geo, gold); cup.rotation.x = Math.PI; cup.scale.set(1, 0.5, 0.9); cup.position.y = 0.13; g.add(cup);
    const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.13, -0.22); lidPivot.rotation.x = -1.05; g.add(lidPivot);
    const lid = new THREE.Mesh(geo, gold); lid.scale.set(1, 0.45, 0.9); lid.position.z = 0.22; lidPivot.add(lid);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 22, 16), new THREE.MeshStandardMaterial({ color: '#fffaf4', roughness: 0.12, metalness: 0.2, emissive: '#fff2d0', emissiveIntensity: 0.5 }));
    pearl.position.set(0, 0.17, 0.01); g.add(pearl);
    return g;
  },

  books(THREE, ctx) {
    // rows of books for the bookcase (Bookcase_2 shelves: tuned from the rendered model)
    const g = new THREE.Group();
    const cols = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#16a085', '#d35400'];
    let k = ctx.seed || 3;
    const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    for (const y of [0.1, 0.4, 0.68]) {
      let x = -0.27;
      while (x < 0.25) {
        const w = 0.035 + rnd() * 0.03, h = 0.14 + rnd() * 0.08;
        if (rnd() < 0.12) { x += w + 0.04; continue; }
        const b = box(THREE, w, h, 0.12, cols[Math.floor(rnd() * cols.length)], x + w / 2, y, 0.0);
        b.rotation.z = rnd() < 0.1 ? 0.2 : 0; g.add(b); x += w + 0.004;
      }
    }
    return g;
  },
};
