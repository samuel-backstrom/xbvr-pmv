const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.argv[2] || 'http://127.0.0.1:8124/');

    const dock = page.getByRole('navigation', { name: 'Library destinations' });
    const featured = page.getByRole('region', { name: 'Featured scene' });
    const scenes = dock.getByRole('button', { name: 'Scenes', exact: true });
    const hidden = dock.getByRole('button', { name: 'Hidden', exact: true });
    const continueWatching = dock.getByRole('button', { name: 'Continue Watching', exact: true });
    const watchLater = dock.getByRole('button', { name: 'Watch Later', exact: true });
    const save = featured.getByRole('button', { name: 'Watch Later', exact: true });

    await scenes.waitFor({ timeout: 2000 });
    assert.equal(await scenes.getAttribute('aria-current'), 'true');
    assert(await featured.getByRole('heading', { name: 'Prism Motion Study' }).isVisible());
    const results = () => page.evaluate(async () => (
      await import('/cinema.js')
    ).getResults().map(({ title, localFiles }) => ({ title, hasFile: localFiles.length > 0 })));
    const ordinary = await results();
    assert(ordinary.some(scene => scene.title === 'Prism Motion Study' && scene.hasFile));
    assert(ordinary.some(scene => scene.title === 'Paper Observatory' && !scene.hasFile));
    assert(!ordinary.some(scene => scene.title.startsWith('Hidden Lantern Archive')));

    const collapsed = await dock.boundingBox();
    const screenPosition = await featured.boundingBox();
    await scenes.hover();
    await page.waitForFunction(width => (
      document.querySelector('nav[aria-label="Library destinations"]').offsetWidth > width + 60
    ), collapsed.width);
    assert.deepEqual(await featured.boundingBox(), screenPosition);
    await page.mouse.move(900, 20);
    await page.waitForFunction(width => (
      document.querySelector('nav[aria-label="Library destinations"]').offsetWidth <= width
    ), collapsed.width);

    await hidden.click();
    assert.equal(await hidden.getAttribute('aria-current'), 'true');
    assert(await featured.getByRole('heading', { name: 'Hidden Lantern Archive', exact: true }).isVisible());
    assert((await results()).every(scene => scene.title.startsWith('Hidden Lantern Archive')));

    await continueWatching.click();
    assert.equal(await continueWatching.getAttribute('aria-current'), 'true');
    assert(await featured.getByRole('heading', { name: 'Blue Hour Walk', exact: true }).isVisible());
    assert((await results()).every(scene => scene.title.startsWith('Blue Hour Walk')));

    await watchLater.click();
    assert.equal(await watchLater.getAttribute('aria-current'), 'true');
    assert(await featured.getByRole('heading', { name: 'Paper Observatory', exact: true }).isVisible());
    await save.click();
    assert(await featured.getByRole('heading', { name: 'Light Through Glass', exact: true }).isVisible());
    await save.click();
    assert(await featured.getByText('Save a scene with Watch Later to build your queue.').isVisible());
    assert.equal(await featured.getByRole('heading').count(), 0);

    await scenes.click();
    await save.click();
    await watchLater.click();
    assert(await featured.getByRole('heading', { name: 'Prism Motion Study', exact: true }).isVisible());
    assert.equal(await save.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
