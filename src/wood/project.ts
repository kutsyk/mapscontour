export const parts = ['Base', 'Land', 'Frame', 'Roads'] as const;
export type Part = (typeof parts)[number];
export const operations = [
  'Boundary',
  'Remove',
  'Retain',
  'Line engraving',
  'Filled engraving',
  'Surface mark',
  'Ignore',
] as const;
export const finishes = ['Automatic', 'Birch', 'Water', 'Frame', 'Road', 'Burn', 'Light'] as const;
export type Mapping = {
  part: Part;
  op: (typeof operations)[number];
  material: (typeof finishes)[number];
  intensity: number;
  width: number;
  visible: boolean;
  close: boolean;
  viaFrame: boolean;
};
export const mapping = (part: Part = 'Land', op: Mapping['op'] = 'Ignore'): Mapping => ({
  part,
  op,
  material: 'Automatic',
  intensity: 0.9,
  width: 0.22,
  visible: true,
  close: false,
  viaFrame: false,
});
export const standard: Record<string, Mapping> = {
  '#00A000': mapping('Base', 'Boundary'),
  '#0000FF': mapping('Land', 'Remove'),
  '#000000': mapping('Land', 'Line engraving'),
  '#7D87B9': mapping('Land', 'Line engraving'),
  '#8CD78C': mapping('Land', 'Line engraving'),
  '#FF00FF': mapping('Frame', 'Remove'),
  '#0000A0': mapping('Frame', 'Filled engraving'),
  '#FF8000': mapping('Roads', 'Line engraving'),
  '#00E0E0': mapping('Roads', 'Retain'),
};
export const defaults = {
  wood: '#e8c999',
  water: '#326f98',
  frame: '#1e2022',
  road: '#f1d6ac',
  burn: '#412418',
  background: '#ebe9e5',
  black: false,
  roughness: 0.66,
  grain: 1,
  edge: 0.6,
  depth: 0.25,
  light: 1,
  resolution: 2048,
  tolerance: 0.05,
  gap: 0,
  base: 3,
  land: 3,
  top: 3,
  camera: [0, -0.8, 1.25, 0, 0, 0],
  layers: [true, true, true],
  transparent: false,
  pixels: 2048,
};
export type Options = typeof defaults;
export type Project = {
  version: 1;
  width: number;
  height: number;
  options: Options;
  colors: Record<string, Mapping>;
};
export const engraving = (m: Mapping) => operations.slice(3, 6).includes(m.op);
export function finish(part: Part, o: Options, material: Mapping['material'] = 'Automatic', mark = false) {
  const automatic = mark
    ? part === 'Frame' && o.black
      ? o.wood
      : o.burn
    : part === 'Base'
      ? o.water
      : part === 'Roads'
        ? o.road
        : part === 'Frame' && o.black
          ? o.frame
          : o.wood;
  return {
    Automatic: automatic,
    Birch: o.wood,
    Water: o.water,
    Frame: o.frame,
    Road: o.road,
    Burn: o.burn,
    Light: o.wood,
  }[material];
}
export const hex = /^#[0-9a-f]{6}$/i;
export function loadProject(raw: string): Project {
  const p = JSON.parse(raw) as Project;
  const fail = (): never => {
    throw Error('Invalid project. Choose a version 1 Wooden Map JSON file.');
  };
  const range = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
  if (
    p?.version !== 1 ||
    !range(p.width, 0.001, 100000) ||
    !range(p.height, 0.001, 100000) ||
    !p.options ||
    !p.colors ||
    Array.isArray(p.colors) ||
    typeof p.colors !== 'object'
  )
    fail();
  for (const [color, m] of Object.entries(p.colors)) {
    if (
      !hex.test(color) ||
      !parts.includes(m.part) ||
      !operations.includes(m.op) ||
      !finishes.includes(m.material) ||
      !range(m.intensity, 0, 1) ||
      !range(m.width, 0.001, 100) ||
      typeof m.visible !== 'boolean' ||
      typeof m.close !== 'boolean' ||
      typeof m.viaFrame !== 'boolean'
    )
      fail();
  }
  const o = p.options;
  for (const key of Object.keys(defaults) as (keyof Options)[]) {
    const v = o[key];
    if (
      typeof v !== typeof defaults[key] ||
      (typeof v === 'string' && !hex.test(v)) ||
      (typeof v === 'number' && !range(v, 0, 10000))
    )
      fail();
  }
  if (
    !Array.isArray(o.layers) ||
    o.layers.length !== 3 ||
    o.layers.some((b) => typeof b !== 'boolean') ||
    !Array.isArray(o.camera) ||
    o.camera.length !== 6 ||
    o.camera.some((n) => !range(n, -1e7, 1e7)) ||
    ![512, 1024, 2048, 4096].includes(o.resolution) ||
    !range(o.pixels, 128, 8192) ||
    !range(o.tolerance, 0.001, 2) ||
    Math.min(o.base, o.land, o.top, o.grain) <= 0 ||
    Math.max(o.roughness, o.edge, o.depth) > 1
  )
    fail();
  return p;
}

export function surfaceColor(p: Project, name: Part) {
  const override = Object.values(p.colors).find(
    (m) => m.visible && m.part === name && m.op !== 'Ignore' && !engraving(m) && m.material !== 'Automatic',
  );
  return finish(name, p.options, override?.material);
}
