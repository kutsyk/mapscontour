import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { assembly, exportModel, save, type Solids } from './model';
import type { Options, Project } from './project';
import type { Drawing } from './svg';

function setup(
  el: HTMLDivElement,
  d: Drawing,
  solids: Solids,
  project: Project,
  cameraState: (n: number[]) => void,
  raisedLabel: string,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.01, 1e6);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const canvas = renderer.domElement;
  el.append(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const controls = new OrbitControls(camera, canvas);
  const model = assembly(d, solids);
  const raised = model.group.getObjectByName('Roads');
  if (raised) raised.name = raisedLabel;
  const hasTop = !!(solids.Frame.top || solids.Roads.top);
  scene.add(model.group);
  const ambient = new T.HemisphereLight(0xfffaf3, 0xe3e7ed, 1.8),
    key = new T.DirectionalLight(0xfff4e3, 2);
  const radius = Math.max(d.width, d.height);
  key.position.set(-radius, radius, 2 * radius);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    near: 0.01,
    far: radius * 6,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.00004;
  const ground = new T.Mesh(
    new T.PlaneGeometry(radius * 8, radius * 8),
    new T.ShadowMaterial({ opacity: 0.2 }),
  );
  ground.position.z = -0.1;
  ground.receiveShadow = true;
  scene.add(ambient, key, ground);
  let opts = project.options;
  function render() {
    // Tight depth range keeps 3 mm sheets distinct at product photography distances.
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(0.001, distance / 100);
    camera.far = Math.max(distance * 4, radius * 12, opts.gap * 4);
    camera.updateProjectionMatrix();
    ground.visible = camera.position.z > 0 && !opts.transparent;
    renderer.render(scene, camera);
  }
  function update(p: Project) {
    opts = p.options;
    model.update(p);
    renderer.setClearColor(opts.background, opts.transparent ? 0 : 1);
    key.intensity = 2 * opts.light;
    ambient.intensity = 1.6 * opts.light;
    render();
  }
  function fit(view: string) {
    const vector =
      view === 'Front'
        ? [0, 0, 1]
        : view === 'Back'
          ? [0, 0, -1]
          : view === 'Fit'
            ? camera.position.clone().sub(controls.target).toArray()
            : view === 'Isometric'
              ? [1, -1, 1]
              : [0, -0.8, 1.25];
    const height = opts.base + opts.land + opts.gap + (hasTop ? opts.top + opts.gap : 0);
    const distance =
      view === 'Front' || view === 'Back'
        ? (Math.max(d.height, d.width / camera.aspect) * 0.54) / Math.tan((camera.fov * Math.PI) / 360) +
          height / 2
        : (Math.hypot(d.width, d.height, height) * 0.54) /
          Math.sin((camera.fov * Math.PI) / 360) /
          Math.min(1, camera.aspect);
    controls.target.set(0, 0, height / 2);
    camera.position.fromArray(vector).normalize().multiplyScalar(distance).add(controls.target);
    controls.update();
    render();
  }
  function resize() {
    camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.setSize(el.clientWidth, el.clientHeight, false);
    render();
  }
  update(project);
  resize();
  if (opts.camera.length === 6 && Math.hypot(...opts.camera.slice(0, 3)) > 2) {
    camera.position.fromArray(opts.camera);
    controls.target.fromArray(opts.camera, 3);
    controls.update();
  } else fit('Reset');
  function remember() {
    cameraState([...camera.position.toArray(), ...controls.target.toArray()]);
  }
  remember();
  controls.addEventListener('change', render);
  controls.addEventListener('end', remember);
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  return {
    update,
    fit(view: string) {
      fit(view);
      remember();
    },
    async download(format: string) {
      if (format === 'glb' || format === 'gltf') {
        save(await exportModel(model.group, format === 'glb'), 'wooden-map.' + format);
      } else {
        const scale = opts.pixels / Math.max(camera.aspect, 1);
        try {
          renderer.setPixelRatio(1);
          renderer.setSize(Math.round(scale * camera.aspect), Math.round(scale), false);
          render();
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/' + format, 0.97),
          );
          if (!blob || blob.type !== 'image/' + format)
            throw Error('Image export unavailable. Reduce resolution or choose PNG.');
          save(blob, 'wooden-map.' + format);
        } finally {
          resize();
        }
      }
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      model.dispose();
      key.shadow.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

type Props = {
  draft?: boolean;
  designer?: boolean;
  drawing: Drawing;
  solids: Solids;
  project: Project;
  set: (o: Partial<Options>) => void;
  camera: (v: number[]) => void;
};
export function Viewer({ designer = false, draft = false, drawing, solids, project, set, camera }: Props) {
  const raisedLabel = designer ? 'Raised pieces' : 'Roads';
  const mount = useRef<HTMLDivElement>(null),
    api = useRef<ReturnType<typeof setup> | undefined>(undefined);
  const [message, show] = useState(''),
    [working, busy] = useState(false);
  const o = project.options;
  const hasTop = !!(solids.Frame.top || solids.Roads.top);
  useEffect(() => {
    try {
      api.current = setup(mount.current!, drawing, solids, project, camera, raisedLabel);
    } catch (e) {
      show('Viewer unavailable. Check WebGL. ' + String(e));
    }
    return () => {
      api.current?.dispose();
      api.current = undefined;
    };
  }, [drawing, solids, raisedLabel]);
  useEffect(() => {
    api.current?.update(project);
  }, [project]);
  return (
    <div className="wood-review">
      <div className="wood-stage">
        <div className="wood-tools">
          {['Reset', 'Fit', 'Front', 'Back', 'Isometric'].map((v) => (
            <button key={v} onClick={() => api.current?.fit(v)}>
              {v}
            </button>
          ))}
          <button
            onClick={() => mount.current?.parentElement?.requestFullscreen()?.catch((e) => show(String(e)))}
          >
            Fullscreen
          </button>
        </div>
        <div className="wood-mount" ref={mount} />
        <small>Orbit by dragging · Pan with right drag or two fingers · Scroll or pinch to zoom</small>
      </div>
      <div className="wood-table">
        <h2>Assembly · {(o.base + o.land + (hasTop ? o.top : 0)).toFixed(2)} mm</h2>
        <div className="wood-tools">
          {['Base', 'Land', 'Top'].slice(0, hasTop ? 3 : 2).map((n, i) => (
            <label key={n}>
              <input
                type="checkbox"
                checked={o.layers[i]}
                onChange={() => set({ layers: o.layers.map((b, k) => (k === i ? !b : b)) })}
              />
              {n}
            </label>
          ))}
          <button onClick={() => set({ gap: o.gap ? 0 : Math.max(drawing.width, drawing.height) * 0.08 })}>
            {o.gap ? 'Assemble' : 'Explode'}
          </button>
        </div>
        {designer && (
          <div className="wood-fields">
            {(['base', 'land', 'top'] as const).slice(0, hasTop ? 3 : 2).map((key) => (
              <label key={key}>
                {key} (mm)
                <input
                  type="number"
                  step=".1"
                  min=".1"
                  max="100"
                  value={o[key]}
                  onChange={(e) => {
                    if (e.target.validity.valid && +e.target.value > 0) set({ [key]: +e.target.value });
                  }}
                />
              </label>
            ))}
          </div>
        )}
        <label>
          Layer gap · {o.gap.toFixed(1)} mm
          <input
            type="range"
            min="0"
            max={Math.max(drawing.width, drawing.height) * 0.5}
            value={o.gap}
            step=".1"
            onChange={(e) => set({ gap: +e.target.value })}
          />
        </label>
        <div className="wood-tools">
          {['Natural', 'Black'].map((v, i) => (
            <button key={v} className={o.black === !!i ? 'picked' : ''} onClick={() => set({ black: !!i })}>
              {v} frame
            </button>
          ))}
        </div>
        <div className="wood-fields">
          {(['wood', 'water', 'frame', 'road', 'burn', 'background'] as const).map((k) => (
            <label key={k}>
              {k === 'road' ? raisedLabel : k}
              <input type="color" value={o[k]} onChange={(e) => set({ [k]: e.target.value })} />
            </label>
          ))}
          {(['grain', 'roughness', 'edge', 'depth', 'light'] as const).map((k) => (
            <label key={k}>
              {k} · {o[k]}
              <input
                type="range"
                min={k === 'grain' ? 0.1 : 0}
                max={k === 'grain' ? 5 : k === 'light' ? 3 : 1}
                step=".05"
                value={o[k]}
                onChange={(e) => set({ [k]: +e.target.value })}
              />
            </label>
          ))}
          <label>
            Texture
            <select value={o.resolution} onChange={(e) => set({ resolution: +e.target.value })}>
              {[512, 1024, 2048, 4096].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="wood-tools">
          <button onClick={() => set({ resolution: 1024, pixels: 1280 })}>Fast preview</button>
          <button onClick={() => set({ resolution: 4096, pixels: 4096 })}>High quality</button>
        </div>
        <h2>Export current view</h2>
        <p>Model files include visible parts at the current spacing. Images use the current camera.</p>
        <label>
          Long edge (px)
          <input
            type="number"
            min="128"
            max="8192"
            value={o.pixels}
            onChange={(e) => {
              if (e.target.validity.valid && +e.target.value) set({ pixels: +e.target.value });
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={o.transparent}
            onChange={(e) => set({ transparent: e.target.checked })}
          />{' '}
          Transparent background
        </label>
        <div className="wood-tools">
          {['glb', 'gltf', 'png', 'webp'].map((f) => (
            <button
              key={f}
              disabled={working || draft}
              onClick={async () => {
                busy(true);
                show('Preparing ' + f + '…');
                try {
                  await api.current?.download(f);
                  show('');
                } catch (e) {
                  show(String(e));
                } finally {
                  busy(false);
                }
              }}
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>
        <p role="status">{message}</p>
      </div>
    </div>
  );
}
