// Générateur de géométrie par lots : toute la ville d'un quartier est fusionnée en quelques meshes
// (un par matériau) pour minimiser les draw calls sur iPad.
import { Mesh, VertexData, type Scene, type Material } from './babylon';
import type { RGB, V3 } from './util';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export interface QuadOpts { hint?: V3; center?: V3; norms?: V3[]; uv?: [number, number][]; }

export class GeoBatch {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; ix: number[] = [];
  bx = 0; bz = 0; ox = 0; oy = 0; oz = 0; cs = 1; sn = 0;
  base(x: number, z: number) { this.bx = x; this.bz = z; return this; }
  setT(x: number, y: number, z: number, rot = 0) { this.ox = x; this.oy = y; this.oz = z; this.cs = Math.cos(rot); this.sn = Math.sin(rot); return this; }
  resetT() { return this.setT(0, 0, 0, 0); }
  get empty() { return this.ix.length === 0; }

  private tp(v: V3): V3 {
    return [v[0] * this.cs + v[2] * this.sn + this.ox + this.bx, v[1] + this.oy, -v[0] * this.sn + v[2] * this.cs + this.oz + this.bz];
  }
  private tn(v: V3): V3 { return [v[0] * this.cs + v[2] * this.sn, v[1], -v[0] * this.sn + v[2] * this.cs]; }

