// Génération procédurale d'un quartier (cellule 120 m) : routes, bâtiments, props, par niveau de détail.
import type { Mesh, Scene } from './babylon';
import { GeoBatch } from './geo';
import { FACADE_TH, FACADE_TW, type Mats } from './materials';
import { CELL, HW_ROW, J_MIN, district, hash2, mulberry32, type District, type RGB, type V3 } from './util';
import { SPECS, carParts, type CarSpec } from './vehicles';

export interface Box { x0: number; x1: number; z0: number; z1: number }
export interface BuiltChunk { meshes: Mesh[]; cols: Box[] }
type Rnd = () => number;

interface Ctx {
  pl: GeoBatch; fa: GeoBatch[]; neon: Record<string, GeoBatch>; sNS: GeoBatch; sEW: GeoBatch; lamp: GeoBatch; glow: GeoBatch;
  cols: Box[]; ox: number; oz: number; detail: boolean; i: number; j: number;
}
interface Lot { x: number; z: number; w: number; d: number; kind: string; h: number; style: number; seed: number }

const ASPH: RGB = [0.17, 0.17, 0.19], SW: RGB = [0.6, 0.59, 0.56], YEL: RGB = [0.95, 0.72, 0.08], WHT: RGB = [0.92, 0.92, 0.9];
const GRASS: RGB = [0.24, 0.4, 0.17], SAND: RGB = [0.9, 0.82, 0.62], DARK: RGB = [0.07, 0.07, 0.08];
const CONT = ([[0.75, 0.15, 0.12], [0.12, 0.3, 0.65], [0.9, 0.5, 0.1], [0.15, 0.5, 0.3], [0.85, 0.85, 0.82], [0.55, 0.4, 0.25], [0.3, 0.3, 0.35], [0.1, 0.55, 0.65]]) as RGB[];
const CAR_COLS = ([[0.8, 0.8, 0.8], [0.1, 0.1, 0.12], [0.6, 0.1, 0.1], [0.12, 0.25, 0.55], [0.5, 0.5, 0.52], [0.8, 0.7, 0.3], [0.2, 0.4, 0.3], [0.9, 0.9, 0.85]]) as RGB[];
const pick = <T,>(r: Rnd, a: T[]) => a[Math.floor(r() * a.length)];
const col = (c: Ctx, x0: number, z0: number, x1: number, z1: number) => c.cols.push({ x0: c.ox + Math.min(x0, x1), x1: c.ox + Math.max(x0, x1), z0: c.oz + Math.min(z0, z1), z1: c.oz + Math.max(z0, z1) });

// ---------------------------------------------------------------------------------- éléments communs
function fbox(c: Ctx, x0: number, z0: number, w: number, d: number, y0: number, h: number, style: number, tint: RGB, roof: RGB, uo: number) {
  const fb = c.fa[style], x1 = x0 + w, z1 = z0 + d, y1 = y0 + h, v0 = y0 / FACADE_TH, v1 = y1 / FACADE_TH, T = FACADE_TW;
  const ctr: V3 = [x0 + w / 2, y0 + h / 2, z0 + d / 2];
  fb.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], tint, { center: ctr, uv: [[uo + x0 / T, v0], [uo + x0 / T, v1], [uo + x1 / T, v1], [uo + x1 / T, v0]] });
  fb.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], tint, { center: ctr, uv: [[uo + x0 / T, v0], [uo + x1 / T, v0], [uo + x1 / T, v1], [uo + x0 / T, v1]] });
  fb.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], tint, { center: ctr, uv: [[uo + z0 / T, v0], [uo + z1 / T, v0], [uo + z1 / T, v1], [uo + z0 / T, v1]] });
  fb.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], tint, { center: ctr, uv: [[uo + z0 / T, v0], [uo + z0 / T, v1], [uo + z1 / T, v1], [uo + z1 / T, v0]] });
  c.pl.flat(x0, z0, x1, z1, y1, roof);
}
const floors = (h: number) => Math.max(1, Math.round(h / 3.6)) * 3.6;
function tree(c: Ctx, x: number, z: number, r: Rnd, kind = 0) {
  const g: RGB = [0.18 + r() * 0.12, 0.38 + r() * 0.15, 0.13 + r() * 0.08];
  c.pl.cyl(x, 1.2, z, 0.17, 0.11, 2.4, 5, [0.33, 0.22, 0.13]);
  if (kind === 0) { c.pl.sphere(x, 3.7, z, 1.7, 1.5, 1.7, 6, 4, g, 0.35, r); c.pl.sphere(x + 0.6, 4.6, z - 0.3, 1.1, 1.0, 1.1, 6, 3, [g[0] * 1.15, g[1] * 1.1, g[2]], 0.35, r); }
  else { c.pl.cyl(x, 3.3, z, 1.9, 0.2, 3.4, 7, g); c.pl.cyl(x, 5.4, z, 1.4, 0.1, 3, 7, [g[0] * 1.1, g[1] * 1.05, g[2]]); c.pl.cyl(x, 7.2, z, 0.9, 0.05, 2.6, 7, [g[0] * 1.2, g[1] * 1.1, g[2]]); }
  col(c, x - 0.25, z - 0.25, x + 0.25, z + 0.25);
}
function palm(c: Ctx, x: number, z: number, r: Rnd) {
  const lean = (r() - 0.5) * 1.2, a0 = r() * 6.28; let px = x, pz = z;
  const dx = Math.cos(a0) * lean * 0.3, dz = Math.sin(a0) * lean * 0.3;
  for (let k = 0; k < 4; k++) { c.pl.cyl(px + dx * 0.5, 1 + k * 2, pz + dz * 0.5, 0.26 - k * 0.025, 0.22 - k * 0.025, 2.05, 6, [0.5, 0.38, 0.26]); px += dx; pz += dz; }
  const topY = 8.1; const g: RGB = [0.16, 0.45 + r() * 0.1, 0.16];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + r() * 0.3, ca = Math.cos(a), sa = Math.sin(a), w = 0.45;
    const P = (d: number, y: number, s: number): V3 => [px + ca * d - sa * s, topY + y, pz + sa * d + ca * s];
    c.pl.both(P(0, 0, -0.12), P(0, 0, 0.12), P(1.9, 0.6, w), P(1.9, 0.6, -w), g);
    c.pl.both(P(1.9, 0.6, -w), P(1.9, 0.6, w), P(3.5, -0.9, 0.05), P(3.5, -0.9, -0.05), [g[0] * 0.9, g[1], g[2]]);
  }
  c.pl.sphere(px, topY - 0.1, pz, 0.3, 0.3, 0.3, 5, 3, [0.4, 0.3, 0.1]);
  col(c, x - 0.3, z - 0.3, x + 0.3, z + 0.3);
}
function lampPost(c: Ctx, x: number, z: number, dirx: number, dirz: number) {
  c.pl.cyl(x, 4, z, 0.1, 0.07, 8, 6, [0.25, 0.26, 0.28]);
  const hx = x + dirx * 2.2, hz = z + dirz * 2.2;
  c.pl.box(x + dirx * 1.1, 8, z + dirz * 1.1, Math.abs(dirx) * 2.2 + 0.1, 0.1, Math.abs(dirz) * 2.2 + 0.1, [0.25, 0.26, 0.28]);
  c.lamp.box(hx, 7.9, hz, 0.8, 0.14, 0.4, [1, 1, 1]);
  c.glow.flat(hx - 4.5, hz - 4.5, hx + 4.5, hz + 4.5, 0.17, [1, 1, 1]);
  col(c, x - 0.12, z - 0.12, x + 0.12, z + 0.12);
}
function signal(c: Ctx, cx: number, cz: number, sx: number, sz: number) {
  c.pl.cyl(cx, 3, cz, 0.08, 0.08, 6, 6, [0.2, 0.2, 0.22]);
  c.sNS.box(cx - sx * 0.1, 5.2, cz + sz * 0.22, 0.4, 0.8, 0.25, [1, 1, 1]);
  c.sEW.box(cx + sx * 0.22, 4.3, cz - sz * 0.1, 0.25, 0.8, 0.4, [1, 1, 1]);
  col(c, cx - 0.1, cz - 0.1, cx + 0.1, cz + 0.1);
}
function parkedCar(c: Ctx, x: number, z: number, rot: number, r: Rnd) {
  const spec: CarSpec = SPECS[pick(r, ['marlin', 'kei', 'bison', 'cargo', 'taxi', 'marlin'])];
  const pc = pick(r, CAR_COLS);
  const mk = (cc: RGB) => ({ b: c.pl, c: cc });
  c.pl.setT(x, 0, z, rot);
  carParts(spec, { paint: mk(pc), glass: mk([0.08, 0.11, 0.14]), dark: mk(DARK), chrome: mk([0.6, 0.62, 0.65]), head: mk([0.8, 0.8, 0.7]), tail: mk([0.55, 0.05, 0.05]) }, false);
  c.pl.box(0, (spec.belt + spec.cl) / 2 - 0.1, 0, spec.hw * 1.5, 0.5, spec.L * 0.5, [0.08, 0.08, 0.09]);
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) c.pl.box(sx * spec.tr, spec.wr, sz * spec.wb / 2, 0.24, spec.wr * 2, spec.wr * 2, [0.04, 0.04, 0.05]);
  c.pl.resetT();
  const hl = spec.L / 2, hw = spec.hw;
  if (Math.abs(Math.sin(rot)) > 0.5) col(c, x - hl, z - hw, x + hl, z + hw); else col(c, x - hw, z - hl, x + hw, z + hl);
}
function container(c: Ctx, x: number, y: number, z: number, along: boolean, color: RGB) {
  const w = along ? 12 : 2.5, d = along ? 2.5 : 12;
  c.pl.box(x, y + 1.3, z, w, 2.6, d, color);
  const k: RGB = [color[0] * 0.75, color[1] * 0.75, color[2] * 0.75];
  for (let q = -4; q <= 4; q++) { if (along) c.pl.box(x + q * 1.3, y + 1.3, z, 0.08, 2.62, 2.52, k); else c.pl.box(x, y + 1.3, z + q * 1.3, 2.52, 2.62, 0.08, k); }
}

