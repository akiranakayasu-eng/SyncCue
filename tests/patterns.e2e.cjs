// E2E: serve vendor/nodebase/apps/shell/dist/renderer on :8765 first, then: node tests/patterns.e2e.cjs
// Opens Patterns in the Canvas area, switches the pattern, checks canvas pixels and that nothing around the controls moves.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.locator('.uw-area').nth(2).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Patterns' }, { force: true }); await p.waitForTimeout(1500);
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  ok(await p.getByTestId('pat-panel').count() === 1, 'patterns panel opened');
  const rel = async () => JSON.stringify(await p.evaluate(() => { const w = document.querySelector('[data-testid=pat-panel]').getBoundingClientRect(); return ['pat-select', 'pat-canvas'].map(n => { const r = document.querySelector('[data-testid=' + n + ']').getBoundingClientRect(); return [n, Math.round((r.x - w.x) * 10) / 10, Math.round((r.y - w.y) * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; }); }));
  const px = (x, y) => p.evaluate(([x, y]) => Array.from(document.querySelector('[data-testid=pat-canvas]').getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);
  const before = await rel();
  ok(await p.getByTestId('pat-canvas').getAttribute('data-kind') === '0', 'grid drawn first');
  ok(JSON.stringify(await px(0, 5)) === '[255,255,255,255]', 'grid edge line is white');
  ok(JSON.stringify(await px(40, 40)) === '[0,0,0,255]', 'grid cell is black');
  await p.getByTestId('pat-select').selectOption({ index: 1 }); await p.waitForTimeout(300);
  ok(await p.getByTestId('pat-canvas').getAttribute('data-kind') === '1', 'switched to color bars');
  ok(JSON.stringify(await px(30, 5)) === '[191,191,191,255]', 'first bar is gray 75%');
  ok(await rel() === before, 'nothing moved after switching');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 2))); await b.close();
})();
