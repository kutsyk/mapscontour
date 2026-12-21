import type { Artwork } from './engine.ts';
import type { MultiPolygon } from 'polygon-clipping';

export type DPI = 150 | 300 | 600;
const number = (value: number) => Number(value.toFixed(5));

export function pathData(geometry: MultiPolygon) {
  return geometry.flatMap(polygon => polygon.map(ring =>
    ring.map(([x, y], i) => `${i ? 'L' : 'M'}${number(x)},${number(y)}`).join('') + 'Z')).join('');
}

export function svgArtwork({ sheet: { width, height }, paint }: Artwork) {
  const marks = paint.map(({ geometry, color, opacity }) =>
    `<path d="${pathData(geometry)}" fill="${color}"${opacity === undefined ? '' : ` fill-opacity="${opacity}"`}/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" fill-rule="evenodd">\n${marks.join('\n')}\n</svg>`;
}

const MAX_PIXELS = 85_000_000;
export function rasterSize(width: number, height: number, dpi: DPI) {
  const pixels = [width, height].map(mm => Math.max(1, Math.round(mm * dpi / 25.4)));
  if (pixels[0] * pixels[1] > MAX_PIXELS || Math.max(...pixels) > 32767) {
    throw Error('This PNG exceeds the raster limit. Choose a lower DPI or export SVG.');
  }
  return pixels;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function pngResolution(buffer: ArrayBuffer, dpi: DPI): Blob {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  const chunk = new Uint8Array(21), metadata = new DataView(chunk.buffer);
  metadata.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4); // pHYs
  const pixelsPerMetre = Math.round(dpi / .0254);
  metadata.setUint32(8, pixelsPerMetre);
  metadata.setUint32(12, pixelsPerMetre);
  chunk[16] = 1;
  metadata.setUint32(17, crc32(chunk.subarray(4, 17)));
  const chunks: BlobPart[] = [bytes.subarray(0, 33), chunk]; // PNG signature plus IHDR
  for (let offset = 33; offset < bytes.length;) {
    const end = offset + view.getUint32(offset) + 12;
    if (view.getUint32(offset + 4) !== 0x70485973) chunks.push(bytes.subarray(offset, end));
    offset = end;
  }
  return new Blob(chunks, { type: 'image/png' });
}

export async function pngArtwork(artwork: Artwork, dpi: DPI) {
  const { width, height } = artwork.sheet;
  const [columns, rows] = rasterSize(width, height, dpi);
  if (typeof OffscreenCanvas === 'undefined') throw Error('PNG export requires browser support for OffscreenCanvas. SVG is available.');
  const canvas = new OffscreenCanvas(columns, rows);
  const context = canvas.getContext('2d');
  if (!context) throw Error('Could not allocate a PNG canvas. Try a lower DPI.');
  context.scale(columns / width, rows / height);
  for (const { geometry, color, opacity } of artwork.paint) {
    context.fillStyle = color;
    context.globalAlpha = opacity ?? 1;
    context.fill(new Path2D(pathData(geometry)), 'evenodd');
  }
  return pngResolution(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer(), dpi);
}
