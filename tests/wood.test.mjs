import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
// Bundle TypeScript with the app toolchain without opening a server or writing files.
const result = await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    write: false,
    minify: false,
    target: 'es2022',
    lib: { entry: 'tests/wood-entry.ts', formats: ['es'], fileName: 'wood' },
  },
});
const {
  dimension,
  viewport,
  reconstruct,
  solid,
  compound,
  intersects,
  standard,
  finish,
  defaults,
  loadProject,
  uv,
  alongFrame,
  compose,
  canDraft,
  initialConstruction,
  plywoodSettings,
  defaultSettings,
} = await import(
  'data:text/javascript;base64,' +
    Buffer.from((Array.isArray(result) ? result[0] : result).output[0].code).toString('base64')
);
const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const item = (points, closed = true) => ({ paths: [{ points, closed }], stroke: 'black', even: false });
const source = {
  width: 100,
  height: 80,
  groups: {
    '#00A000': [item(rect(0, 0, 100, 80))],
    '#FF00FF': [item(rect(5, 5, 90, 65)), item(rect(5, 5, 90, 65))],
    '#00E0E0': [item(rect(20, 20, 60, 3)), item(rect(20, 50, 60, 3))],
    '#0000FF': [item(rect(40, 0, 20, 80)), item(rect(48, 30, 4, 10))],
  },
};
const config = { version: 1, width: 100, height: 80, options: defaults, colors: standard };
const area = (polys) => solid(polys, 100, 80).area;

test('physical units, offset viewBox and meet alignment', () => {
  for (const s of ['1in', '25.4mm', '2.54cm', '72pt', '96px', '96'])
    assert.ok(Math.abs(dimension(s).mm - 25.4) < 1e-8);
  assert.deepEqual(viewport(200, 100, [10, 20, 50, 50], ''), [2, 0, 0, 2, 30, -40]);
  assert.deepEqual(uv(20, 60, 100, 80), [0.2, 0.25]);
});
test('nested contours follow winding and even-odd rules', () => {
  const shell = rect(0, 0, 100, 80),
    hole = rect(10, 10, 20, 30);
  assert.equal(area(compound([shell, hole], false)), 8000);
  assert.equal(area(compound([shell, hole], true)), 7400);
  assert.equal(area(compound([shell, [...hole].reverse(), rect(12, 12, 5, 5)], false)), 7425);
  assert.ok(
    intersects([
      [0, 0],
      [4, 4],
      [4, 0],
      [0, 4],
    ]),
  );
});
test('separate retained bridges cross water, duplicate frame cuts and islands survive', () => {
  const { areas, warnings } = reconstruct(source, standard);
  assert.equal(area(areas.Base), 8000);
  assert.equal(area(areas.Land), 6440);
  assert.equal(area(areas.Frame), 2150);
  assert.equal(area(areas.Roads), 360);
  assert.equal(areas.Roads.length, 2);
  assert.equal(areas.Land.length, 3);
  assert.match(warnings.join(), /duplicate/);
});
test('open cuts require explicit approval, frame arcs follow corners', () => {
  const d = { ...source, groups: { '#0000FF': [item(rect(5, 5, 10, 10), false)] } };
  assert.equal(area(reconstruct(d, standard).areas.Land), 8000);
  const approved = structuredClone(standard);
  approved['#0000FF'].close = true;
  assert.equal(area(reconstruct(d, approved).areas.Land), 7900);
  const result = alongFrame(
    [
      item(
        [
          [0, 3],
          [2, 2],
          [4, 0],
        ],
        false,
      ),
    ],
    rect(0, 0, 10, 10),
  );
  assert.deepEqual(result.repairs[0], [
    [4, 0],
    [0, 0],
    [0, 3],
  ]);
});
test('extrusion is closed with outward winding and three mm volume', () => {
  assertClosedSolid(solid(reconstruct(source, standard).areas.Frame, 100, 80), 2150);
});
test('aligned water cutouts keep the land between them and matching wall edges', () => {
  const holes = [rect(10, 10, 8, 20), rect(25, 18, 11, 12), rect(50, 25, 5, 5)];
  const land = compound([rect(0, 0, 100, 80), ...holes], true);
  assertClosedSolid(solid(land, 100, 80), 8000 - 160 - 132 - 25);
});
function assertClosedSolid(mesh, expectedArea) {
  assert.equal(mesh.area, expectedArea);
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < mesh.positions.length; i += 9) {
    const tri = [0, 3, 6].map((k) => Array.from(mesh.positions.slice(i + k, i + k + 3)));
    const [[a, b, c], [d, e, f], [g, h, j]] = tri;
    volume += ((a * (e * j - f * h) - b * (d * j - f * g) + c * (d * h - e * g)) * defaults.top) / 6;
    for (let k = 0; k < 3; k++) {
      const x = tri[k].join(),
        y = tri[(k + 1) % 3].join();
      assert.notEqual(x, y);
      const key = [x, y].sort().join('|');
      edges.set(key, (edges.get(key) || 0) + (x < y ? 1 : -1));
    }
  }
  assert.ok([...edges.values()].every((n) => n === 0));
  assert.ok(Math.abs(volume - expectedArea * defaults.top) < 1e-6);
}
test('frame finish inverts title only and project settings round-trip', () => {
  const black = { ...defaults, black: true };
  assert.equal(finish('Frame', black), black.frame);
  assert.equal(finish('Frame', black, 'Automatic', true), black.wood);
  assert.equal(finish('Frame', defaults, 'Automatic', true), defaults.burn);
  assert.equal(finish('Roads', black), defaults.road);
  assert.deepEqual(loadProject(JSON.stringify(config)), config);
  assert.throws(() => loadProject(JSON.stringify({ ...config, options: { ...black, resolution: 99999 } })));
});

