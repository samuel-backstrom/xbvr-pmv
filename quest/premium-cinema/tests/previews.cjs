const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

function scrollDown(page) {
  return page.evaluate(() => new Promise(resolve => {
    window.addEventListener('scroll', () => resolve(), { once: true });
    window.scrollBy(0, 10);
  }));
}

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    const url = process.argv[2] || 'http://127.0.0.1:8121/';
    await page.goto(url);

    const feature = page.getByRole('region', { name: 'Featured scene' });
    const first = page.getByRole('region', { name: 'Filmstrip' })
      .getByRole('article', { name: 'Prism Motion Study', exact: true });
    const screenPreview = feature.locator('video:visible');
    await first.hover();
    await page.clock.runFor(1999);
    assert.equal(await screenPreview.count(), 0);
    await page.clock.runFor(1);
    await screenPreview.waitFor({ timeout: 3000 });
    assert(await screenPreview.evaluate(video => video.muted && !video.paused));
    await page.mouse.move(0, 0);
    assert.equal(await screenPreview.count(), 0);
    assert(await feature.locator('.screen-art img').isVisible());

    const gallery = page.getByRole('region', { name: 'Scene gallery' });
    const galleryCard = gallery.getByRole('article', { name: 'Light Through Glass', exact: true });
    const galleryPreview = galleryCard.locator('video:visible');
    await galleryCard.scrollIntoViewIfNeeded();
    await galleryCard.hover();
    await page.clock.runFor(400);
    assert.equal(await feature.getByRole('heading').textContent(), 'Light Through Glass');
    await page.clock.runFor(1599);
    assert.equal(await galleryPreview.count(), 0);
    await page.clock.runFor(1);
    await galleryPreview.waitFor({ timeout: 3000 });
    assert(await galleryPreview.evaluate(video => video.muted && video.playsInline && !video.paused));
    assert.equal(await screenPreview.count(), 0);
    await page.mouse.move(0, 0);
    assert.equal(await galleryPreview.count(), 0);
    assert(await galleryCard.locator('img').isVisible());

    await first.scrollIntoViewIfNeeded();
    await first.hover();
    await page.clock.runFor(1900);
    const second = page.getByRole('region', { name: 'Filmstrip' })
      .getByRole('article', { name: 'Paper Observatory', exact: true });
    await second.hover();
    await page.clock.runFor(2100);
    assert.equal(await screenPreview.count(), 0);

    await first.hover();
    await page.clock.runFor(1900);
    await scrollDown(page);
    await page.clock.runFor(200);
    assert.equal(await screenPreview.count(), 0);

    await page.mouse.move(0, 0);
    await first.hover();
    await page.clock.runFor(2000);
    await screenPreview.waitFor({ timeout: 3000 });
    await scrollDown(page);
    await page.clock.runFor(100);
    assert.equal(await screenPreview.count(), 0);

    await page.goto(url);
    await page.mouse.move(0, 0);
    await first.hover();
    await page.clock.runFor(2000);
    await screenPreview.waitFor({ timeout: 3000 });
    await feature.getByRole('button', { name: 'Play', exact: true }).evaluate(button => button.click());
    assert(await page.getByRole('dialog').isVisible());
    assert.equal(await screenPreview.count(), 0);
    await page.getByRole('button', { name: 'Close playback' }).click();

    const continueWatching = page.getByRole('button', { name: 'Continue Watching' });
    await first.hover();
    await page.clock.runFor(1900);
    await continueWatching.evaluate(button => button.click());
    await page.clock.runFor(200);
    assert.equal(await screenPreview.count(), 0);
    const continued = await page.getByRole('region', { name: 'Filmstrip' })
      .getByRole('article').all();
    assert.equal(continued.length, 6);
    for (const card of continued) assert.match(await card.getAttribute('aria-label'), /^Blue Hour Walk/);

    await page.route('**/assets/prism-motion-study.*', route => route.abort());
    await page.getByRole('button', { name: 'Scenes', exact: true }).click();
    await first.hover();
    const failure = page.waitForEvent('requestfailed', {
      predicate: request => request.url().includes('prism-motion-study'),
    });
    await page.clock.runFor(2000);
    await failure;
    await feature.locator('video').waitFor({ state: 'detached' });
    assert.equal(await screenPreview.count(), 0);
    assert(await feature.locator('.screen-art img').isVisible());

    await page.unroute('**/assets/prism-motion-study.*');
    await page.goto(url);
    await page.mouse.move(0, 0);
    await first.hover();
    await page.clock.runFor(2000);
    await screenPreview.waitFor({ timeout: 3000 });
    await first.getByRole('button', { name: 'Select Prism Motion Study' })
      .evaluate(button => button.click());
    assert(await page.getByRole('dialog', { name: 'Prism Motion Study' }).isVisible());
    assert.equal(await screenPreview.count(), 0);
    await page.clock.runFor(2100);
    assert.equal(await screenPreview.count(), 0);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
