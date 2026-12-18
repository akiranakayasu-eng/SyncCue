// E2E: Body input panel in SyncCue plays a recording and the readouts move. Serve vendor/nodebase/apps/shell/dist/renderer on :8765 first.
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
  await p.locator('.uw-area', { hasText: 'Library' }).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Body input' }, { force: true }); await p.waitForTimeout(800);
  const sample = JSON.parse(fs.readFileSync('tests/fixtures/body-frame.json', 'utf8'));
  const lines = [0, 1, 2, 3].map(i => JSON.stringify({ ...sample, centroid: [0.1 * i, 0, 1 + 0.1 * i], velocity: [0.5, 0, 0], t: i })).join('\n');
  await p.getByTestId('body-file').setInputFiles({ name: 'rec.jsonl', mimeType: 'text/plain', buffer: Buffer.from(lines) }); await p.waitForTimeout(600);
  const present = await p.getByTestId('body-present').getAttribute('data-on'); const src = await p.getByTestId('body-source').innerText();
  const text = await p.getByTestId('body-panel').innerText(); console.log(src, '|', text.replace(/\n/g, ' ').slice(0, 160));
  const ok = present === '1' && /4/.test(src) && errs.length === 0; console.log('errors', JSON.stringify(errs.slice(0, 3))); console.log(ok ? 'body e2e: ok' : 'body e2e: FAIL'); await b.close(); process.exit(ok ? 0 : 1);
})();
