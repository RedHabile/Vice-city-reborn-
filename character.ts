import { Mesh, TransformNode, type Scene, type ShadowGenerator } from './babylon';
import { GeoBatch } from './geo';
import type { Mats } from './materials';
import { hex, type RGB } from './util';

export interface Look { shirt: RGB; pants: RGB; skin: RGB; hair: RGB; shoes?: RGB; cap?: boolean; shades?: boolean; jacket?: boolean; scale?: number }
export interface Human {
  root: TransformNode; legL: TransformNode; legR: TransformNode; armL: TransformNode; armR: TransformNode;
  walk(t: number, speed: number): void; fall(f: number): void; dispose(): void;
}

const SKINS = ['#f1c9a5', '#e0ac82', '#c68642', '#8d5524', '#ffdbb4'].map(hex);
const SHIRTS = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#ecf0f1', '#8e44ad', '#16a085', '#2c3e50', '#e67e22', '#d35400'].map(hex);
const PANTS = ['#2c3e50', '#34495e', '#6b5b3e', '#1d1d22', '#4b5d73', '#7f8c8d'].map(hex);
const HAIR = ['#1a1209', '#4a2f1b', '#8b5a2b', '#d4b36a', '#7a7a7a', '#222222'].map(hex);
export function randomLook(r: () => number): Look {
  const p = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  return { shirt: p(SHIRTS), pants: p(PANTS), skin: p(SKINS), hair: p(HAIR), cap: r() < 0.15, shades: r() < 0.2, scale: 0.92 + r() * 0.14 };
}

export function makeHuman(scene: Scene, mats: Mats, look: Look, shadow?: ShadowGenerator | null): Human {
  const root = new TransformNode('human', scene);
  const meshes: Mesh[] = [];
  const part = (name: string, px: number, py: number, pz: number, fill: (b: GeoBatch) => void) => {
    const node = new TransformNode(name, scene); node.parent = root; node.position.set(px, py, pz);
    const b = new GeoBatch(); fill(b); const m = b.toMesh(name, scene, mats.plain, { freeze: false });
    if (m) { m.parent = node; meshes.push(m); }
    return node;
  };
  const shoes = look.shoes ?? [0.08, 0.08, 0.09];
  const sk = look.skin;
  const jc: RGB = look.jacket ? [0.12, 0.12, 0.14] : look.shirt;
  part('torso', 0, 0, 0, (b) => {
    b.box(0, 1.2, 0, 0.44, 0.6, 0.24, jc); b.box(0, 1.52, 0, 0.12, 0.08, 0.12, sk);
    b.box(0, 0.93, 0, 0.42, 0.14, 0.23, look.pants);
    if (look.jacket) { b.box(0, 1.2, 0.121, 0.1, 0.6, 0.01, look.shirt); }
    // tête
    b.sphere(0, 1.66, 0, 0.115, 0.135, 0.12, 8, 6, sk);
    b.sphere(0, 1.7, -0.01, 0.125, 0.11, 0.13, 8, 4, look.hair);
    if (look.cap) { b.box(0, 1.76, 0.02, 0.26, 0.05, 0.28, [0.1, 0.1, 0.12]); b.box(0, 1.74, 0.16, 0.2, 0.02, 0.1, [0.1, 0.1, 0.12]); }
    if (look.shades) b.box(0, 1.675, 0.115, 0.2, 0.04, 0.03, [0.02, 0.02, 0.03]);
  });
  const mkLeg = (x: number) => part('leg', x, 0.92, 0, (b) => { b.box(0, -0.4, 0, 0.17, 0.8, 0.18, look.pants); b.box(0, -0.86, 0.04, 0.18, 0.1, 0.28, shoes); });
  const mkArm = (x: number) => part('arm', x, 1.45, 0, (b) => { b.box(0, -0.25, 0, 0.12, 0.5, 0.13, jc); b.box(0, -0.56, 0, 0.1, 0.14, 0.11, sk); });
  const legL = mkLeg(-0.11), legR = mkLeg(0.11), armL = mkArm(-0.29), armR = mkArm(0.29);
  const sc = look.scale ?? 1; root.scaling.setAll(sc);
  if (shadow) for (const m of meshes) shadow.addShadowCaster(m);
  return {
    root, legL, legR, armL, armR,
    walk(t, speed) {
      const s = Math.sin(t) * Math.min(1, speed / 1.6) * 0.9;
      legL.rotation.x = s; legR.rotation.x = -s; armL.rotation.x = -s * 0.85; armR.rotation.x = s * 0.85;
    },
    fall(f) { root.rotation.x = -f * Math.PI / 2; root.position.y = f * 0.12; },
    dispose() { if (shadow) for (const m of meshes) shadow.removeShadowCaster(m); root.dispose(false, false); },
  };
}
