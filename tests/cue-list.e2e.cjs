// E2E: serve vendor/nodebase/apps/shell/dist/renderer on :8765 first (python3 -m http.server 8765), then: node tests/cue-list.e2e.cjs
// Opens Cue List from the Library area's panel menu (the area with the Library tab), plays, goes next, and checks that the buttons do not move.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio'] }); const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
    await p.locator('.uw-area', { hasText: 'Library' }).locator('select[aria-label="Which panel?"]').first().selectOption({ label: 'Cue List' }, { force: true }); await p.waitForTimeout(1500);
  const play = p.getByTestId('cue-Play'); console.log('play btn', await play.count());
  if (await play.count()) {
    const names = ['Play','Pause','Previous','Next','Stop','Panic']; const boxes = async () => JSON.stringify(await p.evaluate((ns) => { const w = document.querySelector('[data-testid=cue-panel]').getBoundingClientRect(); return ns.map(n => { const r = document.querySelector('[data-testid=cue-' + n + ']').getBoundingClientRect(); return [Math.round((r.x - w.x) * 10) / 10, Math.round((r.y - w.y) * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; }); }, names)); // positions relative to the panel itself: the page may scroll or move the panel as a whole, but nothing inside may shift
    const before = await boxes(); await play.click(); await p.waitForTimeout(800); await p.getByTestId('cue-Next').click(); await p.waitForTimeout(500);
    const after = await boxes(); console.log('buttons moved:', before !== after); if (before !== after) { console.log(before); console.log(after); }
    console.log((await p.getByTestId('cue-row-c2').evaluate(e => e.parentElement.parentElement.innerText.replace(/\n/g,' | ').slice(0,200))));
    await p.screenshot({ path: '/tmp/pw/cue.png' });
  }
  console.log('errors', JSON.stringify(errs.slice(0, 3))); await b.close();
})();
