import type { LaserSettings, LayerName, Bounds } from '../laser/geometry';
import type { Drawing, Item } from '../wood/svg';
import { mapping, type Mapping } from '../wood/project';

export type Construction = { rim: boolean; raised: Partial<Record<LayerName, boolean>> };
export const initialConstruction: Construction = { rim: true, raised: {} };

// A draft may reinterpret existing vectors. Never extrapolate missing layers
// or rescale the previous selection when the user has changed the footprint.
export function canDraft(
  snapshot: { bounds: Bounds; settings: LaserSettings },
  bounds: Bounds,
  settings: LaserSettings,
) {
  const before = snapshot.settings;
  const enabled = settings.layers.filter((l) => l.enabled);
  return (
    snapshot.bounds.every((n, i) => n === bounds[i]) &&
    before.width === settings.width &&
    before.margin === settings.margin &&
    before.sourceId === settings.sourceId &&
    enabled.length > 0 &&
    enabled.every((layer) => before.layers.some((old) => old.enabled && old.id === layer.id))
  );
}

export function plywoodSettings(settings: LaserSettings): LaserSettings {
  return {
    ...settings,
    frame: true,
    layers: settings.layers.map((layer) => ({
      ...layer,
      operation:
        layer.id === 'water' ? 'cut' : layer.id === 'buildings' || layer.id === 'parks' ? 'engrave' : 'score',
    })),
  };
}

// The laser frame is the outside perimeter. A separate sheet needs its own
// opening, inset by the same physical margin used when clipping the map.
export function rimTemplate(width: number, height: number, margin: number) {
  if (!(margin > 0 && 2 * margin < Math.min(width, height))) return;
  const right = width - margin,
    bottom = height - margin;
  const opening: Item = {
    even: true,
    line: '0.1',
    stroke: '#FF00FF',
    paths: [
      {
        closed: true,
        points: [
          [margin, margin],
          [right, margin],
          [right, bottom],
          [margin, bottom],
        ],
      },
    ],
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><g data-operation="cut" fill="none" stroke-width="0.1"><rect stroke="#00A000" width="${width}" height="${height}"/><path stroke="#FF00FF" d="M${margin} ${margin}H${right}V${bottom}H${margin}Z"/></g></svg>`;
  return { opening, svg };
}

export function compose(source: Drawing, settings: LaserSettings, construction: Construction, draft = false) {
  const { width, height } = source;
  const groups: Drawing['groups'] = {},
    colors: Record<string, Mapping> = {};
  const warnings = [...source.warnings];
  function add(name: string, items: Item[], style: Mapping) {
    if (!items.length) return;
    groups[name] = items;
    colors[name] = style;
  }
  if (settings.frame) add('Outer boundary', source.groups['layer:frame'] || [], mapping('Base', 'Boundary'));
  const rim = construction.rim ? rimTemplate(width, height, settings.margin) : undefined;
  if (rim) add('Frame opening', [rim.opening], mapping('Frame', 'Remove'));
  else if (construction.rim) warnings.push('Increase the clear margin to create a separate frame.');
  for (const layer of settings.layers) {
    const items = source.groups['layer:' + layer.id];
    if (!layer.enabled || !items?.length) continue;
    if (layer.operation === 'cut') {
      const raised = construction.raised[layer.id];
      // OSM areas are independent features. Keep holes within an element
      // but union overlapping features instead of applying parity across them.
      const cuts = items.map((item) => ({ ...item, fill: layer.color }));
      add(layer.name, cuts, raised ? mapping('Roads', 'Retain') : mapping('Land', 'Remove'));
    } else {
      const lines: Item[] = [],
        filled: Item[] = [];
      for (const item of items) {
        const area = draft
          ? layer.operation === 'engrave' &&
            (['water', 'buildings', 'parks'].includes(layer.id) ||
              (layer.id === 'airports' && item.paths.every((p) => p.closed)))
          : !!item.fill;
        (area ? filled : lines).push(item);
      }
      add(layer.name + (filled.length ? ' lines' : ''), lines, {
        ...mapping('Land', 'Line engraving'),
        width: layer.stroke,
        intensity: layer.operation === 'score' ? 0.7 : 0.95,
      });
      add(layer.name, filled, mapping('Land', 'Filled engraving'));
    }
  }
  if (settings.vegetation?.enabled)
    warnings.push('The vegetation print is a separate overlay and is excluded from the wood model.');
  return { drawing: { ...source, groups, warnings }, colors, rim: rim?.svg };
}
