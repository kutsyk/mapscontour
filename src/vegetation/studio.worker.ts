import { generateArtwork, type Artwork, type Feature } from './engine.ts';
import { pngArtwork, svgArtwork, type DPI } from './export.ts';
import type { Sheet } from './geometry.ts';
import { drawSymbol } from './illustration.ts';
import type { BotanicalKind } from './symbols.ts';
import type { Settings, TemplateId } from './templates.ts';

export type StudioRequest = {
  type: 'generate';
  sheet: Sheet;
  features: Feature[];
  settings: Settings;
  compare: TemplateId | '';
  inspect: { kind: BotanicalKind; variant: number; size: number } | null;
} | { type: 'png'; index: number; dpi: DPI };

export type StudioResponse =
  | { type: 'ready'; designs: { svg: string; symbols: number; limited: boolean }[] }
  | { type: 'png'; blob: Blob }
  | { type: 'error'; message: string };

let artworks: Artwork[] = [];
const send = (message: StudioResponse) => self.postMessage(message);
self.onmessage = async ({ data }: MessageEvent<StudioRequest>) => {
  try {
    if (data.type === 'png') {
      send({ type: 'png', blob: await pngArtwork(artworks[data.index], data.dpi) });
      return;
    }
    const { sheet, features, settings, compare, inspect } = data;
    if (inspect) {
      const { kind, variant, size } = inspect;
      const paint = drawSymbol(kind, variant, [sheet.width / 2, sheet.height / 2], size, 0, settings, settings.detail ?? 1);
      artworks = [{ sheet, paint, symbols: paint.length ? 1 : 0, limited: false }];
    } else {
      artworks = [generateArtwork(sheet, features, settings)];
      if (compare) artworks.push(generateArtwork(sheet, features, { ...settings, template: compare }));
    }
    send({ type: 'ready', designs: artworks.map(artwork =>
      ({ symbols: artwork.symbols, limited: artwork.limited, svg: svgArtwork(artwork) })) });
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
