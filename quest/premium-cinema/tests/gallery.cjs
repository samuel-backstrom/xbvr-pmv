const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(process.argv[2] || 'http://127.0.0.1:8123/');
    const gallery = page.getByRole('region', { name: 'Scene gallery' });
    const cards = gallery.getByRole('article');
    const screen = page.locator('[data-screen]');
    const startingY = (await screen.boundingBox()).y;

    await gallery.waitFor({ timeout: 2000 });
    const initialCount = await cards.count();
    assert(initialCount > 0 && initialCount < 72);
    await page.mouse.move(900, 688);
    await page.mouse.wheel(0, 770);
    await page.waitForFunction(y => scrollY > y, startingY);
    assert((await screen.boundingBox()).y < startingY);
    assert(await page.locator('[data-ambient] img').isVisible());

    for (let tries = 0; tries < 10 && await cards.count() < 72; tries++) {
      const count = await cards.count();
      await page.keyboard.press('End');
      await page.waitForFunction(previous =>
        document.querySelectorAll('[data-gallery] article').length > previous, count);
    }
    const ids = await cards.evaluateAll(entries => entries.map(card => Number(card.dataset.sceneId)));
    const expected = Array.from({ length: 78 }, (_, index) => index + 1).filter(id => id % 13 !== 0);
    assert.deepEqual(ids, expected);
    await page.keyboard.press('End');
    await page.waitForFunction(() => {
      const root = document.documentElement;
      return Math.abs(root.scrollHeight - root.clientHeight - scrollY) <= 1;
    });
    assert.equal(await cards.count(), 72);

    const deep = gallery.getByRole('article', { name: 'Paper Observatory · Quiet Hours', exact: true });
    const sceneName = await deep.getAttribute('aria-label');
    await deep.evaluate(async card => {
      card.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await deep.hover();
    const featured = page.getByRole('region', { name: 'Featured scene' }).getByRole('heading');
    await page.waitForFunction(title => document.querySelector('[data-title]').textContent === title, sceneName, { timeout: 5000 });
    const size = gallery.getByLabel('Card size');
    for (const [label, columns] of [['Medium', 5], ['Small', 7], ['Large', 3]]) {
      await size.selectOption({ label });
      assert.equal(await gallery.locator('[data-gallery-grid]').evaluate(grid =>
        getComputedStyle(grid).gridTemplateColumns.split(' ').length), columns);
      const bounds = await deep.boundingBox();
      assert(bounds.y >= 0 && bounds.y + bounds.height <= 900);
    }

    assert(await deep.getByText('8:00', { exact: true }).isVisible());
    assert.equal(await deep.getByRole('img', { name: 'Local video' }).count(), 0);
    const local = gallery.getByRole('article', { name: 'Prism Motion Study', exact: true });
    assert.equal(await local.getByRole('img', { name: 'Local video' }).count(), 1);
    const bookmark = deep.getByRole('button', { name: 'Watch Later for ' + sceneName });
    await bookmark.click();
    assert.equal(await bookmark.getAttribute('aria-pressed'), 'true');
    const strip = page.getByRole('region', { name: 'Filmstrip' });
    assert.equal(await strip.getByRole('button', { name: 'Watch Later for ' + sceneName })
      .getAttribute('aria-pressed'), 'true');

    await page.getByRole('button', { name: 'Back to top' }).click();
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await featured.textContent(), sceneName);
    const featuredCard = strip.getByRole('button', { name: 'Select ' + sceneName });
    assert.equal(await featuredCard.getAttribute('aria-current'), 'true');
    assert(await featuredCard.evaluate(button => {
      const bounds = button.getBoundingClientRect();
      const track = button.closest('.filmstrip-track').getBoundingClientRect();
      return bounds.left >= track.left && bounds.right <= track.right;
    }));
    assert.equal(await size.inputValue(), 'large');
    assert.equal(await cards.count(), 72);

    const playable = 'Prism Motion Study · Quiet Hours';
    const trigger = gallery.getByRole('button', { name: 'Select ' + playable });
    await trigger.evaluate(button => button.scrollIntoView({ block: 'center' }));
    const savedY = await page.evaluate(() => scrollY);
    assert(savedY > 2000);
    await trigger.click();
    const details = page.getByRole('dialog', { name: playable });
    await details.waitFor({ timeout: 2000 });
    assert(await details.getByText('Prism Motion Study.webm', { exact: true }).isVisible());
    assert.match(await details.locator('img').getAttribute('src'), /artwork-1\.webp$/);
    await page.mouse.move(50, 700);
    await page.mouse.wheel(0, -630);
    await details.getByRole('button', { name: 'Play sample' }).click();
    const playback = page.getByRole('dialog').filter({
      has: page.getByRole('button', { name: 'Close playback' }),
    });
    await playback.waitFor({ timeout: 2000 });
    await page.waitForFunction(() => document.querySelector('[data-playback] video').currentTime > 0);
    await playback.getByRole('button', { name: 'Close playback' }).click();
    assert(await details.getByRole('button', { name: 'Play sample' }).isVisible());
    assert.equal(await page.evaluate(() => scrollY), savedY);
    await details.getByRole('button', { name: 'Close details' }).click();
    assert.equal(await page.evaluate(() => scrollY), savedY);
    assert.equal(await featured.textContent(), playable);
    assert.equal(await trigger.getAttribute('aria-current'), 'true');
    assert(await trigger.evaluate(button => button === document.activeElement));
    assert.equal(await size.inputValue(), 'large');
    assert.equal(await cards.count(), 72);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
