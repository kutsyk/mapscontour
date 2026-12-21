import clipping from 'polygon-clipping';
import type { MultiPolygon, Pair, Polygon, Ring } from 'polygon-clipping';

export type Sheet = { width: number; height: number };
export type Box = [number, number, number, number];

export function rectangle(left: number, top: number, right: number, bottom: number): Ring {
  return [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]];
}

export function bounds(ring: Ring): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    box[0] = Math.min(x, box[0]); box[1] = Math.min(y, box[1]);
    box[2] = Math.max(x, box[2]); box[3] = Math.max(y, box[3]);
  }
  return box;
}

function ringArea(ring: Ring) {
  return Math.abs(ring.reduce((sum, [x, y], i) => {
    const [a, b] = ring[(i + 1) % ring.length];
    return sum + x * b - a * y;
  }, 0)) / 2;
}

export function area(polygon: Polygon) {
  return polygon.reduce((sum, ring, i) => sum + ringArea(ring) * (i === 0 ? 1 : -1), 0);
}

export function signedClearance([x, y]: Pair, polygon: Polygon) {
  let inside = false, distanceSquared = Infinity;
  for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
      const dx = bx - ax, dy = by - ay;
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * dx / dy) inside = !inside;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
      distanceSquared = Math.min(distanceSquared, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
    }
  }
  return Math.sqrt(distanceSquared) * (inside ? 1 : -1);
}

export function trimToSheet(geometry: MultiPolygon, { width, height }: Sheet): MultiPolygon {
  return geometry.length ? clipping.intersection(geometry, [rectangle(0, 0, width, height)]) : [];
}

// Circumscribed 16-sided end caps keep the requested margin even between vertices.
export function inset(polygon: Polygon, margin: number): MultiPolygon {
  if (margin <= 0) return [polygon];
  const buffers: Polygon[] = [];
  const radius = margin / Math.cos(Math.PI / 16);
  for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
      if (ax === bx && ay === by) continue;
      const angle = Math.atan2(by - ay, bx - ax);
      const endCap = (x: number, y: number, start: number): Ring =>
        Array.from({ length: 9 }, (_, j) => {
          const theta = angle + start + (j - 4) * Math.PI / 8;
          return [x + radius * Math.cos(theta), y + radius * Math.sin(theta)];
        });
      const strip = [...endCap(bx, by, 0), ...endCap(ax, ay, Math.PI)];
      buffers.push([[...strip, strip[0]]]);
    }
  }
  return clipping.difference(polygon, ...buffers);
}
