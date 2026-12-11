import { Color3, Mesh, MeshBuilder, StandardMaterial, TransformNode, type AbstractMesh, type Scene, type ShadowGenerator } from './babylon';
import { GeoBatch } from './geo';
import type { Mats } from './materials';
import { hex, type RGB } from './util';

export interface CarSpec {
  id: string; name: string; kind: 'sport' | 'sedan' | 'suv' | 'van' | 'hatch';
  L: number; hw: number; wb: number; tr: number; wr: number; cl: number;
  hood: number; belt: number; trunk: number; roof: number; rb: number; rt: number; ft: number; fb: number;
  maxSpeed: number; accel: number; brake: number; steer: number; grip: number; mass: number; price: number;
  color: string; taxi?: boolean;
}
export const SPECS: Record<string, CarSpec> = {
  vortex: { id: 'vortex', name: 'Vortex GT', kind: 'sport', L: 4.5, hw: 0.93, wb: 2.7, tr: 0.83, wr: 0.34, cl: 0.2, hood: 0.78, belt: 0.93, trunk: 0.98, roof: 1.34, rb: -1.3, rt: -0.78, ft: 0.5, fb: 1.05, maxSpeed: 68, accel: 15, brake: 26, steer: 0.62, grip: 6.5, mass: 1350, price: 0, color: '#d3202b' },
  marlin: { id: 'marlin', name: 'Marlin S', kind: 'sedan', L: 4.8, hw: 0.93, wb: 2.85, tr: 0.8, wr: 0.33, cl: 0.2, hood: 0.96, belt: 1.04, trunk: 1.06, roof: 1.5, rb: -1.6, rt: -1.1, ft: 0.6, fb: 1.15, maxSpeed: 56, accel: 11.5, brake: 21, steer: 0.58, grip: 6.0, mass: 1600, price: 0, color: '#2b5fb4' },
  bison: { id: 'bison', name: 'Bison 4x4', kind: 'suv', L: 4.9, hw: 1.0, wb: 2.9, tr: 0.86, wr: 0.42, cl: 0.34, hood: 1.2, belt: 1.3, trunk: 1.35, roof: 1.95, rb: -2.2, rt: -2.1, ft: 0.7, fb: 1.2, maxSpeed: 49, accel: 10.5, brake: 19, steer: 0.55, grip: 5.4, mass: 2200, price: 0, color: '#2f6b46' },
  cargo: { id: 'cargo', name: 'Cargo Van', kind: 'van', L: 5.4, hw: 1.0, wb: 3.3, tr: 0.86, wr: 0.4, cl: 0.32, hood: 1.15, belt: 1.3, trunk: 1.35, roof: 2.45, rb: -2.55, rt: -2.5, ft: 1.15, fb: 1.5, maxSpeed: 40, accel: 7, brake: 16, steer: 0.5, grip: 5, mass: 2600, price: 0, color: '#e8e8e8' },
  kei: { id: 'kei', name: 'Kei City', kind: 'hatch', L: 3.8, hw: 0.85, wb: 2.4, tr: 0.73, wr: 0.3, cl: 0.18, hood: 0.85, belt: 0.95, trunk: 1.3, roof: 1.5, rb: -1.8, rt: -1.7, ft: 0.5, fb: 1.0, maxSpeed: 40, accel: 8, brake: 17, steer: 0.62, grip: 6, mass: 1000, price: 0, color: '#f0a020' },
  taxi: { id: 'taxi', name: 'Taxi', kind: 'sedan', L: 4.8, hw: 0.93, wb: 2.85, tr: 0.8, wr: 0.33, cl: 0.2, hood: 0.96, belt: 1.04, trunk: 1.06, roof: 1.5, rb: -1.6, rt: -1.1, ft: 0.6, fb: 1.15, maxSpeed: 50, accel: 10, brake: 20, steer: 0.58, grip: 6, mass: 1600, price: 0, color: '#f2c200', taxi: true },
};
export const TRAFFIC_SPECS = ['marlin', 'marlin', 'kei', 'kei', 'bison', 'cargo', 'taxi', 'taxi', 'vortex'];
export const TRAFFIC_COLORS = ['#e8e8e8', '#222427', '#9aa0a6', '#b3201f', '#1f4f9c', '#2a7f62', '#d9d4c2', '#6b3b8f', '#e08a1e'];