// ---------------------------------------------------------------------------------- routes
function roads(c: Ctx, j: number) {
  const { pl } = c; const beach = j === J_MIN; const hw = j === HW_ROW;
  const ry = beach ? 0.03 : 0; const ly = ry + 0.04;
  const zs = beach ? 30 : 0;
  pl.flat(0, zs, 16, hw ? 28 : 120, ry, ASPH);
  if (!beach) pl.flat(16, 0, 120, 16, 0, ASPH);
  if (!c.detail) return;
  const zA = beach ? 36 : 22, zB = hw ? 22 : 114;
  if (!hw || true) {
    pl.flat(7.65, zA, 7.85, zB, ly, YEL); pl.flat(8.15, zA, 8.35, zB, ly, YEL);
    pl.flat(0.4, zA, 0.55, zB, ly, WHT); pl.flat(15.45, zA, 15.6, zB, ly, WHT);
  }
  if (!beach && !hw) {
    pl.flat(22, 7.65, 114, 7.85, ly, YEL); pl.flat(22, 8.15, 114, 8.35, ly, YEL);
    pl.flat(22, 0.4, 114, 0.55, ly, WHT); pl.flat(22, 15.45, 114, 15.6, ly, WHT);
  }
  if (!hw) {
    for (let x = 1; x < 15.5; x += 1.7) { pl.flat(x, 116.6, x + 0.85, 119.4, ly, WHT); if (!beach) pl.flat(x, 16.6, x + 0.85, 19.4, ly, WHT); }
    pl.flat(8.2, 115.6, 15.8, 116.2, ly, WHT); if (!beach) pl.flat(0.2, 20.4, 7.8, 21, ly, WHT);
  }
  if (!beach) {
    for (let z = 1; z < 15.5; z += 1.7) { pl.flat(116.6, z, 119.4, z + 0.85, ly, WHT); pl.flat(16.6, z, 19.4, z + 0.85, ly, WHT); }
    pl.flat(115.6, 0.2, 116.2, 7.8, ly, WHT); pl.flat(20.4, 8.2, 21, 15.8, ly, WHT);
  }
}

