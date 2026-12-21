import clipping from 'polygon-clipping';
import { laserLayout, matchesLayer, projectArea, type Bounds, type Element } from '../laser/geometry.ts';
import type { Feature } from './engine.ts';
import { area } from './geometry.ts';
import { selectedFootprint } from './selection.ts';

export type MapArea = Feature & { name: string; category: string; areaMm2: number };

export function mapAreas(elements: Element[], bounds: Bounds, width: number, margin: number) {
  const { feature } = selectedFootprint(bounds, width, margin);
  const { project } = laserLayout(bounds, width, margin);
  const members = new Set<number>(), areas: MapArea[] = [];
  const water = elements.filter(element => matchesLayer(element, 'water')).flatMap(element => {
    try { return [projectArea(element, project)]; } catch { return []; }
  });
  const printable = water.length ? clipping.difference(feature.geometry, ...water) : feature.geometry;
  const ordered = [...elements].sort((a, b) => Number(b.type === 'relation') - Number(a.type === 'relation') || a.id - b.id);
  let skipped = 0;
  for (const element of ordered) {
    if (element.type === 'node' || (element.type === 'way' && members.has(element.id))) continue;
    if (!matchesLayer(element, 'parks') || element.tags?.area === 'no') continue;
    const category = element.tags?.leisure === 'park' ? 'Park' :
      element.tags?.landuse === 'grass' ? 'Grass' : 'Recreation ground';
    try {
      if (!printable.length) break;
      const geometry = clipping.intersection(projectArea(element, project), printable);
      if (!geometry.length) continue;
      const id = `${element.type}-${element.id}`;
      areas.push({ id, name: element.tags?.name || id, category, geometry, areaMm2: geometry.reduce((sum, polygon) => sum + area(polygon), 0) });
      for (const member of element.members ?? []) if (member.type === 'way' && member.role !== 'inner') members.add(member.ref);
    } catch { skipped++; }
  }
  return { areas: areas.sort((a, b) => b.areaMm2 - a.areaMm2), skipped };
}

export function chosenAreas(areas: MapArea[], selected: ReadonlySet<string>): Feature[] {
  const chosen = areas.filter(item => selected.has(item.id));
  return chosen.flatMap((item, index) => {
    const inner = chosen.slice(index + 1).filter(other => other.areaMm2 <= item.areaMm2);
    const geometry = inner.length ? clipping.difference(item.geometry, ...inner.map(other => other.geometry)) : item.geometry;
    return geometry.length ? [{ id: item.id, geometry }] : [];
  });
}

export async function loadMapAreas(bounds: Bounds, signal: AbortSignal, status: (message: string) => void) {
  const response = await fetch('/api/laser/features', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bounds, layers: ['parks', 'water'] }), signal
  });
  if (!response.ok) {
    const result = await response.json();
    throw Error(result.error || 'Could not load Parks / grass areas.');
  }
  let elements: Element[] | undefined;
  let pending = '';
  const consume = (line: string) => {
    if (!line.trim()) return;
    const update = JSON.parse(line);
    if (update.error) throw Error(update.error);
    if (update.message) status(update.message);
    if (Array.isArray(update.result?.elements)) elements = update.result.elements;
  };
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  if (!reader) throw Error('Map data stream is unavailable.');
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      lines.forEach(consume);
    }
    consume(pending);
  } finally {
    if (signal.aborted || !elements) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!elements) throw Error('The map request ended before the areas were received.');
  return elements;
}