test('designer maps laser groups independently of colour and preserves a shared canvas', () => {
  const settings = plywoodSettings({ ...defaultSettings, width: 100, margin: 5 });
  const lake = item(rect(25, 20, 20, 10)),
    house = item(rect(10, 10, 5, 4));
  house.fill = '#000000';
  const drawing = {
    width: 100,
    height: 80,
    warnings: [],
    groups: {
      'layer:water': [lake],
      'layer:buildings': [house],
      'layer:majorRoads': [
        item(
          [
            [10, 10],
            [30, 50],
          ],
          false,
        ),
      ],
    },
  };
  const plan = compose(drawing, settings, initialConstruction);
  assert.equal(plan.colors['Major roads'].op, 'Line engraving');
  assert.equal(plan.colors.Buildings.op, 'Filled engraving');
  assert.equal(plan.colors['Water areas'].op, 'Remove');
  assert.match(plan.rim, /width="100mm" height="80mm"/);
  const { areas } = reconstruct(plan.drawing, plan.colors);
  assert.equal(area(areas.Frame), 1700);
  assert.equal(area(areas.Land), 7800);
  const raised = compose(drawing, settings, { rim: false, raised: { water: true } });
  const model = reconstruct(raised.drawing, raised.colors);
  assert.equal(area(model.areas.Roads), 200);
  assert.equal(area(model.areas.Land), 8000);
  assert.equal(raised.rim, undefined);
});

test('designer excludes open cuts and only drafts with available layers and matching stock', () => {
  const bounds = [0, 0, 0.01, 0.01];
  const snapshot = { bounds, settings: defaultSettings };
  const settings = structuredClone(defaultSettings);
  settings.layers[0].operation = 'cut';
  assert.ok(canDraft(snapshot, bounds, settings));
  const plan = compose(
    {
      width: 100,
      height: 80,
      warnings: [],
      groups: {
        'layer:majorRoads': [
          item(
            [
              [10, 10],
              [30, 50],
              [30, 10],
            ],
            false,
          ),
        ],
      },
    },
    settings,
    initialConstruction,
    true,
  );
  const model = reconstruct(plan.drawing, plan.colors);
  assert.equal(area(model.areas.Land), 8000);
  assert.match(model.warnings.join(), /open cuts excluded/);
  assert.ok(!canDraft(snapshot, [0, 0, 0.02, 0.01], settings));
  for (const patch of [{ width: 360 }, { margin: 7 }, { sourceId: 'another' }])
    assert.ok(!canDraft(snapshot, bounds, { ...settings, ...patch }));
  settings.layers.find((l) => l.id === 'parks').enabled = true;
  assert.ok(!canDraft(snapshot, bounds, settings));
});