function furniture(c: Ctx, dist: District, r: Rnd) {
  if (!c.detail) return;
  const { j } = c;
  if (j !== J_MIN) {
    for (let k = 0; k < 4; k++) { lampPost(c, 16.5, 22 + k * 30 + 4, -1, 0); lampPost(c, 22 + k * 30 + 4 + 6, 16.5, 0, -1); }
    signal(c, 17.3, 17.3, 1, 1); signal(c, -1.3, 17.3, -1, 1); signal(c, 17.3, -1.3, 1, -1); signal(c, -1.3, -1.3, -1, -1);
    const tr = dist === 'downtown' ? 0.35 : dist === 'industrial' ? 0.2 : 0.75;
    for (let k = 0; k < 4; k++) {
      const t = 30 + k * 22;
      if (r() < tr) tree(c, 19.4, t, r, dist === 'residential' ? 0 : 0);
      if (r() < tr) tree(c, t + 6, 19.4, r, 0);
      if (r() < tr * 0.6) tree(c, 117.3, t + 5, r, 0);
      if (r() < tr * 0.6) tree(c, t + 3, 117.3, r, 0);
    }
    if (dist === 'residential' || dist === 'commercial') {
      for (let k = 0; k < 3; k++) {
        if (r() < 0.5) parkedCar(c, 1.7, 32 + k * 26 + r() * 8, Math.PI, r);
        if (r() < 0.5) parkedCar(c, 34 + k * 26 + r() * 8, 1.7, Math.PI / 2, r);
      }
    }
  }
}

// ---------------------------------------------------------------------------------- plan des lots
function split(pat: number): { x: number; z: number; w: number; d: number }[] {
  const g = 4, x0 = 24, z0 = 24, W = 88;
  if (pat === 0) return [{ x: x0, z: z0, w: W, d: W }];
  if (pat === 1) { const w = (W - g) / 2; return [{ x: x0, z: z0, w, d: W }, { x: x0 + w + g, z: z0, w, d: W }]; }
  if (pat === 2) { const d = (W - g) / 2; return [{ x: x0, z: z0, w: W, d }, { x: x0, z: z0 + d + g, w: W, d }]; }
  if (pat === 3) { const s = (W - g) / 2; return [{ x: x0, z: z0, w: s, d: s }, { x: x0 + s + g, z: z0, w: s, d: s }, { x: x0, z: z0 + s + g, w: s, d: s }, { x: x0 + s + g, z: z0 + s + g, w: s, d: s }]; }
  const w = (W - 2 * g) / 3; return [0, 1, 2].map((k) => ({ x: x0 + k * (w + g), z: z0, w, d: W }));
}

function planLots(i: number, j: number, dist: District): Lot[] {
  const r = mulberry32(hash2(i, j, 1)); const lots: Lot[] = [];
  const L = (p: { x: number; z: number; w: number; d: number }, kind: string, h: number, style: number): Lot => ({ ...p, kind, h, style, seed: Math.floor(r() * 1e9) });
  if (i === 0 && j === 1) return [L({ x: 24, z: 24, w: 88, d: 88 }, 'vane', 200, 0)];
  if (dist === 'downtown') {
    const d = Math.hypot(i - 0, j - 1.5); const pat = pick(r, d < 1.2 ? [0, 1, 2, 3] : [1, 2, 3, 3]);
    for (const p of split(pat)) { const h = Math.max(36, (175 - d * 52) * (0.55 + r() * 0.45) * (p.w < 50 ? 0.8 : 1)); lots.push(L(p, 'tower', floors(h), r() < 0.55 ? 0 : 1)); }
  } else if (dist === 'commercial') {
    for (const p of split(pick(r, [1, 2, 3, 3, 4]))) { const q = r(); lots.push(L(p, q < 0.62 ? 'shop' : q < 0.77 ? 'parking' : q < 0.86 ? 'garage' : 'plaza', floors(8 + r() * 22), pick(r, [1, 2, 3, 1]))); }
  } else if (dist === 'residential') {
    if (r() < 0.22) { for (const p of split(pick(r, [1, 2]))) lots.push(L(p, 'apt', floors(14 + r() * 14), 2)); }
    else for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const rect = { x: 24 + a * 29.5, z: 24 + b * 29.5, w: 27, d: 27 };
      if (i === -3 && j === -1 && rect.x < 70 && rect.z < 58) continue;
      lots.push(L(rect, 'house', 6.4, 3));
    }
  } else if (dist === 'industrial') {
    for (const p of split(pick(r, [1, 2, 3, 3, 0]))) lots.push(L(p, pick(r, ['warehouse', 'warehouse', 'tanks', 'containers', 'silo', 'factory']), floors(9 + r() * 5), 4));
  } else if (dist === 'port') {
    lots.push(L({ x: 24, z: 60, w: 40, d: 50 }, 'warehouse', 11, 4));
  }
  return lots;
}

