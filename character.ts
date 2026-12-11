import { Color3, Mesh, MeshBuilder, StandardMaterial, TransformNode, type Scene, type ShadowGenerator } from './babylon';
import type { Mats } from './materials';
import { hex, type RGB } from './util';

export interface Look {
  shirt: RGB; pants: RGB; skin: RGB; hair: RGB; shoes?: RGB;
  cap?: boolean; shades?: boolean; jacket?: boolean; scale?: number;
  hairStyle?: number; backpack?: boolean; female?: boolean;
}
export interface Human {
  root: TransformNode; legL: TransformNode; legR: TransformNode; armL: TransformNode; armR: TransformNode;
  walk(t: number, speed: number): void; fall(f: number): void; dispose(): void;
}

const SKINS = ['#f1c9a5', '#e0ac82', '#c68642', '#8d5524', '#ffdbb4', '#a96f50'].map(hex);
const SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#ecf0f1', '#8e44ad', '#16a085', '#2c3e50', '#e67e22', '#d35400', '#d66c83', '#527b9c'].map(hex);
const PANTS = ['#2c3e50', '#34495e', '#6b5b3e', '#1d1d22', '#4b5d73', '#7f8c8d', '#262b38'].map(hex);
const HAIR = ['#1a1209', '#4a2f1b', '#8b5a2b', '#d4b36a', '#7a7a7a', '#222222', '#b55c32'].map(hex);
const materialCache = new WeakMap<Scene, Map<string, StandardMaterial>>();

export function randomLook(r: () => number): Look {
  const p = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  return {
    shirt: p(SHIRTS), pants: p(PANTS), skin: p(SKINS), hair: p(HAIR),
    cap: r() < 0.12, shades: r() < 0.18, jacket: r() < 0.28,
    backpack: r() < 0.12, female: r() < 0.48, hairStyle: Math.floor(r() * 5),
    scale: 0.94 + r() * 0.12,
  };
}

