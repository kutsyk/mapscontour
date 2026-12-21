import { useEffect, useRef, useState } from 'react';
import { LaserDownloads, LaserPanel, LaserPreview } from '../laser/LaserPanel';
import type { Bounds } from '../laser/geometry';
import type { LaserController } from '../laser/useLaserExport';
import { Viewer } from '../wood/Viewer';
import { Review } from '../wood/Review';
import { save } from '../wood/model';
import { defaults, type Project } from '../wood/project';
import { initialConstruction, plywoodSettings, canDraft } from './design';
import { useDesign } from './useDesign';
import '../wood/wood.css';
import './designer.css';

type Props = { active: boolean; laser: LaserController; bounds: Bounds; onArea: () => void };
const views = ['Laser SVG', 'Check sheets', '3D preview'] as const;

export default function MapDesigner({ active, laser, bounds, onArea }: Props) {
  const [view, show] = useState<(typeof views)[number]>('3D preview');
  const [construction, configure] = useState(initialConstruction);
  const [options, finish] = useState(defaults);
  const camera = useRef(defaults.camera);
  const { result, current, settings, busy } = laser;
  useEffect(() => {
    camera.current = defaults.camera;
  }, [result?.id]);
  const draft = !!result && !current && canDraft(result.snapshot, bounds, settings);
  const design = useDesign(laser, construction, active && view !== 'Laser SVG', draft);
  if (!active) return null;
  const { model, plan } = design;
  const ready = (current || draft) && result && !busy;
  const layers = settings.layers.filter((l) => l.enabled);
  const project: Project | undefined = plan && {
    version: 1,
    width: plan.drawing.width,
    height: plan.drawing.height,
    colors: plan.colors,
    options: { ...options, camera: camera.current },
  };
  function generate(sample: boolean) {
    show('3D preview');
    laser.generate(sample);
  }
  const [w, s, e, n] = bounds;
  return (
    <main className="designer">
      <aside>
        <div className="eyebrow">LASER SVG + WOODEN MAP</div>
        <h1>Map Designer</h1>
        <div className="designer-location">
          <span>
            {((n + s) / 2).toFixed(4)}°, {((w + e) / 2).toFixed(4)}°
          </span>
          <button className="outline" disabled={busy} onClick={onArea}>
            Edit area
          </button>
        </div>
        <div className="panel">
          <fieldset disabled={busy}>
            <p>Area and layer changes are shared with Laser map SVG.</p>
            <button className="outline wide" onClick={() => laser.setSettings(plywoodSettings)}>
              Apply plywood preset
            </button>
            <small>Cut water, engrave buildings and parks, score roads. Keeps your layer selection.</small>
            <LaserPanel laser={laser} bounds={bounds} step={1} designer onPreview={() => show('Laser SVG')} />
          </fieldset>
        </div>
        <footer>
          {busy ? (
            <div role="status">
              <progress max="100" value={laser.progress} />
              <p>{laser.message}</p>
              <button className="outline" onClick={laser.cancel}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <small>
                {!layers.length
                  ? 'Choose at least one laser layer.'
                  : (settings.sourceId || 'overpass') === 'overpass'
                    ? 'Generate sends your area and layers to Overpass.'
                    : 'Generate reads your local extract.'}
              </small>
              <button className="primary wide" disabled={!layers.length} onClick={() => generate(false)}>
                Generate map & preview
              </button>
              <button className="outline wide" disabled={!layers.length} onClick={() => generate(true)}>
                Preview offline sample
              </button>
            </>
          )}
        </footer>
      </aside>
      <section className="designer-surface">
        <div className="designer-tabs">
          {views.map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => show(v)}>
              {v}
            </button>
          ))}
          {ready && (
            <span>
              {result.width.toFixed(1)} × {result.height.toFixed(1)} mm
              {current && <> · {result.pathCount.toLocaleString()} paths</>}
            </span>
          )}
        </div>
        {laser.error && (
          <p className="warning" role="alert">
            {laser.error}
          </p>
        )}
        {busy ? (
          <div className="designer-intro">
            <h2>{laser.message}</h2>
            <progress max="100" value={laser.progress} />
          </div>
        ) : !ready ? (
          <div className="designer-intro">
            <div className="wood-stack" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <h2>{result ? 'Your design has changed' : 'Design a map in layers'}</h2>
            <p>
              {result
                ? 'Generate again to preview your changes and refresh the downloads.'
                : 'Choose an area, select the features you want and set the cutting and engraving operations. Generate once to compare the SVG, individual sheets and finished model.'}
            </p>
            <button className="outline" onClick={onArea}>
              Choose map area
            </button>
            <button className="primary" disabled={!layers.length} onClick={() => generate(true)}>
              Try sample in 3D
            </button>
          </div>
        ) : (
          <>
            <div className="designer-source">
              <span>
                {String(result.credits.source)} · {String(result.credits.license)}
              </span>
              {draft ? (
                <b>Draft · Generate again to update files</b>
              ) : (
                <details>
                  <summary>Download laser files</summary>
                  <LaserDownloads laser={laser} />
                </details>
              )}
            </div>
            {result.warnings.map((message) => (
              <p className="warning" key={message}>
                {message}
              </p>
            ))}
            {view === 'Laser SVG' && draft ? (
              <p className="warning">
                Generate again for the updated SVG. Check sheets and 3D preview show a draft using your last
                map data.
              </p>
            ) : view === 'Laser SVG' ? (
              <>
                {result.previewSimplified && <p>Sampled SVG preview. Downloads and 3D use the full map.</p>}
                <div className="designer-paper">
                  <LaserPreview laser={laser} resetToken={0} />
                </div>
              </>
            ) : (
              <>
                <div className="designer-build">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={construction.rim}
                      onChange={(e) => configure({ ...construction, rim: e.target.checked })}
                    />
                    Separate frame · {settings.margin.toFixed(1)} mm
                  </label>
                  {!draft && plan?.rim && (
                    <button
                      className="outline"
                      onClick={() => save(new Blob([plan.rim!], { type: 'image/svg+xml' }), 'frame.svg')}
                    >
                      Download frame.svg
                    </button>
                  )}
                  {layers
                    .filter((layer) => layer.operation === 'cut')
                    .map((layer) => (
                      <label key={layer.id}>
                        {layer.name}
                        <select
                          value={construction.raised[layer.id] ? 'raise' : 'remove'}
                          onChange={(e) =>
                            configure({
                              ...construction,
                              raised: { ...construction.raised, [layer.id]: e.target.value === 'raise' },
                            })
                          }
                        >
                          <option value="remove">Remove from land</option>
                          <option value="raise">Retain on top</option>
                        </select>
                      </label>
                    ))}
                </div>
                {draft && (
                  <p className="warning">
                    Showing existing vectors with your new layer settings. Generate again to verify final
                    geometry and download.
                  </p>
                )}
                <small>
                  Only closed cuts form pieces. Scores follow centre lines. The frame downloads separately.
                  Cut choices affect the model only. Separate raised parts in your laser editor.
                </small>
                {design.failure || design.paused ? (
                  <p role="alert" className="warning">
                    {design.paused ? 'Preview cancelled.' : design.failure}{' '}
                    <button className="outline" onClick={design.retry}>
                      Retry preview
                    </button>
                  </p>
                ) : !model || !project ? (
                  <div className="job" role="status">
                    {design.status}{' '}
                    <button className="outline" onClick={design.cancel}>
                      Cancel preview
                    </button>
                  </div>
                ) : (
                  <div className="wood">
                    {[
                      ...model.plan.drawing.warnings,
                      ...(view === 'Check sheets' ? [] : model.layout.warnings),
                    ].map((message) => (
                      <p className="warning" key={message}>
                        {message}
                      </p>
                    ))}
                    {view === 'Check sheets' ? (
                      <Review
                        drawing={model.plan.drawing}
                        project={project}
                        layout={model.layout}
                        raisedLabel="Raised pieces"
                      />
                    ) : (
                      <Viewer
                        designer
                        draft={draft}
                        drawing={model.plan.drawing}
                        solids={model.solids}
                        project={project}
                        set={(patch) => finish((old) => ({ ...old, ...patch }))}
                        camera={(v) => (camera.current = v)}
                      />
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
