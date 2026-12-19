// [SIMPLE-UI] Pre-renders the board sprites (mystery/sprites/f-<type>[-<area>].webp, t-<treasure>.webp) from the 3D models.
// Offline only. Usage (from the repo root): python3 -m http.server 8931 &  node game-night/mystery/tools/sprites.cjs [port]
// Needs Playwright (require path below) and network for the three.js addons (jsdelivr). One sprite per furniture type and
// per area variant that the levels actually use (per-area models in FURNITURE_MODELS[type].area, rugs are tinted per area).
// Camera: orthographic, 30° from straight down (a straight-down view makes wardrobes/fridges/TVs unreadable), tight fit, 128 px.
const path = require('path'), fs = require('fs');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const ROOT = path.join(__dirname, '..');            // game-night/mystery
const OUT = path.join(ROOT, 'sprites');
const PORT = process.argv[2] || 8931;
(async () => {
  const { FURNITURE_MODELS } = await import(path.join(ROOT, 'manifest.js'));
  const files = [...fs.readdirSync(path.join(ROOT, 'levels')).map(f => path.join(ROOT, 'levels', f)),
    ...fs.readdirSync(path.join(ROOT, 'coop')).filter(f => f !== 'index.js').map(f => path.join(ROOT, 'coop', f))];
  const furn = new Set(), tre = new Set();
  for (const f of files) for (const l of (await import(f)).default) {
    for (const x of l.furniture) { const d = FURNITURE_MODELS[x.type]; furn.add(x.type + ((d.recolor || (d.area && d.area[l.area])) ? '@' + l.area : '')); }
    tre.add(l.treasure.type);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  await p.goto(`http://localhost:${PORT}/game-night/mystery/tools/sprites.html`);
  await p.waitForFunction('window.ready', null, { timeout: 120000 });
  let n = 0;
  for (const [kind, k] of [...[...furn].map(k => ['F', k]), ...[...tre].map(k => ['T', k])]) {
    const [type, area] = k.split('@');
    const r = await p.evaluate(([kind, type, area]) => window.render(kind, type, area, 30), [kind, type, area || null]);
    fs.writeFileSync(path.join(OUT, (kind === 'T' ? 't-' : 'f-') + type + (area ? '-' + area : '') + '.webp'), Buffer.from(r.url.split(',')[1], 'base64'));
    n++;
  }
  console.log('sprites written:', n);
  await b.close();
})();