// ---------------------------------------------------------------------------------- bâtiments
function buildLot(c: Ctx, lot: Lot) {
  const r = mulberry32(lot.seed); const { x, z, w, d, h } = lot; const uo = r();
  const tint: RGB = [0.82 + r() * 0.18, 0.82 + r() * 0.18, 0.82 + r() * 0.18];
  const roofC: RGB = pick(r, [[0.33, 0.33, 0.35], [0.4, 0.38, 0.36], [0.28, 0.3, 0.33]] as RGB[]);
  const det = c.detail;
  switch (lot.kind) {
    case 'vane': {
      c.pl.flat(x - 4, z - 4, x + w + 4, z + d + 4, 0.16, [0.7, 0.7, 0.72]);
      fbox(c, 34, 34, 68, 68, 0, 9, 1, [0.9, 0.95, 1], roofC, uo); col(c, 34, 34, 102, 102);
      fbox(c, 44, 44, 48, 48, 9, 110, 0, [0.85, 0.95, 1.05], roofC, uo);
      fbox(c, 52, 52, 32, 32, 119, 80, 0, [0.8, 0.9, 1.1], roofC, uo);
      c.pl.cyl(68, 218, 68, 0.4, 0.15, 36, 6, [0.8, 0.1, 0.1]);
      if (det) {
        c.neon.m.box(68, 100, 43.8, 40, 1.2, 0.3, [1, 1, 1]); c.neon.c.box(68, 150, 51.8, 24, 1, 0.3, [1, 1, 1]);
        c.neon.m.box(68, 100, 92.2, 40, 1.2, 0.3, [1, 1, 1]); c.neon.c.box(43.8, 150, 68, 0.3, 1, 24, [1, 1, 1]);
        c.neon.w.box(68, 8, 33.8, 24, 1.4, 0.3, [1, 1, 1]);
        c.pl.box(68, 200, 68, 12, 0.4, 12, [0.4, 0.4, 0.42]); c.neon.w.box(68, 200.3, 68, 7, 0.1, 7, [1, 1, 1]);
        c.pl.box(68, 5, 28, 26, 0.4, 6, [0.2, 0.2, 0.22]);
      }
      return;
    }
    case 'tower': {
      const ph = 6 + r() * 3;
      fbox(c, x, z, w, d, 0, ph, 1, [tint[0], tint[1], tint[2]], roofC, uo); col(c, x, z, x + w, z + d);
      const ins = 3 + r() * 4; const h1 = h * (0.6 + r() * 0.2);
      fbox(c, x + ins, z + ins, w - ins * 2, d - ins * 2, ph, h1 - ph, lot.style, tint, roofC, uo);
      if (h > 60 || r() < 0.5) { const i2 = ins + (w - ins * 2) * 0.18; fbox(c, x + i2, z + i2, w - i2 * 2, d - i2 * 2, h1, h - h1, lot.style, [tint[0] * 0.95, tint[1], tint[2]], roofC, uo + 0.3); }
      if (det) {
        c.neon[pick(r, ['c', 'm', 'o', 'w'])].box(x + w / 2, ph - 0.9, z - 0.2, w * 0.6, 0.9, 0.25, [1, 1, 1]);
        c.pl.box(x + w / 2, 3.6, z - 1.2, w * 0.4, 0.25, 2.4, [0.15, 0.15, 0.17]);
        const ty = h + 0.5; c.pl.box(x + w / 2, ty, z + d / 2, 4, 1, 4, [0.4, 0.4, 0.42]);
        c.pl.cyl(x + w / 2 + 3, h + 6, z + d / 2, 0.15, 0.08, 12, 5, [0.7, 0.1, 0.1]);
        if (r() < 0.5) { c.pl.box(x + w * 0.3, h + 1, z + d * 0.7, 3, 2, 2, [0.5, 0.5, 0.52]); }
      }
      return;
    }
    case 'shop': {
      fbox(c, x + 3, z + 3, w - 6, d - 6, 0, h, lot.style, tint, roofC, uo); col(c, x + 3, z + 3, x + w - 3, z + d - 3);
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.5, 0.5, 0.5]);
      if (det) {
        const sx = x + w / 2, k = pick(r, ['c', 'm', 'o', 'g', 'r', 'w']);
        c.neon[k].box(sx, 4.6, z + 2.8, Math.min(14, w * 0.5), 1, 0.25, [1, 1, 1]);
        c.pl.box(sx, 3.4, z + 1.6, Math.min(18, w * 0.6), 0.18, 2.6, pick(r, [[0.7, 0.15, 0.15], [0.15, 0.4, 0.6], [0.2, 0.5, 0.25], [0.8, 0.6, 0.15]] as RGB[]));
        c.neon.w.box(sx, 1.6, z + 2.9, Math.min(15, w * 0.55), 2.2, 0.1, [1, 1, 1]);
        c.pl.box(x + w * 0.65, h + 1, z + d / 2, 3.5, 2, 3.5, [0.45, 0.46, 0.48]);
        if (r() < 0.6) c.pl.cyl(x + w * 0.25, h + 2, z + d * 0.6, 1.4, 1.4, 3, 8, [0.5, 0.35, 0.25]);
      }
      return;
    }
    case 'parking': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.2, 0.2, 0.22]);
      if (det) {
        for (let k = 0; k <= 8; k++) c.pl.flat(x + 3 + k * ((w - 6) / 8) - 0.08, z + 4, x + 3 + k * ((w - 6) / 8) + 0.08, z + 12, 0.18, WHT);
        for (let k = 0; k < 8; k++) if (r() < 0.55) parkedCar(c, x + 3 + (k + 0.5) * ((w - 6) / 8), z + 8, Math.PI / 2 * (r() < 0.5 ? 0 : 2) + Math.PI / 2 * 0, r);
        for (let k = 0; k < 8; k++) if (r() < 0.45) parkedCar(c, x + 3 + (k + 0.5) * ((w - 6) / 8), z + d - 8, 0, r);
        c.neon.c.box(x + w / 2, 4, z + 1, 4, 1.2, 0.2, [1, 1, 1]); c.pl.cyl(x + w / 2, 2, z + 1, 0.1, 0.1, 4, 5, [0.3, 0.3, 0.3]);
      }
      return;
    }
    case 'garage': {
      const fl = 4, fh = 3.2; fbox(c, x + 2, z + 2, w - 4, d - 4, 0, 0.01, 1, tint, roofC, uo);
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.3, 0.3, 0.32]);
      for (let f = 0; f < fl; f++) {
        c.pl.box(x + w / 2, f * fh + fh, z + d / 2, w - 4, 0.4, d - 4, [0.55, 0.55, 0.56]);
        if (det) { c.pl.box(x + w / 2, f * fh + fh + 0.7, z + 2, w - 4, 0.9, 0.3, [0.5, 0.5, 0.5]); c.pl.box(x + w / 2, f * fh + fh + 0.7, z + d - 2, w - 4, 0.9, 0.3, [0.5, 0.5, 0.5]); }
      }
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const px = x + 4 + a * ((w - 8) / 3), pz = z + 4 + b * ((d - 8) / 3); c.pl.box(px, fl * fh / 2, pz, 0.8, fl * fh, 0.8, [0.6, 0.6, 0.6]); }
      c.pl.box(x + w / 2, fl * fh + 0.2, z + d / 2, w - 4, 0.4, d - 4, [0.5, 0.5, 0.52]);
      col(c, x + 2, z + 2, x + w - 2, z + d - 2);
      if (det) { c.neon.c.box(x + w / 2, fl * fh + 2, z + 2, 8, 1.6, 0.3, [1, 1, 1]); for (let f = 0; f < fl; f++) for (let k = 0; k < 3; k++) if (r() < 0.6) { c.pl.setT(x + 8 + k * 12, f * fh + fh + 0.2, z + d / 2, 0); c.pl.box(0, 0.7, 0, 1.9, 1.2, 4.2, pick(r, CAR_COLS)); c.pl.resetT(); } }
      return;
    }
    case 'plaza': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.68, 0.66, 0.6]);
      if (det) {
        for (let k = 0; k < 7; k++) tree(c, x + 8 + r() * (w - 16), z + 8 + r() * (d - 16), r, 0);
        c.pl.cyl(x + w / 2, 0.6, z + d / 2, 4, 4, 1, 14, [0.55, 0.55, 0.58]); c.pl.cyl(x + w / 2, 0.8, z + d / 2, 3.4, 3.4, 0.9, 14, [0.12, 0.4, 0.6]); c.pl.cyl(x + w / 2, 2, z + d / 2, 0.5, 0.3, 3, 6, [0.6, 0.6, 0.62]);
        col(c, x + w / 2 - 4, z + d / 2 - 4, x + w / 2 + 4, z + d / 2 + 4);
        for (let k = 0; k < 4; k++) c.pl.box(x + 10 + k * 16, 0.45, z + 6, 2.2, 0.4, 0.6, [0.4, 0.28, 0.18]);
      }
      return;
    }
    case 'apt': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.5, 0.5, 0.5]);
      fbox(c, x + 4, z + 4, w - 8, d - 8, 0, h, 2, tint, roofC, uo); col(c, x + 4, z + 4, x + w - 4, z + d - 4);
      if (det) { c.pl.box(x + w / 2, h + 1, z + d / 2, 6, 2, 6, [0.4, 0.4, 0.42]); c.neon.o.box(x + w / 2, 3.2, z + 3.8, 5, 0.6, 0.2, [1, 1, 1]); for (let k = 0; k < 4; k++) tree(c, x + 7 + k * ((w - 14) / 3), z + 2, r, 0); }
      return;
    }
    case 'house': {
      c.pl.flat(x, z, x + w, z + d, 0.16, GRASS);
      const hw = 10 + r() * 4, hd = 9 + r() * 3, hx = x + 3 + r() * (w - hw - 6), hz = z + 7 + r() * Math.max(0, d - hd - 12);
      const wall: RGB = pick(r, [[1, 1, 0.95], [1, 0.9, 0.8], [0.9, 0.95, 1], [1, 0.85, 0.85], [0.85, 1, 0.9]] as RGB[]);
      fbox(c, hx, hz, hw, hd, 0, 6.4, 3, wall, [0.3, 0.3, 0.3], uo); col(c, hx, hz, hx + hw, hz + hd);
      const rc: RGB = pick(r, [[0.55, 0.22, 0.15], [0.3, 0.3, 0.33], [0.4, 0.28, 0.2], [0.2, 0.3, 0.4]] as RGB[]);
      c.pl.gable(hx, hz, hx + hw, hz + hd, 6.4, 6.4 + hd * 0.32, rc, true, 0.5, wall);
      if (det) {
        c.pl.box(hx + hw - 1.5, 9, hz + hd * 0.7, 0.9, 3, 0.9, [0.5, 0.25, 0.2]);
        const gx = hx + hw + 0.3; if (gx + 5 < x + w + 1) { fbox(c, gx, hz + 1, 4.8, 6, 0, 3.2, 3, wall, [0.35, 0.35, 0.35], uo); col(c, gx, hz + 1, gx + 4.8, hz + 7); c.pl.box(gx + 2.4, 1.3, hz + 0.95, 3.6, 2.4, 0.12, [0.85, 0.85, 0.85]); c.pl.flat(gx, z - 0.5, gx + 4.8, hz + 1, 0.17, [0.6, 0.6, 0.6]); }
        c.pl.flat(hx + hw / 2 - 1, z - 0.5, hx + hw / 2 + 1, hz, 0.17, [0.7, 0.68, 0.62]);
        c.pl.box(hx + hw / 2, 3.1, hz - 0.8, 3, 0.15, 1.6, [0.9, 0.9, 0.9]);
        c.pl.box(x + w / 2, 0.5, z + 0.1, w, 0.8, 0.06, [0.92, 0.92, 0.9]); col(c, x, z, x + w, z + 0.2);
        if (r() < 0.2) c.pl.flat(hx + 1, hz + hd + 2, hx + 7, hz + hd + 6, 0.2, [0.15, 0.55, 0.75]);
        tree(c, x + 3 + r() * (w - 6), z + d - 3 - r() * 3, r, r() < 0.3 ? 1 : 0);
        if (r() < 0.5) tree(c, x + 3, z + 4 + r() * 5, r, 0);
      }
      return;
    }
    case 'warehouse': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.46, 0.46, 0.47]);
      fbox(c, x + 4, z + 6, w - 8, d - 12, 0, h, 4, tint, [0.5, 0.52, 0.54], uo); col(c, x + 4, z + 6, x + w - 4, z + d - 6);
      if (det) {
        for (let k = 0; k < 3; k++) c.pl.box(x + w * (0.25 + k * 0.25), 2.2, z + 5.9, 5, 4.4, 0.2, [0.25, 0.3, 0.35]);
        c.pl.box(x + w / 2, h + 0.4, z + d / 2, w - 12, 0.8, 3, [0.55, 0.57, 0.6]);
        for (let k = 0; k < 3; k++) c.pl.cyl(x + w * (0.25 + k * 0.25), h + 1.2, z + d * 0.7, 0.9, 0.9, 1.6, 8, [0.6, 0.6, 0.62]);
        c.neon.r.box(x + w / 2, h - 1, z + 5.8, 6, 0.6, 0.2, [1, 1, 1]);
      }
      return;
    }
    case 'tanks': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.4, 0.4, 0.4]);
      const n = w > 60 ? 2 : 2; const rr = Math.min(w, d) / 4 - 1;
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const cx = x + (a + 0.5) * (w / n), cz = z + (b + 0.5) * (d / n);
        c.pl.cyl(cx, 6, cz, rr, rr, 12, 14, [0.82, 0.83, 0.85]); c.pl.cyl(cx, 12.6, cz, rr * 0.9, rr * 0.3, 1.2, 14, [0.7, 0.72, 0.75]);
        col(c, cx - rr, cz - rr, cx + rr, cz + rr);
        if (det) { c.pl.box(cx + rr, 6, cz, 0.3, 12, 1.2, [0.5, 0.5, 0.52]); c.pl.box(cx, 13.4, cz, rr, 0.3, 0.3, [0.6, 0.6, 0.6]); }
      }
      return;
    }
    case 'containers': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.42, 0.42, 0.43]);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 6; b++) {
        const lv = Math.floor(r() * 3); if (r() < 0.2) continue;
        for (let l = 0; l <= lv; l++) container(c, x + 10 + a * 26, l * 2.6 + 0.16, z + 8 + b * 12, false, pick(r, CONT));
        col(c, x + 10 + a * 26 - 1.3, z + 8 + b * 12 - 6, x + 10 + a * 26 + 1.3, z + 8 + b * 12 + 6);
      }
      return;
    }
    case 'silo': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.45, 0.45, 0.46]);
      for (let a = 0; a < 3; a++) { const cx = x + 14 + a * 26 * (w / 88 + 0.3), cz = z + d / 2; if (cx + 8 > x + w) break; c.pl.cyl(cx, 13, cz, 6, 6, 26, 12, [0.75, 0.76, 0.78]); c.pl.cyl(cx, 28, cz, 6, 0.5, 4, 12, [0.6, 0.62, 0.64]); col(c, cx - 6, cz - 6, cx + 6, cz + 6); if (det) c.pl.box(cx + 6.3, 13, cz, 0.6, 26, 0.6, [0.5, 0.5, 0.52]); }
      fbox(c, x + 4, z + 6, 16, 14, 0, 8, 4, tint, [0.5, 0.5, 0.5], uo); col(c, x + 4, z + 6, x + 20, z + 20);
      return;
    }
    case 'factory': {
      c.pl.flat(x, z, x + w, z + d, 0.16, [0.43, 0.43, 0.44]);
      fbox(c, x + 5, z + 5, w - 10, d * 0.55, 0, h, 4, tint, [0.5, 0.52, 0.54], uo); col(c, x + 5, z + 5, x + w - 5, z + 5 + d * 0.55);
      const cx = x + w * 0.75, cz = z + d * 0.8;
      c.pl.cyl(cx, 20, cz, 3, 2, 40, 10, [0.7, 0.28, 0.2]); c.pl.cyl(cx, 42, cz, 2.2, 2.2, 4, 10, [0.9, 0.9, 0.9]); c.pl.cyl(cx, 46, cz, 2.2, 2.2, 4, 10, [0.8, 0.15, 0.15]);
      col(c, cx - 3, cz - 3, cx + 3, cz + 3);
      if (det) { c.neon.r.box(cx, 50, cz, 0.6, 0.6, 0.6, [1, 1, 1]); for (let k = 0; k < 3; k++) c.pl.cyl(x + 14 + k * 10, h + 2, z + 20, 1.4, 1.4, 4, 8, [0.6, 0.6, 0.62]); }
      return;
    }
  }
}

