import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { parts, surfaceColor, finish, engraving, type Project, type Part } from './project';
import { canvasFor, drawMarks, grain, uv } from './art';
import type { Drawing } from './svg';
import type { Solid } from './geometry';

export type Solids = Record<Part, Solid>;
export function geometry(s: Solid, w: number, h: number) {
  const g = new T.BufferGeometry();
  const a = s.positions;
  const tex = new Float32Array((a.length / 3) * 2);
  for (let i = 0; i < a.length; i += 3) {
    tex.set(
      i / 3 < s.top + s.back ? uv(a[i] + w / 2, h / 2 - a[i + 1], w, h) : [(a[i] + a[i + 1]) / 50, a[i + 2]],
      (i / 3) * 2,
    );
  }
  g.setAttribute('position', new T.BufferAttribute(a, 3));
  g.setAttribute('uv', new T.BufferAttribute(tex, 2));
  g.computeVertexNormals();
  g.addGroup(0, s.top, 0);
  g.addGroup(s.top, s.back, 1);
  g.addGroup(s.top + s.back, a.length / 3 - s.top - s.back, 2);
  return g;
}
function texture(ctx: CanvasRenderingContext2D, bump = false) {
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = bump ? T.NoColorSpace : T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function surface(name: string, map: T.Texture, roughness: number) {
  const m = new T.MeshStandardMaterial({ roughness, map });
  m.name = name;
  return m;
}
function dispose(m: T.MeshStandardMaterial) {
  m.map?.dispose();
  m.bumpMap?.dispose();
  m.dispose();
}
export function assembly(d: Drawing, solids: Solids) {
  const group = new T.Group();
  group.name = 'MapsContour wooden map';
  const meshes = new Map<Part, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial[]>>();
  const keys = new Map<Part, string>();
  for (const name of parts) {
    if (!solids[name].top) continue;
    const mesh = new T.Mesh(geometry(solids[name], d.width, d.height), [] as T.MeshStandardMaterial[]);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    meshes.set(name, mesh);
    group.add(mesh);
  }
  let back: T.MeshStandardMaterial,
    edge: T.MeshStandardMaterial,
    common = '';
  function update(p: Project) {
    const o = p.options;
    const shared = [o.wood, o.grain, o.edge, o.resolution].join();
    if (shared !== common) {
      common = shared;
      if (back) dispose(back);
      if (edge) dispose(edge);
      const natural = canvasFor(d, Math.min(1024, o.resolution));
      grain(natural, d.width, d.height, o.wood, o.grain);
      back = surface('Birch back', texture(natural), o.roughness);
      const stripe = canvasFor({ ...d, width: 1, height: 1 }, 128);
      for (let i = 0; i < 128; i++) {
        stripe.fillStyle = o.wood;
        stripe.fillRect(0, i / 128, 1, 1 / 128);
        stripe.fillStyle =
          'rgba(55,20,5,' +
          Math.min(1, o.edge * (0.65 + 0.25 * Math.cos((i / 128) * 6 * Math.PI) + (i % 42 < 3 ? 0.45 : 0))) +
          ')';
        stripe.fillRect(0, i / 128, 1, 1 / 128);
      }
      edge = surface('Laser cut plywood', texture(stripe), 0.85);
      edge.map!.wrapS = T.RepeatWrapping;
    }
    for (const [name, mesh] of meshes) {
      const i = name === 'Base' ? 0 : name === 'Land' ? 1 : 2;
      mesh.position.z = [0, o.base + o.gap, o.base + o.land + 2 * o.gap][i];
      mesh.scale.z = [o.base, o.land, o.top][i];
      mesh.visible = o.layers[i];
      const settings = Object.entries(p.colors).filter(
        ([, m]) => m.part === name && m.visible && m.op !== 'Ignore',
      );
      const color = surfaceColor(p, name);
      const key = JSON.stringify([
        color,
        o.grain,
        o.resolution,
        settings.filter(([, m]) => engraving(m)).map(([c, m]) => [c, m, finish(name, o, m.material, true)]),
      ]);
      if (keys.get(name) !== key) {
        const ctx = canvasFor(d, o.resolution);
        grain(ctx, d.width, d.height, color, o.grain);
        drawMarks(ctx, d, p, name);
        const top = surface(name + ' face', texture(ctx), o.roughness);
        if (settings.some(([, m]) => engraving(m) && m.op !== 'Surface mark')) {
          const depth = canvasFor(d, Math.min(2048, o.resolution));
          depth.fillStyle = 'white';
          depth.fillRect(0, 0, d.width, d.height);
          drawMarks(depth, d, p, name, '', true);
          top.bumpMap = texture(depth, true);
        }
        if (mesh.material[0]) dispose(mesh.material[0]);
        mesh.material[0] = top;
        keys.set(name, key);
      }
      mesh.material[0].bumpScale = o.depth;
      mesh.material[0].roughness = back.roughness = o.roughness;
      mesh.material[1] = back;
      mesh.material[2] = edge;
    }
  }
  return {
    group,
    update,
    dispose() {
      for (const mesh of meshes.values()) {
        mesh.geometry.dispose();
        if (mesh.material[0]) dispose(mesh.material[0]);
      }
      if (back) dispose(back);
      if (edge) dispose(edge);
    },
  };
}
export async function exportModel(group: T.Group, binary: boolean) {
  const root = group.clone();
  root.scale.setScalar(0.001);
  root.updateMatrixWorld(true);
  const result = await new GLTFExporter().parseAsync(root, { binary, onlyVisible: true });
  return new Blob([result instanceof ArrayBuffer ? result : JSON.stringify(result)], {
    type: binary ? 'model/gltf-binary' : 'model/gltf+json',
  });
}
export function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
