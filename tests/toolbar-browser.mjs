import assert from 'node:assert/strict';
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, colorScheme: 'dark' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('requestfailed', (r) => errors.push(r.url()));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await page.goto('http://127.0.0.1:5173');
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const toggle = () => page.getByRole('button', { name: /Switch to .* mode/ }).click();
  const theme = () => page.locator('html').getAttribute('data-theme');
  const capture = async (name) => {
    if (process.env.TOOLBAR_SCREENSHOTS)
      await page.screenshot({ path: path.join(process.env.TOOLBAR_SCREENSHOTS, name + '.png') });
  };
  await tab('Terrain STL').waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await theme(), 'dark');
  await capture('terrain-dark');
  const selection = await page.locator('.measure').first().innerText();
  await page.getByLabel('Sheet format').selectOption('A3');
  await page.getByLabel('Sheet orientation').selectOption('landscape');
  await page.getByRole('button',{name:'Set sheet area'}).click();
  assert.match(await page.locator('.measure').first().innerText(),/0\.420 × 0\.297 km/);
  await toggle();
  assert.equal(await theme(), 'light');
  assert.equal(await page.locator('.measure').first().innerText(), selection);
  // MapLibre animates paint changes for 300 ms.
  await page.waitForTimeout(500);
  await capture('terrain-light');
  await page.getByRole('button', { name: '3D preview', exact: false }).first().click();
  await page.locator('.terrain canvas').waitFor();
  await toggle();
  await page.waitForTimeout(350);
  await capture('terrain-3d-dark');
  await toggle();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await theme(), 'light');
  await tab('Terrain STL').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await tab('Laser map SVG').getAttribute('aria-selected'), 'true');
  await toggle();
  await capture('laser-dark');
  const labs = page.getByRole('button', { name: 'Labs', exact: true });
  const back = page.getByRole('button', { name: 'Back to workshop' });
  assert.equal(await tab('Vegetation Studio').count(), 0);
  assert.equal(await page.getByRole('tab').count(), 3);
  await labs.click();
  assert.equal(await tab('Vegetation Studio').getAttribute('aria-selected'), 'true');
  assert.equal(await tab('Laser map SVG').count(), 0);
  await page.getByText('In development').waitFor();
  await capture('plants-dark');
  await back.click();
  assert.equal(await tab('Laser map SVG').getAttribute('aria-selected'), 'true');
  await labs.click();
  await page.getByRole('button', { name: 'Edit map selection' }).click();
  assert.equal(await tab('Laser map SVG').getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('.measure').first().innerText(), selection);
  await tab('Wooden Map 3D Studio').click();
  await page.locator('.wood input[accept=".svg"]').setInputFiles('tests/fixtures/wood.svg');
  await page.locator('.wood article').first().waitFor();
  await capture('wood-dark');
  await toggle();
  assert.equal(await page.locator('.wood article').count(), 9);
  await toggle();
  for (const width of [1161, 1050, 951, 910, 741, 701, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.locator('.workshop-bar').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.equal(overflow, 0, 'Toolbar overflow at ' + width);
    if (width === 390) await capture('mobile-dark');
    await labs.click();
    assert.equal(
      await page.locator('.workshop-bar').evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
      'Labs overflow at ' + width,
    );
    if (width === 390) await capture('mobile-labs');
    await back.click();
    assert.equal(await tab('Wooden Map 3D Studio').getAttribute('aria-selected'), 'true');
  }
  await tab('Terrain STL').click();
  assert.equal(await tab('Terrain STL').getAttribute('aria-selected'), 'true');
  await tab('Wooden Map 3D Studio').click();
  assert.equal(await page.locator('.wood article').count(), 9);
  assert.deepEqual(errors, []);
  console.log('Toolbar tests passed');
} finally {
  await browser.close();
}