// ---------------------------------------------------------------------------------- zones spéciales
function parkCell(c: Ctx, r: Rnd) {
  c.pl.flat(20, 20, 116, 116, 0.17, GRASS);
  if (!c.detail) return;
  c.pl.flat(66, 20, 70, 116, 0.19, [0.62, 0.58, 0.5]); c.pl.flat(20, 66, 116, 70, 0.19, [0.62, 0.58, 0.5]);
  c.pl.flat(76, 76, 108, 106, 0.2, [0.13, 0.4, 0.55]);
  for (let k = 0; k < 20; k++) { const x = 24 + r() * 88, z = 24 + r() * 88; if ((x > 62 && x < 74) || (z > 62 && z < 74) || (x > 72 && z > 72 && x < 112 && z < 110)) continue; tree(c, x, z, r, r() < 0.3 ? 1 : 0); }
  for (let k = 0; k < 4; k++) { c.pl.box(60, 0.5, 30 + k * 14, 0.6, 0.45, 2, [0.4, 0.28, 0.18]); c.pl.box(26 + k * 16, 0.5, 63.5, 2, 0.45, 0.6, [0.4, 0.28, 0.18]); }
  c.pl.cyl(68, 1.1, 68, 3, 3, 1.2, 14, [0.6, 0.6, 0.62]); c.pl.cyl(68, 1.4, 68, 2.5, 2.5, 1, 14, [0.12, 0.4, 0.6]); c.pl.cyl(68, 2.5, 68, 0.4, 0.3, 2.2, 6, [0.7, 0.7, 0.72]);
  col(c, 65, 65, 71, 71);
}

