import type { MultiPolygon, Pair, Polygon } from 'polygon-clipping';
import { area, bounds, inset, signedClearance, trimToSheet, type Sheet } from './geometry.ts';
import { catalog, drawSymbol, type Paint } from './illustration.ts';
import { palettes, templates, type BotanicalLayer, type Settings, type Template } from './templates.ts';

export type Feature = { id: string; geometry: MultiPolygon; settings?: Partial<Settings> };
export type Artwork = { sheet: Sheet; paint: Paint[]; symbols: number; limited: boolean };

function randomStream(key: readonly unknown[]) {
  let state = 2166136261;
  for (const char of JSON.stringify(key)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

type Placement = { at: Pair; size: number; clearance: number };
function plant(polygon: Polygon, layer: BotanicalLayer, template: Template, settings: Settings,
  random: () => number, limit: number): { placements: Placement[]; limited: boolean } {
  const density = (layer.kind === 'grass' ? settings.grassDensity : settings.treeDensity) * layer.density;
  const [left, top, right, bottom] = bounds(polygon[0]);
  const overrideSize = layer.kind === 'grass' ? settings.grassSize : settings.treeSize;
  const [min, max] = overrideSize === undefined ? layer.sizes.map(n => n * settings.symbolScale) : [overrideSize, overrideSize];
  const patchArea = area(polygon);
  const desired = Math.round(patchArea * density / settings.symbolScale ** 2);
  if (!desired || max < settings.minFeature) return { placements: [], limited: false };
  const mode = settings.distribution ?? layer.distribution;
  const boundary = settings.boundary ?? template.boundary;
  const placements: Placement[] = [];
  const target = Math.min(desired, limit);

  const spacing = max * layer.spacing;
  const cells = new Map<string, Placement[]>();
  const phase = random() * Math.PI * 2;
  const patchSize = Math.max(max * 3, Math.sqrt(patchArea) / 5);
  const clustering = settings.clustering ?? template.clustering;
  const cos = Math.cos(settings.rotation * Math.PI / 180), sin = Math.sin(settings.rotation * Math.PI / 180);
  const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
  const boxArea = (right - left) * (bottom - top);
  const rowStep = Math.sqrt(boxArea / Math.max(1, target));
  const rows = Math.max(1, Math.ceil((Math.abs(cos) * (bottom - top) + Math.abs(sin) * (right - left)) / rowStep));
  const columns = Math.max(1, Math.ceil((Math.abs(cos) * (right - left) + Math.abs(sin) * (bottom - top)) / rowStep));
  const attempts = mode === 'rows' ? Math.min(rows * columns, limit * 24) :
    Math.min(target * 24 + 40, Math.ceil(target * 14 * boxArea / patchArea) + 40);
  for (let i = 0; i < attempts && placements.length < target; i++) {
    const rowX = (i % columns - (columns - 1) / 2) * rowStep;
    const rowY = (Math.floor(i / columns) - (rows - 1) / 2) * rowStep;
    const x = mode === 'rows' ? centerX + rowX * cos - rowY * sin : left + random() * (right - left);
    const y = mode === 'rows' ? centerY + rowX * sin + rowY * cos : top + random() * (bottom - top);
    const size = mode === 'rows' ? (min + max) / 2 : min + (max - min) * random();
    if (size < settings.minFeature) continue;
    const clearance = signedClearance([x, y], polygon);
    // A symbol normalized to diameter one lies within this radius about its bounding-box center.
    if (clearance <= (boundary === 'clip' ? 0 : size * Math.SQRT1_2)) continue;
    if (mode === 'clustered' || mode === 'noise' || mode === 'canopy') {
      const fx = (x - left) / patchSize, fy = (y - top) / patchSize;
      const field = .5 + .24 * Math.sin(fx * 4.7 + fy * 2.3 + phase) + .23 * Math.cos(fy * 5.1 - fx * 2.8 + phase);
      const weight = mode === 'clustered' ? field ** 2 : field;
      if (random() > 1 - clustering + clustering * weight) continue;
    }
    const placement = { at: [x, y] as Pair, size, clearance };
    if (mode !== 'uniform' && mode !== 'rows') {
      const cx = Math.floor(x / spacing), cy = Math.floor(y / spacing);
      let crowded = false;
      for (let dx = -1; dx <= 1 && !crowded; dx++) {
        for (let dy = -1; dy <= 1 && !crowded; dy++) {
          crowded = cells.get(`${cx + dx},${cy + dy}`)?.some(other =>
            (x - other.at[0]) ** 2 + (y - other.at[1]) ** 2 < ((size + other.size) / 2 * layer.spacing) ** 2) ?? false;
        }
      }
      if (crowded) continue;
      const key = `${cx},${cy}`;
      const cell = cells.get(key);
      if (cell) cell.push(placement);
      else cells.set(key, [placement]);
    }
    placements.push(placement);
  }
  return { placements, limited: desired > limit };
}

export function generateArtwork(sheet: Sheet, features: Feature[], settings: Settings): Artwork {
  if (![sheet.width, sheet.height].every(n => Number.isFinite(n) && n > 0) || sheet.width > 2000 || sheet.height > 4000) {
    throw Error('Use positive sheet dimensions, up to 2,000 mm wide and 4,000 mm tall.');
  }
  const artwork: Artwork = { sheet, paint: [], symbols: 0, limited: false };
  for (const feature of features) {
    const options = { ...settings, ...feature.settings };
    const template: Template = templates[options.template];
    const boundary = options.boundary ?? template.boundary;
    const pieces = trimToSheet(feature.geometry, sheet).flatMap(polygon =>
      boundary === 'margin' ? inset(polygon, options.margin) : [polygon]);
    for (const [index, polygon] of pieces.entries()) {
      const patchArea = area(polygon);
      const tiny = patchArea < 2 * options.symbolScale ** 2;
      const tint = options.tint ?? template.tint;
      if (tint > 0) {
        artwork.paint.push({ geometry: [polygon], color: palettes[options.palette].colors[4], opacity: tint });
      }
      if (tiny) continue;
      for (const layer of template.layers) {
        const random = randomStream([options.seed, feature.id, layer.kind, index]);
        const remaining = Math.max(0, options.limit - artwork.symbols);
        const { placements, limited } = plant(polygon, layer, template, options, random, remaining);
        artwork.limited ||= limited;
        for (const { at, size, clearance } of placements) {
          const forest = options.template === 'forest';
          const kind = forest && (options.forest === 'conifer' || (options.forest === 'mixed' && random() < .38))
            ? 'conifer' : layer.kind;
          const variant = Math.floor(random() * catalog[kind].length);
          const angle = random() * Math.PI * 2;
          const shade = (forest ? 0 : 1) + Math.floor(random() * (forest ? 3 : 2));
          const marks = drawSymbol(kind, variant, at, size, angle, options, options.detail ?? template.detail,
            shade, clearance < size * Math.SQRT1_2 ? polygon : undefined);
          if (!marks.length) continue;
          artwork.paint.push(...marks);
          artwork.symbols++;
        }
      }
    }
  }
  return artwork;
}
