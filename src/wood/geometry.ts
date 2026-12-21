import { alongFrame, opening } from './repair.ts';
import clip, { type MultiPolygon as Area, type Ring, type Pair } from 'polygon-clipping';
import { ShapeUtils, Vector2 } from 'three';
import { parts, engraving, type Mapping, type Part } from './project.ts';
import type { Drawing, Item } from './svg.ts';

export type Layout = { areas: Record<Part, Area>; removed: Record<Part, Area>; warnings: string[] };
const cross = (a: Pair, b: Pair, c: Pair) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const signed = (r: Ring) => r.reduce((n, p, i) => n + cross([0, 0], p, r[(i + 1) % r.length]), 0) / 2;
export function intersects(r: Ring) {
  const edges = r
    .map((a, i) => {
      const b = r[(i + 1) % r.length];
      return { a, b, i, min: Math.min(a[0], b[0]), max: Math.max(a[0], b[0]) };
    })
    .sort((a, b) => a.min - b.min);
  for (let i = 0; i < edges.length; i++) {
    const { a, b, max, i: k } = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].min <= max; j++) {
      const { a: c, b: d, i: l } = edges[j];
      if (Math.abs(k - l) === 1 || Math.abs(k - l) === r.length - 1) continue;
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
    }
  }
  return false;
}
function combine(list: Area[], parity = false): Area {
  if (!list.length) return [];
  const op = parity ? clip.xor : clip.union;
  while (list.length > 32) {
    const smaller = [];
    for (let i = 0; i < list.length; i += 32) smaller.push(op(list[i], ...list.slice(i + 1, i + 32)));
    list = smaller;
  }
  return op(list[0], ...list.slice(1));
}
// Keep disjoint regions indexed by signed winding count, including overlaps.
export function compound(rings: Ring[], even: boolean): Area {
  if (!rings.length) return [];
  if (even)
    return combine(
      rings.map((r) => [[r]]),
      true,
    );
  if (rings.every((r) => Math.sign(signed(r)) === Math.sign(signed(rings[0]))))
    return combine(rings.map((r) => [[r]]));
  let levels = new Map<number, Area>();
  for (const r of rings) {
    const sign = Math.sign(signed(r)),
      next = new Map<number, Area>();
    let rest: Area = [[r]];
    function add(k: number, v: Area) {
      if (k && v.length) next.set(k, clip.union(next.get(k) || [], v));
    }
    for (const [k, v] of levels) {
      add(k, clip.difference(v, [r]));
      add(k + sign, clip.intersection(v, [r]));
      rest = clip.difference(rest, v);
    }
    add(sign, rest);
    levels = next;
  }
  return combine([...levels.values()]);
}

