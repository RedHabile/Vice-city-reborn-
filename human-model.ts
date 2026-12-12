import { Color3, Mesh, StandardMaterial, TransformNode, VertexData, type Scene, type ShadowGenerator } from './babylon';
import type { Human, Look } from './character';
import type { RGB } from './util';

interface GroupData { positions: number[]; normals: number[]; }
type HumanModelFactory = (look: Look, shadow?: ShadowGenerator | null) => Human;

let parsedModel: Promise<Map<string, GroupData>> | null = null;
const materialCaches = new WeakMap<Scene, Map<string, StandardMaterial>>();

function parseObj(source: string): Map<string, GroupData> {
  const vertices: number[][] = [];
  const normals: number[][] = [];
  const groups = new Map<string, GroupData>();
  let current = 'default';
  const group = () => {
    let value = groups.get(current);
    if (!value) { value = { positions: [], normals: [] }; groups.set(current, value); }
    return value;
  };

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const n = line.slice(2).trim().split(/\s+/).map(Number);
      if (n.length >= 3 && n.slice(0, 3).every(Number.isFinite)) vertices.push(n.slice(0, 3));
    } else if (line.startsWith('vn ')) {
      const n = line.slice(3).trim().split(/\s+/).map(Number);
      if (n.length >= 3 && n.slice(0, 3).every(Number.isFinite)) normals.push(n.slice(0, 3));
    } else if (line.startsWith('usemtl ')) {
      current = line.slice(7).trim() || 'default';
    } else if (line.startsWith('f ')) {
      const refs = line.slice(2).trim().split(/\s+/).map((token) => {
        const parts = token.split('/');
        const vi = Number(parts[0]);
        const ni = Number(parts[parts.length - 1]);
        const vertexIndex = vi < 0 ? vertices.length + vi : vi - 1;
        const normalIndex = ni < 0 ? normals.length + ni : ni - 1;
        return { v: vertices[vertexIndex], n: normals[normalIndex] };
      });
      if (refs.length < 3 || refs.some((r) => !r.v)) continue;
      const data = group();
      for (let i = 1; i < refs.length - 1; i++) {
        for (const ref of [refs[0], refs[i], refs[i + 1]]) {
          data.positions.push(ref.v[0], ref.v[1], ref.v[2]);
          const normal = ref.n;
          if (normal) data.normals.push(normal[0], normal[1], normal[2]);
          else data.normals.push(0, 0, 0);
        }
      }
    }
  }
  for (const [name, data] of groups) {
    if (!data.positions.length) groups.delete(name);
    else if (!data.normals.some((n) => n !== 0)) {
      data.normals.length = 0;
      VertexData.ComputeNormals(data.positions, Array.from({ length: data.positions.length / 3 }, (_, i) => i), data.normals);
    }
  }
  if (groups.size === 0) throw new Error('Le fichier OBJ ne contient aucun groupe de triangles valide');
  return groups;
}

function modelGroups(): Promise<Map<string, GroupData>> {
  if (!parsedModel) {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    parsedModel = fetch(base + 'models/human-npc/human-npc.obj')
      .then((response) => {
        if (!response.ok) throw new Error('Impossible de charger le modèle humain OBJ (' + response.status + ')');
        return response.text();
      })
      .then(parseObj)
      .catch((error) => { parsedModel = null; throw error; });
  }
  return parsedModel;
}

function colorForMaterial(name: string, look: Look): RGB {
  const darken = (rgb: RGB, factor: number): RGB => [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
  switch (name) {
    case 'tshirt_white': return look.shirt;
    case 'skin': return look.skin;
    case 'hair': return look.hair;
    case 'cargo_beige': return look.pants;
    case 'cargo_seam': return darken(look.pants, 0.76);
    case 'sneaker_upper': return look.shoes ?? [0.82, 0.82, 0.8];
    case 'sneaker_accent': return look.shirt;
    case 'sneaker_sole': return [0.9, 0.89, 0.85];
    case 'watch_strap': return [0.045, 0.05, 0.06];
    case 'watch_steel': return [0.65, 0.68, 0.7];
    case 'gold_chain': return [0.92, 0.68, 0.28];
    case 'eye_white': return [0.9, 0.88, 0.83];
    case 'iris': return [0.18, 0.11, 0.07];
    case 'pupil': return [0.015, 0.012, 0.01];
    case 'lips': return [0.38, 0.18, 0.15];
    default: return [0.55, 0.55, 0.55];
  }
}

function getMaterial(scene: Scene, cache: Map<string, StandardMaterial>, name: string, rgb: RGB): StandardMaterial {
  const key = name + ':' + rgb.map((v) => Math.round(v * 255)).join(',');
  let material = cache.get(key);
  if (!material) {
    material = new StandardMaterial('npc_' + key.replace(/[^a-zA-Z0-9_]/g, '_'), scene);
    material.diffuseColor = new Color3(rgb[0], rgb[1], rgb[2]);
    material.specularColor = new Color3(0.16, 0.16, 0.16);
    material.specularPower = name === 'skin' ? 52 : 32;
    material.backFaceCulling = false;
    cache.set(key, material);
  }
  return material;
}

export async function loadHumanModel(scene: Scene): Promise<HumanModelFactory> {
  const groups = await modelGroups();
  let cache = materialCaches.get(scene);
  if (!cache) { cache = new Map(); materialCaches.set(scene, cache); }

  return (look: Look, shadow?: ShadowGenerator | null): Human => {
    const root = new TransformNode('imported_pedestrian', scene);
    const meshes: Mesh[] = [];
    for (const [materialName, data] of groups) {
      const mesh = new Mesh('npc_' + materialName, scene);
      const vertexData = new VertexData();
      vertexData.positions = data.positions;
      vertexData.normals = data.normals;
      // OBJ triangulé en triangles non partagés : indices explicites pour garantir le rendu WebGL.
      vertexData.indices = Array.from({ length: data.positions.length / 3 }, (_, i) => i);
      vertexData.applyToMesh(mesh, true);
      mesh.parent = root;
      mesh.material = getMaterial(scene, cache!, materialName, colorForMaterial(materialName, look));
      mesh.isPickable = false;
      mesh.isVisible = true;
      mesh.visibility = 1;
      mesh.receiveShadows = true;
      mesh.alwaysSelectAsActiveMesh = true;
      meshes.push(mesh);
      if (shadow) shadow.addShadowCaster(mesh);
    }
    const scale = look.scale ?? 1;
    root.scaling.setAll(scale);
    const legL = new TransformNode('npc_leg_L', scene); legL.parent = root;
    const legR = new TransformNode('npc_leg_R', scene); legR.parent = root;
    const armL = new TransformNode('npc_arm_L', scene); armL.parent = root;
    const armR = new TransformNode('npc_arm_R', scene); armR.parent = root;
    return {
      root,
      legL, legR, armL, armR,
      walk(t, speed) {
        const amount = Math.min(1, Math.max(0, speed / 1.6));
        root.rotation.z = Math.sin(t) * amount * 0.018;
      },
      fall(f) { root.rotation.x = -f * Math.PI / 2; root.position.y = f * 0.12; },
      dispose() {
        if (shadow) for (const mesh of meshes) shadow.removeShadowCaster(mesh);
        root.dispose(false, false);
      },
    };
  };
}
