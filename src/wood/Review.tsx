import { alongFrame, opening } from './repair';
import { useEffect, useRef, useState, useMemo } from 'react';
import { stats, markWarnings, outline, drawMarks, strokes } from './art';
import {
  parts,
  operations,
  finishes,
  surfaceColor,
  engraving,
  type Mapping,
  type Project,
  type Part,
} from './project';
import type { Drawing } from './svg';
import type { Layout } from './geometry';

type Props = { drawing: Drawing; project: Project; raisedLabel?: string } & (
  { layout: Layout; change?: never } | { layout?: undefined; change: (c: string, m: Mapping) => void }
);
export function Review({ drawing: d, project: p, layout, change, raisedLabel = 'Roads' }: Props) {
  const [selected, select] = useState(''),
    [zoom, setZoom] = useState(1),
    [part, setPart] = useState('Assembly');
  const size = useMemo(() => {
    if (!layout?.areas.Base.length) return '';
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polygon of layout.areas.Base)
      for (const [x, y] of polygon[0]) {
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
    return (box[2] - box[0]).toFixed(2) + ' × ' + (box[3] - box[1]).toFixed(2) + ' mm';
  }, [layout]);
  const warnings = useMemo(
    () => (layout ? [...layout.warnings, ...markWarnings(d, p, layout.areas)] : []),
    [layout, p, d],
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  const rows = useMemo(
    () =>
      Object.entries(d.groups).map(([color, items]) => ({
        color,
        count: items.length,
        fill: items.some((i) => i.fill === color),
        stroke: items.some((i) => i.stroke === color),
        ...stats(items),
      })),
    [d],
  );
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext('2d')!;
    const scale = Math.min(4096, 1400 * zoom) / Math.max(d.width, d.height);
    c.width = Math.ceil(d.width * scale);
    c.height = Math.ceil(d.height * scale);
    ctx.scale(scale, scale);
    const chosen = selected && d.groups[selected] ? selected : '';
    if (!layout) {
      for (const { color } of rows) {
        const m = p.colors[color];
        if (!m.visible && chosen !== color) continue;
        ctx.globalAlpha = chosen && chosen !== color ? 0.08 : 1;
        ctx.lineWidth = Math.max(1 / scale, m.width);
        ctx.strokeStyle = color;
        ctx.stroke(strokes(d.groups[color]));
        if (m.viaFrame) {
          const frame = opening(d, p.colors);
          if (frame.length) {
            ctx.strokeStyle = '#e25226';
            ctx.lineWidth = 3 / scale;
            for (const arc of alongFrame(d.groups[color], frame).repairs) {
              ctx.beginPath();
              ctx.moveTo(...arc[0]);
              for (const point of arc.slice(1)) ctx.lineTo(...point);
              ctx.stroke();
            }
          }
        } else if (m.close || chosen === color) {
          ctx.strokeStyle = '#e25226';
          ctx.setLineDash([2 / scale, 2 / scale]);
          for (const item of d.groups[color])
            for (const path of item.paths)
              if (!path.closed && ['Remove', 'Retain', 'Boundary'].includes(m.op)) {
                ctx.beginPath();
                ctx.moveTo(...path.points[0]);
                ctx.lineTo(...path.points.at(-1)!);
                ctx.stroke();
              }
          ctx.setLineDash([]);
        }
      }
      return;
    }
    for (const n of parts) {
      if (part !== 'Assembly' && part !== n && !(part === 'Top' && (n === 'Roads' || n === 'Frame')))
        continue;
      const path = outline(layout.areas[n]);
      ctx.fillStyle = surfaceColor(p, n);
      ctx.fill(path, 'evenodd');
      if (part === n) {
        ctx.fillStyle = '#ffdad2';
        ctx.fill(outline(layout.removed[n]), 'evenodd');
      }
      ctx.save();
      ctx.clip(path, 'evenodd');
      drawMarks(ctx, d, p, n, chosen);
      ctx.restore();
      ctx.strokeStyle = '#674e37';
      ctx.lineWidth = 0.8 / scale;
      ctx.stroke(path);
    }
    if (chosen) {
      ctx.strokeStyle = '#ee5731';
      ctx.lineWidth = 2 / scale;
      ctx.stroke(strokes(d.groups[chosen]));
    }
  }, [p, d, selected, zoom, part, layout, rows]);
  return (
    <div className="wood-review">
      <div className="wood-board">
        <div className="wood-tools">
          {layout && (
            <select aria-label="Layer preview" value={part} onChange={(e) => setPart(e.target.value)}>
              {['Assembly', ...parts, 'Top'].map((n) => (
                <option key={n} value={n}>
                  {n === 'Top' ? 'Combined top' : n === 'Roads' ? raisedLabel : n}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Highlight operation" value={selected} onChange={(e) => select(e.target.value)}>
            <option value="">All operations</option>
            {rows.map(({ color }) => (
              <option key={color} value={color}>
                {color} · {p.colors[color].op}
              </option>
            ))}
          </select>
          <button onClick={() => setZoom(Math.max(1, zoom / 2))}>−</button>
          <button onClick={() => setZoom(1)}>Fit</button>
          <button onClick={() => setZoom(Math.min(16, zoom * 2))}>+</button>
        </div>
        <div className="wood-scroll">
          <canvas
            ref={canvas}
            style={{ width: zoom * 100 + '%', maxWidth: (zoom * 60 * d.width) / d.height + 'vh' }}
          />
        </div>
        <small>
          {layout
            ? 'Wood = retained · Pink = removed · Brown = edges & engraving · Orange = selected paths'
            : 'Select a swatch to highlight its paths. Orange shows repairs. Dashed lines propose straight closure.'}
        </small>
      </div>
      {layout ? (
        <div>
          <h2>Verify cut geometry</h2>
          <p>Base footprint · {size || 'Empty'}</p>
          {parts.map((n) => (
            <button key={n} className="wood-row" onClick={() => setPart(n)}>
              {n === 'Roads' ? raisedLabel : n} · {layout.areas[n].length}{' '}
              {layout.areas[n].length === 1 ? 'piece' : 'pieces'}
            </button>
          ))}
          <p>
            Check islands, fine details and bridge support before fabrication. Frame and raised pieces share
            the top plane.
          </p>
          {warnings.map((w) => (
            <p className="warning" key={w}>
              {w}
            </p>
          ))}
        </div>
      ) : (
        <div className="wood-table">
          <h2>Colours & operations</h2>
          <p>
            Boundary defines stock. Remove cuts holes. Retain keeps only the enclosed pieces. Base stock also
            defines the default land and frame footprint. The first explicit sheet finish on a component
            applies to that whole component.
          </p>
          {rows.map(({ color, count, open, closed, bounds, lines, stroke, fill }) => {
            const m = p.colors[color];
            const update = (patch: Partial<Mapping>) => change(color, { ...m, ...patch });
            return (
              <article className={selected === color ? 'chosen' : ''} key={color}>
                <div className="wood-tools">
                  <button onClick={() => select(selected === color ? '' : color)}>
                    <i style={{ background: color }} />
                    {color}
                  </button>
                  <b>{count.toLocaleString()} elements</b>
                  <label>
                    <input
                      type="checkbox"
                      checked={m.visible}
                      onChange={(e) => update({ visible: e.target.checked })}
                    />{' '}
                    Visible
                  </label>
                </div>
                <small>
                  {stroke ? 'Stroke ' + lines + ' ' : ''}
                  {fill ? 'Fill ' : ''}· {open} open · {closed} closed
                  <br />
                  Bounds (mm) {bounds}
                </small>
                <div className="wood-fields">
                  <label>
                    Layer
                    <select value={m.part} onChange={(e) => update({ part: e.target.value as Part })}>
                      {parts.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Operation
                    <select value={m.op} onChange={(e) => update({ op: e.target.value as Mapping['op'] })}>
                      {operations.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {engraving(m) ? 'Mark finish' : 'Sheet finish'}
                    <select
                      value={m.material}
                      onChange={(e) => update({ material: e.target.value as Mapping['material'] })}
                    >
                      {finishes.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Intensity
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={m.intensity}
                      onChange={(e) => update({ intensity: +e.target.value })}
                    />
                  </label>
                  <label>
                    Line (mm)
                    <input
                      type="number"
                      step=".01"
                      min=".001"
                      max="100"
                      value={m.width}
                      onChange={(e) => {
                        if (e.target.validity.valid && +e.target.value > 0)
                          update({ width: +e.target.value });
                      }}
                    />
                  </label>
                </div>
                {!!open && ['Boundary', 'Remove', 'Retain'].includes(m.op) && (
                  <div className="warning">
                    {open} open cuts
                    <label>
                      <input
                        type="checkbox"
                        checked={m.viaFrame}
                        onChange={(e) => {
                          select(color);
                          update({ viaFrame: e.target.checked, close: false });
                        }}
                      />{' '}
                      Approve shortest joins along the frame opening (endpoints within 0.01 mm, even-odd
                      splitting)
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={m.close}
                        onChange={(e) => {
                          select(color);
                          update({ close: e.target.checked, viaFrame: false });
                        }}
                      />{' '}
                      Approve straight closure of {open} open cuts. Unchecked cuts are excluded.
                    </label>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
