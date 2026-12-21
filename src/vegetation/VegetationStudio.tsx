import { useEffect, useMemo, useRef, useState } from 'react';
import { pathData, type DPI } from './export.ts';
import { fixture, shapeNames, type Shape } from './fixtures.ts';
import type { Sheet } from './geometry.ts';
import { catalog } from './illustration.ts';
import type { BotanicalKind } from './symbols.ts';
import type { StudioRequest, StudioResponse } from './studio.worker.ts';
import { defaultSettings, distributions, palettes, styles, templates, type Settings, type TemplateId } from './templates.ts';
import { selectedFootprint } from './selection.ts';
import type { Bounds, Element } from '../laser/geometry.ts';
import { chosenAreas, loadMapAreas, mapAreas } from './mapAreas.ts';
import './studio.css';

const paperSizes = {
  A4: { width: 210, height: 297 }, A3: { width: 297, height: 420 },
  A2: { width: 420, height: 594 }, A1: { width: 594, height: 841 }
};
const initialSheet: Sheet = { width: 76, height: 55 };
type Ready = Extract<StudioResponse, { type: 'ready' }>;

function NumberField({ label, value, change, min, max, step }: {
  label: string; value: number; change: (value: number) => void; min: number; max: number; step: number;
}) {
  return <label>{label}<input type="number" value={value} min={min} max={max} step={step}
    onChange={event => {
      const n = event.currentTarget.valueAsNumber;
      if (Number.isFinite(n) && n >= min && n <= max) change(n);
    }}/></label>;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function ArtworkImage({ svg, name }: { svg: string; name: string }) {
  const [image, setImage] = useState<{ svg: string; url: string }>();
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    setImage({ svg, url });
    return () => URL.revokeObjectURL(url);
  }, [svg]);
  return image?.svg === svg ? <img src={image.url} alt={name}/> : null;
}

