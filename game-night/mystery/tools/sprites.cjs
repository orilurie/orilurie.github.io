// Pre-renders the board sprites from the 3D models. Offline only (not used by the game).
// Usage (from the repo root): python3 -m http.server 8931 &  node game-night/mystery/tools/sprites.cjs [port] [--treasures]
// Needs Playwright (require path below) and network for the three.js addons (jsdelivr).
// [FURNITURE-CLARITY v69] Furniture: ONE file per type, f-<type>.webp, look from sprite-looks.js (3/4 view, dark outline,
// soft shadow, 128 px). Old per-area files (f-<type>-<area>.webp) are deleted. Treasures (t-<type>.webp, the v68 30° look,
// no outline) are only re-rendered with --treasures.
const path = require('path'), fs = require('fs');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const ROOT = path.join(__dirname, '..');            // game-night/mystery
const OUT = path.join(ROOT, 'sprites');
const args = process.argv.slice(2);
const PORT = args.find(a => /^\d+$/.test(a)) || 8931;
(async () => {
  const { LOOKS } = await import(path.join(__dirname, 'sprite-looks.js'));
  const files = [...fs.readdirSync(path.join(ROOT, 'levels')).map(f => path.join(ROOT, 'levels', f)),
    ...fs.readdirSync(path.join(ROOT, 'coop')).filter(f => f !== 'index.js').map(f => path.join(ROOT, 'coop', f))];
  const furn = new Set(), tre = new Set();
  for (const f of files) for (const l of (await import(f)).default) { for (const x of l.furniture) furn.add(x.type); tre.add(l.treasure.type); }
  const missing = [...furn].filter(t => !LOOKS[t]);
  if (missing.length) throw new Error('no look for: ' + missing.join(', '));
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  p.on('console', m => { if (/missing|error/i.test(m.text())) console.log('page:', m.text()); });
  await p.goto(`http://localhost:${PORT}/game-night/mystery/tools/sprites.html`);
  await p.waitForFunction('window.ready', null, { timeout: 120000 });
  const keep = new Set();
  // [CLARITY v70] --only=a,b re-renders just those types (no stale-file cleanup)
  const only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  for (const type of [...furn].sort()) {
    if (only.length && !only.includes(type)) { keep.add(`f-${type}.webp`); continue; }
    const r = await p.evaluate(([look]) => window.renderLook('F', look), [LOOKS[type]]);
    const fn = `f-${type}.webp`; keep.add(fn);
    fs.writeFileSync(path.join(OUT, fn), Buffer.from(r.url.split(',')[1], 'base64'));
  }
  let del = 0;
  for (const f of fs.readdirSync(OUT)) if (f.startsWith('f-') && !keep.has(f)) { fs.unlinkSync(path.join(OUT, f)); del++; }
  if (args.includes('--treasures')) for (const type of tre) {
    const r = await p.evaluate(([type]) => window.render('T', type, null, 30), [type]);
    fs.writeFileSync(path.join(OUT, `t-${type}.webp`), Buffer.from(r.url.split(',')[1], 'base64'));
  }
  console.log('furniture sprites written:', keep.size, '| old files deleted:', del);
  await b.close();
})();