function beachCell(c: Ctx, i: number, r: Rnd) {
  c.pl.flat(0, 20, 120, 120, 0, SAND);
  c.pl.quad([0, 0, 20], [120, 0, 20], [120, -1.5, 3], [0, -1.5, 3], [0.62, 0.55, 0.38], { hint: [0, 1, -0.3] });
  if (!c.detail) return;
  c.pl.flat(16, 100, 120, 108, 0.12, [0.45, 0.32, 0.2]); // promenade en bois
  for (let k = 0; k < 7; k++) palm(c, 24 + r() * 90, 84 + r() * 14, r);
  for (let k = 0; k < 4; k++) { const x = 28 + k * 24 + r() * 8, z = 40 + r() * 30; c.pl.cyl(x, 1.4, z, 0.04, 0.04, 2.8, 5, [0.8, 0.8, 0.8]); c.pl.cyl(x, 2.9, z, 1.8, 0.1, 0.6, 8, pick(r, [[0.9, 0.2, 0.2], [0.2, 0.5, 0.9], [0.95, 0.8, 0.2], [0.95, 0.95, 0.95]] as RGB[])); c.pl.box(x + 1.2, 0.25, z, 0.7, 0.2, 1.8, [0.95, 0.95, 0.9]); c.pl.box(x - 1.2, 0.25, z, 0.7, 0.2, 1.8, [0.95, 0.95, 0.9]); }
  if (i % 2 === 0) { const x = 90, z = 54; c.pl.box(x, 3, z, 3, 0.3, 3, [0.9, 0.9, 0.9]); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.pl.box(x + a, 1.5, z + b, 0.2, 3, 0.2, [0.8, 0.5, 0.2]); c.pl.box(x, 4.4, z, 3.4, 0.2, 3.4, [0.9, 0.2, 0.15]); c.pl.box(x, 3.7, z, 2.6, 1.2, 2.6, [0.9, 0.9, 0.88]); col(c, x - 1.6, z - 1.6, x + 1.6, z + 1.6); }
  if (i === -1) { // Café Marea
    const lot: Lot = { x: 0, z: 0, w: 0, d: 0, kind: '', h: 0, style: 3, seed: 5 };
    void lot; c.pl.flat(40, 64, 80, 96, 0.14, [0.7, 0.68, 0.62]);
    fbox(c, 46, 74, 28, 14, 0, 7.2, 3, [1, 0.95, 0.85], [0.3, 0.3, 0.32], 0.2); col(c, 46, 74, 74, 88);
    c.neon.o.box(60, 6.2, 73.8, 14, 1.2, 0.25, [1, 1, 1]); c.neon.c.box(60, 5, 73.8, 9, 0.35, 0.2, [1, 1, 1]);
    c.pl.box(60, 3.5, 72.5, 24, 0.2, 3, [0.85, 0.3, 0.45]);
    for (let k = 0; k < 4; k++) { const x = 46 + k * 9; c.pl.cyl(x, 0.5, 69, 0.5, 0.5, 0.1, 8, [0.9, 0.9, 0.9]); c.pl.cyl(x, 0.3, 69, 0.05, 0.05, 0.6, 5, [0.5, 0.5, 0.5]); }
  }
}

