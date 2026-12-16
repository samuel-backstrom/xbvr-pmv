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
    await dialog.getByRole('button', { name: 'Close playback' }).click();
    assert(await heading.isVisible());
    assert.deepEqual(remoteRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
