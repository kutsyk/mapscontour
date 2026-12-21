import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('requestfailed', (r) => errors.push(r.url()));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const upload = (file) => page.locator('.wood input[accept=".svg"]').setInputFiles(file);
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('tab', { name: 'Wooden Map 3D Studio' }).click();
  const fixture = path.resolve('tests/fixtures/wood.svg');
  const svg = await readFile(fixture, 'utf8');
  async function drop(target, names, contents = svg) {
    const dataTransfer = await page.evaluateHandle(
      ({ names, contents }) => {
        const transfer = new DataTransfer();
        for (const name of names) transfer.items.add(new File([contents], name));
        return transfer;
      },
      { names, contents },
    );
    const destination = page.locator(target);
    await destination.dispatchEvent('dragenter', { dataTransfer });
    await destination.dispatchEvent('dragover', { dataTransfer });
    await page.locator('.wood-drop').waitFor();
    await destination.dispatchEvent('drop', { dataTransfer });
    await page.locator('.wood-drop').waitFor({ state: 'hidden' });
    await dataTransfer.dispose();
  }
  await drop('.wood-empty', ['design.SVG']);
  await page.locator('.wood article').first().waitFor();
  assert.equal(await page.locator('.wood article').count(), 9);
  for (const names of [['design.txt'], ['one.svg', 'two.svg']]) {
    await drop('.wood-scroll canvas', names);
    assert.match(await page.locator('.wood [role=alert]').innerText(), /Drop one SVG/);
  }
  await drop('.wood-scroll canvas', ['broken.svg'], '<svg>');
  await page.getByText(/Invalid SVG XML/).waitFor();
  assert.equal(await page.locator('.wood-heading h2').innerText(), 'design.SVG');
  assert.equal(await page.locator('.wood article').count(), 9);
  await upload(fixture);
  await page.getByText('wood.svg', { exact: true }).waitFor();
  const analysis = await page.evaluate(
    async (raw) => {
      const { analyze } = await import('/src/wood/svg.ts');
      const { standard } = await import('/src/wood/project.ts');
      const { reconstruct, solid } = await import('/src/wood/geometry.ts');
      const svg = raw.replace(
        '</svg>',
        '<script>window.injected=1</script><image href="https://invalid.invalid/pixel"/><use href="https://invalid.invalid/external"/></svg>',
      );
      const d = await analyze(svg, 0.01, new AbortController().signal, () => {});
      const { areas } = reconstruct(d, standard);
      return {
        roads: solid(areas.Roads, d.width, d.height).area,
        land: solid(areas.Land, d.width, d.height).area,
        origin: d.groups['#00E0E0'][0].paths[0].points[0],
        black: d.groups['#000000'].length,
        injected: !!window.injected,
        warnings: d.warnings,
      };
    },
    await readFile(fixture, 'utf8'),
  );
  assert.equal(analysis.injected, false);
  assert.equal(analysis.black, 2);
  assert.equal(analysis.roads, 360);
  assert.equal(analysis.land, 6440);
  assert.deepEqual(analysis.origin, [20, 20]);
  assert.match(analysis.warnings.join(), /external/);
  await click('2 · Check layers');
  await click('3 · Generate 3D');
  await click('Black frame');
  await click('Front');
  async function download(button) {
    const waiting = page.waitForEvent('download');
    await click(button);
    return readFile(await (await waiting).path());
  }
  const bytes = await download('GLB');
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const nodes = Object.fromEntries(gltf.nodes.map((n) => [n.name, n]));
  assert.equal(nodes['MapsContour wooden map'].matrix[0], 0.001);
  assert.equal(nodes.Frame.matrix[14], 6);
  assert.equal(nodes.Roads.matrix[14], 6);
  assert.equal(nodes.Base.matrix[10], 3);
  assert.ok(gltf.images.length >= 4);
  const base = gltf.meshes[nodes.Base.mesh].primitives[0];
  const pos = gltf.accessors[base.attributes.POSITION];
  assert.equal(pos.max[0] - pos.min[0], 100);
  assert.equal(pos.max[1] - pos.min[1], 80);
  await click('Explode');
  const json = await download('Save JSON');
  const options = JSON.parse(json).options;
  assert.ok(options.black && options.gap > 0);
  await page
    .locator('.wood input[accept=".json"]')
    .setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: json });
  await page.locator('.wood article').first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await click('2 · Check layers');
  await click('3 · Generate 3D');
  await click('Assemble');
  await click('Isometric');
  const png = await download('PNG');
  assert.equal(Math.max(png.readUInt32BE(16), png.readUInt32BE(20)), 2048);
  await drop('.wood-mount canvas', ['replacement.svg']);
  await page.getByText('replacement.svg', { exact: true }).waitFor();
  assert.equal(await page.locator('.wood article').count(), 9);
  if (process.env.WOOD_NY_SVG) {
    await upload(process.env.WOOD_NY_SVG);
    const water = page.locator('.wood article').filter({ hasText: '#0000FF' });
    await water.getByText(/Approve shortest/).click();
    await click('2 · Check layers');
    await page.getByText(/2 connections along frame/).waitFor();
    await click('3 · Generate 3D');
    await click('Natural frame');
    await click('Front');
    assert.ok((await download('GLB')).length > 100000);
  }
  assert.deepEqual(errors, []);
  console.log('Wood studio browser checks passed');
} finally {
  await browser.close();
}
