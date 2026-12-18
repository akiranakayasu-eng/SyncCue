// E2E: open a playlist (as main would push it), the list is replaced; a bad file shows an error and keeps the old list; Save sends the playlist JSON.
// Serve vendor/nodebase/apps/shell/dist/renderer on :8765 first.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { window.__sent = []; window.__h = {}; window.nodebaseIO = { send: (id, pl) => window.__sent.push([id, pl]), on: (id, cb) => { window.__h[id] = cb; return () => {}; } }; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.locator('.uw-area', { hasText: 'Library' }).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Cue List' }, { force: true }); await p.waitForTimeout(1500);
  const rowsText = () => p.getByTestId('cue-panel').evaluate(e => e.innerText.replace(/\n/g, ' | '));
  const pl = { version: 1, fps: 25, loop_playlist: false, cues: [{ id: "x1", name: "Intro", clip: "i.mov", clip_duration_ms: 5000 }, { id: "x2", name: "Outro", clip: "o.mov", clip_duration_ms: 7000 }] };
  await p.evaluate((t) => window.__h['synccue.playlist-loaded']({ name: 'a.syncplaylist', text: t }), JSON.stringify(pl)); await p.waitForTimeout(500);
  const after = await rowsText(); console.log('after open:', after.slice(-60));
  await p.evaluate(() => window.__h['synccue.playlist-loaded']({ name: 'bad', text: '{"nope":1}' })); await p.waitForTimeout(500);
  const bad = await rowsText(); console.log('after bad:', bad.slice(0, 80));
  const saveBtn = p.getByTestId('playlist-save'); const hasSave = await saveBtn.count(); console.log('save button count', hasSave);
  if (hasSave) { await saveBtn.first().click(); await p.waitForTimeout(200); }
  const sent = await p.evaluate(() => window.__sent.filter(s => s[0] === 'synccue.playlist-save')); console.log('save sent:', sent.length, sent[0] && JSON.parse(sent[0][1].text).cues.map(c => c.name).join(','));
  const ok = after.includes('Intro') && after.includes('Outro') && bad.includes('Intro') && hasSave > 0 && sent.length === 1 && errs.length === 0;
  console.log('errors', JSON.stringify(errs.slice(0, 3))); console.log(ok ? 'playlist e2e: ok' : 'playlist e2e: FAIL'); await b.close(); process.exit(ok ? 0 : 1);
})();