interface Part { b: GeoBatch; c: RGB }
export interface Parts { paint: Part; glass: Part; dark: Part; chrome: Part; head: Part; tail: Part; int?: Part }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const D: RGB = [0.05, 0.05, 0.06];

/** Écrit la carrosserie dans des lots de géométrie (utilisé pour voitures détaillées ET véhicules garés). */
export function carParts(s: CarSpec, o: Parts, detail: boolean) {
  const { L, hw, cl, hood, belt, trunk, roof, rb, rt, ft, fb } = s;
  const z0 = -L / 2, z1 = L / 2;
  const P = o.paint, G = o.glass, K = o.dark, H = o.head, T = o.tail;
  const hull = [
    { z: z0, y0: cl + 0.1, y1: trunk - 0.14, w0: hw * 0.9, w1: hw * 0.9 },
    { z: z0 + 0.3, y0: cl, y1: trunk, w0: hw, w1: hw * 0.97 },
    { z: rb, y0: cl, y1: belt, w0: hw, w1: hw * 0.96 },
    { z: fb, y0: cl, y1: belt, w0: hw, w1: hw * 0.96 },
    { z: z1 - 0.8, y0: cl, y1: hood, w0: hw, w1: hw * 0.94 },
    { z: z1, y0: cl + 0.12, y1: hood - 0.16, w0: hw * 0.9, w1: hw * 0.86 },
  ];
  const floorCol: RGB = [0.06, 0.06, 0.07];
  // coque : on laisse le dessus ouvert entre rb et fb pour la voiture détaillée (intérieur visible)
  const b = P.b;
  for (let i = 0; i < hull.length - 1; i++) {
    const a = hull[i], c = hull[i + 1];
    if (!(detail && i === 2)) b.quad([-a.w1, a.y1, a.z], [a.w1, a.y1, a.z], [c.w1, c.y1, c.z], [-c.w1, c.y1, c.z], i === 2 ? floorCol : P.c, { hint: [0, 1, 0] });
    b.quad([a.w0, a.y0, a.z], [a.w1, a.y1, a.z], [c.w1, c.y1, c.z], [c.w0, c.y0, c.z], P.c, { hint: [1, 0, 0] });
    b.quad([-a.w0, a.y0, a.z], [-c.w0, c.y0, c.z], [-c.w1, c.y1, c.z], [-a.w1, a.y1, a.z], P.c, { hint: [-1, 0, 0] });
    b.quad([-a.w0, a.y0, a.z], [a.w0, a.y0, a.z], [c.w0, c.y0, c.z], [-c.w0, c.y0, c.z], D, { hint: [0, -1, 0] });
  }
  b.quad([-hull[5].w0, hull[5].y0, z1], [hull[5].w0, hull[5].y0, z1], [hull[5].w1, hull[5].y1, z1], [-hull[5].w1, hull[5].y1, z1], P.c, { hint: [0, 0, 1] });
  b.quad([-hull[0].w0, hull[0].y0, z0], [hull[0].w0, hull[0].y0, z0], [hull[0].w1, hull[0].y1, z0], [-hull[0].w1, hull[0].y1, z0], P.c, { hint: [0, 0, -1] });
  // cabine (peinte) + vitres
  const cab = [
    { z: rb + 0.02, y0: belt, y1: belt + 0.12, w0: hw * 0.96, w1: hw * 0.84 },
    { z: rt, y0: belt, y1: roof, w0: hw * 0.96, w1: hw * 0.8 },
    { z: ft, y0: belt, y1: roof, w0: hw * 0.96, w1: hw * 0.8 },
    { z: fb, y0: belt, y1: belt + 0.12, w0: hw * 0.96, w1: hw * 0.84 },
  ];
  b.loft(cab, () => P.c, P.c, { cap: P.c });
  const roofY = (z: number) => (z <= rt ? lerp(cab[0].y1, roof, (z - rb) / Math.max(0.01, rt - rb)) : z >= ft ? lerp(roof, cab[3].y1, (z - ft) / Math.max(0.01, fb - ft)) : roof);
  const sideX = (z: number, y: number) => { const y1 = roofY(z); const t = (y - belt) / Math.max(0.01, y1 - belt); const w1 = z < rt ? lerp(cab[0].w1, cab[1].w1, (z - rb) / Math.max(0.01, rt - rb)) : z > ft ? lerp(cab[2].w1, cab[3].w1, (z - ft) / Math.max(0.01, fb - ft)) : cab[1].w1; return lerp(hw * 0.96, w1, t) + 0.008; };
  const g = G.b;
  const win = (za: number, zb: number) => {
    const ya = belt + 0.07, yb = (z: number) => Math.min(roof - 0.08, roofY(z) - 0.07);
    for (const sx of [1, -1]) {
      const p = (z: number, y: number): [number, number, number] => [sx * sideX(z, y), y, z];
      g.quad(p(za, ya), p(za, yb(za)), p(zb, yb(zb)), p(zb, ya), G.c, { hint: [sx, 0, 0] });
    }
  };
  const midZ = (rt + ft) / 2;
  if (s.kind === 'van') { win(ft + 0.05, fb - 0.12); }
  else if (s.kind === 'sport' || s.kind === 'hatch') { win(rb + 0.3, fb - 0.15); }
  else { win(rb + 0.28, midZ - 0.04); win(midZ + 0.04, fb - 0.15); if (s.kind === 'suv') { /* vitre arrière latérale */ } }
  // pare-brise & lunette arrière
  const slope = (zA: number, yA: number, zB: number, yB: number, wA: number, wB: number, up: boolean) => {
    const t0 = 0.07, t1 = 0.93;
    const pt = (t: number): [number, number, number, number] => [lerp(zA, zB, t), lerp(yA, yB, t) + 0.012, lerp(wA, wB, t) * 0.94, 0];
    const a = pt(t0), c = pt(t1);
    g.quad([-a[2], a[1], a[0]], [a[2], a[1], a[0]], [c[2], c[1], c[0]], [-c[2], c[1], c[0]], G.c, { hint: [0, up ? 1 : 1, 0] });
  };
  slope(ft, roof, fb, cab[3].y1, hw * 0.8, hw * 0.84, true);
  if (s.kind !== 'van') slope(rt, roof, rb + 0.02, cab[0].y1, hw * 0.8, hw * 0.84, true);
  // montants
  for (const sx of [1, -1]) {
    P.b.beam([sx * hw * 0.86, belt + 0.1, fb - 0.04], [sx * hw * 0.74, roof - 0.02, ft + 0.02], 0.07, 0.07, P.c);
    if (s.kind !== 'van') P.b.beam([sx * hw * 0.86, belt + 0.1, rb + 0.05], [sx * hw * 0.74, roof - 0.02, rt - 0.02], 0.09, 0.09, P.c);
    if (s.kind === 'sedan' || s.kind === 'suv') K.b.box(sx * (hw * 0.91), (belt + roof) / 2 - 0.02, midZ, 0.04, roof - belt - 0.16, 0.08, K.c);
    // rétroviseurs
    P.b.box(sx * (hw + 0.1), belt + 0.14, fb - 0.28, 0.16, 0.1, 0.1, P.c);
    K.b.box(sx * (hw + 0.02), belt + 0.08, fb - 0.3, 0.08, 0.04, 0.05, K.c);
    // coutures de portes, poignées
    K.b.box(sx * (hw + 0.002), (cl + belt) / 2 + 0.04, ft - 0.05, 0.012, belt - cl - 0.2, 0.014, K.c);
    K.b.box(sx * (hw + 0.002), (cl + belt) / 2 + 0.04, rb + 0.5, 0.012, belt - cl - 0.2, 0.014, K.c);
    chromeBar(o.chrome, sx * (hw + 0.01), belt - 0.1, ft - 0.45, 0.02, 0.025, 0.16);
    // bas de caisse
    K.b.box(sx * (hw - 0.01), cl + 0.07, (rb + fb) / 2, 0.06, 0.12, fb - rb, K.c);
    // phares
    H.b.box(sx * hw * 0.62, hood - 0.2, z1 - 0.03, hw * 0.5, 0.13, 0.1, H.c);
    if (s.kind === 'sport') H.b.box(sx * hw * 0.62, hood - 0.1, z1 - 0.2, hw * 0.46, 0.03, 0.3, H.c);
    K.b.box(sx * hw * 0.35, cl + 0.28, z1 - 0.02, 0.3, 0.1, 0.06, K.c); // antibrouillard
    // feux arrière
    T.b.box(sx * hw * 0.62, trunk - 0.2, z0 + 0.03, hw * 0.55, 0.12, 0.08, T.c);
    // échappements
    o.chrome.b.cyl(sx * hw * 0.5, cl + 0.12, z0 - 0.04, 0.045, 0.045, 0.2, 8, o.chrome.c, { axis: 'z' });
  }
  // calandre, pare-chocs, plaques
  K.b.box(0, cl + 0.36, z1 - 0.02, hw * 1.1, 0.2, 0.06, K.c);
  K.b.box(0, cl + 0.15, z1 - 0.06, hw * 1.74, 0.16, 0.18, K.c);
  K.b.box(0, cl + 0.18, z0 + 0.06, hw * 1.74, 0.2, 0.18, K.c);
  o.chrome.b.box(0, cl + 0.44, z1 - 0.01, hw * 0.9, 0.025, 0.04, o.chrome.c);
  P.b.box(0, trunk - 0.04, z0 + 0.02, hw * 1.4, 0.015, 0.02, K.c);
  const plate: RGB = [0.92, 0.92, 0.85];
  K.b.box(0, cl + 0.24, z0 - 0.005, 0.5, 0.12, 0.02, plate); K.b.box(0, cl + 0.22, z1 + 0.0, 0.5, 0.12, 0.02, plate);
  // capot / coffre : lignes
  K.b.box(0, hood + 0.003, (fb + z1) / 2 + 0.2, 0.012, 0.004, z1 - fb - 0.5, K.c);
  if (s.kind === 'sport') {
    // aileron
    for (const sx of [1, -1]) P.b.box(sx * hw * 0.6, trunk + 0.1, z0 + 0.25, 0.06, 0.2, 0.14, P.c);
    P.b.box(0, trunk + 0.24, z0 + 0.22, hw * 2.0, 0.04, 0.34, P.c);
    K.b.box(0, hood + 0.015, z1 - 1.0, 0.5, 0.02, 0.6, K.c); // prise d'air
    K.b.box(0, hood + 0.015, z1 - 1.0, 0.04, 0.025, 0.6, P.c);
  }
  if (s.kind === 'suv') { for (const sx of [1, -1]) K.b.box(sx * hw * 0.62, roof + 0.05, (rt + ft) / 2 - 0.2, 0.05, 0.06, ft - rt + 1.2, K.c); K.b.box(0, cl + 0.07, z1 + 0.08, hw * 1.7, 0.12, 0.1, K.c); }
  if (s.taxi) { P.b.box(0, roof + 0.1, (rt + ft) / 2, 0.55, 0.16, 0.22, [0.95, 0.9, 0.5]); K.b.box(0, roof + 0.1, (rt + ft) / 2, 0.57, 0.04, 0.24, K.c); }
  if (s.kind === 'van') { K.b.box(0, belt - 0.4, z0 + 0.01, 0.04, 1.0, 0.03, K.c); for (const sx of [1, -1]) K.b.box(sx * (hw + 0.002), (belt + roof) / 2, rb + 0.55, 0.012, roof - belt - 0.4, 0.014, K.c); }
}
function chromeBar(p: Part, x: number, y: number, z: number, w: number, h: number, d: number) { p.b.box(x, y, z, w, h, d, p.c); }

