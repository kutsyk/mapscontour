import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import type { Ring } from 'polygon-clipping';
import type { Curve, Vector2 } from 'three';

export type Contour = { points: Ring; closed: boolean };
export type Item = { paths: Contour[]; even: boolean; stroke?: string; fill?: string; line: string };
export type Drawing = {
  width: number;
  height: number;
  units: string;
  groups: Record<string, Item[]>;
  warnings: string[];
};
export const maxSvgBytes = 64 * 1024 * 1024;
const units: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  q: 0.25,
};
export function dimension(s: string | null) {
  const m = s?.trim().match(/^([+\d.e-]+)\s*(mm|cm|in|pt|pc|px|q)?$/i);
  const unit = m?.[2]?.toLowerCase() || 'px';
  return { mm: Number(m?.[1]) * units[unit], unit };
}
export function viewport(w: number, h: number, b: number[], ratio: string) {
  let x = w / b[2],
    y = h / b[3];
  if (!ratio.includes('none')) x = y = ratio.includes('slice') ? Math.max(x, y) : Math.min(x, y);
  const offset = (d: number, axis: string) =>
    d * (ratio.includes(axis + 'Min') ? 0 : ratio.includes(axis + 'Max') ? 1 : 0.5);
  return [x, 0, 0, y, offset(w - b[2] * x, 'x') - b[0] * x, offset(h - b[3] * y, 'Y') - b[1] * y];
}

function flatten(curve: Curve<Vector2>, matrix: DOMMatrix, tolerance: number, points: Ring) {
  function at(t: number): [number, number] {
    const p = curve.getPoint(t);
    return [matrix.a * p.x + matrix.c * p.y + matrix.e, matrix.b * p.x + matrix.d * p.y + matrix.f];
  }
  function add(p: [number, number]) {
    if (!p.every(Number.isFinite)) throw Error('Non-finite coordinates. Check path data and transforms.');
    const last = points.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push(p);
  }
  function segment(a: number, b: number, start: Ring[number], end: Ring[number], level: number) {
    if (
      curve.type !== 'LineCurve' &&
      [0.5, 0.25, 0.75].some((f) => {
        const [x, y] = at(a + f * (b - a));
        return (
          Math.hypot(x - start[0] * (1 - f) - end[0] * f, y - start[1] * (1 - f) - end[1] * f) > tolerance
        );
      })
    ) {
      if (level > 19) throw Error('Curve too complex. Increase tolerance.');
      const t = (a + b) / 2,
        mid = at(t);
      segment(a, t, start, mid, level + 1);
      segment(t, b, mid, end, level + 1);
    } else add(end);
  }
  add(at(0));
  segment(0, 1, at(0), at(1), 0);
}

