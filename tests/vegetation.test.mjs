import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import clipping from 'polygon-clipping';

// Compile only the project's vegetation modules on Node versions without native TypeScript support.
register('data:text/javascript,' + encodeURIComponent(`
  import { readFile } from ${JSON.stringify(import.meta.resolve('node:fs/promises'))};
  import ts from ${JSON.stringify(import.meta.resolve('typescript'))};
  export async function load(url, context, next) {
    if (!url.startsWith('file:') || !(url.includes('/src/vegetation/') || url.endsWith('/src/laser/geometry.ts')) || !url.endsWith('.ts')) {
      return next(url, context);
    }
    const source = await readFile(new URL(url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  }
`));

const { chosenAreas, loadMapAreas, mapAreas } = await import('../src/vegetation/mapAreas.ts');
const { selectedFootprint } = await import('../src/vegetation/selection.ts');
const { laserLayout } = await import('../src/laser/geometry.ts');
const { generateArtwork } = await import('../src/vegetation/engine.ts');
const { area, rectangle, signedClearance } = await import('../src/vegetation/geometry.ts');
const { fixture, shapeNames } = await import('../src/vegetation/fixtures.ts');
const { catalog, drawSymbol } = await import('../src/vegetation/illustration.ts');
const { pngResolution, rasterSize, svgArtwork } = await import('../src/vegetation/export.ts');
const { defaultSettings, templates } = await import('../src/vegetation/templates.ts');

const sheet = { width: 34, height: 23 };
const feature = { id: 'fixture', geometry: fixture('Interior holes', sheet) };
const settings = { ...defaultSettings, template: 'forest', tint: 0 };
const paintedArea = geometry => geometry.reduce((sum, polygon) => sum + area(polygon), 0);

test('botanical variants are distinct, overhead vector outlines', () => {
  assert.deepEqual(Object.values(catalog).map(list => list.length), [12, 6, 6, 8, 4]);
  for (const variants of Object.values(catalog)) {
    assert.equal(new Set(variants.map(item => JSON.stringify(item.parts[0].ring))).size, variants.length);
  }
});

test('deterministic seeds and feature overrides leave other artwork reproducible', () => {
  const other = { id: 'neighbor', geometry: fixture('Concave', sheet) };
  const first = generateArtwork(sheet, [feature, other], settings);
  assert.deepEqual(first, generateArtwork(sheet, [feature, other], settings));
  const modified = generateArtwork(sheet, [{ ...feature, settings: { seed: 47 } }, other], settings);
  const otherPaint = generateArtwork(sheet, [other], settings).paint;
  assert.deepEqual(modified.paint.slice(-otherPaint.length), otherPaint);
  assert.notDeepEqual(first.paint, modified.paint);
});

test('flattened paths respect concavity, holes, disconnected regions and sheet limits', () => {
  for (const shape of shapeNames) {
    const geometry = fixture(shape, sheet).map(polygon =>
      polygon.map(ring => ring.map(([x, y]) => [x - 5, y - 4])));
    const allowed = clipping.intersection(geometry, [rectangle(0, 0, sheet.width, sheet.height)]);
    const artwork = generateArtwork(sheet, [{ ...feature, geometry }], settings);
    assert.ok(artwork.symbols > 0, shape);
    for (const mark of artwork.paint) {
      const outside = clipping.difference(mark.geometry, allowed);
      assert.ok(paintedArea(outside) < 1e-7, shape);
    }
  }
});

test('inward margin clears polygon rims and holes including the tint', () => {
  const artwork = generateArtwork(sheet, [feature], { ...settings, boundary: 'margin', margin: 1, tint: .3 });
  assert.ok(artwork.symbols > 0);
  for (const { geometry } of artwork.paint) {
    for (const polygon of geometry) for (const ring of polygon) {
      assert.ok(ring.every(point => signedClearance(point, feature.geometry[0]) >= 1 - 1e-7));
    }
  }
});