function portCell(c: Ctx, i: number, r: Rnd) {
  c.pl.flat(0, 20, 120, 120, 0, [0.5, 0.5, 0.5]);
  c.pl.quad([0, 0, 20], [120, 0, 20], [120, -2.5, 20], [0, -2.5, 20], [0.35, 0.35, 0.36], { hint: [0, 0, -1] });
  c.pl.box(60, 0.12, 20.6, 120, 0.25, 1.2, [0.85, 0.75, 0.1]);
  if (!c.detail) return;
  for (let k = 0; k < 8; k++) c.pl.cyl(7 + k * 15.5, 0.4, 22.5, 0.35, 0.35, 0.8, 6, [0.15, 0.15, 0.16]);
  if (i % 2 === 0) { // navire
    c.pl.setT(60, 0, 7, Math.PI / 2);
    c.pl.loft([
      { z: -50, y0: -1.5, y1: 8, w0: 1.5, w1: 3 }, { z: -38, y0: -4.5, y1: 8, w0: 9, w1: 11 }, { z: 32, y0: -4.5, y1: 8, w0: 11, w1: 11 }, { z: 46, y0: -3.5, y1: 8, w0: 9, w1: 10 }, { z: 50, y0: -3, y1: 8, w0: 8, w1: 9 },
    ], () => [0.2, 0.2, 0.22], [0.62, 0.12, 0.1], { bottom: [0.5, 0.08, 0.06], cap: [0.62, 0.12, 0.1] });
    c.pl.box(0, 8.1, 0, 20, 0.1, 100, [0.3, 0.3, 0.3]);
    c.pl.box(41, 14, 0, 8, 12, 14, [0.92, 0.92, 0.9]); c.pl.box(41, 20.5, 0, 6, 2, 12, [0.2, 0.3, 0.4]); c.pl.box(41, 11, 0, 8.2, 1.6, 14.2, [0.15, 0.2, 0.3]);
    for (let a = 0; a < 6; a++) for (let b = -1; b <= 1; b += 2) for (let l = 0; l < 3; l++) { if (r() < 0.25) continue; c.pl.box(-30 + a * 12.5, 9.4 + l * 2.6, b * 3.8, 12, 2.5, 2.5, pick(r, CONT)); }
    c.pl.resetT();
  }
  // grue portique
  const cx = 30 + r() * 60; const Y: RGB = [0.9, 0.55, 0.1];
  for (const a of [-5, 5]) for (const b of [24, 34]) c.pl.box(cx + a, 14, b, 1, 28, 1, Y);
  c.pl.box(cx, 28.5, 29, 12, 1.2, 14, Y); c.pl.box(cx, 28.5, 8, 3, 2, 52, [0.85, 0.5, 0.1]); c.pl.box(cx, 30.2, 29, 4, 2.4, 5, [0.5, 0.5, 0.5]);
  c.neon.r.box(cx, 31.6, 29, 0.5, 0.5, 0.5, [1, 1, 1]);
  col(c, cx - 5.5, 23.5, cx + 5.5, 24.5); col(c, cx - 5.5, 33.5, cx + 5.5, 34.5);
  // piles de conteneurs
  for (let b = 0; b < 4; b++) for (let a = 0; a < 3; a++) {
    if (r() < 0.15) continue; const lv = 1 + Math.floor(r() * 4); const x = 14 + a * 34 + r() * 3, z = 52 + b * 16;
    if (i === 3 && z > 60 && z < 100 && x > 20 && x < 90) continue;
    for (let l = 0; l < lv; l++) { container(c, x, l * 2.6, z, true, pick(r, CONT)); container(c, x + 12.2, l * 2.6, z, true, pick(r, CONT)); }
    col(c, x - 6, z - 1.3, x + 18.2, z + 1.3);
  }
  if (i === 3) { fbox(c, 36, 68, 34, 20, 0, 10, 1, [0.9, 0.95, 1], [0.35, 0.35, 0.37], 0.1); col(c, 36, 68, 70, 88); c.neon.c.box(53, 8.6, 67.8, 14, 1.2, 0.25, [1, 1, 1]); c.pl.box(53, 3.4, 66.5, 12, 0.2, 3, [0.15, 0.4, 0.55]); }
}