export function makeHuman(scene: Scene, _mats: Mats, look: Look, shadow?: ShadowGenerator | null): Human {
  const root = new TransformNode('pedestrian_character', scene);
  const meshes: Mesh[] = [];
  let cache = materialCache.get(scene);
  if (!cache) { cache = new Map(); materialCache.set(scene, cache); }

  const mat = (rgb: RGB, finish = 'cloth') => {
    const key = rgb.map(v => Math.round(v * 255)).join(',') + ':' + finish;
    let m = cache!.get(key);
    if (!m) {
      m = new StandardMaterial('ped_' + key.replace(/[:,]/g, '_'), scene);
      m.diffuseColor = new Color3(rgb[0], rgb[1], rgb[2]);
      m.specularColor = finish === 'metal' ? new Color3(0.55, 0.58, 0.62) : new Color3(0.12, 0.12, 0.12);
      m.specularPower = finish === 'skin' ? 48 : finish === 'metal' ? 96 : 28;
      cache!.set(key, m);
    }
    return m;
  };
  const add = (mesh: Mesh, parent: TransformNode, color: RGB, finish = 'cloth') => {
    mesh.parent = parent; mesh.material = mat(color, finish); mesh.isPickable = false;
    mesh.receiveShadows = true; meshes.push(mesh);
    return mesh;
  };
  const sphere = (name: string, parent: TransformNode, pos: [number, number, number], size: [number, number, number], color: RGB, finish = 'cloth') => {
    const m = MeshBuilder.CreateSphere(name, { segments: 24, diameter: 1 }, scene);
    m.position.set(...pos); m.scaling.set(...size); return add(m, parent, color, finish);
  };
  const box = (name: string, parent: TransformNode, pos: [number, number, number], size: [number, number, number], color: RGB, finish = 'cloth') => {
    const m = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
    m.position.set(...pos); return add(m, parent, color, finish);
  };
  const cyl = (name: string, parent: TransformNode, pos: [number, number, number], top: number, bottom: number, height: number, color: RGB, finish = 'cloth') => {
    const m = MeshBuilder.CreateCylinder(name, { height, diameterTop: top, diameterBottom: bottom, tessellation: 14 }, scene);
    m.position.set(...pos); return add(m, parent, color, finish);
  };
  const pivot = (name: string, parent: TransformNode, pos: [number, number, number]) => {
    const p = new TransformNode(name, scene); p.parent = parent; p.position.set(...pos); return p;
  };

  const skin = look.skin, hair = look.hair, shirt = look.shirt, pants = look.pants;
  const shoes = look.shoes ?? [0.075, 0.075, 0.085] as RGB;
  const jacket: RGB = look.jacket ? [0.105, 0.12, 0.15] : shirt;
  const dark: RGB = [0.035, 0.04, 0.05], white: RGB = [0.91, 0.91, 0.87];
  const metal: RGB = [0.48, 0.52, 0.56], sole: RGB = [0.025, 0.028, 0.032];

  // Bassin et torse : volumes arrondis plutôt que blocs cubiques.
  sphere('pelvis', root, [0, 0.96, 0], [0.43, 0.28, 0.25], pants);
  const torso = sphere('tailored_torso', root, [0, 1.28, 0], [0.49, 0.63, 0.29], jacket);
  torso.rotation.x = -0.025;
  if (look.jacket) {
    sphere('shirt_front', root, [0, 1.28, 0.148], [0.19, 0.48, 0.025], shirt);
    box('zipper', root, [0, 1.27, 0.176], [0.012, 0.42, 0.008], metal, 'metal');
    box('left_lapel', root, [-0.105, 1.48, 0.15], [0.12, 0.2, 0.025], jacket);
    box('right_lapel', root, [0.105, 1.48, 0.15], [0.12, 0.2, 0.025], jacket);
  } else {
    sphere('shirt_collar', root, [0, 1.55, 0.012], [0.13, 0.07, 0.16], shirt);
  }
  // Poches, coutures et ceinture.
  box('belt', root, [0, 1.0, 0.01], [0.42, 0.055, 0.27], dark);
  box('belt_buckle', root, [0, 1.0, 0.151], [0.065, 0.045, 0.014], metal, 'metal');
  box('shirt_pocket_l', root, [-0.145, 1.34, 0.143], [0.105, 0.12, 0.018], look.jacket ? dark : shirt);
  box('shirt_pocket_r', root, [0.145, 1.34, 0.143], [0.105, 0.12, 0.018], look.jacket ? dark : shirt);
  box('pocket_flap_l', root, [-0.145, 1.405, 0.157], [0.11, 0.025, 0.018], shirt);
  box('pocket_flap_r', root, [0.145, 1.405, 0.157], [0.11, 0.025, 0.018], shirt);

  // Cou, tête et traits du visage orientés vers l'avant (+Z).
  cyl('neck', root, [0, 1.59, 0], 0.105, 0.13, 0.18, skin, 'skin');
  sphere('head', root, [0, 1.76, 0.015], [0.205, 0.255, 0.19], skin, 'skin');
  sphere('ear_l', root, [-0.199, 1.77, 0.015], [0.045, 0.075, 0.055], skin, 'skin');
  sphere('ear_r', root, [0.199, 1.77, 0.015], [0.045, 0.075, 0.055], skin, 'skin');
  sphere('nose', root, [0, 1.735, 0.096], [0.045, 0.065, 0.055], skin, 'skin');
  for (const x of [-0.078, 0.078]) {
    sphere('eye_white', root, [x, 1.79, 0.078], [0.047, 0.035, 0.018], white);
    sphere('eye_iris', root, [x, 1.79, 0.091], [0.021, 0.024, 0.012], [0.12, 0.19, 0.23]);
    sphere('eye_pupil', root, [x, 1.79, 0.099], [0.01, 0.015, 0.008], dark);
    box('eyebrow', root, [x, 1.842, 0.082], [0.065, 0.014, 0.018], hair);
  }
  box('mouth', root, [0, 1.675, 0.085], [0.065, 0.012, 0.014], [0.32, 0.12, 0.11]);
  // Coiffures différentes avec mèches et volume à l'arrière.
  sphere('hair_cap', root, [0, 1.91, -0.005], [0.212, 0.13, 0.195], hair);
  sphere('hair_back', root, [0, 1.79, -0.105], [0.19, 0.2, 0.12], hair);
  const style = look.hairStyle ?? 0;
  if (style === 0 || style === 2) {
    sphere('hair_fringe', root, [0, 1.865, 0.14], [0.18, 0.075, 0.075], hair);
    for (const x of [-0.12, -0.04, 0.045, 0.12]) sphere('hair_lock', root, [x, 1.91, 0.08], [0.055, 0.085, 0.07], hair);
  } else if (style === 1) {
    for (const x of [-0.16, -0.1, 0.1, 0.16]) sphere('hair_curl', root, [x, 1.88, 0.025], [0.075, 0.095, 0.08], hair);
  } else if (style === 3) {
    sphere('hair_bun', root, [0, 1.96, -0.12], [0.095, 0.095, 0.09], hair);
    sphere('hair_fringe', root, [0, 1.87, 0.13], [0.18, 0.055, 0.06], hair);
  } else {
    sphere('hair_side_l', root, [-0.16, 1.79, -0.02], [0.07, 0.2, 0.12], hair);
    sphere('hair_side_r', root, [0.16, 1.79, -0.02], [0.07, 0.2, 0.12], hair);
  }
  if (look.cap) {
    sphere('cap_crown', root, [0, 1.96, 0.015], [0.22, 0.09, 0.2], [0.12, 0.15, 0.19]);
    box('cap_peak', root, [0, 1.91, 0.16], [0.28, 0.025, 0.17], [0.09, 0.11, 0.15]);
    box('cap_badge', root, [0, 1.96, 0.205], [0.045, 0.035, 0.008], metal, 'metal');
  }
  if (look.shades) {
    for (const x of [-0.078, 0.078]) box('sunglass_lens', root, [x, 1.79, 0.102], [0.075, 0.045, 0.018], [0.025, 0.045, 0.065], 'metal');
    box('sunglass_bridge', root, [0, 1.795, 0.108], [0.035, 0.012, 0.012], dark);
  }

  // Bras articulés, mains séparées, poignets et détails de manche.
  const mkArm = (side: number) => {
    const shoulder = pivot(side < 0 ? 'arm_L' : 'arm_R', root, [side * 0.285, 1.49, 0]);
    sphere('shoulder', shoulder, [0, -0.035, 0], [0.17, 0.18, 0.17], jacket);
    cyl('upper_arm', shoulder, [0, -0.205, 0], 0.105, 0.135, 0.36, jacket);
    const elbow = pivot('elbow', shoulder, [0, -0.39, 0]);
    sphere('elbow_joint', elbow, [0, 0, 0], [0.105, 0.105, 0.105], jacket);
    cyl('forearm', elbow, [0, -0.18, 0], 0.085, 0.105, 0.32, jacket);
    cyl('wrist_cuff', elbow, [0, -0.335, 0], 0.09, 0.09, 0.045, look.jacket ? shirt : jacket);
    sphere('hand', elbow, [0, -0.405, 0.012], [0.075, 0.09, 0.07], skin, 'skin');
    sphere('thumb', elbow, [side * -0.055, -0.405, 0.045], [0.03, 0.055, 0.035], skin, 'skin');
    if (side < 0) box('watch', elbow, [0.045, -0.34, 0.005], [0.045, 0.025, 0.08], dark, 'metal');
    return shoulder;
  };
  const armL = mkArm(-1), armR = mkArm(1);

  // Jambes avec genoux, plis et chaussures à semelles.
  const mkLeg = (side: number) => {
    const hip = pivot(side < 0 ? 'leg_L' : 'leg_R', root, [side * 0.115, 0.94, 0]);
    sphere('hip_joint', hip, [0, -0.015, 0], [0.19, 0.18, 0.2], pants);
    cyl('thigh', hip, [0, -0.22, 0], 0.15, 0.19, 0.4, pants);
    const knee = pivot('knee', hip, [0, -0.42, 0]);
    sphere('knee', knee, [0, 0, 0], [0.15, 0.13, 0.16], pants);
    cyl('shin', knee, [0, -0.22, 0], 0.105, 0.14, 0.4, pants);
    box('shoe_sole', knee, [0, -0.445, 0.065], [0.19, 0.085, 0.34], sole);
    box('shoe_upper', knee, [0, -0.405, 0.065], [0.18, 0.13, 0.3], shoes);
    sphere('shoe_toe', knee, [0, -0.415, 0.17], [0.09, 0.075, 0.1], shoes);
    box('shoe_tongue', knee, [0, -0.35, 0.035], [0.075, 0.035, 0.1], white);
    for (let i = 0; i < 3; i++) box('lace', knee, [0, -0.36 - i * 0.018, 0.12 - i * 0.035], [0.08, 0.008, 0.012], white);
    return hip;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  if (look.backpack) {
    sphere('backpack_body', root, [0, 1.24, -0.19], [0.25, 0.31, 0.13], [0.12, 0.16, 0.19]);
    box('backpack_pocket', root, [0, 1.17, -0.3], [0.17, 0.15, 0.025], [0.18, 0.22, 0.26]);
    for (const x of [-0.17, 0.17]) box('backpack_strap', root, [x, 1.34, 0.08], [0.035, 0.34, 0.035], [0.12, 0.15, 0.18]);
  }

  const sc = look.scale ?? 1;
  root.scaling.setAll(sc);
  if (shadow) for (const m of meshes) shadow.addShadowCaster(m);

  return {
    root, legL, legR, armL, armR,
    walk(t, speed) {
      const amount = Math.min(1, Math.max(0, speed / 1.6));
      const swing = Math.sin(t) * amount * 0.72;
      legL.rotation.x = swing; legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.72; armR.rotation.x = swing * 0.72;
      armL.rotation.z = -0.035 - Math.abs(swing) * 0.08;
      armR.rotation.z = 0.035 + Math.abs(swing) * 0.08;
    },
    fall(f) { root.rotation.x = -f * Math.PI / 2; root.position.y = f * 0.12; },
    dispose() {
      if (shadow) for (const m of meshes) shadow.removeShadowCaster(m);
      root.dispose(false, false);
    },
  };
}