/** Habitacle (voiture détaillée du joueur). */
function interiorParts(s: CarSpec, I: GeoBatch, K: GeoBatch, accent: RGB) {
  const { hw, cl, belt, roof, rb, rt, ft, fb } = s;
  const dk: RGB = [0.1, 0.1, 0.11], seat: RGB = [0.13, 0.13, 0.15], panel: RGB = [0.18, 0.18, 0.2];
  const seatZ = ft - 1.2; const floorY = cl + 0.1;
  I.box(0, floorY, (rb + fb) / 2, hw * 1.7, 0.05, fb - rb - 0.1, [0.07, 0.07, 0.08]);
  for (const sx of [1, -1]) {
    I.box(sx * hw * 0.87, (floorY + belt) / 2 + 0.02, (rb + fb) / 2, 0.06, belt - floorY - 0.04, fb - rb - 0.15, panel);
    I.box(sx * hw * 0.84, belt - 0.12, (ft + rb) / 2 + 0.2, 0.09, 0.05, 1.0, accent);
    // sièges avant
    const x = sx * 0.42;
    I.box(x, floorY + 0.3, seatZ, 0.5, 0.14, 0.55, seat); I.box(x, floorY + 0.62, seatZ - 0.28, 0.5, 0.62, 0.12, seat);
    I.box(x, floorY + 0.98, seatZ - 0.28, 0.24, 0.2, 0.1, seat);
    I.box(x, floorY + 0.64, seatZ - 0.215, 0.38, 0.5, 0.02, accent);
    I.box(x + sx * 0.27, floorY + 0.5, seatZ - 0.28, 0.05, 0.4, 0.1, dk);
  }
  // banquette arrière
  const rz = rb + 0.55;
  I.box(0, floorY + 0.3, rz, hw * 1.55, 0.14, 0.55, seat); I.box(0, floorY + 0.62, rz - 0.28, hw * 1.55, 0.6, 0.12, seat);
  I.box(0, (belt + floorY) / 2, rb + 0.08, hw * 1.7, belt - floorY, 0.08, panel); // cloison arrière
  I.box(0, belt + 0.01, rb + 0.3, hw * 1.7, 0.03, 0.4, dk); // plage arrière
  // planche de bord
  I.box(0, belt - 0.24, (ft + fb) / 2 - 0.02, hw * 1.74, 0.32, fb - ft + 0.12, dk);
  I.box(0, belt - 0.07, ft + 0.05, hw * 1.6, 0.06, 0.28, [0.08, 0.08, 0.09]);
  I.box(0, belt - 0.3, ft - 0.25, hw * 1.74, 0.5, 0.06, dk);
  // console centrale
  I.box(0, floorY + 0.25, seatZ + 0.1, 0.2, 0.34, 1.5, dk); I.box(0, floorY + 0.45, seatZ + 0.45, 0.1, 0.14, 0.14, [0.02, 0.02, 0.02]);
  I.box(0, belt - 0.05, ft + 0.3, 0.3, 0.2, 0.08, dk);
  for (const x of [-0.08, 0, 0.08]) I.box(x, belt - 0.25, ft + 0.2, 0.05, 0.02, 0.04, [0.6, 0.6, 0.62]);
  // plafonnier + rétroviseur
  I.box(0, roof - 0.05, (rt - 0.2 + ft - 0.4) / 2, hw * 1.35, 0.05, ft - 0.4 - (rt - 0.2), [0.14, 0.14, 0.15]);
  K.box(0, roof - 0.2, ft - 0.05, 0.24, 0.07, 0.04, [0.04, 0.04, 0.04]); K.box(0, roof - 0.12, ft - 0.03, 0.03, 0.1, 0.03, [0.04, 0.04, 0.04]);
}