export function VegetationStudio({ active, bounds, mapWidth, mapMargin, onEditArea }: {
  active: boolean; bounds: Bounds; mapWidth: number; mapMargin: number; onEditArea: () => void;
}) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [areaSource, setAreaSource] = useState<'selection' | 'fixture'>('selection');
  const [shape, setShape] = useState<Shape>('Interior holes');
  const [sheet, setSheet] = useState(initialSheet);
  const [compare, setCompare] = useState<TemplateId | ''>('');
  const [mode, setMode] = useState<'patterns' | 'symbols'>('patterns');
  const [kind, setKind] = useState<BotanicalKind>('deciduous');
  const [variant, setVariant] = useState(0);
  const [inspectSize, setInspectSize] = useState(4);
  const [surface, setSurface] = useState<'birch' | 'transparent'>('birch');
  const [zoom, setZoom] = useState(1);
  const [dpi, setDpi] = useState<DPI>(300);
  const [exporting, setExporting] = useState('');
  const [failure, setFailure] = useState<{ request: StudioRequest; message: string }>();
  const [result, setResult] = useState<{ request: StudioRequest; ready: Ready }>();
  const workerRef = useRef<Worker | null>(null);
  const pendingDownload = useRef('');
  const mapArea = useMemo(() => {
    try {
      return { value: selectedFootprint(bounds, mapWidth, mapMargin), error: '' };
    } catch (error) {
      return { value: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [bounds, mapWidth, mapMargin]);
  const usingSelection = mode === 'patterns' && areaSource === 'selection';
  const selection = usingSelection ? mapArea.value : null;
  const boundsKey = bounds.join(',');
  const [loaded, setLoaded] = useState<{ key: string; elements: Element[] }>();
  const [loadFailure, setLoadFailure] = useState<{ key: string; text: string }>();
  const loadError = loadFailure?.key === boundsKey ? loadFailure.text : '';
  const [loadStatus, setLoadStatus] = useState('');
  const [fillEnabled, setFillEnabled] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState<{ draft: StudioRequest; request: StudioRequest }>();
  const fetchRef = useRef<AbortController | null>(null);
  const mapped = useMemo(() => {
    if (!selection || loaded?.key !== boundsKey) return null;
    try {
      return { ...mapAreas(loaded.elements, bounds, mapWidth, mapMargin), error: '' };
    } catch (error) {
      return { areas: [], skipped: 0, error: String(error) };
    }
  }, [selection, loaded, boundsKey, bounds, mapWidth, mapMargin]);

  useEffect(() => () => {
    fetchRef.current?.abort();
    fetchRef.current = null;
    setLoadStatus('');
  }, [active, usingSelection, boundsKey]);

  async function loadAreas() {
    if (fetchRef.current) return;
    const controller = new AbortController();
    fetchRef.current = controller;
    setLoadFailure(undefined);
    setLoadStatus('Loading Parks / grass areas…');
    try {
      const elements = await loadMapAreas(bounds, controller.signal, setLoadStatus);
      if (controller.signal.aborted) return;
      setLoaded({ key: boundsKey, elements });
      setSelectedIds(new Set());
      setFillEnabled(false);
    } catch (error) {
      if (!controller.signal.aborted) setLoadFailure({ key: boundsKey, text: error instanceof Error ? error.message : String(error) });
    } finally {
      if (fetchRef.current === controller) {
        fetchRef.current = null;
        setLoadStatus('');
      }
    }
  }

  function toggleArea(id: string) {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const draft = useMemo<Extract<StudioRequest, { type: 'generate' }> | null>(() => {
    if (!active || (usingSelection && (!selection || !fillEnabled || !mapped?.areas.some(item => selectedIds.has(item.id))))) return null;
    return {
      type: 'generate',
      sheet: mode === 'symbols' ? { width: inspectSize * 1.4, height: inspectSize * 1.4 } : selection?.sheet ?? sheet,
      features: usingSelection || mode === 'symbols' ? [] : [{ id: shape, geometry: fixture(shape, sheet) }],
      settings, compare, inspect: mode === 'symbols' ? { kind, variant, size: inspectSize } : null
    };
  }, [active, usingSelection, selection, fillEnabled, mapped, selectedIds, sheet, shape, settings, compare, mode, kind, variant, inspectSize]);
  const request = usingSelection ? (draft && submitted?.draft === draft ? submitted.request : null) : draft;
  function generate() {
    if (!draft || !mapped) return;
    setLoadFailure(undefined);
    try {
      setSubmitted({ draft, request: { ...draft, features: chosenAreas(mapped.areas, selectedIds) } });
    } catch (error) {
      setLoadFailure({ key: boundsKey, text: error instanceof Error ? error.message : String(error) });
    }
  }
  const ready = result?.request === request ? result.ready : undefined;
  const error = (usingSelection && (mapArea.error || mapped?.error || loadError)) || (failure?.request === request ? failure.message : '');
  const change = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings(current => ({ ...current, [key]: value }));
  const template = templates[settings.template];

  useEffect(() => {
    setExporting('');
    pendingDownload.current = '';
    if (!request) return;
    const timer = window.setTimeout(() => {
      try {
        const worker = new Worker(new URL('./studio.worker.ts', import.meta.url), { type: 'module' });
        workerRef.current = worker;
        worker.onmessage = ({ data }: MessageEvent<StudioResponse>) => {
          if (workerRef.current !== worker) return;
          if (data.type === 'ready') setResult({ request, ready: data });
          else if (data.type === 'png') {
            if (pendingDownload.current) download(data.blob, pendingDownload.current);
            pendingDownload.current = '';
            setExporting('');
          } else {
            pendingDownload.current = '';
            setExporting('');
            setFailure({ request, message: data.message });
          }
        };
        worker.onerror = () => {
          setExporting('');
          setFailure({ request, message: 'The artwork worker stopped. Change a setting to try again.' });
        };
        worker.postMessage(request);
      } catch (error) {
        setFailure({ request, message: String(error) });
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [request]);

  const title = (index: number) => mode === 'symbols' ? catalog[kind][variant].name : templates[index === 1 && compare ? compare : settings.template].name;
  const filename = (index: number) => title(index).toLowerCase().replaceAll(' ', '-') + (usingSelection ? '-selection' : '') + '-vegetation';
  const boundary = settings.boundary ?? template.boundary;
  if (!active) return null;
  return <main className="vegetation-studio">
    <aside>
      <h1>Vegetation Studio</h1>
      <div className="presets" aria-label="Studio view">
        <button className={mode === 'patterns' ? 'chosen' : ''} aria-pressed={mode === 'patterns'} onClick={() => setMode('patterns')}>Patterns</button>
        <button className={mode === 'symbols' ? 'chosen' : ''} aria-pressed={mode === 'symbols'} onClick={() => setMode('symbols')}>Symbol library</button>
      </div>
      <div className="panel">
        {mode === 'patterns' ? <>
          <label>Pattern area<select value={areaSource} onChange={e => setAreaSource(e.target.value as typeof areaSource)}>
            <option value="selection">Selected map area</option>
            <option value="fixture">Test shape</option>
          </select></label>
          {usingSelection ? <div className="studio-map-area">
            <div><span>West {bounds[0].toFixed(5)}°</span><span>East {bounds[2].toFixed(5)}°</span></div>
            <div><span>South {bounds[1].toFixed(5)}°</span><span>North {bounds[3].toFixed(5)}°</span></div>
            {selection && <p>{selection.footprint.width.toFixed(1)} × {selection.footprint.height.toFixed(1)} mm printable area · {selection.margin} mm border</p>}
            <div className="studio-actions">
              <button className="outline" onClick={onEditArea}>Edit map selection</button>
              {!mapped && <button className="outline" disabled={!selection || !!loadStatus} onClick={loadAreas}>Load Parks / grass</button>}
            </div>
            {loadStatus && <><p role="status">{loadStatus}</p>
              <button className="outline" onClick={() => fetchRef.current?.abort()}>Cancel loading</button></>}
            {mapped && !mapped.areas.length && !mapped.error && <p>No closed Parks / grass areas found in this selection.</p>}
            {!!mapped?.skipped && <p>{mapped.skipped} incomplete or invalid areas skipped.</p>}
            {!!mapped?.areas.length && <>
              <label className="check"><input type="checkbox" checked={fillEnabled} onChange={event => setFillEnabled(event.target.checked)}/> Enable template generation</label>
              {fillEnabled && <details open>
                <summary>Areas to fill ({selectedIds.size})</summary>
                <div className="studio-area-list">
                  {mapped.areas.map(item => <label className="check" key={item.id}>
                    <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleArea(item.id)}/>
                    {item.name} · {item.category} · {item.areaMm2.toFixed(1)} mm²
                  </label>)}
                </div>
              </details>}
            </>}
          </div> : <label>Test shape<select value={shape} onChange={e => setShape(e.target.value as Shape)}>
            {shapeNames.map(name => <option key={name}>{name}</option>)}
          </select></label>}
          {(!usingSelection || fillEnabled) && <><label>Vegetation template<select value={settings.template} onChange={e => setSettings(current => ({
            ...current, template: e.target.value as TemplateId, clustering: undefined, tint: undefined, detail: undefined, boundary: undefined, distribution: undefined
          }))}>
            {Object.entries(templates).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
          </select></label>
          <label>Compare with<select value={compare} onChange={e => setCompare(e.target.value as TemplateId | '')}>
            <option value="">Single design</option>
            {Object.entries(templates).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
          </select></label></>}
        </> : <>
          <label>Botanical family<select value={kind} onChange={e => { setKind(e.target.value as BotanicalKind); setVariant(0); }}>
            {Object.keys(catalog).map(item => <option key={item} value={item}>{item}</option>)}
          </select></label>
          <label>Symbol<select value={variant} onChange={e => setVariant(Number(e.target.value))}>
            {catalog[kind].map((item, i) => <option key={item.name} value={i}>{item.name}</option>)}
          </select></label>
          <NumberField label="Symbol diameter (mm)" value={inspectSize} change={setInspectSize} min={.3} max={20} step={.1}/>
        </>}
        <label>Illustration style<select value={settings.style} onChange={e => change('style', e.target.value as Settings['style'])}>
          {Object.entries(styles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Colour palette<select value={settings.palette} onChange={e => change('palette', e.target.value as Settings['palette'])}>
          {Object.entries(palettes).map(([id, palette]) => <option key={id} value={id}>{palette.name}</option>)}
        </select></label>
        {mode === 'patterns' && (!usingSelection || fillEnabled) && <>
          <div className="two">
            <NumberField label="Tree density (×)" min={0} max={5} step={.1} value={settings.treeDensity} change={n => change('treeDensity', n)}/>
            <NumberField label="Grass density (×)" min={0} max={5} step={.1} value={settings.grassDensity} change={n => change('grassDensity', n)}/>
          </div>
          <details><summary>Pattern and boundaries</summary>
            <div className="two">
              <NumberField label="Symbol size (×)" min={.25} max={4} step={.05} value={settings.symbolScale} change={n => change('symbolScale', n)}/>
              <NumberField label="Clustering (%)" min={0} max={100} step={1} value={Math.round((settings.clustering ?? template.clustering) * 100)} change={n => change('clustering', n / 100)}/>
              <NumberField label="Background opacity (%)" min={0} max={100} step={1} value={Math.round((settings.tint ?? template.tint) * 100)} change={n => change('tint', n / 100)}/>
              <NumberField label="Detail (%)" min={0} max={100} step={1} value={Math.round((settings.detail ?? template.detail) * 100)} change={n => change('detail', n / 100)}/>
            </div>
            <div className="two">
              <NumberField label="Tree diameter (mm)" min={0} max={16} step={.1} value={settings.treeSize ?? 0}
                change={n => change('treeSize', n || undefined)}/>
              <NumberField label="Grass diameter (mm)" min={0} max={6} step={.1} value={settings.grassSize ?? 0}
                change={n => change('grassSize', n || undefined)}/>
            </div>
            <small className="hint">Use 0 to keep the template’s size range.</small>
            <label>Forest canopy<select value={settings.forest} onChange={e => change('forest', e.target.value as Settings['forest'])}>
              <option value="mixed">Mixed</option><option value="deciduous">Deciduous</option><option value="conifer">Coniferous</option>
            </select></label>
            <label>Distribution<select value={settings.distribution ?? ''} onChange={e => change('distribution', (e.target.value || undefined) as Settings['distribution'])}>
              <option value="">Template default</option>
              {Object.entries(distributions).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            {settings.distribution === 'rows' && <NumberField label="Row rotation (°)" min={-180} max={180} step={1} value={settings.rotation} change={n => change('rotation', n)}/>}
            <label>Polygon boundary<select value={settings.boundary ?? ''} onChange={e => change('boundary', (e.target.value || undefined) as Settings['boundary'])}>
              <option value="">Template default</option><option value="clip">Clip symbols</option>
              <option value="inside">Keep whole symbols inside</option><option value="margin">Inset boundary margin</option>
            </select></label>
            {boundary === 'margin' && <NumberField label="Boundary margin (mm)" min={0} max={10} step={.1} value={settings.margin} change={n => change('margin', n)}/>}
            <NumberField label="Symbol limit" min={100} max={16000} step={100} value={settings.limit}
              change={n => change('limit', Math.round(n))}/>
          </details>
          {!usingSelection && <details><summary>Sheet dimensions</summary>
            <div className="presets">
              {Object.entries(paperSizes).map(([name, size]) => <button key={name} onClick={() => setSheet(size)}>{name}</button>)}
            </div>
            <div className="two">
              <NumberField label="Width (mm)" min={5} max={2000} step={.1} value={sheet.width} change={width => setSheet(v => ({ ...v, width }))}/>
              <NumberField label="Height (mm)" min={5} max={2000} step={.1} value={sheet.height} change={height => setSheet(v => ({ ...v, height }))}/>
            </div>
          </details>}
          <NumberField label="Random seed" min={0} max={2147483647} step={1} value={settings.seed} change={n => change('seed', Math.trunc(n))}/>
          <div className="studio-actions">
            {!usingSelection && <button className="outline" onClick={() => change('seed', (settings.seed + 1) % 2147483648)}>Regenerate</button>}
            <button className="outline" onClick={() => setSettings(defaultSettings)}>Reset pattern</button>
          </div>
        </>}
        {usingSelection && fillEnabled && <button className="primary wide" disabled={!draft} onClick={generate}>Generate</button>}
        <details><summary>Print settings</summary>
          <NumberField label="Minimum detail (mm)" min={.05} max={1} step={.05} value={settings.minFeature} change={n => change('minFeature', n)}/>
          <label>PNG resolution<select value={dpi} onChange={e => setDpi(Number(e.target.value) as DPI)}>
            {[150, 300, 600].map(value => <option key={value} value={value}>{value} DPI</option>)}
          </select></label>
        </details>
      </div>
    </aside>
    <section className="studio-workspace" aria-label="Artwork preview">
      <div className="studio-toolbar">
        <label>Preview surface<select value={surface} onChange={e => setSurface(e.target.value as typeof surface)}>
          <option value="birch">Birch</option><option value="transparent">Transparent</option>
        </select></label>
        <div className="studio-actions">
          <button className="outline" aria-label="Zoom out" onClick={() => setZoom(v => Math.max(1, v / 1.5))}>−</button>
          <button className="outline" onClick={() => setZoom(1)} aria-label="Reset zoom">{Math.round(zoom * 100)}%</button>
          <button className="outline" aria-label="Zoom in" onClick={() => setZoom(v => Math.min(8, v * 1.5))}>+</button>
        </div>
      </div>
      {error && <p className="warning" role="alert">{error}</p>}
      {request && !ready && !error && <p className="studio-status" role="status">Generating artwork…</p>}
      {exporting && <p className="studio-status" role="status">Rendering PNG…</p>}
      {selection && <article className="studio-design">
        <div className="studio-sheet" tabIndex={0} aria-label="Closed vegetation areas">
          <div style={{
            width: `min(${zoom * 100}%, ${zoom * 56 * selection.sheet.width / selection.sheet.height}vh)`,
            aspectRatio: selection.sheet.width / selection.sheet.height
          }}>
            <svg className="studio-area-map" viewBox={`0 0 ${selection.sheet.width} ${selection.sheet.height}`}
              aria-label="Mapped vegetation polygons">
              <rect className="studio-area-frame" x={selection.footprint.left} y={selection.footprint.top}
                width={selection.footprint.width} height={selection.footprint.height} vectorEffect="non-scaling-stroke"/>
              {mapped?.areas.map(item => <path key={item.id} d={pathData(item.geometry)} fillRule="evenodd"
                className={fillEnabled ? (selectedIds.has(item.id) ? 'selectable picked' : 'selectable') : undefined}
                vectorEffect="non-scaling-stroke" onClick={fillEnabled ? () => toggleArea(item.id) : undefined}>
                <title>{item.name} · {item.category}</title>
              </path>)}
            </svg>
          </div>
        </div>
        <div className="studio-caption"><small>{mapped
          ? `${mapped.areas.length.toLocaleString()} mapped areas${fillEnabled ? ` · ${selectedIds.size} selected` : ''} · © OpenStreetMap contributors`
          : 'Selected map footprint'}</small></div>
      </article>}
      {ready && request?.type === 'generate' && <div className="studio-designs">
        {ready.designs.map(({ svg, symbols, limited }, index) => <article className="studio-design" key={index}>
          <div className="studio-sheet" tabIndex={0} aria-label={`${title(index)} artwork, scroll when zoomed`}>
            <div className={surface} style={{
              width: `min(${zoom * 100}%, ${zoom * 56 * request.sheet.width / request.sheet.height}vh)`,
              aspectRatio: request.sheet.width / request.sheet.height
            }}>
              <ArtworkImage svg={svg} name={title(index)}/>
              {selection && <svg className="studio-footprint" viewBox={`0 0 ${request.sheet.width} ${request.sheet.height}`}
                role="img" aria-label="Selected map area outline">
                <rect {...{ x: selection.footprint.left, y: selection.footprint.top,
                  width: selection.footprint.width, height: selection.footprint.height }}
                  vectorEffect="non-scaling-stroke"/>
              </svg>}
            </div>
          </div>
          <div className="studio-caption">
            <div><h2>{title(index)}</h2><small>{Number(request.sheet.width.toFixed(3))} × {Number(request.sheet.height.toFixed(3))} mm · {symbols.toLocaleString()} symbols{usingSelection && ' · © OpenStreetMap contributors'}</small></div>
            <div className="studio-actions">
              <button className="outline" onClick={() => download(new Blob([svg], { type: 'image/svg+xml' }), filename(index) + '.svg')}>SVG</button>
              <button className="outline" disabled={!!exporting} onClick={() => {
                setFailure(undefined);
                pendingDownload.current = filename(index) + `-${dpi}dpi.png`;
                setExporting(pendingDownload.current);
                workerRef.current?.postMessage({ type: 'png', dpi, index } satisfies StudioRequest);
              }}>PNG</button>
            </div>
          </div>
          {limited && <p className="warning">Symbol limit reached. Reduce density or use a smaller test shape to inspect the intended texture.</p>}
        </article>)}
      </div>}
    </section>
  </main>;
}