  quad(a: V3, b: V3, c: V3, d: V3, col: RGB, o: QuadOpts = {}) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (!isFinite(n[0]) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) n = norm(cross(sub(c, a), sub(d, a)));
    let hint = o.hint;
    if (!hint && o.center) hint = sub([(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4], o.center);
    if (!hint && o.norms) hint = o.norms[0];
    let flip = false;
    if (hint && dot(n, hint) < 0) { flip = true; n = [-n[0], -n[1], -n[2]]; }
    const vs = [a, b, c, d];
    const ns = o.norms ?? [n, n, n, n];
    const base = this.p.length / 3;
    for (let k = 0; k < 4; k++) {
      const wp = this.tp(vs[k]); const wn = this.tn(ns[k]);
      this.p.push(wp[0], wp[1], wp[2]); this.n.push(wn[0], wn[1], wn[2]);
      this.c.push(col[0], col[1], col[2], 1);
      if (o.uv) this.u.push(o.uv[k][0], o.uv[k][1]);
      else {
        const nn = this.tn(n);
        if (Math.abs(nn[1]) > 0.5) this.u.push(wp[0] / 6, wp[2] / 6);
        else this.u.push((Math.abs(nn[0]) > Math.abs(nn[2]) ? wp[2] : wp[0]) / 6, wp[1] / 6);
      }
    }
    if (!flip) this.ix.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  both(a: V3, b: V3, c: V3, d: V3, col: RGB, o: QuadOpts = {}) {
    this.quad(a, b, c, d, col, { ...o, hint: [0, 1, 0] });
    this.quad(a, b, c, d, col, { ...o, hint: [0, -1, 0] });
  }
  tri(a: V3, b: V3, c: V3, col: RGB, center?: V3) { this.quad(a, b, c, c, col, { center }); }

  /** Boîte alignée sur le repère local (x0..x1 etc. centrés par cx,cy,cz). */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, col: RGB, o: { top?: RGB; noBottom?: boolean; noTop?: boolean } = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const tc = o.top ?? col;
    if (!o.noTop) this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], tc, { hint: [0, 1, 0] });
    if (!o.noBottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, { hint: [0, -1, 0] });
    this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], col, { hint: [0, 0, -1] });
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, { hint: [0, 0, 1] });
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, { hint: [-1, 0, 0] });
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, { hint: [1, 0, 0] });
  }
  /** Rectangle horizontal. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, col: RGB, up = true) {
    this.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], col, { hint: [0, up ? 1 : -1, 0] });
  }
  /** Cylindre / cône (axis y, x ou z). */
  cyl(cx: number, cy: number, cz: number, r0: number, r1: number, h: number, seg: number, col: RGB, o: { axis?: 'x' | 'y' | 'z'; cap?: boolean; capCol?: RGB; smooth?: boolean } = {}) {
    const axis = o.axis ?? 'y';
    const map = (x: number, y: number, z: number): V3 => (axis === 'y' ? [cx + x, cy + y, cz + z] : axis === 'x' ? [cx + y, cy + x, cz + z] : [cx + x, cy + z, cz + y]);
    const mapN = (x: number, y: number, z: number): V3 => (axis === 'y' ? [x, y, z] : axis === 'x' ? [y, x, z] : [x, z, y]);
    const smoothN = o.smooth !== false;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const slope = (r0 - r1) / h;
      const n0 = norm(mapN(c0, slope, s0)), n1 = norm(mapN(c1, slope, s1));
      const am = (a0 + a1) / 2; const nm = norm(mapN(Math.cos(am), slope, Math.sin(am)));
      const A = map(c0 * r0, -h / 2, s0 * r0), B = map(c1 * r0, -h / 2, s1 * r0), C = map(c1 * r1, h / 2, s1 * r1), D = map(c0 * r1, h / 2, s0 * r1);
      this.quad(A, B, C, D, col, { norms: smoothN ? [n0, n1, n1, n0] : [nm, nm, nm, nm], hint: nm });
      if (o.cap !== false) {
        const cc = o.capCol ?? col;
        if (r1 > 0.001) this.quad(map(0, h / 2, 0), map(c0 * r1, h / 2, s0 * r1), map(c1 * r1, h / 2, s1 * r1), map(c1 * r1, h / 2, s1 * r1), cc, { hint: mapN(0, 1, 0) });
        if (r0 > 0.001) this.quad(map(0, -h / 2, 0), map(c1 * r0, -h / 2, s1 * r0), map(c0 * r0, -h / 2, s0 * r0), map(c0 * r0, -h / 2, s0 * r0), cc, { hint: mapN(0, -1, 0) });
      }
    }
  }
  sphere(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seg: number, rings: number, col: RGB, jitter = 0, rnd?: () => number) {
    const pt = (a: number, b: number): { p: V3; n: V3 } => {
      const y = Math.cos(b), r = Math.sin(b);
      let k = 1; if (jitter && rnd) k = 1 + (rnd() - 0.5) * jitter;
      const nx = Math.cos(a) * r, nz = Math.sin(a) * r;
      return { p: [cx + nx * rx * k, cy + y * ry * k, cz + nz * rz * k], n: [nx / rx, y / ry, nz / rz] };
    };
    const grid: { p: V3; n: V3 }[][] = [];
    for (let r = 0; r <= rings; r++) { const row = []; for (let s = 0; s < seg; s++) row.push(pt((s / seg) * Math.PI * 2, (r / rings) * Math.PI)); grid.push(row); }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
      const s2 = (s + 1) % seg;
      const a = grid[r][s], b = grid[r][s2], c = grid[r + 1][s2], d = grid[r + 1][s];
      const nn = [a.n, b.n, c.n, d.n].map((v) => norm(v)) as V3[];
      this.quad(a.p, b.p, c.p, d.p, col, { norms: nn, hint: nn[0] });
    }
  }
  /** Toit à deux pans. ridgeX = faîtage orienté selon x. */
  gable(x0: number, z0: number, x1: number, z1: number, yBase: number, yTop: number, col: RGB, ridgeX: boolean, over = 0.4, gcol?: RGB) {
    x0 -= over; z0 -= over; x1 += over; z1 += over;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; const ctr: V3 = [mx, (yBase + yTop) / 2 - 0.5, mz];
    if (ridgeX) {
      this.quad([x0, yBase, z0], [x0, yTop, mz], [x1, yTop, mz], [x1, yBase, z0], col, { center: ctr });
      this.quad([x0, yBase, z1], [x1, yBase, z1], [x1, yTop, mz], [x0, yTop, mz], col, { center: ctr });
      this.tri([x0, yBase, z0], [x0, yBase, z1], [x0, yTop, mz], gcol ?? col, ctr);
      this.tri([x1, yBase, z0], [x1, yTop, mz], [x1, yBase, z1], gcol ?? col, ctr);
    } else {
      this.quad([x0, yBase, z0], [x0, yBase, z1], [mx, yTop, z1], [mx, yTop, z0], col, { center: ctr });
      this.quad([x1, yBase, z0], [mx, yTop, z0], [mx, yTop, z1], [x1, yBase, z1], col, { center: ctr });
      this.tri([x0, yBase, z0], [mx, yTop, z0], [x1, yBase, z0], gcol ?? col, ctr);
      this.tri([x0, yBase, z1], [x1, yBase, z1], [mx, yTop, z1], gcol ?? col, ctr);
    }
  }
  /** Poutre inclinée entre deux points (section tx × tz). */
  beam(a: V3, b: V3, tx: number, tz: number, col: RGB) {
    const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const A = o.map(([sx, sz]) => [a[0] + sx * tx / 2, a[1], a[2] + sz * tz / 2] as V3);
    const B = o.map(([sx, sz]) => [b[0] + sx * tx / 2, b[1], b[2] + sz * tz / 2] as V3);
    const ctr: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; this.quad(A[k], A[k2], B[k2], B[k], col, { center: ctr }); }
    this.quad(A[0], A[1], A[2], A[3], col, { center: ctr });
    this.quad(B[0], B[1], B[2], B[3], col, { center: ctr });
  }
  /** Loft : sections successives {z,y0,y1,w0,w1} (voitures). */
  loft(st: { z: number; y0: number; y1: number; w0: number; w1: number }[], top: (i: number) => RGB, side: RGB, o: { bottom?: RGB; cap?: RGB } = {}) {
    const n = st.length;
    for (let i = 0; i < n - 1; i++) {
      const a = st[i], b = st[i + 1];
      this.quad([-a.w1, a.y1, a.z], [a.w1, a.y1, a.z], [b.w1, b.y1, b.z], [-b.w1, b.y1, b.z], top(i), { hint: [0, 1, 0] });
      this.quad([a.w0, a.y0, a.z], [a.w1, a.y1, a.z], [b.w1, b.y1, b.z], [b.w0, b.y0, b.z], side, { hint: [1, 0, 0] });
      this.quad([-a.w0, a.y0, a.z], [-b.w0, b.y0, b.z], [-b.w1, b.y1, b.z], [-a.w1, a.y1, a.z], side, { hint: [-1, 0, 0] });
      if (o.bottom) this.quad([-a.w0, a.y0, a.z], [a.w0, a.y0, a.z], [b.w0, b.y0, b.z], [-b.w0, b.y0, b.z], o.bottom, { hint: [0, -1, 0] });
    }
    const f = st[n - 1], r = st[0]; const cc = o.cap ?? side;
    this.quad([-f.w0, f.y0, f.z], [f.w0, f.y0, f.z], [f.w1, f.y1, f.z], [-f.w1, f.y1, f.z], cc, { hint: [0, 0, 1] });
    this.quad([-r.w0, r.y0, r.z], [r.w0, r.y0, r.z], [r.w1, r.y1, r.z], [-r.w1, r.y1, r.z], cc, { hint: [0, 0, -1] });
  }

  toMesh(name: string, scene: Scene, mat: Material, opts: { freeze?: boolean; shadow?: boolean } = {}): Mesh | null {
    if (this.ix.length === 0) return null;
    const m = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = this.p; vd.normals = this.n; vd.uvs = this.u; vd.colors = this.c; vd.indices = this.ix;
    vd.applyToMesh(m, false);
    m.material = mat;
    m.isPickable = false;
    m.receiveShadows = !!opts.shadow;
    if (opts.freeze !== false) { m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; }
    return m;
  }
}
