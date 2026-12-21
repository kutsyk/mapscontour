import type { BotanicalKind } from './symbols.ts';

export const palettes = {
  olive: { name: 'Natural Olive', colors: ['#40583C', '#536E49', '#71845B', '#89976A', '#C0C9A0'] },
  forest: { name: 'Deep Forest', colors: ['#304A36', '#405C42', '#59734F', '#7C9267', '#A5B58A'] },
  sage: { name: 'Soft Sage', colors: ['#66775B', '#81946D', '#9BAB83', '#B4C19B', '#D0D8B9'] },
  autumn: { name: 'Autumn', colors: ['#746043', '#A28752', '#BF985B', '#D1B778', '#A9A780'] }
};
export const styles = {
  organic: 'Organic botanical',
  silhouette: 'Minimal silhouette',
  outline: 'Architectural outline',
  stippled: 'Stippled',
  monochrome: 'Solid monochrome'
};
export const distributions = {
  natural: 'Even natural spacing',
  uniform: 'Uniform random',
  clustered: 'Organic clusters',
  canopy: 'Overlapping canopy',
  rows: 'Regular rows',
  noise: 'Noise-based'
};

export type Distribution = keyof typeof distributions;
export type BotanicalLayer = {
  kind: BotanicalKind;
  density: number;
  sizes: [number, number];
  distribution: Distribution;
  spacing: number;
};
export type Template = {
  name: string;
  layers: BotanicalLayer[];
  clustering: number;
  tint: number;
  detail: number;
  boundary: 'clip' | 'inside' | 'margin';
};

export const templates = {
  smallPark: {
    name: 'Small urban park', clustering: .22, tint: .07, detail: .8, boundary: 'inside',
    layers: [
      { kind: 'grass', density: .08, sizes: [.65, 1.15], distribution: 'natural', spacing: 1.5 },
      { kind: 'deciduous', density: .025, sizes: [1.2, 2.65], distribution: 'natural', spacing: 1.55 }
    ]
  },
  largePark: {
    name: 'Large urban park', clustering: .74, tint: .11, detail: .85, boundary: 'inside',
    layers: [
      { kind: 'grass', density: .14, sizes: [.65, 1.25], distribution: 'noise', spacing: 1 },
      { kind: 'deciduous', density: .105, sizes: [1.35, 3.25], distribution: 'clustered', spacing: 1 }
    ]
  },
  forest: {
    name: 'Dense forest', clustering: .33, tint: .36, detail: .95, boundary: 'clip',
    layers: [
      { kind: 'deciduous', density: .48, sizes: [1.6, 3.5], distribution: 'canopy', spacing: .18 }
    ]
  },
  woodland: {
    name: 'Open woodland', clustering: .51, tint: .08, detail: .95, boundary: 'inside',
    layers: [
      { kind: 'grass', density: .045, sizes: [.7, 1.15], distribution: 'clustered', spacing: 1.5 },
      { kind: 'deciduous', density: .105, sizes: [1.6, 3.45], distribution: 'clustered', spacing: 1.12 }
    ]
  },
  meadow: {
    name: 'Grass and meadow', clustering: .28, tint: .12, detail: .82, boundary: 'inside',
    layers: [
      { kind: 'grass', density: .56, sizes: [.65, 1.5], distribution: 'noise', spacing: 1.1 }
    ]
  }
} satisfies Record<string, Template>;

export type TemplateId = keyof typeof templates;
export type Settings = {
  template: TemplateId;
  palette: keyof typeof palettes;
  style: keyof typeof styles;
  seed: number;
  treeDensity: number;
  grassDensity: number;
  symbolScale: number;
  treeSize?: number;
  grassSize?: number;
  clustering?: number;
  tint?: number;
  detail?: number;
  distribution?: Distribution;
  forest: 'mixed' | 'deciduous' | 'conifer';
  boundary?: Template['boundary'];
  margin: number;
  minFeature: number;
  rotation: number;
  limit: number;
};

export const defaultSettings: Settings = {
  template: 'smallPark', palette: 'olive', style: 'organic', seed: 42,
  treeDensity: 1, grassDensity: 1, symbolScale: 1, forest: 'mixed', margin: .5,
  minFeature: .2, rotation: 0, limit: 16000
};
