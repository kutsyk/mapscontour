import type { Ring, Pair } from 'polygon-clipping';
import type { Item, Drawing } from './svg';
import type { Mapping } from './project';

export function opening(d: Drawing, colors: Record<string, Mapping>) {
  let largest: Ring = [],
    size = 0;
  for (const [color, items] of Object.entries(d.groups)) {
    const m = colors[color];
    if (!m.visible || m.part !== 'Frame' || m.op !== 'Remove') continue;
    for (const item of items)
      for (const { points, closed } of item.paths) {
        if (!closed) continue;
        const area = Math.abs(
          points.reduce((sum, [x, y], i) => {
            const [u, v] = points[(i + 1) % points.length];
            return sum + x * v - y * u;
          }, 0),
        );
        if (area > size) {
          largest = points;
          size = area;
        }
      }
  }
  return largest;
}

const distance = (a: Pair, b: Pair) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Pair endpoints around a closed frame, choosing the shorter alternating set of arcs.
export function alongFrame(items: Item[], frame: Ring) {
  if (!frame.length) throw Error('Assign a closed frame opening first.');
  const lengths = [0];
  frame.forEach((v, i) => lengths.push(lengths[i] + distance(v, frame[(i + 1) % frame.length])));
  function locate(p: Pair) {
    let best = Infinity,
      at = 0;
    frame.forEach((v, i) => {
      const b = frame[(i + 1) % frame.length],
        x = b[0] - v[0],
        y = b[1] - v[1];
      const f = Math.min(1, Math.max(0, ((p[0] - v[0]) * x + (p[1] - v[1]) * y) / (x * x + y * y)));
      const error = distance(p, [v[0] + x * f, v[1] + y * f]);
      if (error < best) {
        best = error;
        at = lengths[i] + distance(v, b) * f;
      }
    });
    return { best, at };
  }
  const sources: Ring[] = [];
  const ends: { index: number; at: number }[] = [];
  const remaining = items.map((item) => ({
    ...item,
    paths: item.paths.filter((path) => {
      if (path.closed) return true;
      const a = locate(path.points[0]),
        b = locate(path.points.at(-1)!);
      if (Math.max(a.best, b.best) > 0.01) return true;
      const index = 2 * sources.length;
      ends.push({ index, at: a.at }, { index: index + 1, at: b.at });
      sources.push(path.points);
      return false;
    }),
  }));
  ends.sort((a, b) => a.at - b.at);
  const perimeter = lengths.at(-1)!;
  const span = ends.reduce((n, v, i) => n + (i % 2 ? v.at : -v.at), 0);
  if (span > perimeter / 2) ends.push(ends.shift()!);
  const joins = new Map<number, { next: number; via: Ring }>();
  for (let i = 0; i < ends.length; i += 2) {
    const a = ends[i],
      b = ends[i + 1];
    const after = frame.filter((_, k) => lengths[k] > a.at);
    const before = frame.filter((_, k) => lengths[k] < b.at);
    const via =
      a.at > b.at ? [...after, ...before] : frame.filter((_, k) => lengths[k] > a.at && lengths[k] < b.at);
    joins.set(a.index, { next: b.index, via });
    joins.set(b.index, { next: a.index, via: [...via].reverse() });
  }
  const used = new Set<number>(),
    repairs: Ring[] = [];
  for (const start of ends) {
    if (used.has(start.index)) continue;
    let i = start.index;
    const points: Ring = [];
    do {
      used.add(i);
      used.add(i ^ 1);
      const path = sources[i >> 1];
      for (const point of i % 2 ? [...path].reverse() : path) points.push(point);
      const join = joins.get(i ^ 1)!;
      const target = sources[join.next >> 1].at(join.next % 2 ? -1 : 0)!;
      repairs.push([points.at(-1)!, ...join.via, target]);
      points.push(...join.via);
      i = join.next;
    } while (i !== start.index);
    remaining.push({
      paths: [{ closed: true, points }],
      line: '1',
      even: true,
      stroke: items[0].stroke,
      fill: undefined,
    });
  }
  return { items: remaining, repairs };
}
