const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.clock.install();
    await page.goto(process.argv[2] || 'http://127.0.0.1:8121/');
    const filmstrip = page.getByRole('region', { name: 'Filmstrip' });
    const first = filmstrip.getByRole('article', { name: 'Prism Motion Study', exact: true });
    const second = filmstrip.getByRole('article', { name: 'Paper Observatory', exact: true });
    await first.waitFor({ timeout: 2000 });
    assert(await first.getByText('1:30', { exact: true }).isVisible());
    assert(await first.getByRole('img', { name: 'Local video' }).isVisible());
    assert.equal(await second.getByRole('img', { name: 'Local video' }).count(), 0);
    const feature = page.getByRole('region', { name: 'Featured scene' });
    const heading = feature.getByRole('heading');
    const third = filmstrip.getByRole('article', { name: 'Fog at the Harbor', exact: true });
    const remote = filmstrip.getByRole('article', { name: 'Dock Lights', exact: true });
    assert.equal(await remote.getByRole('img', { name: 'Local video' }).count(), 0);

    await second.hover();
    const highlighted = await second.getByRole('button', { name: 'Select Paper Observatory' })
      .evaluate(button => getComputedStyle(button).borderColor);
    assert.equal(highlighted, 'rgb(255, 227, 175)');
    await page.clock.runFor(250);
    await third.hover();
    await page.clock.runFor(200);
    assert.equal(await heading.textContent(), 'Prism Motion Study');
    await page.clock.runFor(225);
    assert.equal(await heading.textContent(), 'Fog at the Harbor');
    assert(await feature.getByText('Northbank Studio').isVisible());
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.match(await feature.locator('.screen-art img').last().getAttribute('src'), /artwork-3/);

    await second.getByRole('button', { name: 'Watch Later for Paper Observatory' }).click();
    assert.equal(await heading.textContent(), 'Fog at the Harbor');
    assert.equal(await second.getByRole('button', { name: 'Watch Later for Paper Observatory' })
      .getAttribute('aria-pressed'), 'false');
    const secondTrigger = second.getByRole('button', { name: 'Select Paper Observatory' });
    await secondTrigger.click();
    const details = page.getByRole('dialog', { name: 'Paper Observatory' });
    await details.waitFor({ timeout: 2000 });
    for (const value of [
      'A handmade observatory model catches the last of the afternoon light.',
      'Élodie Ångström, Samira Bell', 'Architecture, Experimental', '5 / 5', 'No local video files',
    ]) {
      assert(await details.getByText(value, { exact: true }).isVisible(), value);
    }
    assert(await details.getByText('Sample playback unavailable', { exact: true }).isVisible());
    await details.getByRole('button', { name: 'Close details' }).click();
    assert(await secondTrigger.evaluate(button => button === document.activeElement));
    assert.equal(await heading.textContent(), 'Paper Observatory');
    assert.equal(await feature.getByRole('button', { name: 'Play' }).count(), 0);
    const save = feature.getByRole('button', { name: 'Watch Later' });
    assert.equal(await save.getAttribute('aria-pressed'), 'false');
    await save.click();
    assert.equal(await second.getByRole('button', { name: 'Watch Later for Paper Observatory' })
      .getAttribute('aria-pressed'), 'true');

    assert.equal(await filmstrip.getByRole('article').count(), 72);
    assert.equal(await filmstrip.getByRole('article', { name: /Hidden Lantern Archive/ }).count(), 0);
    const previous = filmstrip.getByRole('button', { name: 'Previous scenes' });
    const next = filmstrip.getByRole('button', { name: 'Next scenes' });
    assert(await previous.isDisabled());
    const nextBounds = await next.boundingBox();
    for (let steps = 0; steps < 25 && await next.isEnabled(); steps++) {
      await page.mouse.click(nextBounds.x + nextBounds.width / 2, nextBounds.y + nextBounds.height / 2);
      await page.clock.runFor(100);
    }
    assert(await next.isDisabled());
    const last = filmstrip.getByRole('button', { name: 'Select North at Noon · Night Study' });
    assert(await last.evaluate(button => {
      const bounds = button.getBoundingClientRect();
      const track = button.closest('.filmstrip-track').getBoundingClientRect();
      return bounds.left >= track.left && bounds.right <= track.right;
    }));
    const scrollBefore = await last.evaluate(button => button.closest('.filmstrip-track').scrollLeft);
    await last.click();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(await last.evaluate(button => button.closest('.filmstrip-track').scrollLeft), scrollBefore);
    assert.equal(await heading.textContent(), 'North at Noon · Night Study');
    assert(await previous.isEnabled());

  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