function highwayCell(c: Ctx, r: Rnd) {
  const { pl } = c;
  pl.flat(16, 16, 120, 27.5, 0.0, GRASS);
  pl.flat(0, 60.5, 120, 120, 0.0, [0.2, 0.36, 0.16]);
  pl.flat(0, 27.5, 120, 60.5, 0, ASPH);
  pl.flat(16, 0, 120, 16, 0, ASPH);
  pl.flat(0, 16, 16, 27.5, 0, ASPH);
  if (!c.detail) return;
  const ly = 0.04;
  pl.flat(22, 7.65, 114, 7.85, ly, YEL); pl.flat(22, 8.15, 114, 8.35, ly, YEL);
  pl.flat(0, 30.3, 120, 30.5, ly, WHT); pl.flat(0, 57.7, 120, 57.9, ly, WHT);
  for (let x = 0; x < 120; x += 9) for (const z of [34.5, 38.5, 49.5, 53.5]) pl.flat(x, z - 0.08, x + 3.5, z + 0.08, ly, WHT);
  pl.flat(0, 43.2, 120, 43.35, ly, YEL); pl.flat(0, 44.65, 120, 44.8, ly, YEL);
  pl.box(60, 0.45, 44, 120, 0.9, 1.2, [0.62, 0.62, 0.62]); col(c, 0, 43.4, 120, 44.6);
  pl.box(68.5, 0.38, 27.2, 103, 0.3, 0.14, [0.7, 0.72, 0.75]); col(c, 17, 27.1, 120, 27.4);
  pl.box(60, 0.38, 60.8, 120, 0.3, 0.14, [0.7, 0.72, 0.75]); col(c, 0, 60.7, 120, 61);
  for (let x = 17; x < 120; x += 4) { pl.box(x, 0.3, 27.2, 0.1, 0.6, 0.1, [0.4, 0.4, 0.42]); }
  for (let x = 0; x < 120; x += 4) { pl.box(x, 0.3, 60.8, 0.1, 0.6, 0.1, [0.4, 0.4, 0.42]); }
  for (let k = 0; k < 3; k++) {
    const x = 20 + k * 40;
    pl.cyl(x, 5.5, 44, 0.14, 0.1, 11, 6, [0.3, 0.3, 0.33]); pl.box(x, 11, 40.5, 0.12, 0.12, 7, [0.3, 0.3, 0.33]); pl.box(x, 11, 47.5, 0.12, 0.12, 7, [0.3, 0.3, 0.33]);
    c.lamp.box(x, 10.8, 37.5, 0.5, 0.14, 1, [1, 1, 1]); c.lamp.box(x, 10.8, 50.5, 0.5, 0.14, 1, [1, 1, 1]);
    c.glow.flat(x - 4.5, 33, x + 4.5, 42, 0.1, [1, 1, 1]); c.glow.flat(x - 4.5, 46.5, x + 4.5, 55.5, 0.1, [1, 1, 1]);
    col(c, x - 0.2, 43.8, x + 0.2, 44.2);
  }
  // portique de signalisation
  pl.box(60, 7.8, 26.2, 0.7, 15.6, 0.7, [0.45, 0.45, 0.48]); pl.box(60, 7.8, 61.8, 0.7, 15.6, 0.7, [0.45, 0.45, 0.48]); pl.box(60, 7.2, 44, 0.5, 0.7, 35.6, [0.45, 0.45, 0.48]);
  c.neon.g.box(60, 6.2, 35, 0.15, 2.2, 8, [1, 1, 1]); c.neon.g.box(60, 6.2, 53, 0.15, 2.2, 8, [1, 1, 1]);
  col(c, 59.6, 25.8, 60.4, 26.6); col(c, 59.6, 61.4, 60.4, 62.2);
  for (let k = 0; k < 26; k++) { const x = r() * 120, z = 64 + r() * 52; tree(c, x, z, r, 1); }
  for (let k = 0; k < 6; k++) { const x = 20 + r() * 100, z = 17 + r() * 8; tree(c, x, z, r, r() < 0.5 ? 1 : 0); }
}

// ---------------------------------------------------------------------------------- assemblage
export function buildChunk(scene: Scene, mats: Mats, i: number, j: number, lod: number): BuiltChunk {
  const ox = i * CELL, oz = j * CELL; const dist = district(i, j);
  const nb = () => new GeoBatch().base(ox, oz);
  const c: Ctx = {
    pl: nb(), fa: [nb(), nb(), nb(), nb(), nb()], neon: { c: nb(), m: nb(), o: nb(), g: nb(), r: nb(), w: nb() },
    sNS: nb(), sEW: nb(), lamp: nb(), glow: nb(), cols: [], ox, oz, detail: lod === 0, i, j,
  };
  const r = mulberry32(hash2(i, j, 9));
  roads(c, j);
  if (dist === 'highway') highwayCell(c, r);
  else {
    if (dist !== 'beach' && dist !== 'port') {
      c.pl.box(68, 0.07, 68, 104, 0.14, 104, SW, { noBottom: true });
      const base: RGB = dist === 'industrial' ? [0.45, 0.45, 0.46] : dist === 'downtown' ? [0.62, 0.62, 0.64] : dist === 'park' ? GRASS : [0.5, 0.5, 0.5];
      c.pl.flat(20, 20, 116, 116, 0.15, dist === 'residential' ? [0.45, 0.5, 0.4] : base);
    }
    if (dist === 'park') parkCell(c, r);
    else if (dist === 'beach') beachCell(c, i, r);
    else if (dist === 'port') portCell(c, i, r);
    if (dist === 'beach' && i === -1) { /* café géré dans beachCell */ }
    const lots = planLots(i, j, dist);
    for (const l of lots) buildLot(c, l);
    if (i === -3 && j === -1) garage(c);
    furniture(c, dist, r);
  }
  const meshes: Mesh[] = []; const nm = (k: string) => `c${i}_${j}_${k}`;
  const add = (b: GeoBatch, k: string, m: Parameters<GeoBatch['toMesh']>[2], shadow = false) => { const mesh = b.toMesh(nm(k), scene, m, { shadow }); if (mesh) meshes.push(mesh); };
  add(c.pl, 'pl', mats.plain, lod === 0);
  c.fa.forEach((b, s) => add(b, 'f' + s, mats.fa[s]));
  for (const k of Object.keys(c.neon)) add(c.neon[k], 'n' + k, mats.neon[k]);
  add(c.sNS, 'sn', mats.sigNS); add(c.sEW, 'se', mats.sigEW); add(c.lamp, 'lp', mats.lamp);
  const gm = c.glow.toMesh(nm('gl'), scene, mats.glow, {}); if (gm) { gm.alphaIndex = 5; meshes.push(gm); }
  return { meshes, cols: lod === 0 ? c.cols : [] };
}

function garage(c: Ctx) {
  const r = mulberry32(77);
  c.pl.flat(26, 20, 72, 60, 0.17, [0.4, 0.4, 0.42]);
  fbox(c, 30, 28, 34, 24, 0, 8, 1, [1, 0.82, 0.55], [0.3, 0.3, 0.33], 0.4); col(c, 30, 28, 64, 52);
  if (!c.detail) return;
  c.pl.box(47, 2.6, 27.85, 14.4, 5.2, 0.3, [0.12, 0.12, 0.14]);
  for (let k = 0; k < 8; k++) c.pl.box(47, 0.5 + k * 0.62, 27.65, 14, 0.06, 0.1, [0.3, 0.3, 0.33]);
  c.neon.o.box(47, 7, 27.7, 16, 1.1, 0.25, [1, 1, 1]); c.neon.r.box(47, 5.9, 27.7, 16, 0.2, 0.2, [1, 1, 1]);
  c.pl.box(47, 0.3, 24, 14, 0.1, 6, [0.3, 0.3, 0.32]);
  for (let k = 0; k < 3; k++) c.pl.cyl(35 + k * 1.2, 0.6, 26.2, 0.4, 0.4, 1.2, 8, pick(r, [[0.7, 0.1, 0.1], [0.1, 0.2, 0.6], [0.3, 0.3, 0.3]] as RGB[]));
  for (let k = 0; k < 4; k++) c.pl.cyl(62, 0.2 + k * 0.4, 26, 0.5, 0.5, 0.3, 8, [0.05, 0.05, 0.06]);
  col(c, 34, 25, 38, 28);
}
