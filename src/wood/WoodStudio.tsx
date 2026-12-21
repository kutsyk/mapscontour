import { type DragEvent, useEffect, useRef, useState } from 'react';
import { analyze, maxSvgBytes, type Drawing } from './svg';
import {
  defaults,
  standard,
  mapping,
  loadProject,
  engraving,
  type Project,
  type Mapping,
  type Options,
} from './project';
import { Review } from './Review';
import { Viewer } from './Viewer';
import { save, type Solids } from './model';
import type { Layout } from './geometry';
import './wood.css';

const presetKey = 'mapscontour.wood.preset.1';
function assign(d: Drawing, source: Project['colors']) {
  return Object.fromEntries(Object.keys(d.groups).map((c) => [c, source[c] || mapping()]));
}
export default function WoodStudio({ active }: { active: boolean }) {
  const [drawing, setDrawing] = useState<Drawing>(),
    [project, setProject] = useState<Project>();
  const [layout, setLayout] = useState<Layout>(),
    [solids, setSolids] = useState<Solids>();
  const [stage, go] = useState(0),
    [busy, progress] = useState(''),
    [error, fail] = useState('');
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!active) setDragging(false);
  }, [active]);
  const [filename, name] = useState('');
  const raw = useRef(''),
    cancel = useRef(() => {}),
    camera = useRef(defaults.camera);
  const [tolerance, precision] = useState(defaults.tolerance);
  useEffect(() => () => cancel.current(), []);
  function invalidate() {
    setLayout(undefined);
    setSolids(undefined);
    go(0);
  }
  async function read(file?: File, config?: Project) {
    cancel.current();
    const controller = new AbortController();
    cancel.current = () => {
      controller.abort();
      progress('');
    };
    progress('Reading SVG…');
    fail('');
    try {
      if (file && file.size > maxSvgBytes) throw Error('Split the SVG into files under 64 MiB.');
      const text = file ? await file.text() : raw.current;
      const tol = config?.options.tolerance ?? tolerance;
      controller.signal.throwIfAborted();
      const d = await analyze(text, tol, controller.signal, progress);
      controller.signal.throwIfAborted();
      const options = {
        ...(config?.options || (file ? defaults : project?.options)),
        tolerance: tol,
      } as Options;
      if (file || config) camera.current = options.camera;
      raw.current = text;
      if (file) name(file.name);
      precision(tol);
      setDrawing(d);
      invalidate();
      setProject({
        version: 1,
        width: d.width,
        height: d.height,
        options,
        colors: assign(d, config?.colors || (file ? standard : project!.colors)),
      });
    } catch (e) {
      if (!controller.signal.aborted) fail(String(e));
    } finally {
      if (!controller.signal.aborted) progress('');
    }
  }
  function dragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    setDragging(!busy);
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const files = event.dataTransfer.files;
    if (files.length !== 1 || !/\.svg$/i.test(files[0].name)) {
      fail('Drop one SVG file at a time. Use Load JSON for saved project settings.');
      return;
    }
    void read(files[0]);
  }

  function build(mesh: boolean) {
    if (!drawing || !project) return;
    if (mesh ? solids : layout) {
      go(mesh ? 2 : 1);
      return;
    }
    const worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' });
    fail('');
    progress(mesh ? 'Building solids…' : 'Reconstructing contours…');
    const stop = () => {
      worker.terminate();
      progress('');
    };
    cancel.current = stop;
    worker.onerror = (e) => {
      fail(e.message);
      stop();
    };
    worker.onmessage = ({ data }) => {
      if (data.message) {
        progress(data.message);
        return;
      }
      if (data.error) fail(data.error);
      else if (data.layout) {
        setLayout(data.layout);
        go(1);
      } else {
        setSolids(data.solids);
        go(2);
      }
      stop();
    };
    const groups = Object.fromEntries(
      Object.entries(drawing.groups).filter(
        ([c]) => !engraving(project.colors[c]) && project.colors[c].op !== 'Ignore',
      ),
    );
    worker.postMessage(
      mesh
        ? { areas: layout!.areas, width: drawing.width, height: drawing.height }
        : { drawing: { ...drawing, groups }, colors: project.colors },
    );
  }
  if (!active) return null;
  const p = project,
    o = p?.options;
  function set(options: Partial<Options>) {
    setProject({ ...p!, options: { ...o!, ...options } });
  }
  function change(c: string, m: Mapping) {
    const old = p!.colors[c];
    if (
      (!engraving(old) || !engraving(m)) &&
      (old.part !== m.part ||
        old.op !== m.op ||
        old.close !== m.close ||
        old.viaFrame !== m.viaFrame ||
        old.visible !== m.visible)
    )
      invalidate();
    setProject({ ...p!, colors: { ...p!.colors, [c]: m } });
  }
  function preset(colors: Project['colors']) {
    setProject({ ...p!, colors: assign(drawing!, colors) });
    invalidate();
  }
  const json = () => JSON.stringify({ ...p, options: { ...o, camera: camera.current } }, null, 2);
  const openColors =
    drawing &&
    p &&
    Object.entries(drawing.groups)
      .filter(([c, items]) => {
        const m = p.colors[c];
        return (
          m.visible &&
          !m.close &&
          !m.viaFrame &&
          ['Boundary', 'Remove', 'Retain'].includes(m.op) &&
          items.some((i) => i.paths.some((path) => !path.closed))
        );
      })
      .map(([c]) => c);
  const ignored = p && Object.keys(p.colors).filter((c) => p.colors[c].op === 'Ignore');
  return (
    <section
      className="wood"
      onDragEnter={dragOver}
      onDragOver={dragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={drop}
    >
      {dragging && (
        <div className="wood-drop" role="status">
          <strong>
            {drawing ? 'Drop SVG to replace the current design' : 'Drop SVG to open your design'}
          </strong>
        </div>
      )}
      <div className="wood-tools">
        <div className="wood-heading">
          <div className="eyebrow">WOODEN MAP 3D STUDIO</div>
          <h2>{filename || 'From laser artwork to layered plywood'}</h2>
        </div>
        <label className="wood-upload">
          {drawing ? 'Replace SVG' : 'Upload SVG'}
          <input
            type="file"
            accept=".svg"
            disabled={!!busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) read(file);
            }}
          />
        </label>
        {p && (
          <>
            <button
              disabled={!!busy}
              onClick={() => save(new Blob([json()], { type: 'application/json' }), 'wooden-map.json')}
            >
              Save JSON
            </button>
            <label className="wood-upload">
              Load JSON
              <input
                type="file"
                accept=".json"
                disabled={!!busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file)
                    try {
                      const next = loadProject(await file.text());
                      if (next.width !== p.width || next.height !== p.height)
                        throw Error('Dimensions differ. Load the original SVG first.');
                      await read(undefined, next);
                    } catch (err) {
                      fail(String(err));
                    }
                }}
              />
            </label>
          </>
        )}
      </div>
      {busy && (
        <div role="status">
          {busy} <button onClick={() => cancel.current()}>Cancel</button>
        </div>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {!drawing && (
        <div className="wood-empty">
          <div className="wood-stack">
            <i />
            <i />
            <i />
          </div>
          <h1>Build a wooden map</h1>
          <p>Drag an SVG here or choose Upload SVG to get started. Your artwork stays in this browser.</p>
          <b>01 · Map colours　 02 · Check layers　 03 · Finish & export</b>
        </div>
      )}
      {drawing && p && o && (
        <fieldset disabled={!!busy}>
          <div className="wood-tools">
            <button className={!stage ? 'picked' : ''} onClick={() => go(0)}>
              1 · Map colours
            </button>
            <button
              disabled={tolerance !== o.tolerance}
              className={stage === 1 ? 'picked' : ''}
              onClick={() => build(false)}
            >
              2 · Check layers
            </button>
            <button
              className={stage === 2 ? 'picked' : ''}
              disabled={!layout || tolerance !== o.tolerance}
              onClick={() => build(true)}
            >
              3 · Generate 3D
            </button>
            <b>
              Canvas · {drawing.width.toFixed(3)} × {drawing.height.toFixed(3)} mm · {drawing.units} ·{' '}
              {Object.keys(p.colors).length} colours
            </b>
          </div>
          {stage === 0 && (
            <>
              <div className="wood-tools">
                <button onClick={() => preset(standard)}>MapsContour · 3 layers</button>
                <button
                  onClick={() => {
                    try {
                      localStorage.setItem(presetKey, json());
                      fail('');
                    } catch (e) {
                      fail(String(e));
                    }
                  }}
                >
                  Save preset
                </button>
                <button
                  onClick={() => {
                    try {
                      const saved = localStorage.getItem(presetKey);
                      if (!saved) throw Error('Save a mapping preset first.');
                      preset(loadProject(saved).colors);
                    } catch (e) {
                      fail(String(e));
                    }
                  }}
                >
                  Load preset
                </button>
                <label>
                  Curve tolerance (mm)
                  <select value={tolerance} onChange={(e) => precision(+e.target.value)}>
                    {[0.5, 0.1, 0.05, 0.02, 0.01, 0.005, 0.001].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {tolerance !== o.tolerance && <button onClick={() => read()}>Apply precision</button>}
                {(['base', 'land', 'top'] as const).map((k) => (
                  <label key={k}>
                    {k} (mm)
                    <input
                      type="number"
                      step=".1"
                      min=".1"
                      max="100"
                      value={o[k]}
                      onChange={(e) => {
                        if (e.target.validity.valid && +e.target.value) set({ [k]: +e.target.value });
                      }}
                    />
                  </label>
                ))}
              </div>
              {!!openColors?.length && (
                <p className="warning">
                  Open cuts excluded · {openColors.join(', ')}. Select the colour and review closure options
                  in its row.
                </p>
              )}
              {!!ignored?.length && (
                <p className="warning">Ignored or unassigned colours · {ignored.join(', ')}</p>
              )}
              {drawing.warnings.map((w) => (
                <p key={w} className="warning">
                  {w}
                </p>
              ))}
            </>
          )}
          {stage === 2 && solids ? (
            <Viewer
              drawing={drawing}
              project={{ ...p, options: { ...o, camera: camera.current } }}
              camera={(v) => (camera.current = v)}
              solids={solids}
              set={set}
            />
          ) : (
            <Review
              key={stage}
              drawing={drawing}
              project={p}
              {...(stage === 1 && layout ? { layout } : { change })}
            />
          )}
        </fieldset>
      )}
    </section>
  );
}