export async function analyze(
  raw: string,
  tolerance: number,
  signal: AbortSignal,
  progress: (s: string) => void,
  grouping: 'paint' | 'laser-layer' = 'paint',
): Promise<Drawing> {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw))
    throw Error('Remove the SVG document type and entity declarations first.');
  const doc = new DOMParser().parseFromString(raw, 'application/xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw Error('Invalid SVG XML. Check the root and closing tags.');
  const warnings = new Set<string>(),
    groups: Drawing['groups'] = {};
  const box = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box && (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0))
    throw Error('Invalid viewBox.');
  const [w, h] = ['width', 'height'].map((k) => dimension(root.getAttribute(k)));
  const width = w.mm || (box ? box[2] * (h.mm ? h.mm / box[3] : units.px) : 0);
  const height = h.mm || (box ? (box[3] * width) / box[2] : 0);
  if (![width, height].every((n) => n >= 0.001 && n <= 100000))
    throw Error('Add positive width and height in mm or a valid viewBox.');
  if (!w.mm || !h.mm || w.unit === 'px' || h.unit === 'px')
    warnings.add('Inferred dimensions or pixels at 96 dpi. Verify physical size before proceeding.');
  const base = new DOMMatrix(
    viewport(
      width,
      height,
      box || [0, 0, width / units.px, height / units.px],
      root.getAttribute('preserveAspectRatio') || '',
    ),
  );
  const rules: { selector: string; style: CSSStyleDeclaration; weight: number }[] = [];
  for (const style of doc.querySelectorAll('style')) {
    const css = style.textContent || '';
    if (/@|url\s*\(|\\/i.test(css)) {
      warnings.add('Skipped stylesheet with external or unsupported rules.');
      continue;
    }
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSStyleRule) {
        for (const selector of rule.selectorText.split(',')) {
          if (!/^[a-zA-Z0-9._# >*+-]+$/.test(selector)) {
            warnings.add('Complex CSS selector skipped. Expand styles into presentation attributes.');
            continue;
          }
          const weight =
            (selector.match(/#/g)?.length || 0) * 10000 +
            (selector.match(/\./g)?.length || 0) * 100 +
            (selector.match(/(?:^|[ >+])[a-zA-Z]/g)?.length || 0);
          rules.push({ selector, style: rule.style, weight });
        }
      }
  }
  rules.sort((a, b) => a.weight - b.weight);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const palette = new Map<string, string>();
  function color(s: string) {
    if (!s || s === 'none' || s === 'transparent') return;
    if (palette.has(s)) return palette.get(s);
    if (!CSS.supports('color', s) || /var\(/.test(s)) {
      warnings.add('Unsupported paint. Convert gradients or references to plain colours.');
      return;
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, 1, 1);
    const rgba = ctx.getImageData(0, 0, 1, 1).data;
    if (!rgba[3]) return;
    const code =
      '#' +
      Array.from(rgba.slice(0, 3), (v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    palette.set(s, code);
    return code;
  }
  const loader = new SVGLoader();
  loader.defaultDPI = 96;
  const transform = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const keys = [
    'fill',
    'stroke',
    'stroke-width',
    'fill-rule',
    'color',
    'visibility',
    'display',
    'opacity',
    'stroke-opacity',
    'fill-opacity',
  ];
  const shapes: string[] = [],
    metadata: { layer?: string; matrix: DOMMatrix; style: Record<string, string> }[] = [];
  let visited = 0,
    vertices = 0;
  async function pause() {
    progress('Reading ' + visited.toLocaleString() + ' nodes · ' + vertices.toLocaleString() + ' vertices');
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
  }
  // Serialize only numeric geometry. No source node, URL or event attribute enters the live document.
  function flush() {
    if (!shapes.length) return;
    const paths = loader.parse(
      '<svg xmlns="http://www.w3.org/2000/svg" fill="none">' + shapes.join('') + '</svg>',
    ).paths;
    for (const path of paths) {
      const { matrix, style, layer } = metadata[Number(path.userData!.node.getAttribute('data-index'))];
      const fill =
        Number(style['fill-opacity']) === 0
          ? undefined
          : color(style.fill === 'currentColor' ? style.color : style.fill);
      const stroke =
        Number(style['stroke-opacity']) === 0
          ? undefined
          : color(style.stroke === 'currentColor' ? style.color : style.stroke);
      const item: Item = {
        fill,
        stroke,
        line: style['stroke-width'] || '1',
        even: style['fill-rule'] === 'evenodd',
        paths: [],
      };
      for (const sub of path.subPaths) {
        const points: Ring = [];
        for (const curve of sub.curves) flatten(curve, matrix, tolerance, points);
        vertices += points.length;
        if (vertices > 3000000)
          throw Error('Over three million vertices. Split the SVG or increase tolerance.');
        if (points.length < 2) {
          warnings.add('Skipped degenerate paths.');
          continue;
        }
        const a = points[0],
          b = points[points.length - 1];
        const closed = sub.autoClose || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8;
        if (closed && points.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8) points.pop();
        item.paths.push({ points, closed });
      }
      if (!item.paths.length) continue;
      if (grouping === 'laser-layer') {
        if (!layer) throw Error('Missing layer ID in the laser export.');
        (groups['layer:' + layer] ??= []).push(item);
      } else {
        for (const c of new Set([stroke, fill])) if (c) (groups[c] ??= []).push(item);
      }
    }
    shapes.length = metadata.length = 0;
  }
  async function walk(el: Element, parent: DOMMatrix, inherited: Record<string, string>, depth: number) {
    if (++visited > 200000 || depth > 80)
      throw Error('Too many nodes or recursive use references. Expand or split the SVG.');
    if (visited % 500 === 0) {
      flush();
      await pause();
    }
    const tag = el.localName;
    if (['defs', 'style', 'title', 'desc', 'metadata'].includes(tag)) return;
    const style = { ...inherited };
    const declarations = [
      ...rules.filter((r) => el.matches(r.selector)).map((r) => r.style),
      (el as SVGElement).style,
    ].filter(Boolean);
    for (const k of keys) {
      if (el.hasAttribute(k)) style[k] = el.getAttribute(k)!.trim();
      let important = false;
      for (const d of declarations) {
        const value = d.getPropertyValue(k);
        if (!value) continue;
        const priority = d.getPropertyPriority(k) === 'important';
        if (!important || priority) style[k] = value.trim();
        important = important || priority;
      }
      if (style[k] === 'inherit') style[k] = inherited[k];
    }
    if (declarations.some((d) => d.getPropertyValue('transform')))
      warnings.add('CSS transforms unsupported. Convert them to SVG transform attributes.');
    if (style.display === 'none' || Number(style.opacity) === 0) return;
    if (
      ['mask', 'clip-path', 'filter', 'stroke-dasharray'].some(
        (k) => el.hasAttribute(k) || declarations.some((d) => d.getPropertyValue(k)),
      )
    )
      warnings.add('Masks, clipping, filters and dashes are unsupported. Expand these before cutting.');
    let matrix = parent;
    if (el.hasAttribute('transform')) {
      transform.setAttribute('transform', el.getAttribute('transform')!);
      const t = transform.transform.baseVal.consolidate();
      if (!t) throw Error('Invalid SVG transform.');
      matrix = parent.multiply(t.matrix);
    }
    if (tag === 'use') {
      const id = el.getAttribute('href') || el.getAttribute('xlink:href') || '';
      const ref = id.startsWith('#') && doc.getElementById(id.slice(1));
      if (ref) {
        const offset = ['x', 'y'].map((k) => dimension(el.getAttribute(k) || '0').mm / units.px);
        if (!offset.every(Number.isFinite)) throw Error('Use numerical x and y offsets on SVG references.');
        await walk(ref, matrix.translate(offset[0], offset[1]), style, depth + 1);
      } else warnings.add('Missing or external use reference skipped.');
    } else if (['svg', 'g', 'symbol', 'a'].includes(tag)) {
      if ((tag === 'svg' && el !== root) || (tag === 'symbol' && el.hasAttribute('viewBox')))
        warnings.add('Nested viewport sizing unsupported. Expand nested SVGs and symbols.');
      for (const child of el.children) await walk(child, matrix, style, depth + 1);
    } else if (['path', 'polygon', 'polyline', 'rect', 'circle', 'ellipse', 'line'].includes(tag)) {
      if (style.visibility === 'hidden') return;
      const attrs = [];
      for (const key of [
        'd',
        'points',
        'x',
        'y',
        'x1',
        'y1',
        'x2',
        'y2',
        'width',
        'height',
        'r',
        'rx',
        'ry',
        'cx',
        'cy',
      ]) {
        const v = el.getAttribute(key);
        if (v === null) continue;
        if (!/^[a-z0-9+.,\s-]+$/i.test(v) || v.length > 4000000)
          throw Error('Unsupported or excessive ' + key + ' data. Expand percentages and split large paths.');
        attrs.push(key + '="' + v + '"');
      }
      shapes.push('<' + tag + ' data-index="' + metadata.length + '" ' + attrs.join(' ') + '/>');
      const layer = grouping === 'laser-layer' ? el.closest('g[id]')?.id : undefined;
      metadata.push({ style, matrix, layer });
    } else warnings.add('Skipped unsupported element <' + tag + '>. Convert artwork to paths.');
  }
  await walk(root, base, { fill: 'black', stroke: 'none', color: 'black' }, 0);
  flush();
  if (Object.keys(groups).length > 1024)
    throw Error('More than 1,024 colours. Simplify the palette before import.');
  if (!Object.keys(groups).length)
    throw Error('No visible vector artwork. Convert text and images to paths.');
  return { width, height, units: w.unit + ' / ' + h.unit, groups, warnings: [...warnings] };
}
