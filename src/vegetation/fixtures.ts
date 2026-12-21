import type { MultiPolygon, Pair, Ring } from 'polygon-clipping';
import { rectangle, type Sheet } from './geometry.ts';

function ring(points: Pair[]): Ring {
  return [...points, points[0]];
}

const shapes = {
  Rectangle: [[rectangle(.12,.15,.88,.85)]],
  Irregular: [[ring([[.13,.30],[.32,.14],[.49,.24],[.68,.13],[.86,.34],[.81,.56],[.9,.73],[.67,.84],[.45,.74],[.32,.86],[.12,.69]])]],
  Concave: [[ring([[.13,.14],[.87,.14],[.87,.36],[.40,.36],[.40,.65],[.87,.65],[.87,.86],[.13,.86]])]],
  Narrow: [[ring([[.08,.64],[.26,.48],[.44,.41],[.60,.22],[.81,.14],[.91,.30],[.67,.35],[.51,.52],[.31,.59],[.14,.79]])]],
  Circular: [[ring(Array.from({ length: 80 }, (_, i) => [.5 + .38 * Math.cos(i * Math.PI / 40), .5 + .38 * Math.sin(i * Math.PI / 40)]))]],
  'Interior holes': [[
    ring([[.12,.30],[.23,.13],[.45,.19],[.66,.12],[.87,.30],[.83,.56],[.88,.76],[.65,.86],[.39,.79],[.19,.86],[.11,.64]]),
    ring([[.26,.44],[.39,.34],[.48,.43],[.42,.57],[.28,.59]]),
    ring([[.62,.49],[.72,.45],[.76,.58],[.68,.68],[.58,.64]])
  ]],
  Disconnected: [
    [ring([[.10,.22],[.27,.17],[.41,.31],[.36,.51],[.15,.54]])],
    [ring([[.52,.36],[.73,.22],[.88,.36],[.89,.66],[.72,.82],[.49,.75]])],
    [ring([[.14,.68],[.34,.59],[.43,.77],[.25,.88]])]
  ]
} satisfies Record<string, MultiPolygon>;

export const shapeNames = Object.keys(shapes) as (keyof typeof shapes)[];
export type Shape = keyof typeof shapes;

export function fixture(shape: Shape, { width, height }: Sheet): MultiPolygon {
  return shapes[shape].map(polygon => polygon.map(path => path.map(([x, y]) => {
    const diameter = Math.min(width, height);
    return shape === 'Circular' ? [width / 2 + (x - .5) * diameter, height / 2 + (y - .5) * diameter] :
      [x * width, y * height];
  })));
}