function contours(items: Item[], color: string, m: Mapping, warnings: string[]) {
  const shapes: Area[] = [],
    outlines: Ring[] = [],
    seen = new Set<string>();
  let open = 0,
    bad = 0,
    duplicates = 0;
  for (const item of items) {
    const rings: Ring[] = [];
    for (const { closed, points } of item.paths) {
      if (!closed) {
        open++;
        if (!m.close) continue;
      }
      if (points.length < 3 || !signed(points)) {
        bad++;
        continue;
      }
      if (intersects(points)) {
        if (m.viaFrame && item.even && !item.fill)
          warnings.push(color + ' · Repaired outline crosses itself. Using even-odd polygon splitting.');
        else {
          bad++;
          continue;
        }
      }
      if (!item.fill && item.paths.length === 1) {
        const key = JSON.stringify(points);
        if (seen.has(key)) {
          duplicates++;
          continue;
        }
        seen.add(key);
        outlines.push(points);
      } else rings.push(points);
    }
    if (rings.length) shapes.push(compound(rings, item.even));
  }
  if (open)
    warnings.push(
      color +
        ' · ' +
        open +
        ' open cuts ' +
        (m.close ? 'closed by straight segments.' : 'excluded. Review before enabling closure.'),
    );
  if (bad)
    warnings.push(
      color + ' · ' + bad + ' self-intersecting or degenerate cuts excluded. Correct the source.',
    );
  if (duplicates) warnings.push(color + ' · ' + duplicates + ' duplicate outlines ignored.');
  if (outlines.length) shapes.push(compound(outlines, true));
  return combine(shapes);
}
export function reconstruct(
  d: Drawing,
  colors: Record<string, Mapping>,
  progress = (s: string) => {},
  expectedParts: readonly Part[] = parts,
): Layout {
  const warnings: string[] = [];
  const sets = Object.fromEntries(
    parts.map((p) => [p, { Boundary: [], Remove: [], Retain: [] }]),
  ) as unknown as Record<Part, Record<string, Area[]>>;
  for (const [c, items] of Object.entries(d.groups)) {
    const m = colors[c];
    if (!m?.visible || m.op === 'Ignore' || engraving(m)) continue;
    progress('Processing ' + c + ' · ' + m.op);
    try {
      let source = items;
      if (m.viaFrame) {
        const result = alongFrame(items, opening(d, colors));
        source = result.items;
        warnings.push(c + ' · ' + result.repairs.length + ' connections along frame. Check sheet preview.');
      }
      const area = contours(source, c, m, warnings);
      if (!area.length) {
        warnings.push(c + ' · No valid closed contours. Operation excluded.');
        continue;
      }
      sets[m.part][m.op].push(area);
    } catch (e) {
      throw Error(c + ' · ' + String(e));
    }
  }
  const areas = {} as Layout['areas'],
    removed = {} as Layout['removed'];
  const sheet: Area = [
    [
      [
        [0, 0],
        [d.width, 0],
        [d.width, d.height],
        [0, d.height],
        [0, 0],
      ],
    ],
  ];
  const stock = sets.Base.Boundary.length ? combine(sets.Base.Boundary) : sheet;
  for (const part of parts) {
    const s = sets[part];
    const boundary = s.Boundary.length ? combine(s.Boundary) : stock;
    const blank = s.Retain.length
      ? clip.intersection(boundary, combine(s.Retain))
      : (part === 'Roads' || (part === 'Frame' && !s.Remove.length)) && !s.Boundary.length
        ? []
        : boundary;
    removed[part] = s.Remove.length ? clip.intersection(blank, combine(s.Remove)) : [];
    areas[part] = removed[part].length ? clip.difference(blank, removed[part]) : blank;
    if (!areas[part].length && expectedParts.includes(part))
      warnings.push(part + ' is empty. Check boundary and operation assignments.');
  }
  if (areas.Roads.length && areas.Frame.length) {
    const overlap = clip.intersection(areas.Roads, areas.Frame);
    if (overlap.length) {
      warnings.push('Frame overlaps raised roads. Frame takes priority at the shared top level.');
      areas.Roads = clip.difference(areas.Roads, areas.Frame);
    }
  }
  return { areas, removed, warnings };
}

export type Solid = { positions: Float32Array; top: number; back: number; area: number };
// Earcut can bridge several aligned holes with one long edge. Subdivide only
// unmatched triangle edges, using existing vertices strictly inside the segment.
// This preserves the cut coordinates and winding without snapping nearby roads.
function splitAlignedEdges(
  faces: number[][],
  points: Vector2[],
  ids: number[],
  unmatched: Set<number>,
): number[][] {
  const count = points.length;
  const endpoints = new Set<number>();
  for (const edge of unmatched) {
    endpoints.add(Math.floor(edge / count));
    endpoints.add(edge % count);
  }

  const result: number[][] = [];
  for (const face of faces) {
    let pieces = [face];
    for (let i = 0; i < 3; i++) {
      const start = face[i],
        end = face[(i + 1) % 3];
      if (!unmatched.has(ids[start] * count + ids[end])) continue;
      const a = points[start],
        b = points[end];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      const between = [...endpoints].filter((index) => {
        const p = points[index];
        return (p[axis] - a[axis]) * (p[axis] - b[axis]) < 0 && dx * (p.y - a.y) === dy * (p.x - a.x);
      });
      if (!between.length) continue;
      between.sort((u, v) => (points[u][axis] - points[v][axis]) * (b[axis] - a[axis]));
      // A previous split on another edge may have changed the opposite vertex.
      const owner = pieces.findIndex((t) => t.includes(start) && t.includes(end));
      if (owner < 0) throw Error('Could not locate triangle edge during subdivision.');
      const [triangle] = pieces.splice(owner, 1);
      const opposite = triangle[(triangle.indexOf(start) + 2) % 3];
      let previous = start;
      for (const next of [...between, end]) {
        pieces.push([previous, next, opposite]);
        previous = next;
      }
    }
    for (const piece of pieces) result.push(piece);
  }
  return result;
}