test('whole canopies and physical symbol diameter survive rotation', () => {
  const size = 2.25;
  const parts = drawSymbol('deciduous', 0, [10, 11], size, 1.26, settings, 1);
  const ring = parts[0].geometry[0][0];
  const diameter = Math.max(...ring.flatMap(([x, y]) => ring.map(([a, b]) => Math.hypot(x - a, y - b))));
  assert.ok(Math.abs(diameter - size) < 1e-9);
  const full = generateArtwork(sheet, [feature], { ...settings, boundary: 'inside', treeSize: size, style: 'silhouette' });
  assert.ok(full.symbols > 20);
  for (const mark of full.paint) {
    const outline = mark.geometry[0][0];
    const span = Math.max(...outline.flatMap(([x, y]) => outline.map(([a, b]) => Math.hypot(x - a, y - b))));
    assert.ok(Math.abs(span - size) < 1e-9);
  }
});

test('templates differ and all previewable styles export without a sheet background', () => {
  const counts = Object.keys(templates).map(template => generateArtwork(sheet, [feature], { ...settings, template }).symbols);
  assert.ok(counts[2] > counts[1] && counts[2] > counts[3]);
  assert.ok(counts[0] < counts[1]);
  for (const style of ['organic', 'silhouette', 'outline', 'stippled', 'monochrome']) {
    const svg = svgArtwork(generateArtwork(sheet, [feature], { ...settings, style }));
    assert.match(svg, /width="34mm" height="23mm" viewBox="0 0 34 23"/);
    assert.match(svg, /<path /);
    assert.doesNotMatch(svg, /<rect|<image|clipPath|transform=|<use/);
  }
});

test('empty and tiny selections and large sheets observe the production budget', () => {
  const large = { width: 841, height: 594 };
  assert.equal(generateArtwork(sheet, [], settings).paint.length, 0);
  assert.equal(generateArtwork(sheet, [{ id: 'tiny', geometry: [[rectangle(1, 1, 1.2, 1.2)]] }], settings).symbols, 0);
  const big = generateArtwork(large, [{ ...feature, geometry: fixture('Circular', large) }], { ...settings, limit: 350 });
  assert.equal(big.symbols, 350);
  assert.equal(big.limited, true);
});

test('PNG physical resolution is encoded with one pHYs chunk', async () => {
  assert.deepEqual(rasterSize(76, 55, 300), [898, 650]);
  assert.throws(() => rasterSize(841, 594, 600), /raster limit/);
  const onePixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLB0AAAAASUVORK5CYII=', 'base64');
  const initial = onePixel.buffer.slice(onePixel.byteOffset, onePixel.byteOffset + onePixel.byteLength);
  const first = await pngResolution(initial, 150).arrayBuffer();
  const next = Buffer.from(await pngResolution(first, 600).arrayBuffer());
  assert.equal(next.indexOf('pHYs'), 37);
  assert.equal(next.lastIndexOf('pHYs'), 37);
  assert.equal(next.readUInt32BE(41), 23622);
  assert.equal(next.readUInt32BE(45), 23622);
  assert.equal(next[49], 1);
  assert.deepEqual(next.subarray(54), onePixel.subarray(33));
});

test('selected area uses the laser sheet, projected corners and printable margins', () => {
  const bounds = [4.8, 52.3, 5, 52.4];
  const width = 76, margin = 3;
  const layout = laserLayout(bounds, width, margin);
  const selection = selectedFootprint(bounds, width, margin);
  assert.deepEqual(selection.sheet, { width, height: layout.height });
  const ring = selection.feature.geometry[0][0];
  assert.deepEqual(ring[0], layout.project({ lon: bounds[0], lat: bounds[3] }));
  assert.deepEqual(ring[2], layout.project({ lon: bounds[2], lat: bounds[1] }));
  assert.ok(Math.abs(selection.footprint.width - (width - 2 * margin)) < 1e-8);
  assert.ok(Math.abs(selection.footprint.height - (layout.height - 2 * margin)) < 1e-8);
  const artwork = generateArtwork(selection.sheet, [selection.feature], { ...settings, limit: 50 });
  assert.equal(artwork.symbols, 50);
  for (const { geometry } of artwork.paint) {
    assert.ok(paintedArea(clipping.difference(geometry, selection.feature.geometry)) < 1e-7);
  }
  assert.ok(svgArtwork(artwork).includes(`width="${width}mm" height="${layout.height}mm"`));
  const taller = selectedFootprint([4.8, 52.2, 5, 52.4], width, margin);
  assert.ok(taller.sheet.height > selection.sheet.height);
  assert.notEqual(taller.feature.id, selection.feature.id);
  assert.throws(() => selectedFootprint(bounds, width, width), /margin/);
});

