import { laserLayout, type Bounds } from '../laser/geometry.ts';
import { rectangle } from './geometry.ts';

export function selectedFootprint(bounds: Bounds, width: number, margin: number) {
  const layout = laserLayout(bounds, width, margin);
  const [west, south, east, north] = bounds;
  const [left, top] = layout.project({ lon: west, lat: north });
  const [right, bottom] = layout.project({ lon: east, lat: south });
  const sheet = { width: layout.width, height: layout.height };
  const footprint = { left, top, width: right - left, height: bottom - top };
  const feature = { id: `selection:${bounds.join(',')}`, geometry: [[rectangle(left, top, right, bottom)]] };
  return { sheet, footprint, feature, margin: layout.margin };
}
