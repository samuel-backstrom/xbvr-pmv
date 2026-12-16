const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const origin = new URL(process.argv[2] || 'http://127.0.0.1:8121');
    const remoteRequests = [];
    const errors = [];
    page.on('request', request => {
      if (new URL(request.url()).origin !== origin.origin) remoteRequests.push(request.url());
    });
    page.on('pageerror', error => errors.push(error.message));
    const response = await page.goto(origin.href);
    assert.equal(response.status(), 200);
    const heading = page.getByRole('heading', { name: 'Prism Motion Study' });
    await heading.waitFor({ timeout: 2000 });
    const feature = page.getByRole('region', { name: 'Featured scene' });
    for (const metadata of ['Quasarvine Studio', 'Élodie Ångström', 'Jan 3, 2026', '1:30']) {
      assert(await feature.getByText(metadata, { exact: true }).isVisible(), metadata);
    }
    const save = page.getByRole('region', { name: 'Featured scene' }).getByRole('button', { name: 'Watch Later', exact: true });
    assert.equal(await save.getAttribute('aria-pressed'), 'false');
    await save.click();
    assert.equal(await save.getAttribute('aria-pressed'), 'true');
    await save.click();
    assert.equal(await save.getAttribute('aria-pressed'), 'false');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Prism Motion Study' });
    assert(await dialog.isVisible());
    await page.waitForFunction(() => document.querySelector('dialog video')?.currentTime > 0);
    const position = await page.evaluate(() => scrollY);
    await page.mouse.move(1320, 800);
    await page.mouse.wheel(0, 900);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await dialog.getByRole('button', { name: 'Close playback' }).click();
    assert.equal(await page.evaluate(() => scrollY), position);
    assert(await heading.isVisible());
    const filmstrip = page.getByRole('region', { name: 'Filmstrip' });
    await filmstrip.getByRole('article', { name: 'Paper Observatory', exact: true }).hover();
    await page.waitForFunction(() => {
      const headings = [...document.querySelectorAll('main h1')];
      const [previous, incoming] = headings;
      const titles = headings.map(heading => heading.textContent);
      return titles.join(' / ') === 'Prism Motion Study / Paper Observatory' &&
        previous.parentElement.textContent.includes('Quasarvine Studio') &&
        incoming.parentElement.textContent.includes('Cloudfen Studio') &&
        [previous, incoming].every(heading => {
          const opacity = Number(getComputedStyle(heading.parentElement).opacity);
          return opacity > 0 && opacity < 1;
        });
    }, null, { timeout: 2000 });
    await feature.getByText('Prism Motion Study', { exact: true }).waitFor({ state: 'detached' });
    assert.deepEqual(remoteRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