// ------------------------------------------------------------------------------------------------
export interface WheelNode { pivot: TransformNode; spin: TransformNode; front: boolean; z: number; x: number }
export interface CarModel {
  spec: CarSpec; root: TransformNode; body: TransformNode; wheels: WheelNode[]; paintMat: StandardMaterial;
  headMat: StandardMaterial; tailMat: StandardMaterial; steer?: TransformNode; needleSpd?: TransformNode; needleRpm?: TransformNode;
  meshes: AbstractMesh[]; eye: { x: number; y: number; z: number }; interiorMeshes: AbstractMesh[];
  setLights(head: boolean, brake: boolean): void; dispose(): void;
}

const wheelCache = new WeakMap<Scene, Map<string, Mesh>>();
function wheelProto(scene: Scene, mats: Mats, wr: number): Mesh {
  let m = wheelCache.get(scene); if (!m) { m = new Map(); wheelCache.set(scene, m); }
  const key = wr.toFixed(2); const e = m.get(key); if (e) return e;
  const b = new GeoBatch(); const ww = wr > 0.38 ? 0.3 : 0.26;
  b.cyl(0, 0, 0, wr, wr, ww, 16, [0.045, 0.045, 0.05], { axis: 'x', smooth: true });
  b.cyl(0, 0, 0, wr * 0.995, wr * 0.995, ww + 0.004, 16, [0.12, 0.12, 0.13], { axis: 'x', cap: false });
  for (const s of [1, -1]) {
    const x = s * (ww / 2 + 0.004);
    b.cyl(s * ww / 2, 0, 0, wr * 0.7, wr * 0.7, 0.02, 16, [0.62, 0.64, 0.68], { axis: 'x' });
    b.cyl(s * ww / 2, 0, 0, wr * 0.5, wr * 0.5, 0.025, 12, [0.12, 0.12, 0.14], { axis: 'x' });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2, dy = Math.cos(a), dz = Math.sin(a), py = -dz, pz = dy; const w0 = 0.035, w1 = 0.05;
      const r1 = wr * 0.66;
      b.quad([x + s * 0.012, 0.06 * dy + py * w0, 0.06 * dz + pz * w0], [x + s * 0.012, 0.06 * dy - py * w0, 0.06 * dz - pz * w0], [x + s * 0.012, r1 * dy - py * w1, r1 * dz - pz * w1], [x + s * 0.012, r1 * dy + py * w1, r1 * dz + pz * w1], [0.82, 0.84, 0.88], { hint: [s, 0, 0] });
    }
    b.cyl(s * (ww / 2 + 0.012), 0, 0, 0.07, 0.07, 0.03, 8, [0.9, 0.9, 0.92], { axis: 'x' });
  }
  const mesh = b.toMesh('wheelProto', scene, mats.plain, { freeze: true })!; mesh.setEnabled(false); m.set(key, mesh);
  return mesh;
}

