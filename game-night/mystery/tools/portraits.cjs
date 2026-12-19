// [SIMPLE-UI] Re-renders mystery/portraits/<model>.webp at 512 px from the character models (offline only).
// Usage (from the repo root): python3 -m http.server 8931 &  node game-night/mystery/tools/portraits.cjs [port]
// Needs Playwright (require path below) and network for the three.js addons (jsdelivr).
const path = require('path'), fs = require('fs');
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const OUT = path.join(__dirname, '..', 'portraits');
const PORT = process.argv[2] || 8931;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PE', e.message));
  await p.goto(`http://localhost:${PORT}/game-night/mystery/tools/portraits.html`);
  await p.waitForFunction('window.ready', null, { timeout: 120000 });
  const models = await p.evaluate(() => window.models);
  for (const m of models) {
    const url = await p.evaluate(m => window.render(m), m);
    fs.writeFileSync(path.join(OUT, m + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log('portraits written:', models.length);
  await b.close();
})();
