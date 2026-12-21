import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const failures = [],
    downloads = [];
  page.on('pageerror', (e) => failures.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text());
  });
  page.on('requestfailed', (r) => failures.push(r.url()));
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.url());
    if (r.url().endsWith('/files/map.svg')) downloads.push(r.url());
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const click = (name) => button(name).click();
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const model = page.locator('.designer .wood-mount canvas');
  const workspace = page.locator('.designer');
  async function download(name) {
    const waiting = page.waitForEvent('download');
    await click(name);
    return readFile(await (await waiting).path());
  }
  await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle' });
  await tab('Laser map SVG').click();
  await page.locator('nav button').last().click();
  await click('Try a synthetic demo (offline)');
  await click('Open in Map Designer · Labs');
  await model.waitFor();
  assert.equal(await tab('Map Designer').getAttribute('aria-selected'), 'true');
  await click('Apply plywood preset');
  await workspace.getByText(/Draft ·/).waitFor();
  await model.waitFor();
  assert.ok(await button('GLB').isDisabled());
  await click('Preview offline sample');
  await model.waitFor();
  await click('Check sheets');
  await workspace
    .getByText(/Water areas · Remove/)
    .first()
    .waitFor({ state: 'attached' });
  assert.match((await download('Download frame.svg')).toString(), /width="250mm"/);
  await click('3D preview');
  await click('Black frame');
  await click('Explode');
  const glb = await download('GLB');
  assert.equal(glb.subarray(0, 4).toString(), 'glTF');
  const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  assert.ok(gltf.nodes.some((n) => n.name === 'Frame' && n.matrix[14] > 6));
  await click('Assemble');
  await workspace
    .locator('.designer-build')
    .getByRole('combobox', { name: 'Water areas' })
    .selectOption('raise');
  await model.waitFor();
  await click('Check sheets');
  assert.match(await workspace.innerText(), /Raised pieces · 1 piece/);
  await click('Edit area');
  await click('Return to design →');
  await click('Back to workshop');
  assert.equal(await tab('Laser map SVG').getAttribute('aria-selected'), 'true');
  await click('Labs');
  await tab('Map Designer').waitFor();
  await click('3D preview');
  await workspace.getByLabel('Generate vegetation print SVG').check();
  const fullMap = page.waitForResponse((r) => r.url().endsWith('/files/map.svg') && r.ok());
  await click('Preview offline sample');
  await fullMap;
  await model.waitFor();
  assert.ok(downloads.length > 0);
  await click('Laser SVG');
  await workspace.locator('img').waitFor();
  await workspace.getByLabel('Map width').fill('350');
  await workspace.getByText('Your design has changed').waitFor();
  assert.equal(await workspace.locator('a.download').count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await click('Preview offline sample');
  await model.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(failures, []);
  console.log('Map Designer browser checks passed');
} finally {
  await browser.close();
}
