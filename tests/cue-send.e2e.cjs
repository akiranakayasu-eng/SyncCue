// E2E: the Send toggle starts the master and each cue change goes out as a cue command (stubbed io). Serve vendor/nodebase/apps/shell/dist/renderer on :8765 first.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { window.__sent = []; window.nodebaseIO = { send: (id, pl) => window.__sent.push([id, pl]), on: () => () => {} }; });
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.locator('.uw-area', { hasText: 'Library' }).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Cue List' }, { force: true }); await p.waitForTimeout(1500);
  const cq = () => p.evaluate(() => window.__sent.filter(s => s[0] === 'synccue.cq-send').map(s => s[1].cmd));
  await p.getByTestId('cue-Play').click(); await p.waitForTimeout(300); const before = await cq();
  await p.getByTestId('cue-send').click(); await p.waitForTimeout(200);
  const started = await p.evaluate(() => window.__sent.filter(s => s[0] === 'synccue.master-start').length);
  await p.getByTestId('cue-Next').click(); await p.waitForTimeout(300); const a1 = await cq();
  await p.getByTestId('cue-Pause').click(); await p.waitForTimeout(300); const a2 = await cq();
  await p.getByTestId('cue-Stop').click(); await p.waitForTimeout(300); const a3 = await cq();
  await p.getByTestId('cue-send').click(); await p.waitForTimeout(200);
  const stopped = await p.evaluate(() => window.__sent.filter(s => s[0] === 'synccue.master-stop').length);
  console.log('before send on:', JSON.stringify(before), '| after Next:', JSON.stringify(a1), '| Pause:', a2.length, '| Stop:', JSON.stringify(a3.at(-1)));
  const ok = before.length === 0 && started === 1 && a1.length === 2 && a1[0].c === 'stop' && a1[0].cue === 'c1' && a1[1].c === 'start' && a1[1].cue === 'c2' && a1[1].clip === 'scene-a.mov' && a2.at(-1).c === 'pause' && a3.at(-1).c === 'stop' && stopped === 1 && errs.length === 0;
  console.log('errors', JSON.stringify(errs.slice(0, 3))); console.log(ok ? 'cue-send e2e: ok' : 'cue-send e2e: FAIL'); await b.close(); process.exit(ok ? 0 : 1);
})();