export function solid(area: Area, w: number, h: number): Solid {
  const front: number[] = [],
    back: number[] = [],
    sides: number[] = [];
  let total = 0;
  for (const poly of area) {
    // Triangulate in the same precision as the eventual GPU buffers.
    const rings = poly.map((r) =>
      r
        .slice(0, -1)
        .map(([x, y]) => new Vector2(Math.fround(x - w / 2), Math.fround(h / 2 - y)))
        .filter((p, i, list) => !p.equals(list[(i + 1) % list.length])),
    );
    if (rings.some((r) => r.length < 3))
      throw Error('Contour below float precision. Remove microscopic cuts.');
    let faces = ShapeUtils.triangulateShape(rings[0], rings.slice(1));
    const points = rings.flat();
    // A cap must match every side-wall segment, including the edges of holes.
    const unmatched = new Set<number>();
    const byPosition = new Map<string, number>();
    const ids = points.map(({ x, y }, i) => {
      const key = x + ',' + y;
      if (!byPosition.has(key)) byPosition.set(key, i);
      return byPosition.get(key)!;
    });
    const connect = (a: number, b: number) => {
      a = ids[a];
      b = ids[b];
      const reverse = b * points.length + a;
      if (!unmatched.delete(reverse)) unmatched.add(a * points.length + b);
    };
    const triangleArea = ([a, b, c]: number[]) => {
      const A = points[a],
        B = points[b],
        C = points[c];
      return ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) / 2;
    };
    const checkEdges = () => {
      unmatched.clear();
      for (const [a, b, c] of faces) {
        connect(a, b);
        connect(b, c);
        connect(c, a);
      }
      let offset = 0;
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
          connect(offset + i, offset + ((i + 1) % ring.length));
        }
        offset += ring.length;
      }
    };
    faces = faces.filter((face) => triangleArea(face) !== 0);
    checkEdges();
    if (unmatched.size) {
      faces = splitAlignedEdges(faces, points, ids, unmatched);
      checkEdges();
      if (unmatched.size)
        throw Error(
          'Triangulation left unmatched edges. Check for touching holes or duplicate points and adjust precision.',
        );
    }
    let sum = 0;
    for (const face of faces) {
      const [a, b, c] = face;
      const A = points[a],
        B = points[b],
        C = points[c];
      const ar = triangleArea(face);
      if (ar <= 0) throw Error('Invalid triangle orientation. Check overlapping cuts.');
      sum += ar;
      front.push(A.x, A.y, 1, B.x, B.y, 1, C.x, C.y, 1);
      back.push(C.x, C.y, 0, B.x, B.y, 0, A.x, A.y, 0);
    }
    const expected = poly.reduce((n, r, i) => n + (i ? -1 : 1) * Math.abs(signed(r)), 0);
    if (!faces.length || Math.abs(sum - expected) > Math.max(1e-5, expected * 1e-5, w * h * 1e-7))
      throw Error('Triangulation area mismatch. Check touching holes or reduce curve tolerance.');
    total += sum;
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        sides.push(a.x, a.y, 0, a.x, a.y, 1, b.x, b.y, 1, a.x, a.y, 0, b.x, b.y, 1, b.x, b.y, 0);
      }
    }
  }
  const positions = new Float32Array(front.length + back.length + sides.length);
  positions.set(front);
  positions.set(back, front.length);
  positions.set(sides, front.length + back.length);
  return { positions, top: front.length / 3, back: back.length / 3, area: total };
}
