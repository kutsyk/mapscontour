import { useEffect, useMemo, useState } from 'react';
import { analyze, maxSvgBytes, type Drawing } from '../wood/svg';
import type { LaserController } from '../laser/useLaserExport';
import type { Layout } from '../wood/geometry';
import type { Solids } from '../wood/model';
import { engraving } from '../wood/project';
import { compose, type Construction } from './design';

type Result = NonNullable<LaserController['result']>;

async function loadDrawing(result: Result, signal: AbortSignal, progress: (s: string) => void) {
  const limit = 'Map exceeds 64 MiB. Reduce the selection or disable dense layers before previewing in 3D.';
  if ((result.bytes ?? 0) > maxSvgBytes) throw Error(limit);
  let text = result.svg;
  if (!text) {
    const response = await fetch('/api/laser/exports/' + result.id + '/files/map.svg', { signal });
    if (!response.ok) throw Error('Full map unavailable. Generate the laser map again.');
    if (Number(response.headers.get('content-length')) > maxSvgBytes) throw Error(limit);
    const blob = await response.blob();
    if (blob.size > maxSvgBytes) throw Error(limit);
    text = await blob.text();
  }
  signal.throwIfAborted();
  const drawing = await analyze(text, 0.05, signal, progress, 'laser-layer');
  if (Math.abs(drawing.width - result.width) > 0.001 || Math.abs(drawing.height - result.height) > 0.001)
    throw Error('The saved SVG dimensions disagree with the laser settings. Regenerate the map.');
  return drawing;
}

type Plan = ReturnType<typeof compose>;
type Model = { plan: Plan; layout: Layout; solids: Solids };

export function useDesign(
  laser: LaserController,
  construction: Construction,
  enabled: boolean,
  draft: boolean,
) {
  const result = (laser.current || draft) && !laser.busy ? laser.result : null;
  const [parsed, cache] = useState<{ result: Result; drawing: Drawing }>();
  const [built, store] = useState<Model>();
  const [status, progress] = useState('');
  const [failure, fail] = useState('');
  const [attempt, restart] = useState(0);
  const [paused, pause] = useState(false);
  const source = parsed?.result === result ? parsed?.drawing : undefined;
  const plan = useMemo(
    () => source && compose(source, laser.settings, construction, draft),
    [source, laser.settings, construction, draft],
  );
  const model = plan && built?.plan === plan ? built : undefined;
  useEffect(() => pause(false), [result, construction, laser.settings]);
  useEffect(() => {
    // Release the previous job's geometry even if the designer is hidden.
    if (laser.result && parsed && laser.result !== parsed.result) {
      cache(undefined);
      store(undefined);
    }
  }, [laser.result, parsed]);
  useEffect(() => {
    if (!enabled || paused || !result || model) return;
    const controller = new AbortController();
    const { signal } = controller;
    let worker: Worker | undefined;
    fail('');
    function error(reason: unknown) {
      if (signal.aborted) return;
      fail(reason instanceof Error ? reason.message : String(reason));
      progress('');
      worker?.terminate();
    }
    if (!plan) {
      progress('Reading full laser artwork…');
      loadDrawing(result, signal, progress)
        .then((drawing) => {
          if (!signal.aborted) cache({ result, drawing });
        })
        .catch(error);
    } else {
      const { drawing, colors } = plan;
      const { width, height } = drawing;
      const groups = Object.fromEntries(
        Object.entries(drawing.groups).filter(([id]) => !engraving(colors[id])),
      );
      progress('Reconstructing sheets…');
      worker = new Worker(new URL('../wood/build.worker.ts', import.meta.url), { type: 'module' });
      let layout: Layout;
      worker.onerror = (e) => error(e.message);
      worker.onmessage = ({ data }) => {
        if (signal.aborted) return;
        if (data.error) return error(data.error);
        if (data.message) return progress(data.message);
        if (data.layout) {
          layout = data.layout;
          worker!.postMessage({ areas: layout.areas, width, height });
        } else {
          store({ plan, layout, solids: data.solids });
          progress('');
          worker?.terminate();
        }
      };
      const expectedParts = ['Base', 'Land', ...Object.values(colors).map((m) => m.part)];
      worker.postMessage({ drawing: { ...drawing, groups }, colors, expectedParts });
    }
    return () => {
      controller.abort();
      worker?.terminate();
    };
  }, [result, plan, enabled, model, paused, attempt]);
  return {
    model,
    plan,
    status,
    failure,
    paused,
    cancel: () => pause(true),
    retry: () => {
      fail('');
      pause(false);
      restart((n) => n + 1);
    },
  };
}
