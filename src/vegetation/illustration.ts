import clipping from 'polygon-clipping';
import type { MultiPolygon, Pair, Polygon, Ring } from 'polygon-clipping';
import { botanicalSymbols, type BotanicalKind, type BotanicalSymbol } from './symbols.ts';
import { palettes, type Settings } from './templates.ts';

export type Paint = { geometry: MultiPolygon; color: string; opacity?: number };

function normalize(symbol: BotanicalSymbol): BotanicalSymbol {
  const all = symbol.parts.flatMap(part => part.ring);
  const center: Pair = [0, 1].map(axis => {
    const values = all.map(p => p[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  }) as Pair;
  let diameter = 0;
  for (const a of all) for (const b of all) diameter = Math.max(diameter, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
  const scale = Math.sqrt(diameter);
  return { ...symbol, parts: symbol.parts.map(part => ({
    ...part, ring: part.ring.map(([x, y]) => [(x - center[0]) / scale, (y - center[1]) / scale])
  })) };
}

export const catalog = Object.fromEntries(Object.entries(botanicalSymbols).map(([kind, symbols]) =>
  [kind, symbols.map(normalize)])) as Record<BotanicalKind, BotanicalSymbol[]>;

function dot(x: number, y: number, diameter: number): Ring {
  const ring: Ring = Array.from({ length: 10 }, (_, i) =>
    [x + diameter / 2 * Math.cos(i * Math.PI / 5), y + diameter / 2 * Math.sin(i * Math.PI / 5)]);
  return [...ring, ring[0]];
}

export function drawSymbol(kind: BotanicalKind, variant: number, center: Pair, size: number, angle: number,
  settings: Settings, detail: number, shade = 0, clip?: Polygon): Paint[] {
  const symbol = catalog[kind][variant % catalog[kind].length];
  const colors = palettes[settings.palette].colors;
  const baseTone = kind === 'grass' || kind === 'reed' ? 4 : shade % 3;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const transform = (ring: Ring): Ring => ring.map(([x, y]) =>
    [center[0] + (x * cos - y * sin) * size, center[1] + (x * sin + y * cos) * size]);
  const emit = (rings: Polygon, tone: number, opacity?: number): Paint[] => {
    const polygon = rings.map(transform);
    const geometry = clip ? clipping.intersection(polygon, clip) : [polygon];
    return geometry.length ? [{ geometry, color: colors[tone], opacity }] : [];
  };
  if (size < settings.minFeature) return [];
  const blades = kind === 'grass' || kind === 'reed';
  const shell = symbol.parts[0].ring;
  if (blades) {
    if (size < settings.minFeature * 3) return emit([dot(0, 0, settings.minFeature / size)], baseTone);
    return symbol.parts.filter(part => !part.detailMm || (size * detail >= part.detailMm * .7)).flatMap(part =>
      emit([part.ring], settings.style === 'monochrome' ? 1 : settings.style === 'organic' ? part.tone : baseTone));
  }
  if (settings.style === 'monochrome' || settings.style === 'silhouette') {
    return emit([shell], settings.style === 'monochrome' ? 1 : baseTone);
  }
  if (settings.style === 'outline') {
    const innerScale = 1 - 3 * settings.minFeature / size;
    return emit(innerScale > .28 ? [shell, shell.map(([x,y]) => [x * innerScale,y * innerScale])] : [shell], baseTone);
  }
  if (settings.style === 'stippled') {
    const marks: Pair[] = [[-.13,-.08],[.12,-.13],[.09,.13],[-.14,.15],[0,0]];
    return [
      ...emit([shell], baseTone, .45),
      ...marks.slice(0, Math.ceil(detail * marks.length)).flatMap(([x, y]) =>
        size >= 5 * settings.minFeature ? emit([dot(x, y, settings.minFeature / size)], 0) : [])
    ];
  }
  if (size < settings.minFeature * 4) return emit([shell], baseTone);
  // Use whole-crown tones at small print sizes to avoid a hairline contour.
  return [
    ...emit([shell], baseTone),
    ...symbol.parts.slice(2).filter(part => size * detail >= (part.detailMm ?? 0) * settings.minFeature / .2)
      .flatMap(part => emit([part.ring], part.tone === baseTone ? 3 : part.tone))
  ];
}
