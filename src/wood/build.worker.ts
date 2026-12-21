import { reconstruct, solid } from './geometry';
import { parts } from './project';

self.onmessage = ({ data }) => {
  try {
    const progress = (message: string) => self.postMessage({ message });
    if (data.drawing) {
      self.postMessage({ layout: reconstruct(data.drawing, data.colors, progress, data.expectedParts) });
    } else {
      const solids: Record<string, ReturnType<typeof solid>> = {};
      for (const p of parts) {
        progress('Triangulating ' + p);
        solids[p] = solid(data.areas[p], data.width, data.height);
      }
      postMessage({ solids }, { transfer: Object.values(solids).map((s) => s.positions.buffer) });
    }
  } catch (e) {
    self.postMessage({ error: 'Geometry processing failed. ' + String(e) });
  }
};