export function makeCar(scene: Scene, mats: Mats, spec: CarSpec, colorHex: string, detailed: boolean, shadow?: ShadowGenerator | null, shareMats = !detailed): CarModel {
  const root = new TransformNode('car_' + spec.id, scene);
  const body = new TransformNode('body', scene); body.parent = root; body.position.y = 0.5;
  const inner = new TransformNode('inner', scene); inner.parent = body; inner.position.y = -0.5;
  const mk = (): Part => ({ b: new GeoBatch(), c: [1, 1, 1] });
  const parts: Parts = { paint: mk(), glass: mk(), dark: { b: new GeoBatch(), c: [0.04, 0.04, 0.05] }, chrome: { b: new GeoBatch(), c: [0.75, 0.77, 0.8] }, head: { b: new GeoBatch(), c: [1, 1, 1] }, tail: { b: new GeoBatch(), c: [1, 1, 1] } };
  parts.paint.c = [1, 1, 1]; parts.glass.c = [1, 1, 1];
  carParts(spec, parts, detailed);
  const paintMat = mats.paint(Color3.FromHexString(colorHex), shareMats);
  const headMat = shareMats ? mats.headT : (mats.headT.clone('headP') as StandardMaterial);
  const tailMat = shareMats ? mats.tailT : (mats.tailT.clone('tailP') as StandardMaterial);
  const meshes: AbstractMesh[] = []; const interiorMeshes: AbstractMesh[] = [];
  const add = (p: Part | GeoBatch, name: string, mat: StandardMaterial, int = false) => {
    const bt = p instanceof GeoBatch ? p : p.b; const m = bt.toMesh(name, scene, mat, { freeze: false });
    if (m) { m.parent = inner; meshes.push(m); if (int) interiorMeshes.push(m); } return m;
  };
  const pm = add(parts.paint, 'paint', paintMat); add(parts.glass, 'glass', mats.glass); add(parts.dark, 'dark', mats.dark);
  add(parts.chrome, 'chrome', mats.chrome); add(parts.head, 'head', headMat); add(parts.tail, 'tail', tailMat);
  if (pm && shadow) shadow.addShadowCaster(pm);
  let steer: TransformNode | undefined, needleSpd: TransformNode | undefined, needleRpm: TransformNode | undefined;
  const eye = { x: -0.4, y: Math.min(spec.belt + 0.22, spec.roof - 0.26), z: spec.ft - 1.0 };
  if (detailed) {
    const I = new GeoBatch(), K = new GeoBatch();
    interiorParts(spec, I, K, [0.7, 0.12, 0.12]);
    add(I, 'interior', mats.interior, true); add(K, 'intDark', mats.dark, true);
    // combiné d'instruments
    const g = MeshBuilder.CreatePlane('gauge', { width: 0.34, height: 0.17 }, scene); g.material = mats.gauge; g.parent = inner;
    g.position.set(-0.42, spec.belt - 0.02, spec.ft + 0.2); g.rotation.x = 0.75; meshes.push(g); interiorMeshes.push(g);
    const mkNeedle = (x: number, col: Color3) => {
      const n = new TransformNode('needle', scene); n.parent = g; n.position.set(x, 0, -0.003);
      const nm = MeshBuilder.CreateBox('nd', { width: 0.06, height: 0.004, depth: 0.002 }, scene); nm.parent = n; nm.position.x = 0.025;
      const mm = new StandardMaterial('ndm', scene); mm.diffuseColor = Color3.Black(); mm.emissiveColor = col; nm.material = mm; meshes.push(nm); interiorMeshes.push(nm); return n;
    };
    needleRpm = mkNeedle(-0.085, new Color3(1, 0.4, 0.2)); needleSpd = mkNeedle(0.085, new Color3(0.4, 0.9, 1));
    // écran central
    const sc = MeshBuilder.CreatePlane('screen', { width: 0.26, height: 0.14 }, scene); sc.material = mats.screen; sc.parent = inner;
    sc.position.set(0, spec.belt - 0.08, spec.ft + 0.16); sc.rotation.x = 0.6; meshes.push(sc); interiorMeshes.push(sc);
    // volant
    const tilt = new TransformNode('tilt', scene); tilt.parent = inner; tilt.position.set(-0.42, spec.belt - 0.12, spec.ft - 0.38); tilt.rotation.x = 0.55;
    steer = new TransformNode('steer', scene); steer.parent = tilt;
    const sm = new StandardMaterial('stm', scene); sm.diffuseColor = new Color3(0.05, 0.05, 0.06); sm.specularColor = new Color3(0.3, 0.3, 0.3);
    const tor = MeshBuilder.CreateTorus('sw', { diameter: 0.36, thickness: 0.034, tessellation: 20 }, scene); tor.rotation.x = Math.PI / 2; tor.parent = steer; tor.material = sm;
    const sp1 = MeshBuilder.CreateBox('sp', { width: 0.32, height: 0.02, depth: 0.02 }, scene); sp1.parent = steer; sp1.material = sm;
    const sp2 = MeshBuilder.CreateBox('sp', { width: 0.02, height: 0.16, depth: 0.02 }, scene); sp2.parent = steer; sp2.position.y = -0.08; sp2.material = sm;
    const hub = MeshBuilder.CreateCylinder('hub', { diameter: 0.1, height: 0.04, tessellation: 12 }, scene); hub.rotation.x = Math.PI / 2; hub.parent = steer; hub.material = sm;
    meshes.push(tor, sp1, sp2, hub); interiorMeshes.push(tor, sp1, sp2, hub);
  } else {
    const K = new GeoBatch(); K.box(0, spec.belt - 0.3, (spec.rb + spec.fb) / 2, spec.hw * 1.5, 0.55, spec.fb - spec.rb - 0.3, [0.1, 0.1, 0.12]); add(K, 'intS', mats.dark);
  }
  // roues
  const proto = wheelProto(scene, mats, spec.wr);
  const wheels: WheelNode[] = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new TransformNode('wp', scene); pivot.parent = root; pivot.position.set(sx * spec.tr, spec.wr, sz * spec.wb / 2);
    const spin = new TransformNode('ws', scene); spin.parent = pivot;
    const w = proto.createInstance('w'); w.parent = spin; w.isPickable = false; meshes.push(w);
    if (shadow && detailed) shadow.addShadowCaster(w);
    wheels.push({ pivot, spin, front: sz > 0, z: sz * spec.wb / 2, x: sx * spec.tr });
  }
  return {
    spec, root, body, wheels, paintMat, headMat, tailMat, steer, needleSpd, needleRpm, meshes, eye, interiorMeshes,
    setLights(head, brake) {
      const n = mats.tailT.emissiveColor;
      if (!shareMats) {
        headMat.emissiveColor = head ? new Color3(1, 0.96, 0.8) : new Color3(0.25, 0.25, 0.22);
        tailMat.emissiveColor = brake ? new Color3(1, 0.05, 0.03) : head ? new Color3(0.55, 0.02, 0.02) : new Color3(0.2, 0.01, 0.01);
      } else void n;
    },
    dispose() {
      if (shadow && pm) shadow.removeShadowCaster(pm);
      root.dispose(false, false);
      if (!shareMats) { paintMat.dispose(); headMat.dispose(); tailMat.dispose(); }
    },
  };
}
export { hex };
