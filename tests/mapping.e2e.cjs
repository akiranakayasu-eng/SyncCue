// E2E: serve vendor/nodebase/apps/shell/dist/renderer on :8765 first (python3 -m http.server 8765), then: node tests/mapping.e2e.cjs
// Opens Mapping from the Canvas area's panel menu (a wide area; the Library area is too narrow for the drawing), drags a corner, resets, and checks that nothing around the controls moves.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.locator('.uw-area').nth(2).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Mapping' }, { force: true }); await p.waitForTimeout(1500);
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  ok(await p.getByTestId('map-panel').count() === 1, 'mapping panel opened');
  const rel = async () => JSON.stringify(await p.evaluate(() => { const w = document.querySelector('[data-testid=map-panel]').getBoundingClientRect(); return ['map-sel', 'map-pos', 'map-check', 'map-reset', 'map-svg'].map(n => { const r = document.querySelector('[data-testid=' + n + ']').getBoundingClientRect(); return [n, Math.round((r.x - w.x) * 10) / 10, Math.round((r.y - w.y) * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; }); }));
  const c0 = p.getByTestId('map-corner-0'); const pos = async () => [await c0.getAttribute('cx'), await c0.getAttribute('cy')].map(Number);
  const before = await rel(); const a = await pos();
  ok(a[0] > 0 && a[1] > 0, 'corner 0 drawn at ' + a.map(v => v.toFixed(0)));
  const bb = await c0.boundingBox(); const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 60, cy + 40, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  const m = await pos(); ok(m[0] > a[0] + 20 && m[1] > a[1] + 10, 'dragging moved corner 0 to ' + m.map(v => v.toFixed(0)));
  ok(await rel() === before, 'nothing around the controls moved after the drag');
  ok(/ずれ/.test(await p.getByTestId('map-check').innerText()), 'round-trip check shows: ' + (await p.getByTestId('map-check').innerText()));
  ok((await p.getByTestId('map-pos').innerText()).trim().length > 0, 'position readout: ' + (await p.getByTestId('map-pos').innerText()));
  const n0 = p.getByTestId('map-node-1-1'); const npos = async () => [await n0.getAttribute('x'), await n0.getAttribute('y')].map(Number);
  const na = await npos(); const nb = await n0.boundingBox(); const nx = nb.x + nb.width / 2, ny = nb.y + nb.height / 2;
  await p.mouse.move(nx, ny); await p.mouse.down(); await p.mouse.move(nx + 40, ny - 30, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  const nm = await npos(); ok(nm[0] > na[0] + 20 && nm[1] < na[1] - 10, 'dragging moved mesh node 1,1 to ' + nm.map(v => v.toFixed(0)));
  ok((await p.getByTestId('map-sel').innerText()).includes('Node'), 'selection shows the node');
  ok(await rel() === before, 'nothing around the controls moved after the node drag');
  const s2 = p.getByTestId('map-screen-2'); const spos = async () => (await s2.getAttribute('transform'));
  const sa = await spos(); const sb = await s2.boundingBox(); const sx = sb.x + sb.width / 2, sy = sb.y + sb.height / 2;
  await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx + 50, sy + 20, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  ok(await spos() !== sa, 'dragging moved Screen corner 2: ' + sa + ' -> ' + await spos());
  ok((await p.getByTestId('map-sel').innerText()).includes('Screen'), 'selection shows Screen');
  ok(await rel() === before, 'nothing around the controls moved after the Screen drag');
  await p.screenshot({ path: '/tmp/pw/mapping.png' });
  await p.getByTestId('map-reset').click(); await p.waitForTimeout(200);
  const r = await pos(); ok(Math.abs(r[0] - a[0]) < 0.5 && Math.abs(r[1] - a[1]) < 0.5, 'reset returned corner 0');
  ok(await rel() === before, 'nothing moved after reset');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 2))); await b.close();
})();
