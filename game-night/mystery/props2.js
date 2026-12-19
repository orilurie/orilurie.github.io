// "מי עשה את זה?" – procedural props for the 7 extra areas [EXPAND]
// Same contract as props.js: each builder returns an Object3D that fits one cell, stands on y=0, faces +z (south).
// Registered into props.js' builder table (registerProps), so 'proc:<name>' parts in manifest.js just work.
import { registerProps, PROP_HELPERS } from './props.js?v=70';

const { M, box, cyl, canvasTex, cachedTex } = PROP_HELPERS;
const GOLD = (THREE) => M(THREE, '#f2bf3a', { m: 0.75, r: 0.28, e: '#5a3a00', ei: 0.35 });

function gem(THREE, color, emissive, cushion) {
  const g = new THREE.Group();
  const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(0.17, 0.17), new THREE.Vector2(0.15, 0.23), new THREE.Vector2(0.08, 0.27), new THREE.Vector2(0.001, 0.27)];
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 7), new THREE.MeshStandardMaterial({ color, roughness: 0.05, metalness: 0.1, flatShading: true, emissive, emissiveIntensity: 0.45, transparent: true, opacity: 0.93 }));
  m.position.y = 0.16; g.add(m);
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34, 2, 1, 2), M(THREE, cushion, { flat: false }));
  c.position.y = 0.04; g.add(c);
  g.userData.spin = m;
  return g;
}
function egg(THREE, mat, spots) {
  const g = new THREE.Group();
  const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), mat);
  e.scale.set(1, 1.3, 1); e.position.y = 0.2; g.add(e);
  if (spots) for (let i = 0; i < 9; i++) {
    const a = i * 2.4, y = 0.12 + (i % 4) * 0.045;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), M(THREE, spots));
    const rr = 0.13 * Math.sqrt(Math.max(0.05, 1 - ((y - 0.2) / 0.17) ** 2));
    s.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr); s.scale.set(1, 1, 0.4); s.lookAt(0, y, 0); g.add(s);
  }
  // nest of straw
  const nest = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.05, 6, 14), M(THREE, '#c99a4b'));
  nest.rotation.x = Math.PI / 2; nest.position.y = 0.07; g.add(nest);
  return g;
}