test('mapped shape preview follows Parks / grass, preserves holes and masks water', () => {
  const bounds = [0, 0, .02, .02];
  const ring = (left, bottom, right, top) => [[left,bottom],[right,bottom],[right,top],[left,top],[left,bottom]]
    .map(([lon, lat]) => ({ lon, lat }));
  const fixtureData = [
    { type: 'relation', id: 1, tags: { type: 'multipolygon', leisure: 'park', name: 'Fixture park' }, members: [
      { type: 'way', ref: 2, role: 'outer', geometry: ring(-.005,.002,.015,.018) },
      { type: 'way', ref: 3, role: 'inner', geometry: ring(.003,.003,.005,.005) }
    ] },
    { type: 'way', id: 2, tags: { leisure: 'park' }, geometry: ring(-.005,.002,.015,.018) },
    { type: 'way', id: 4, tags: { landuse: 'recreation_ground' }, geometry: ring(.006,.008,.01,.016) },
    { type: 'way', id: 5, tags: { natural: 'water' }, geometry: ring(.011,.01,.016,.013) },
    { type: 'way', id: 6, tags: { landuse: 'grass' }, geometry: ring(.013,.015,.018,.018).slice(0, -1) },
    { type: 'way', id: 7, tags: { natural: 'tree_row' }, geometry: ring(.013,.015,.018,.018) },
    { type: 'way', id: 8, tags: { landuse: 'forest' }, geometry: ring(.013,.015,.018,.018) }
  ];
  const result = mapAreas(fixtureData, bounds, 100, 2);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.areas.map(area => area.id), ['relation-1', 'way-4']);
  const [park, recreationGround] = result.areas;
  assert.equal(park.name, 'Fixture park');
  assert.equal(recreationGround.category, 'Recreation ground');
  assert.equal(park.geometry[0].length, 2);
  const [x, y] = laserLayout(bounds, 100, 2).project({ lon: .012, lat: .011 });
  assert.ok(signedClearance([x, y], park.geometry[0]) < 0);
  assert.deepEqual(chosenAreas(result.areas, new Set(['way-4'])), [{ id: recreationGround.id, geometry: recreationGround.geometry }]);
  assert.deepEqual(chosenAreas(result.areas, new Set()), []);
  const [outer, inner] = chosenAreas(result.areas, new Set(result.areas.map(item => item.id)));
  assert.equal(paintedArea(clipping.intersection(outer.geometry, inner.geometry)), 0);
  assert.ok(Math.abs(paintedArea(outer.geometry) + paintedArea(inner.geometry) - park.areaMm2) < 1e-7);
});

test('Studio uses the cached laser feature endpoint and reads streamed progress', async t => {
  const bounds = [0, 0, .01, .01];
  const controller = new AbortController();
  const messages = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, '/api/laser/features');
    assert.deepEqual(JSON.parse(request.body), { bounds, layers: ['parks', 'water'] });
    assert.equal(request.signal, controller.signal);
    return new Response(new ReadableStream({
      start(stream) {
        for (const chunk of ['{"message":"Querying"}\n{"res', 'ult":{"elements":[]}}']) {
          stream.enqueue(new TextEncoder().encode(chunk));
        }
        stream.close();
      }
    }));
  });
  assert.deepEqual(await loadMapAreas(bounds, controller.signal, message => messages.push(message)), []);
  assert.deepEqual(messages, ['Querying']);
});
