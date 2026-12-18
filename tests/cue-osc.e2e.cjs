// E2E for the OSC path in the renderer, with a stub for the Electron bridge (nodebaseIO). Serve vendor/nodebase/apps/shell/dist/renderer on :8765 first.
// Sends /mitti/play as if main had pushed it, expects the engine to play and status replies to be sent to the sender.
const { chromium } = require('playwright');
const pad4 = (b) => { const o = new Uint8Array(Math.ceil((b.length + 1) / 4) * 4); o.set(b); return o; };
const msg = (addr) => { const a = pad4(new TextEncoder().encode(addr)), t = pad4(new TextEncoder().encode(',')); const o = new Uint8Array(a.length + t.length); o.set(a); o.set(t, a.length); return Array.from(o); };
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { window.__sent = []; window.__h = {}; window.nodebaseIO = { send: (id, pl) => window.__sent.push([id, pl.address, pl.port, pl.data.length]), on: (id, cb) => { window.__h[id] = cb; return () => {}; } }; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.mouse.click(65, 73); await p.waitForTimeout(300);
  await p.locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Cue List' }, { force: true }); await p.waitForTimeout(1500);
  const has = await p.evaluate(() => typeof window.__h['synccue.osc-in']); console.log('subscribed:', has);
  await p.evaluate((bytes) => window.__h['synccue.osc-in']({ data: new Uint8Array(bytes), address: '10.0.0.9', port: 7000 }), msg('/mitti/play'));
  await p.waitForTimeout(300);
  const st = await p.getByTestId('cue-row-c1').evaluate(e => e.parentElement.parentElement.innerText.split('\n')[0]); console.log('state text:', st);
  const sent = await p.evaluate(() => window.__sent); console.log('replies:', sent.length, JSON.stringify(sent[0]));
  const ok = has === 'function' && st.startsWith('Playing') && sent.length > 0 && sent[0][1] === '10.0.0.9' && sent[0][2] === 7000;
  console.log('errors', JSON.stringify(errs.slice(0, 3))); console.log(ok ? 'OSC e2e: ok' : 'OSC e2e: FAIL'); await b.close(); process.exit(ok ? 0 : 1);
})();