const B = {
  // ------------------------------------------------------------ [CLARITY v70] icon-only builders (board sprites, mystery/tools)
  // Exaggerated shapes so a child names them at 40 px: park bench, tied burlap sack, glass display case.
  benchicon(THREE) {
    const g = new THREE.Group();
    const wood = '#c07a3e', iron = '#3b3634';
    for (const z of [-0.07, 0.01, 0.09]) g.add(box(THREE, 0.94, 0.035, 0.07, wood, 0, 0.25, z));
    const back = new THREE.Group();
    for (const y of [0.1, 0.22]) back.add(box(THREE, 0.94, 0.08, 0.03, wood, 0, y, 0));
    back.position.set(0, 0.27, -0.15); back.rotation.x = -0.18; g.add(back);
    for (const x of [-0.4, 0.4]) {
      g.add(box(THREE, 0.04, 0.25, 0.04, iron, x, 0, 0.11));
      g.add(box(THREE, 0.04, 0.6, 0.04, iron, x, 0, -0.15));
      g.add(box(THREE, 0.04, 0.035, 0.32, iron, x, 0.38, -0.01));
      g.add(box(THREE, 0.04, 0.13, 0.035, iron, x, 0.26, 0.12));
      g.add(box(THREE, 0.04, 0.03, 0.3, iron, x, 0.04, -0.02));
    }
    return g;
  },
  sackicon(THREE) {
    const g = new THREE.Group();
    const tex = cachedTex('burlap', () => canvasTex(THREE, 64, 64, (x, w, h) => {
      x.fillStyle = '#a8743c'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 4) { x.fillStyle = 'rgba(60,35,10,.4)'; x.fillRect(i, 0, 1, h); x.fillRect(0, i, w, 1); }
      for (let i = 0; i < 140; i++) { x.fillStyle = i % 2 ? 'rgba(240,200,140,.35)' : 'rgba(60,35,10,.35)'; x.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
    }));
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, flatShading: true });
    const prof = [[0.001, 0], [0.2, 0.005], [0.27, 0.04], [0.29, 0.14], [0.28, 0.3], [0.25, 0.42], [0.17, 0.52], [0.075, 0.58], [0.065, 0.62],
      [0.12, 0.66], [0.2, 0.74], [0.17, 0.79], [0.1, 0.76], [0.001, 0.72]].map(([r, y]) => new THREE.Vector2(r, y));
    const bag = new THREE.Mesh(new THREE.LatheGeometry(prof, 7), mat);
    bag.scale.set(1.15, 1, 0.85); g.add(bag);
    const rm = M(THREE, '#f3e2b0');
    const rope = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 6, 12), rm);
    rope.rotation.x = Math.PI / 2; rope.position.y = 0.61; g.add(rope);
    for (const [x, rz] of [[0.06, 0.45], [0.12, 0.2]]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 5), rm); e.position.set(x, 0.52, 0.09); e.rotation.z = rz; g.add(e); }
    g.rotation.z = 0.05;
    return g;
  },
  poticon(THREE) {   // steel cooking pot with soup, two handles, lid leaning on it
    const g = new THREE.Group();
    const steel = { m: 0.8, r: 0.3 };
    g.add(cyl(THREE, 0.3, 0.27, 0.42, '#c9d2d8', 16, 0, 0, 0, steel));
    g.add(cyl(THREE, 0.315, 0.315, 0.03, '#d7dee2', 16, 0, 0.41, 0, steel));
    g.add(cyl(THREE, 0.29, 0.29, 0.03, '#f07a2a', 16, 0, 0.42, 0, { e: '#5a2000', ei: 0.4 }));
    for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), M(THREE, ['#ffd54f', '#66bb6a', '#fff3e0'][i % 3])); b.position.set(Math.cos(i * 1.3) * 0.15, 0.45, Math.sin(i * 1.3) * 0.15); g.add(b); }
    for (const x of [-0.36, 0.36]) g.add(box(THREE, 0.1, 0.04, 0.08, '#37474f', x, 0.32));
    for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.06 - i * 0.012, 6, 4), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 })); st.position.set(0.18 + i * 0.05, 0.58 + i * 0.09, -0.12); g.add(st); }
    return g;
  },
  painticon(THREE) {   // framed picture (sun, hills, sky) standing on a small easel foot
    const g = new THREE.Group();
    const tex = cachedTex('paint', () => canvasTex(THREE, 96, 72, (x, w, h) => {
      x.fillStyle = '#7ec8f0'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(70, 20, 11, 0, 7); x.fill();
      x.fillStyle = '#4caf50'; x.beginPath(); x.ellipse(30, 78, 50, 34, 0, 0, 7); x.fill();
      x.fillStyle = '#2e7d32'; x.beginPath(); x.ellipse(82, 84, 44, 30, 0, 0, 7); x.fill();
      x.fillStyle = '#e53935'; x.fillRect(22, 40, 14, 12); x.fillStyle = '#8d4b2a'; x.beginPath(); x.moveTo(19, 41); x.lineTo(29, 32); x.lineTo(39, 41); x.fill();
    }));
    const W = 0.82, H = 0.62, y0 = 0.12;
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, H - 0.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    pic.position.set(0, y0 + H / 2, 0.021); g.add(pic);
    g.add(box(THREE, W, H, 0.04, '#7a4a22', 0, y0, 0));
    const gold = { m: 0.7, r: 0.3 }, f = 0.06;
    g.add(box(THREE, W, f, 0.06, '#e0a92e', 0, y0, 0.01, gold)); g.add(box(THREE, W, f, 0.06, '#e0a92e', 0, y0 + H - f, 0.01, gold));
    g.add(box(THREE, f, H, 0.06, '#e0a92e', -W / 2 + f / 2, y0, 0.01, gold)); g.add(box(THREE, f, H, 0.06, '#e0a92e', W / 2 - f / 2, y0, 0.01, gold));
    for (const x of [-0.28, 0.28]) g.add(box(THREE, 0.05, 0.14, 0.22, '#5d4037', x, 0, -0.02));
    return g;
  },
  bathicon(THREE) {   // white tub full of blue water and foam bubbles, chrome tap, gold feet
    const g = new THREE.Group();
    const w = '#fbfbfb', L = 0.92, D = 0.5;
    g.add(box(THREE, L - 0.04, 0.26, D - 0.04, w, 0, 0.06));
    g.add(box(THREE, L, 0.05, 0.05, w, 0, 0.3, D / 2 - 0.025)); g.add(box(THREE, L, 0.05, 0.05, w, 0, 0.3, -D / 2 + 0.025));
    g.add(box(THREE, 0.05, 0.05, D, w, L / 2 - 0.025, 0.3)); g.add(box(THREE, 0.05, 0.05, D, w, -L / 2 + 0.025, 0.3));
    g.add(box(THREE, L - 0.1, 0.02, D - 0.1, '#29a8e8', 0, 0.3, 0, { r: 0.2 }));
    for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (i % 3) * 0.012, 8, 6), M(THREE, '#ffffff', { flat: false })); b.position.set(-0.05 + (i % 5) * 0.08 - 0.12, 0.33, (i < 5 ? -0.07 : 0.07) + (i % 2) * 0.03); g.add(b); }
    g.add(box(THREE, 0.04, 0.16, 0.04, '#cfd8dc', -L / 2 + 0.06, 0.3, 0, { m: 0.8, r: 0.25 }));
    g.add(box(THREE, 0.12, 0.03, 0.03, '#cfd8dc', -L / 2 + 0.1, 0.44, 0, { m: 0.8, r: 0.25 }));
    for (const x of [-0.36, 0.36]) for (const z of [-0.17, 0.17]) g.add(box(THREE, 0.06, 0.07, 0.06, '#e0a92e', x, 0, z, { m: 0.7, r: 0.3 }));
    return g;
  },
  shelficon(THREE) {   // open light-wood shelf with coloured jars and plates (bookshelf = books)
    const g = new THREE.Group();
    const wood = '#d39a5c', W = 0.84, H = 0.9, D = 0.3;
    g.add(box(THREE, W, H, 0.03, '#b07a43', 0, 0, -D / 2));
    for (const x of [-W / 2, W / 2]) g.add(box(THREE, 0.04, H, D, wood, x, 0, 0));
    const ys = [0.02, 0.32, 0.6, H - 0.04];
    for (const y of ys) g.add(box(THREE, W, 0.04, D, wood, 0, y, 0));
    const cols = ['#e53935', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#1e88e5'];
    [0.06, 0.36].forEach((y, r) => { for (let i = 0; i < 3; i++) { const c = cols[(i + r * 3) % 6], x = -0.26 + i * 0.26;
      const jar = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), M(THREE, c, { flat: false, r: 0.4 })); jar.scale.set(1, 1.05, 1); jar.position.set(x, y + 0.12, 0.02); g.add(jar);
      g.add(cyl(THREE, 0.07, 0.07, 0.05, '#f5f5f5', 10, x, y + 0.22, 0.02)); } });
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14), M(THREE, '#ffffff')); p.rotation.x = Math.PI / 2 - 0.25; p.position.set(-0.24 + i * 0.24, 0.75, -0.06); g.add(p); }
    return g;
  },
  vaseicon(THREE) {   // tall blue-and-white amphora with handles on a low plinth (≠ cooking pot)
    const g = new THREE.Group();
    g.add(box(THREE, 0.44, 0.1, 0.44, '#e7dfcf'));
    const tex = cachedTex('vase', () => canvasTex(THREE, 64, 64, (x, w, h) => {
      x.fillStyle = '#1f5fae'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#f4f1e8'; x.fillRect(0, 20, w, 6); x.fillRect(0, 44, w, 4);
      for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(i * 16 + 8, 35, 4, 0, 7); x.fill(); }
      x.fillStyle = '#f2bf3a'; x.fillRect(0, 2, w, 3); x.fillRect(0, 58, w, 3);
    }));
    const pts = [[0.001, 0], [0.1, 0], [0.11, 0.03], [0.2, 0.18], [0.22, 0.3], [0.17, 0.46], [0.09, 0.56], [0.08, 0.64], [0.13, 0.7], [0.12, 0.72], [0.001, 0.71]].map(([r, y]) => new THREE.Vector2(r, y));
    const v = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.05 }));
    v.position.y = 0.1; g.add(v);
    for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 10, Math.PI), M(THREE, '#1f5fae')); h.rotation.z = sx * Math.PI / 2; h.position.set(sx * 0.12, 0.68, 0); g.add(h); }
    return g;
  },
  wellicon(THREE) {   // round stone well with blue water, two posts, little red roof, bucket
    const g = new THREE.Group();
    const tex = cachedTex('wellstone', () => canvasTex(THREE, 64, 32, (x, w, h) => {
      x.fillStyle = '#8f8a84'; x.fillRect(0, 0, w, h); x.fillStyle = '#b9b3aa';
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) x.fillRect(c * 11 + (r % 2) * 5 + 1, r * 8 + 1, 9, 6);
    }));
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(3, 1);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.32, 20, 1, true), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }));
    ring.position.y = 0.16; g.add(ring);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 24), M(THREE, '#a39d95')); rim.rotation.x = Math.PI / 2; rim.position.y = 0.32; g.add(rim);
    g.add(cyl(THREE, 0.32, 0.32, 0.02, '#2b9be0', 20, 0, 0.24, 0, { r: 0.2 }));
    for (const x of [-0.3, 0.3]) g.add(box(THREE, 0.05, 0.62, 0.05, '#7a4a22', x, 0.3, 0));
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6), M(THREE, '#5d4037')); axle.rotation.z = Math.PI / 2; axle.position.y = 0.72; g.add(axle);
    for (const s of [-1, 1]) { const r = box(THREE, 0.78, 0.04, 0.32, '#c0392b', 0, 0, 0); r.position.set(0, 0.9, s * 0.12); r.rotation.x = s * 0.55; g.add(r); }
    g.add(box(THREE, 0.008, 0.18, 0.008, '#c8b48a', 0, 0.54, 0));
    g.add(cyl(THREE, 0.06, 0.05, 0.1, '#8d6e63', 8, 0, 0.45, 0));
    return g;
  },
  vitrineicon(THREE, ctx) {
    const g = new THREE.Group();
    const wood = '#5d4636', frame = '#2e3b46';
    g.add(box(THREE, 0.5, 0.24, 0.5, wood));
    g.add(box(THREE, 0.62, 0.05, 0.62, '#7a5a42', 0, 0.24));
    const H = 0.6, W = 0.6, y0 = 0.29;
    g.add(box(THREE, W, 0.02, W, '#e9e4da', 0, y0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W, H, W), new THREE.MeshStandardMaterial({ color: '#6cc4f2', transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0.1, depthWrite: false }));
    glass.position.y = y0 + H / 2; g.add(glass);
    const e = 0.04, o = { m: 0.4, r: 0.4 };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(THREE, e, H, e, frame, sx * W / 2, y0, sz * W / 2, o));
    for (const y of [y0, y0 + H - e]) for (const s of [-1, 1]) { g.add(box(THREE, W + e, e, e, frame, 0, y, s * W / 2, o)); g.add(box(THREE, e, e, W + e, frame, s * W / 2, y, 0, o)); }
    const sm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
    for (const [x, sx] of [[0.17, 1], [0.24, 0.45]]) { const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.05 * sx, 0.42), sm); sh.position.set(x, y0 + H / 2, W / 2 + 0.003); sh.rotation.z = -0.5; g.add(sh); }
    const item = (ctx && ctx.item) || 'gold';
    if (item === 'gold') {
      const gold = M(THREE, '#f2bf3a', { m: 0.75, r: 0.28, e: '#5a3a00', ei: 0.35 });
      const pts = [[0.001, 0], [0.13, 0], [0.13, 0.03], [0.04, 0.06], [0.035, 0.18], [0.16, 0.3], [0.18, 0.4], [0.001, 0.38]].map(([r, y]) => new THREE.Vector2(r, y));
      const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), gold); cup.position.y = y0 + 0.02; g.add(cup);
    } else { const n = ctx.node && ctx.node(item); if (n) { n.position.set(0, y0 + 0.02, 0); n.scale.multiplyScalar(ctx.s || 1.4); g.add(n); } }
    return g;
  },
  // ------------------------------------------------------------ farm
  hay(THREE) {
    const g = new THREE.Group();
    const tex = cachedTex('hay', () => canvasTex(THREE, 64, 64, (x, w, h) => {
      x.fillStyle = '#e2c26a'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { x.fillStyle = i % 3 ? '#c9a54a' : '#f3dc8a'; x.fillRect(Math.random() * w, Math.random() * h, 1, 4 + Math.random() * 6); }
    }));
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.42, 0.5), mat); b.position.y = 0.21; g.add(b);
    for (const x of [-0.2, 0.2]) g.add(box(THREE, 0.025, 0.43, 0.51, '#8a5a2b', x, 0, 0));
    return g;
  },
  trough(THREE) {
    const g = new THREE.Group();
    const wood = '#8a5a3b', dark = '#6b4228';
    g.add(box(THREE, 0.8, 0.06, 0.36, dark, 0, 0.12));
    g.add(box(THREE, 0.8, 0.2, 0.04, wood, 0, 0.16, 0.16)); g.add(box(THREE, 0.8, 0.2, 0.04, wood, 0, 0.16, -0.16));
    g.add(box(THREE, 0.04, 0.2, 0.36, wood, 0.38, 0.16)); g.add(box(THREE, 0.04, 0.2, 0.36, wood, -0.38, 0.16));
    for (const x of [-0.32, 0.32]) g.add(box(THREE, 0.06, 0.14, 0.4, dark, x, 0, 0));
    g.add(box(THREE, 0.72, 0.02, 0.28, '#5fb3d6', 0, 0.3, 0, { r: 0.2 }));
    return g;
  },
  chicken(THREE, ctx) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), M(THREE, '#fbf6ec'));
    body.scale.set(1, 0.85, 1.2); body.position.y = 0.22; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M(THREE, '#fbf6ec')); head.position.set(0, 0.38, 0.13); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 5), M(THREE, '#f5a623')); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.37, 0.24); g.add(beak);
    g.add(box(THREE, 0.03, 0.06, 0.08, '#e53935', 0, 0.44, 0.12));
    g.add(box(THREE, 0.025, 0.04, 0.03, '#e53935', 0, 0.31, 0.21));
    for (const x of [-0.05, 0.05]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 4), M(THREE, '#222')); eye.position.set(x * 1.3, 0.4, 0.2); g.add(eye); }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 5), M(THREE, '#efe6d6')); tail.position.set(0, 0.3, -0.2); tail.rotation.x = -0.8; g.add(tail);
    for (const x of [-0.06, 0.06]) g.add(box(THREE, 0.02, 0.1, 0.02, '#f5a623', x, 0.02, 0));
    const seed = (ctx && ctx.seed) || 1;
    g.rotation.y = ((seed % 7) - 3) * 0.25;
    g.userData.tick = (t) => { head.position.y = 0.38 + Math.max(0, Math.sin(t * 2.3 + seed)) * 0.02; };
    return g;
  },
  corn(THREE, ctx) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.82, 0.08, 0.82, '#7a5233'));
    for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22], [0, 0]]) {
      const n = ctx.node && ctx.node('farm_corn'); if (!n) continue;
      n.position.set(x, 0.08, z); n.rotation.y = x * 7 + z * 3; n.scale.multiplyScalar(0.75); g.add(n);
    }
    return g;
  },
  goldegg(THREE) { return egg(THREE, new THREE.MeshStandardMaterial({ color: '#f6c544', metalness: 0.8, roughness: 0.25, emissive: '#6a4300', emissiveIntensity: 0.4 }), null); },
  bell(THREE) {
    const g = new THREE.Group();
    const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(0.06 + 0.12 * t * t + (i === 8 ? 0.02 : 0), 0.3 - t * 0.26)); }
    pts.push(new THREE.Vector2(0.001, 0.04));
    const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), GOLD(THREE)); b.position.y = 0.02; g.add(b);
    const top = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 12), GOLD(THREE)); top.position.y = 0.36; g.add(top);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 4, 20, Math.PI), M(THREE, '#a5402d')); strap.position.y = 0.35; g.add(strap);
    const clap = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M(THREE, '#8a6a20', { m: 0.6 })); clap.position.y = 0.05; g.add(clap);
    return g;
  },
  // ------------------------------------------------------------ camp
  sleepingbag(THREE, ctx) {
    const g = new THREE.Group();
    const cols = ['#3f7fbf', '#e07b39', '#4caf50', '#8e5cc2'];
    const c = cols[((ctx && ctx.seed) || 0) % cols.length];
    const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 4, 8), M(THREE, c, { flat: false }));
    bag.rotation.x = Math.PI / 2; bag.scale.set(1, 1, 0.38); bag.position.y = 0.07; g.add(bag);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.14, 2, 1, 1), M(THREE, '#f2efe6', { flat: false })); pillow.position.set(0, 0.09, -0.3); g.add(pillow);
    g.add(box(THREE, 0.36, 0.005, 0.9, '#6a7b55', 0, 0.0, 0));
    return g;
  },
  medal(THREE) {
    const g = new THREE.Group();
    const stand = box(THREE, 0.3, 0.05, 0.2, '#5d4037'); g.add(stand);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 20), GOLD(THREE)); disc.rotation.x = Math.PI / 2; disc.position.y = 0.25; g.add(disc);
    const star = new THREE.Shape(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.035 : 0.08, a = k / 10 * Math.PI * 2; if (!k) star.moveTo(Math.sin(a) * r, Math.cos(a) * r); else star.lineTo(Math.sin(a) * r, Math.cos(a) * r); }
    const sm = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.015, bevelEnabled: false }), M(THREE, '#fff3b0', { m: 0.5, r: 0.3 })); sm.position.set(0, 0.25, 0.016); g.add(sm);
    for (const s of [-1, 1]) { const r = box(THREE, 0.06, 0.2, 0.01, s < 0 ? '#1e88e5' : '#e53935', s * 0.04, 0.33); r.rotation.z = s * 0.35; g.add(r); }
    g.add(box(THREE, 0.03, 0.22, 0.03, '#5d4037', 0, 0.04, -0.03));
    g.userData.spin = disc;
    return g;
  },
  compass(THREE) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.07, 22), GOLD(THREE)); body.position.y = 0.035; g.add(body);
    const face = cachedTex('compass', () => canvasTex(THREE, 128, 128, (x, w) => {
      x.fillStyle = '#fbf3df'; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
      x.strokeStyle = '#6b4a2a'; x.lineWidth = 3; x.beginPath(); x.arc(64, 64, 50, 0, 7); x.stroke();
      x.fillStyle = '#c62828'; x.beginPath(); x.moveTo(64, 14); x.lineTo(74, 64); x.lineTo(54, 64); x.fill();
      x.fillStyle = '#37474f'; x.beginPath(); x.moveTo(64, 114); x.lineTo(74, 64); x.lineTo(54, 64); x.fill();
      x.fillStyle = '#6b4a2a'; x.font = 'bold 18px sans-serif'; x.textAlign = 'center'; x.fillText('N', 64, 12 + 0);
    }));
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.17, 22), new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 }));
    f.rotation.x = -Math.PI / 2; f.position.y = 0.072; g.add(f);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12), GOLD(THREE)); ring.position.set(0, 0.06, -0.23); ring.rotation.x = 0.3; g.add(ring);
    const tilt = new THREE.Group(); tilt.add(g); tilt.rotation.x = 0.45; tilt.position.y = 0.14;
    const out = new THREE.Group(); out.add(tilt); out.add(box(THREE, 0.3, 0.06, 0.24, '#5d4037')); return out;
  },
  // ------------------------------------------------------------ restaurant
  dessertcart(THREE, ctx) {
    const g = new THREE.Group();
    const pink = '#f8bbd0', white = '#fbf7f2';
    g.add(box(THREE, 0.74, 0.04, 0.44, white, 0, 0.42));
    g.add(box(THREE, 0.74, 0.03, 0.44, white, 0, 0.16));
    for (const [x, z] of [[-0.34, -0.19], [0.34, -0.19], [-0.34, 0.19], [0.34, 0.19]]) g.add(box(THREE, 0.03, 0.42, 0.03, '#c9a24a', x, 0.03, z, { m: 0.6, r: 0.35 }));
    for (const x of [-0.3, 0.3]) for (const z of [-0.2, 0.2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), M(THREE, '#444')); w.rotation.z = Math.PI / 2; w.position.set(x, 0.04, z); g.add(w); }
    g.add(box(THREE, 0.7, 0.01, 0.4, pink, 0, 0.462));
    const put = (k, x, y, z, s) => { const n = ctx.node && ctx.node(k); if (n) { n.position.set(x, y, z); n.scale.multiplyScalar(s); g.add(n); } };
    put('t_cake', -0.14, 0.47, 0, 0.55); put('cupcake', 0.18, 0.47, -0.08, 0.7); put('cupcake', 0.2, 0.47, 0.1, 0.65);
    put('cupcake', -0.2, 0.18, 0.05, 0.7); put('cupcake', 0.15, 0.18, 0.0, 0.7);
    return g;
  },
  // ------------------------------------------------------------ museum
  dino(THREE, ctx) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.86, 0.06, 0.6, '#cfc6b4'));
    const bone = '#efe6cf';
    const put = (k, x, y, z, s, ry = 0, rz = 0) => { const n = ctx.node && ctx.node(k); if (n) { n.position.set(x, y, z); n.scale.multiplyScalar(s); n.rotation.set(0, ry, rz); g.add(n); } return n; };
    put('mus_ribcage', 0, 0.3, 0, 1.0, Math.PI / 2);
    put('mus_skull', 0.34, 0.5, 0, 1.1, Math.PI / 2);
    // neck + tail vertebrae, legs
    for (let i = 0; i < 5; i++) { const v = new THREE.Mesh(new THREE.SphereGeometry(0.035 - i * 0.004, 6, 4), M(THREE, bone)); v.position.set(-0.22 - i * 0.07, 0.42 - i * 0.07, 0); g.add(v); }
    for (let i = 0; i < 3; i++) { const v = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), M(THREE, bone)); v.position.set(0.2 + i * 0.05, 0.47 + i * 0.01, 0); g.add(v); }
    for (const [x, z] of [[-0.12, -0.12], [-0.12, 0.12], [0.14, -0.1], [0.14, 0.1]]) { g.add(box(THREE, 0.04, 0.3, 0.04, bone, x, 0.06, z)); }
    g.add(box(THREE, 0.025, 0.36, 0.025, '#8d8d8d', 0, 0.06, 0, { m: 0.6 }));
    return g;
  },
  vitrine(THREE, ctx) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.62, 0.45, 0.62, '#5d4a3a'));
    g.add(box(THREE, 0.66, 0.04, 0.66, '#8d6e53', 0, 0.45));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.56), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false }));
    glass.position.y = 0.66; g.add(glass);
    g.add(box(THREE, 0.58, 0.02, 0.58, '#c9a24a', 0, 0.83, 0, { m: 0.6, r: 0.35 }));
    const keys = ['mus_skull', 'farm_pumpkin2', 'mus_vase2', 'cas_coins'];
    const k = keys[((ctx && ctx.seed) || 0) % keys.length];
    const n = ctx.node && ctx.node(k);
    if (n) { n.position.set(0, 0.49, 0); n.scale.multiplyScalar(k === 'mus_vase2' ? 0.5 : 0.8); g.add(n); }
    else g.add(cyl(THREE, 0.08, 0.1, 0.18, '#c9a24a', 10, 0, 0.49));
    return g;
  },
  mask(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.3, 0.06, 0.2, '#3e2723'));
    const tex = cachedTex('mask', () => canvasTex(THREE, 128, 160, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#d79a22'); gr.addColorStop(0.5, '#ffe08a'); gr.addColorStop(1, '#d79a22');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.fillStyle = '#1d3f8a'; for (let i = 0; i < 6; i++) x.fillRect(0, 20 + i * 12, w, 5);
      x.fillStyle = gr; x.beginPath(); x.ellipse(64, 95, 42, 62, 0, 0, 7); x.fill();
      x.fillStyle = '#1a1a1a'; x.beginPath(); x.ellipse(46, 80, 11, 6, 0, 0, 7); x.ellipse(82, 80, 11, 6, 0, 0, 7); x.fill();
      x.strokeStyle = '#7a4a00'; x.lineWidth = 3; x.beginPath(); x.moveTo(64, 85); x.lineTo(60, 108); x.lineTo(68, 108); x.stroke();
      x.beginPath(); x.moveTo(52, 128); x.quadraticCurveTo(64, 134, 76, 128); x.stroke();
    }));
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12, Math.PI * 0.05, Math.PI * 0.9, 0.15, Math.PI * 0.75),
      new THREE.MeshStandardMaterial({ map: tex, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide, emissive: '#3a2400', emissiveIntensity: 0.3 }));
    face.scale.set(1, 1.3, 0.6); face.position.set(0, 0.34, -0.04); g.add(face);
    g.add(box(THREE, 0.03, 0.2, 0.03, '#3e2723', 0, 0.06, -0.08));
    return g;
  },
  dinoegg(THREE) { return egg(THREE, M(THREE, '#cfe3b8', { flat: false, r: 0.6 }), '#7a9a5a'); },
  emerald(THREE) { return gem(THREE, '#47d27a', '#0e6a32', '#5d4037'); },
  // ------------------------------------------------------------ ship
  wheel(THREE) {
    const g = new THREE.Group();
    const wood = '#8a5a3b';
    g.add(box(THREE, 0.16, 0.5, 0.16, '#6b4228'));
    const w = new THREE.Group(); w.position.set(0, 0.62, 0.1);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 6, 20), M(THREE, wood)); w.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), GOLD(THREE)); hub.rotation.x = Math.PI / 2; w.add(hub);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.6, 5), M(THREE, wood)); sp.rotation.z = a; w.add(sp);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 4), M(THREE, wood)); knob.position.set(Math.sin(a) * 0.31, Math.cos(a) * 0.31, 0); w.add(knob);
    }
    g.add(w);
    g.userData.tick = (t) => { w.rotation.z = Math.sin(t * 0.6) * 0.35; };
    return g;
  },
  ropes(THREE) {
    const g = new THREE.Group();
    const m = M(THREE, '#c8a165', { flat: false, r: 0.95 });
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.03, 0.045, 6, 18), m); t.rotation.x = Math.PI / 2; t.position.y = 0.045 + i * 0.07; g.add(t); }
    const end = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), m); end.rotation.z = Math.PI / 2.4; end.position.set(0.3, 0.08, 0.1); g.add(end);
    return g;
  },
  anchor(THREE) {
    const g = new THREE.Group();
    const iron = M(THREE, '#4a5560', { m: 0.6, r: 0.45 });
    g.add(box(THREE, 0.5, 0.06, 0.3, '#6b4228'));
    const a = new THREE.Group(); a.position.set(0, 0.06, 0);
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), iron); shank.position.y = 0.42; a.add(shank);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 6, 16, Math.PI), iron); arc.rotation.z = Math.PI; arc.position.y = 0.28; a.add(arc);
    for (const s of [-1, 1]) { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), iron); tip.position.set(s * 0.22, 0.32, 0); a.add(tip); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), iron); bar.rotation.z = Math.PI / 2; bar.position.y = 0.66; a.add(bar);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), iron); ring.position.y = 0.82; a.add(ring);
    g.add(a);
    return g;
  },
  map(THREE) {
    const g = new THREE.Group();
    const tex = cachedTex('tmap', () => canvasTex(THREE, 128, 96, (x, w, h) => {
      x.fillStyle = '#f0d9a6'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#7fb069'; x.beginPath(); x.ellipse(50, 50, 32, 22, 0.4, 0, 7); x.fill();
      x.strokeStyle = '#8a5a2b'; x.setLineDash([4, 4]); x.lineWidth = 2; x.beginPath(); x.moveTo(12, 80); x.quadraticCurveTo(40, 20, 70, 50); x.stroke(); x.setLineDash([]);
      x.strokeStyle = '#c62828'; x.lineWidth = 4; x.beginPath(); x.moveTo(64, 44); x.lineTo(76, 56); x.moveTo(76, 44); x.lineTo(64, 56); x.stroke();
      x.strokeStyle = 'rgba(90,60,20,.5)'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4);
    }));
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34, 6, 1), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }));
    const pos = sheet.geometry.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 9) * 0.015); sheet.geometry.computeVertexNormals();
    sheet.rotation.x = -Math.PI / 2 + 0.5; sheet.position.y = 0.2; g.add(sheet);
    for (const s of [-1, 1]) { const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 10), M(THREE, '#e6c88e')); roll.rotation.x = Math.PI / 2 - 0.5; roll.position.set(s * 0.24, 0.2, 0); roll.rotation.z = 0; g.add(roll); }
    g.add(box(THREE, 0.5, 0.08, 0.3, '#6b4228'));
    return g;
  },
  spyglass(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.42, 0.06, 0.2, '#6b4228'));
    const t = new THREE.Group(); t.position.set(0, 0.16, 0); t.rotation.z = 0.25;
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 12), GOLD(THREE)); s1.rotation.z = Math.PI / 2; s1.position.x = 0.12; t.add(s1);
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 12), M(THREE, '#5d4037')); s2.rotation.z = Math.PI / 2; s2.position.x = -0.06; t.add(s2);
    const s3 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), GOLD(THREE)); s3.rotation.z = Math.PI / 2; s3.position.x = -0.2; t.add(s3);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), M(THREE, '#9fd8ff', { m: 0.2, r: 0.05 })); lens.rotation.y = Math.PI / 2; lens.position.x = 0.231; t.add(lens);
    g.add(t);
    return g;
  },
  // ------------------------------------------------------------ castle
  throne(THREE) {
    const g = new THREE.Group();
    const gold = GOLD(THREE), red = M(THREE, '#7b1f3a');
    g.add(box(THREE, 0.66, 0.08, 0.6, '#5a4632'));
    g.add(box(THREE, 0.56, 0.2, 0.46, '#9b7a3a', 0, 0.08));
    g.add(box(THREE, 0.48, 0.06, 0.4, red, 0, 0.28, 0.02));
    g.add(box(THREE, 0.56, 0.7, 0.08, '#9b7a3a', 0, 0.28, -0.22));
    g.add(box(THREE, 0.44, 0.56, 0.03, red, 0, 0.36, -0.17));
    for (const x of [-0.3, 0.3]) { g.add(box(THREE, 0.07, 0.22, 0.44, '#9b7a3a', x, 0.28, 0)); const k = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), gold); k.position.set(x, 0.53, 0.2); g.add(k); }
    for (const x of [-0.24, 0, 0.24]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), gold); c.position.set(x, 1.04 + (x ? 0 : 0.05), -0.22); g.add(c); }
    return g;
  },
  scepter(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.36, 0.08, 0.24, '#6a1b4d'));
    const s = new THREE.Group(); s.position.set(0, 0.12, 0); s.rotation.z = Math.PI / 2 - 0.25;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.5, 8), GOLD(THREE)); rod.position.y = 0.0; s.add(rod);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), GOLD(THREE)); orb.position.y = 0.28; s.add(orb);
    const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshStandardMaterial({ color: '#e0457b', emissive: '#7a1030', emissiveIntensity: 0.5, roughness: 0.1, flatShading: true }));
    jewel.position.y = 0.37; s.add(jewel);
    for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.07, 4), GOLD(THREE)); const a = i / 4 * Math.PI * 2; sp.position.set(Math.sin(a) * 0.05, 0.32, Math.cos(a) * 0.05); s.add(sp); }
    g.add(s);
    return g;
  },
  // ------------------------------------------------------------ space
  console(THREE) {
    const g = new THREE.Group();
    g.add(box(THREE, 0.76, 0.42, 0.42, '#cfd8dc'));
    const top = box(THREE, 0.76, 0.05, 0.5, '#90a4ae', 0, 0.4); top.rotation.x = -0.35; top.position.z = 0.02; g.add(top);
    const scr = cachedTex('screen', () => canvasTex(THREE, 128, 64, (x, w, h) => {
      x.fillStyle = '#062a3a'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#30e3ca'; x.lineWidth = 2; x.beginPath(); for (let i = 0; i <= w; i += 4) x.lineTo(i, 32 + Math.sin(i * 0.15) * 14); x.stroke();
      x.fillStyle = '#ffd166'; for (let i = 0; i < 6; i++) x.fillRect(8 + i * 20, 52, 12, 6);
    }));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: scr }));
    screen.position.set(0, 0.74, -0.14); screen.rotation.x = -0.2; g.add(screen);
    g.add(box(THREE, 0.66, 0.36, 0.04, '#78909c', 0, 0.58, -0.17));
    for (let i = 0; i < 5; i++) g.add(box(THREE, 0.06, 0.02, 0.06, ['#ef5350', '#66bb6a', '#ffca28', '#42a5f5', '#ab47bc'][i], -0.24 + i * 0.12, 0.44, 0.12, { e: ['#ef5350', '#66bb6a', '#ffca28', '#42a5f5', '#ab47bc'][i], ei: 0.6 }));
    return g;
  },
  telescope(THREE) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.6, 5), M(THREE, '#455a64')); leg.position.set(Math.sin(a) * 0.12, 0.28, Math.cos(a) * 0.12); leg.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); g.add(leg); }
    const t = new THREE.Group(); t.position.y = 0.58; t.rotation.x = -0.6;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.6, 14), M(THREE, '#eceff1', { m: 0.3, r: 0.4 })); tube.rotation.x = Math.PI / 2; t.add(tube);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.06, 14), M(THREE, '#1e88e5')); band.rotation.x = Math.PI / 2; band.position.z = -0.24; t.add(band);
    g.add(t);
    g.userData.tick = (time) => { t.rotation.y = Math.sin(time * 0.3) * 0.5; };
    return g;
  },
  robot(THREE, ctx) {
    const g = new THREE.Group();
    const white = M(THREE, '#eef3f6', { flat: false, r: 0.4 }), blue = M(THREE, '#29b6f6', { e: '#0277bd', ei: 0.4 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.16, 4, 12), white); body.position.y = 0.3; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), white); head.position.y = 0.58; g.add(head);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10, -0.9, 1.8, 1.1, 0.9), M(THREE, '#1b2735', { r: 0.1, m: 0.3 })); visor.position.y = 0.58; visor.position.z = 0.03; g.add(visor);
    for (const x of [-0.04, 0.04]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), blue); e.position.set(x, 0.6, 0.13); g.add(e); }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 5), M(THREE, '#90a4ae')); ant.position.y = 0.75; g.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), M(THREE, '#ff7043', { e: '#ff7043', ei: 0.8 })); tip.position.y = 0.81; g.add(tip);
    for (const x of [-0.19, 0.19]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 3, 8), white); arm.position.set(x, 0.3, 0); arm.rotation.z = x > 0 ? 0.3 : -0.3; g.add(arm); }
    g.add(cyl(THREE, 0.13, 0.16, 0.12, '#90a4ae', 12, 0, 0.0));
    g.add(box(THREE, 0.1, 0.06, 0.01, '#29b6f6', 0, 0.3, 0.15, { e: '#29b6f6', ei: 0.5 }));
    const seed = (ctx && ctx.seed) || 0;
    g.userData.tick = (t) => { head.rotation.y = Math.sin(t * 0.8 + seed) * 0.5; visor.rotation.y = head.rotation.y; tip.material.emissiveIntensity = 0.5 + Math.sin(t * 4 + seed) * 0.4; };
    return g;
  },
  crystal(THREE) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#c18cff', roughness: 0.05, metalness: 0.1, flatShading: true, emissive: '#5a1a9a', emissiveIntensity: 0.55, transparent: true, opacity: 0.92 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.07, 7), M(THREE, '#6d7a88')); base.position.y = 0.035; g.add(base);
    const main = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), mat); main.scale.set(0.8, 2.0, 0.8); main.position.y = 0.3; g.add(main);
    for (const [x, z, s, r] of [[0.09, 0.03, 0.5, 0.5], [-0.08, 0.05, 0.6, -0.45], [0.0, -0.09, 0.45, 0.3]]) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), mat); c.scale.set(0.7 * s, 1.8 * s, 0.7 * s); c.position.set(x, 0.14, z); c.rotation.z = r; g.add(c); }
    g.userData.spin = main;
    return g;
  },
  moonrock(THREE, ctx) {
    const g = new THREE.Group();
    const n = ctx.node && ctx.node('sp_rock');
    const mat = new THREE.MeshStandardMaterial({ color: '#cfd8e6', roughness: 0.6, metalness: 0.2, emissive: '#5c7cfa', emissiveIntensity: 0.3, flatShading: true });
    if (n) { n.traverse((o) => { if (o.isMesh) o.material = mat; }); n.scale.multiplyScalar(0.55); g.add(n); }
    else { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16), mat); r.position.y = 0.14; g.add(r); }
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), M(THREE, '#9be7ff', { e: '#4fc3f7', ei: 0.9 })); s.position.set(Math.sin(i * 1.7) * 0.12, 0.2 + i * 0.03, Math.cos(i * 1.7) * 0.1); g.add(s); }
    return g;
  },
  helmet(THREE) {
    const g = new THREE.Group();
    const white = M(THREE, '#f4f6f8', { flat: false, r: 0.35 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), white); shell.position.y = 0.24; g.add(shell);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.205, 18, 14, -0.9, 1.8, 0.9, 1.0), new THREE.MeshStandardMaterial({ color: '#ffb74d', metalness: 0.9, roughness: 0.1, emissive: '#6a3a00', emissiveIntensity: 0.3 }));
    visor.position.y = 0.24; g.add(visor);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.07, 18), M(THREE, '#90a4ae', { m: 0.5 })); ring.position.y = 0.06; g.add(ring);
    g.add(box(THREE, 0.08, 0.05, 0.02, '#1e88e5', -0.1, 0.32, 0.17));
    return g;
  },
  // ------------------------------------------------------------ extra treasures for the first 3 areas
  teapot(THREE) {
    const g = new THREE.Group();
    const porcelain = M(THREE, '#fbfaf7', { flat: false, r: 0.3 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), porcelain); body.scale.y = 0.8; body.position.y = 0.15; g.add(body);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), porcelain); lid.position.y = 0.27; g.add(lid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(THREE, '#e8b84a', { m: 0.6, r: 0.3 })); knob.position.y = 0.36; g.add(knob);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.2, 8), porcelain); spout.position.set(0.18, 0.2, 0); spout.rotation.z = -0.9; g.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI * 1.3), porcelain); handle.position.set(-0.17, 0.17, 0); handle.rotation.z = Math.PI * 0.35; g.add(handle);
    // painted flowers
    for (let i = 0; i < 6; i++) { const a = i * 1.05; const f = new THREE.Mesh(new THREE.CircleGeometry(0.025, 6), M(THREE, ['#e57399', '#7986cb', '#ffb74d'][i % 3])); f.position.set(Math.sin(a) * 0.172, 0.15 + (i % 2) * 0.03, Math.cos(a) * 0.172); f.lookAt(Math.sin(a) * 2, 0.15, Math.cos(a) * 2); g.add(f); }
    return g;
  },
  candlestick(THREE) {
    const g = new THREE.Group();
    const silver = M(THREE, '#d9dde3', { m: 0.85, r: 0.25 });
    g.add(cyl(THREE, 0.14, 0.16, 0.04, '#d9dde3', 14, 0, 0, 0, { m: 0.85, r: 0.25 }));
    g.add(cyl(THREE, 0.025, 0.04, 0.3, '#d9dde3', 10, 0, 0.04, 0, { m: 0.85, r: 0.25 }));
    const arm = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.015, 6, 16, Math.PI), silver); arm.rotation.z = Math.PI; arm.position.y = 0.34; g.add(arm);
    const flames = [];
    for (const x of [-0.13, 0, 0.13]) {
      const y = x ? 0.34 : 0.34;
      g.add(cyl(THREE, 0.035, 0.03, 0.03, '#d9dde3', 10, x, y, 0, { m: 0.85, r: 0.25 }));
      g.add(cyl(THREE, 0.022, 0.022, 0.12, '#fff4e0', 8, x, y + 0.03));
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 6), new THREE.MeshBasicMaterial({ color: '#ffc04d' })); fl.position.set(x, y + 0.19, 0); g.add(fl); flames.push(fl);
    }
    g.userData.tick = (t) => flames.forEach((f, i) => { f.scale.y = 1 + Math.sin(t * 11 + i * 2) * 0.2; });
    return g;
  },
  starfish(THREE) {
    const g = new THREE.Group();
    const s = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.08 : 0.22, a = k / 10 * Math.PI * 2; if (!k) s.moveTo(Math.sin(a) * r, Math.cos(a) * r); else s.lineTo(Math.sin(a) * r, Math.cos(a) * r); }
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 }),
      new THREE.MeshStandardMaterial({ color: '#ff8a65', roughness: 0.45, metalness: 0.2, emissive: '#ff5722', emissiveIntensity: 0.35, flatShading: true }));
    m.rotation.x = -Math.PI / 2 + 0.35; m.position.y = 0.16; g.add(m);
    for (let i = 0; i < 15; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.014, 5, 4), M(THREE, '#fff3e0')); const a = Math.floor(i / 3) / 5 * Math.PI * 2, r = 0.04 + (i % 3) * 0.05; d.position.set(Math.sin(a) * r, Math.cos(a) * r, 0.07); m.add(d); }
    g.add(cyl(THREE, 0.2, 0.22, 0.06, '#f1d9a6', 14));
    g.userData.spin = m;
    return g;
  },
};

registerProps(B);
