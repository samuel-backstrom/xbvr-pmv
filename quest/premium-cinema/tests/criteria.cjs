const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(process.argv[2] || 'http://127.0.0.1:8125/');
    const dock = page.getByRole('navigation', { name: 'Library destinations' });
    const search = dock.getByRole('button', { name: 'Search', exact: true });
    const gallery = page.getByRole('region', { name: 'Scene gallery' });
    const cards = gallery.getByRole('article');
    const firstTitle = () => cards.first().getAttribute('aria-label');

    await search.click({ timeout: 2000 });
    const query = page.getByRole('searchbox', { name: 'Search scenes' });
    const searchPanel = page.getByRole('region', { name: 'Search', exact: true });
    const scenes = dock.getByRole('button', { name: 'Scenes', exact: true });
    await scenes.hover();
    const scenesLabel = await scenes.getByText('Scenes', { exact: true }).elementHandle();
    await page.waitForFunction(label => getComputedStyle(label).opacity === '1', scenesLabel, { timeout: 1000 });
    const dockBounds = await dock.boundingBox();
    const panelBounds = await searchPanel.boundingBox();
    assert(panelBounds.x >= dockBounds.x + dockBounds.width);
    await query.hover();
    await page.waitForFunction(label => getComputedStyle(label).opacity === '0', scenesLabel, { timeout: 1000 });
    await query.fill('Quiet Hours');
    assert.equal(await firstTitle(), 'Prism Motion Study · Quiet Hours');
    assert.equal(await cards.count(), 12);
    await query.press('Escape');
    assert.equal(await search.getAttribute('aria-expanded'), 'false');
    assert.equal(await cards.count(), 12);
    await search.click();
    assert.equal(await query.inputValue(), 'Quiet Hours');
    await query.fill('elodie angstrom');
    assert.equal(await firstTitle(), 'Prism Motion Study');
    await query.fill('cloudfen studio');
    assert.equal(await firstTitle(), 'Paper Observatory');
    await query.fill('no matching scene');
    assert(await page.getByRole('status').getByText('No scenes match your criteria.').isVisible());
    await page.getByRole('button', { name: 'Reset search and filters' }).click();
    assert.equal(await firstTitle(), 'Prism Motion Study');
    await query.press('Escape');

    const filters = dock.getByRole('button', { name: 'Filters', exact: true });
    await filters.click({ timeout: 2000 });
    const panel = page.getByRole('region', { name: 'Filters' });
    await panel.getByLabel('Availability').selectOption({ label: 'Has local video' });
    await panel.getByRole('button', { name: 'Close filters' }).click();
    assert.equal(await filters.getAttribute('aria-description'), 'Availability: Has local video');
    await page.mouse.move(900, 688);
    await page.keyboard.press('End');
    await gallery.getByRole('article', { name: 'Light Through Glass · Night Study', exact: true }).waitFor();
    assert.equal(await cards.count(), 24);
    await page.getByRole('button', { name: 'Back to top' }).click();
    assert.equal(await cards.count(), 24);
    assert.equal(await firstTitle(), 'Prism Motion Study');

    await page.keyboard.press('End');
    await page.waitForFunction(() => scrollY > 0);
    await filters.click();
    await panel.getByLabel('Watched').selectOption({ label: 'Watched', exact: true });
    await page.waitForFunction(() => scrollY === 0);
    assert.equal(await cards.count(), 6);
    assert.equal(await firstTitle(), 'Fog at the Harbor');

    const clear = panel.getByRole('button', { name: 'Clear filters' });
    await clear.click();
    await panel.getByLabel('In Progress').selectOption({ label: 'In progress', exact: true });
    await panel.getByLabel('Studio').selectOption({ label: 'Cloudfen Studio' });
    await panel.getByRole('checkbox', { name: 'Architecture' }).check();
    await panel.getByRole('checkbox', { name: 'Night' }).check();
    assert.equal(await cards.count(), 6);
    assert.equal(await firstTitle(), 'Blue Hour Walk');
    await clear.click();
    await panel.getByLabel('Watch Later').selectOption({ label: 'Saved', exact: true });
    assert.equal(await cards.count(), 2);
    assert.equal(await firstTitle(), 'Paper Observatory');
    await gallery.getByRole('button', { name: 'Watch Later for Paper Observatory', exact: true }).click();
    assert.equal(await cards.count(), 1);
    assert.equal(await firstTitle(), 'Light Through Glass');
    await clear.click();
    await panel.getByRole('button', { name: 'Close filters' }).click();

    const sort = dock.getByRole('button', { name: 'Sort', exact: true });
    await sort.click({ timeout: 2000 });
    const ordering = page.getByLabel('Sort order');
    assert.equal(await ordering.locator('option:checked').textContent(), 'Newest release');
    await ordering.selectOption({ label: 'Recently added' });
    assert.equal(await firstTitle(), 'Prism Motion Study');
    assert.equal(await cards.nth(1).getAttribute('aria-label'), 'North at Noon · Long Shadows');
    await ordering.selectOption({ label: 'Title A–Z' });
    assert.equal(await firstTitle(), 'A Compass on the Table');
    await ordering.selectOption({ label: 'Duration longest first' });
    assert.equal(await firstTitle(), 'The Quiet Workshop');

    await search.click();
    assert.equal(await sort.getAttribute('aria-expanded'), 'false');
    await query.fill('Night Study');
    await filters.click();
    await panel.getByLabel('Studio').selectOption({ label: 'Northbank Studio' });
    assert.deepEqual(await cards.evaluateAll(entries => entries.map(card => card.getAttribute('aria-label'))),
      ['Fog at the Harbor · Night Study', 'Dock Lights · Night Study']);
    await sort.click();
    assert.equal(await ordering.locator('option:checked').textContent(), 'Duration longest first');
    await ordering.selectOption({ label: 'Title A–Z' });
    assert.equal(await firstTitle(), 'Dock Lights · Night Study');
    await page.getByRole('button', { name: 'Close sort' }).click();
    assert.equal(await firstTitle(), 'Dock Lights · Night Study');
    for (const criterion of ['Search: Night Study', 'Studio: Northbank Studio', 'Sort: Title A–Z']) {
      assert(await page.getByText(criterion, { exact: true }).isVisible(), criterion);
    }

    const filteredScene = 'Dock Lights · Night Study';
    await gallery.getByRole('button', { name: 'Select ' + filteredScene, exact: true }).click();
    const details = page.getByRole('dialog', { name: filteredScene });
    await details.getByRole('button', { name: 'Play sample' }).click();
    const closePlayback = page.getByRole('button', { name: 'Close playback' });
    await closePlayback.waitFor({ timeout: 2000 });
    await page.waitForFunction(() => document.querySelector('[data-playback] video').currentTime > 0);
    await closePlayback.click();
    await details.getByRole('button', { name: 'Close details' }).click();
    assert.equal(await cards.count(), 2);
    assert.equal(await firstTitle(), filteredScene);
    await search.click();
    assert.equal(await query.inputValue(), 'Night Study');
    await filters.click();
    assert.equal(await panel.getByLabel('Studio').locator('option:checked').textContent(), 'Northbank Studio');
    await sort.click();
    assert.equal(await ordering.locator('option:checked').textContent(), 'Title A–Z');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
