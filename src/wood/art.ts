import type { MultiPolygon, Ring } from 'polygon-clipping';
import type { Drawing, Item } from './svg';
import { finish, engraving, type Project, type Part } from './project';

export function stats(items: Item[]) {
  let open = 0,
    closed = 0,
    x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity;
  const lines = new Set<string>();
  for (const item of items) {
    if (item.stroke) lines.add(item.line);
    for (const path of item.paths) {
      path.closed ? closed++ : open++;
      for (const [u, v] of path.points) {
        x = Math.min(x, u);
        y = Math.min(y, v);
        r = Math.max(r, u);
        b = Math.max(b, v);
      }
    }
  }
  return {
    open,
    closed,
    bounds: [x, y, r, b].map((n) => n.toFixed(2)).join(', '),
    lines: [...lines].slice(0, 3).join(', '),
  };
}

function trace(path: Path2D, ring: Ring, closed: boolean) {
  path.moveTo(...ring[0]);
  for (let i = 1; i < ring.length; i++) path.lineTo(...ring[i]);
  if (closed) path.closePath();
}
export function outline(area: MultiPolygon) {
  const path = new Path2D();
  for (const polygon of area) for (const ring of polygon) trace(path, ring, true);
  return path;
}
const cache = new WeakMap<Item[], Path2D>();
export function strokes(items: Item[]) {
  let path = cache.get(items);
  if (!path) {
    path = new Path2D();
    for (const item of items) for (const p of item.paths) trace(path, p.points, p.closed);
    cache.set(items, path);
  }
  return path;
}
export function drawMarks(
  ctx: CanvasRenderingContext2D,
  d: Drawing,
  p: Project,
  part: Part,
  only = '',
  heightMap = false,
) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [color, items] of Object.entries(d.groups)) {
    const m = p.colors[color];
    if (heightMap && m?.op === 'Surface mark') continue;
    if (!m?.visible || m.part !== part || !engraving(m) || (only && only !== color)) continue;
    ctx.strokeStyle = ctx.fillStyle = heightMap ? '#000' : finish(part, p.options, m.material, true);
    ctx.globalAlpha = m.intensity;
    ctx.lineWidth = m.width;
    if (m.op === 'Filled engraving') {
      for (const item of items) {
        const path = new Path2D();
        for (const sub of item.paths) trace(path, sub.points, true);
        ctx.fill(path, item.even ? 'evenodd' : 'nonzero');
      }
    } else ctx.stroke(strokes(items));
  }
  ctx.restore();
}

export const uv = (x: number, y: number, w: number, h: number) => [x / w, 1 - y / h];
export function canvasFor(d: Drawing, size: number) {
  const c = document.createElement('canvas'),
    s = size / Math.max(d.width, d.height);
  c.width = Math.max(1, Math.round(d.width * s));
  c.height = Math.max(1, Math.round(d.height * s));
  const ctx = c.getContext('2d')!;
  ctx.scale(c.width / d.width, c.height / d.height);
  return ctx;
}

export function grain(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, scale: number) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  let seed = 92;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.save();
  for (let i = 0; i < Math.min(8000, (20 * h) / scale); i++) {
    const y = rand() * h,
      x = rand() * w,
      len = w * (0.04 + rand() * 0.65);
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(85,45,11,.025)' : 'rgba(255,244,207,.032)';
    ctx.lineWidth = scale * (0.03 + rand() ** 5 * 1.2);
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.bezierCurveTo(x, y + scale * Math.sin(y * 0.2), x, y - scale, x + len, y + scale * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

// Use a display mask only to flag possible misregistration. It never feeds the solids.
export function markWarnings(d: Drawing, p: Project, areas: Record<Part, MultiPolygon>) {
  const messages: string[] = [];
  for (const name of Object.keys(areas) as Part[]) {
    const groups = Object.entries(p.colors).filter(([, m]) => m.part === name && m.visible && engraving(m));
    if (!groups.length) continue;
    const ctx = canvasFor(d, 1024);
    drawMarks(ctx, d, p, name);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill(outline(areas[name]), 'evenodd');
    ctx.lineWidth = Math.max(d.width, d.height) / 512;
    ctx.stroke(outline(areas[name]));
    const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
    if (image.some((a, i) => i % 4 === 3 && a > 5))
      messages.push(name + ' · Marks outside material will be clipped. Check colour assignments.');
  }
  return messages;
}
