import type { Scene, ShadowGenerator } from './babylon';
import { makeHuman, randomLook, type Human } from './character';
import { loadHumanModel } from './human-model';
import type { Mats } from './materials';
import {
  CELL, DIRS, HALF, HW_ROW, HW_Z, I_MAX, I_MIN, J_MAX, TJ_MIN, cellOf, clamp, lerp, lerpAngle, mulberry32, signalState, type Vec2,
} from './util';
import { SPECS, TRAFFIC_COLORS, TRAFFIC_SPECS, makeCar, type CarModel } from './vehicles';

export interface Blocker { x: number; z: number; r: number }
export interface TCar {
  model: CarModel; pts: Vec2[]; cum: number[]; s: number; speed: number; cruise: number; entryS: number; axisNS: boolean;
  ni: number; nj: number; d: number; hw: boolean; x: number; z: number; h: number; dead: boolean; isTarget: boolean;
  goal?: Vec2; arrived: boolean; steer: number; wheelR: number; noSig: boolean;
}

const valid = (i: number, j: number) => i >= I_MIN && i <= I_MAX && j >= TJ_MIN && j <= J_MAX;
const right = (d: number) => DIRS[(d + 1) % 4];
const center = (i: number, j: number): Vec2 => ({ x: i * CELL + HALF, z: j * CELL + HALF });

export class Traffic {
  cars: TCar[] = []; max = 10; private spawnT = 0; private rnd = mulberry32(4242); time = 0;
  constructor(private scene: Scene, private mats: Mats, private has: (i: number, j: number) => boolean, _shadow: ShadowGenerator | null) { void _shadow; }

  /** Construit le trajet depuis la sortie de l'intersection (i,j) vers la direction d, puis choisit le virage suivant. */
  private path(car: Pick<TCar, 'goal'>, i: number, j: number, d: number): { pts: Vec2[]; entryS: number; ni: number; nj: number; nd: number } {
    const dv = DIRS[d], rv = right(d); const c0 = center(i, j); const ni = i + dv.x, nj = j + dv.z; const c1 = center(ni, nj);
    const pe: Vec2 = { x: c0.x + dv.x * HALF + rv.x * 4, z: c0.z + dv.z * HALF + rv.z * 4 };
    const pi: Vec2 = { x: c1.x - dv.x * HALF + rv.x * 4, z: c1.z - dv.z * HALF + rv.z * 4 };
    const opts: { d: number; w: number }[] = [];
    const tryD = (dd: number, w: number) => { const v = DIRS[dd]; if (valid(ni + v.x, nj + v.z)) opts.push({ d: dd, w }); };
    tryD(d, 6); tryD((d + 1) % 4, 2.2); if (opts.length === 0) tryD((d + 3) % 4, 1); if (opts.length === 0) tryD((d + 2) % 4, 1);
    let nd = opts[0]?.d ?? d;
    if (car.goal) { let best = 1e9; for (const o of [...opts, ...(() => { const l: { d: number; w: number }[] = []; const v = DIRS[(d + 3) % 4]; if (valid(ni + v.x, nj + v.z)) l.push({ d: (d + 3) % 4, w: 1 }); return l; })()]) { const v = DIRS[o.d]; const dd = Math.hypot(center(ni + v.x, nj + v.z).x - car.goal.x, center(ni + v.x, nj + v.z).z - car.goal.z); if (dd < best) { best = dd; nd = o.d; } } }
    else { let tot = 0; for (const o of opts) tot += o.w; let q = this.rnd() * tot; for (const o of opts) { q -= o.w; if (q <= 0) { nd = o.d; break; } } }
    const d2 = DIRS[nd], r2 = right(nd);
    const px: Vec2 = { x: c1.x + d2.x * HALF + r2.x * 4, z: c1.z + d2.z * HALF + r2.z * 4 };
    const pts: Vec2[] = [pe, pi];
    if (nd === d) pts.push(px);
    else { const cp: Vec2 = { x: c1.x + rv.x * 4 + r2.x * 4, z: c1.z + rv.z * 4 + r2.z * 4 }; for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; pts.push({ x: u * u * pi.x + 2 * u * t * cp.x + t * t * px.x, z: u * u * pi.z + 2 * u * t * cp.z + t * t * px.z }); } }
    const entryS = Math.hypot(pi.x - pe.x, pi.z - pe.z);
    return { pts, entryS, ni, nj, nd };
  }
  private cumulative(pts: Vec2[]) { const c = [0]; for (let k = 1; k < pts.length; k++) c.push(c[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z)); return c; }

  private mk(specId: string, color: string): CarModel {
    const m = makeCar(this.scene, this.mats, SPECS[specId], color, false, null, true); return m;
  }
  private sample(car: TCar, s: number): Vec2 {
    const { pts, cum } = car; if (s <= 0) return pts[0]; const L = cum[cum.length - 1]; if (s >= L) return pts[pts.length - 1];
    let k = 1; while (k < cum.length - 1 && cum[k] < s) k++;
    const t = (s - cum[k - 1]) / Math.max(0.001, cum[k] - cum[k - 1]);
    return { x: lerp(pts[k - 1].x, pts[k].x, t), z: lerp(pts[k - 1].z, pts[k].z, t) };
  }

  spawnAt(i: number, j: number, d: number, frac: number, opts: { spec?: string; color?: string; goal?: Vec2; target?: boolean; cruise?: number } = {}): TCar | null {
    if (!valid(i, j) || !valid(i + DIRS[d].x, j + DIRS[d].z)) return null;
    const specId = opts.spec ?? TRAFFIC_SPECS[Math.floor(this.rnd() * TRAFFIC_SPECS.length)];
    const color = opts.color ?? TRAFFIC_COLORS[Math.floor(this.rnd() * TRAFFIC_COLORS.length)];
    const base = { goal: opts.goal } as Pick<TCar, 'goal'>;
    const p = this.path(base, i, j, d);
    const model = this.mk(specId, SPECS[specId].taxi ? '#f2c200' : color);
    const car: TCar = {
      model, pts: p.pts, cum: this.cumulative(p.pts), s: 0, speed: 8, cruise: opts.cruise ?? 10 + this.rnd() * 5, entryS: p.entryS, axisNS: d === 0 || d === 2,
      ni: p.ni, nj: p.nj, d: p.nd, hw: false, x: 0, z: 0, h: 0, dead: false, isTarget: !!opts.target, goal: opts.goal, arrived: false, steer: 0, wheelR: SPECS[specId].wr, noSig: false,
    };
    car.s = this.cum0(car) * frac; const pos = this.sample(car, car.s); car.x = pos.x; car.z = pos.z;
    const a = this.sample(car, car.s + 1); car.h = Math.atan2(a.x - pos.x, a.z - pos.z);
    this.cars.push(car); return car;
  }
  private cum0(car: TCar) { return car.entryS; }

  spawnHighway(x: number, east: boolean) {
    const lanes = east ? [40.5, 36.5, 32.5] : [47.5, 51.5, 55.5]; const z = HW_Z + lanes[Math.floor(this.rnd() * 3)];
    const x0 = east ? I_MIN * CELL : (I_MAX + 1) * CELL, x1 = east ? (I_MAX + 1) * CELL : I_MIN * CELL;
    const spec = TRAFFIC_SPECS[Math.floor(this.rnd() * TRAFFIC_SPECS.length)];
    const model = this.mk(spec, TRAFFIC_COLORS[Math.floor(this.rnd() * TRAFFIC_COLORS.length)]);
    const pts = [{ x: x0, z }, { x: x1, z }];
    const car: TCar = { model, pts, cum: [0, Math.abs(x1 - x0)], s: Math.abs(x - x0), speed: 22, cruise: 22 + this.rnd() * 10, entryS: 1e9, axisNS: false, ni: 0, nj: 0, d: east ? 1 : 3, hw: true, x, z, h: east ? Math.PI / 2 : -Math.PI / 2, dead: false, isTarget: false, arrived: false, steer: 0, wheelR: SPECS[spec].wr, noSig: true };
    this.cars.push(car);
  }

  clearAll() { for (const c of this.cars) c.model.dispose(); this.cars.length = 0; }
  remove(car: TCar) { car.dead = true; }

  update(dt: number, px: number, pz: number, camFwd: Vec2, blockers: Blocker[]) {
    this.time += dt;
    const sig = signalState(this.time);
    // simulation
    for (const c of this.cars) {
      const hd = Math.atan2(Math.cos(c.h) * 0 + Math.sin(c.h), Math.cos(c.h));
      const fx = Math.sin(hd), fz = Math.cos(hd);
      let target = c.arrived ? 0 : c.cruise;
      const look = 7 + c.speed * 1.3;
      const check = (bx: number, bz: number, br: number) => {
        const dx = bx - c.x, dz = bz - c.z; const along = dx * fx + dz * fz; if (along < 0 || along > look) return;
        const lat = Math.abs(dx * fz - dz * fx); if (lat > 1.8 + br * 0.5) return;
        const gap = along - br - 2.4; target = Math.min(target, Math.sqrt(Math.max(0, 2 * 6 * (gap - 2.5))));
      };
      for (const o of this.cars) if (o !== c) check(o.x, o.z, 1.2);
      for (const b of blockers) check(b.x, b.z, b.r);
      if (!c.hw && !c.noSig && c.s < c.entryS) {
        const light = c.axisNS ? sig.ns : sig.ew; const dstop = c.entryS - c.s - 6.2;
        if (light === 'r' || (light === 'y' && dstop > Math.max(4, c.speed * 0.9))) { if (dstop > -2.5) target = Math.min(target, Math.sqrt(Math.max(0, 2 * 4.5 * dstop))); }
      }
      if (c.s > c.entryS && !c.hw) target = Math.min(target, c.s < c.entryS + 3 ? 9 : 7.5);
      const acc = target > c.speed ? 3.2 : 9; c.speed += clamp(target - c.speed, -acc * dt, acc * dt); if (c.speed < 0.02 && target < 0.1) c.speed = 0;
      c.s += c.speed * dt;
      const L = c.cum[c.cum.length - 1];
      if (c.hw) { if (c.s >= L) c.dead = true; }
      else if (c.s >= L - 0.01 && !c.arrived) {
        const cn = center(c.ni, c.nj);
        if (c.goal && Math.hypot(cn.x - c.goal.x, cn.z - c.goal.z) < 40) { c.arrived = true; c.s = L; }
        else this.advance(c);
      }
      const pos = this.sample(c, c.s); const nx = this.sample(c, c.s + 1.5);
      const th = Math.atan2(nx.x - pos.x, nx.z - pos.z); const nh = lerpAngle(c.h, Math.hypot(nx.x - pos.x, nx.z - pos.z) > 0.05 ? th : c.h, Math.min(1, dt * 10));
      const dh = ((nh - c.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; c.steer = lerp(c.steer, c.speed > 0.5 ? clamp(Math.atan(dh / Math.max(dt, 0.001) * 2.7 / Math.max(c.speed, 1)), -0.5, 0.5) : 0, Math.min(1, dt * 8));
      c.h = nh; c.x = pos.x; c.z = pos.z;
    }
    // modèles
    for (const c of this.cars) {
      const m = c.model; m.root.position.set(c.x, 0, c.z); m.root.rotation.y = c.h;
      for (const w of m.wheels) { w.spin.rotation.x += (c.speed / c.wheelR) * dt; if (w.front) w.pivot.rotation.y = c.steer; }
    }
    // suppression / apparition
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k]; const dd = Math.hypot(c.x - px, c.z - pz);
      if (c.dead || (!c.isTarget && dd > 330)) { c.model.dispose(); this.cars.splice(k, 1); }
    }
    this.spawnT -= dt;
    const normal = this.cars.filter((c) => !c.isTarget).length;
    if (this.spawnT <= 0 && normal < this.max) {
      this.spawnT = 0.5;
      const pj = cellOf(pz);
      if (pj >= HW_ROW - 1 && this.rnd() < 0.4) {
        const east = this.rnd() < 0.5; const x = px + (this.rnd() - 0.5) * 500;
        if (Math.abs(x - px) > 120 && x > I_MIN * CELL + 30 && x < (I_MAX + 1) * CELL - 30 && !this.cars.some((o) => Math.hypot(o.x - x, o.z - HW_Z - 44) < 20 && o.hw)) this.spawnHighway(x, east);
      } else {
        const i = cellOf(px) + Math.floor(this.rnd() * 7) - 3, j = cellOf(pz) + Math.floor(this.rnd() * 7) - 3, d = Math.floor(this.rnd() * 4);
        if (valid(i, j) && this.has(i, j)) {
          const c = center(i, j); const dv = DIRS[d]; const frac = 0.3 + this.rnd() * 0.5;
          const sx = c.x + dv.x * (HALF + (CELL - ROADW) * frac) + right(d).x * 4, sz = c.z + dv.z * (HALF + (CELL - ROADW) * frac) + right(d).z * 4;
          const dd = Math.hypot(sx - px, sz - pz); const vx = (sx - px) / (dd || 1), vz = (sz - pz) / (dd || 1);
          const inView = vx * camFwd.x + vz * camFwd.z > 0.35 && dd < 230;
          if (dd > 100 && dd < 290 && !inView && !this.cars.some((o) => Math.hypot(o.x - sx, o.z - sz) < 12)) this.spawnAt(i, j, d, frac);
        }
      }
    }
  }
  /** Prolonge le trajet à l'intersection suivante. */
  private advance(c: TCar) {
    const p = this.path(c, c.ni, c.nj, c.d);
    c.pts = p.pts; c.cum = this.cumulative(p.pts); c.s = 0; c.entryS = p.entryS; c.axisNS = c.d === 0 || c.d === 2;
    c.ni = p.ni; c.nj = p.nj; c.d = p.nd;
  }
}
const ROADW = 16;

// ============================================================================ Piétons
interface Ped { human: Human; a: number; b: number; ta: number; tb: number; x: number; z: number; h: number; speed: number; phase: number; down: number; fall: number; dead: boolean }
const pedLine = (a: number) => { const i = Math.floor(a / 2); return i * CELL + (((a % 2) + 2) % 2 === 0 ? 18 : 118); };
const A_MIN = 2 * I_MIN, A_MAX = 2 * I_MAX + 1, B_MIN = 2 * TJ_MIN, B_MAX = 2 * HW_ROW;

export class Peds {
  list: Ped[] = []; max = 10; private rnd = mulberry32(777); private t = 0; private spawnT = 0;
  private modelFactory: Awaited<ReturnType<typeof loadHumanModel>> | null = null;
  readonly ready: Promise<void>;
  constructor(private scene: Scene, private mats: Mats, private has: (i: number, j: number) => boolean, private shadow: ShadowGenerator | null) {
    this.ready = loadHumanModel(scene).then((factory) => { this.modelFactory = factory; }).catch((error) => { console.warn('Modèle humain importé indisponible, retour aux PNJ procéduraux.', error); });
  }

  private spawnNear(px: number, pz: number, camFwd: Vec2) {
    const ca = Math.floor(px / CELL) * 2, cb = Math.floor(pz / CELL) * 2;
    const a = clamp(ca + Math.floor(this.rnd() * 11) - 5, A_MIN, A_MAX), b = clamp(cb + Math.floor(this.rnd() * 11) - 5, B_MIN, B_MAX);
    const x = pedLine(a), z = pedLine(b); const dd = Math.hypot(x - px, z - pz);
    if (dd < 30 || dd > 130 || !this.has(cellOf(x), cellOf(z))) return;
    const vx = (x - px) / dd, vz = (z - pz) / dd; if (vx * camFwd.x + vz * camFwd.z > 0.4 && dd < 90) return;
    const dirs: [number, number][] = []; if (a > A_MIN) dirs.push([-1, 0]); if (a < A_MAX) dirs.push([1, 0]); if (b > B_MIN) dirs.push([0, -1]); if (b < B_MAX) dirs.push([0, 1]);
    const [da, db] = dirs[Math.floor(this.rnd() * dirs.length)];
    const look = randomLook(this.rnd);
    const human = this.modelFactory ? this.modelFactory(look, this.shadow) : makeHuman(this.scene, this.mats, look, this.shadow);
    const p: Ped = { human, a, b, ta: a + da, tb: b + db, x, z, h: 0, speed: 1.1 + this.rnd() * 0.7, phase: this.rnd() * 6, down: 0, fall: 0, dead: false };
    this.list.push(p);
  }
  update(dt: number, px: number, pz: number, camFwd: Vec2) {
    this.t += dt; this.spawnT -= dt;
    if (this.spawnT <= 0 && this.list.length < this.max) { this.spawnT = 0.4; this.spawnNear(px, pz, camFwd); }
    for (let k = this.list.length - 1; k >= 0; k--) {
      const p = this.list[k]; const dd = Math.hypot(p.x - px, p.z - pz);
      if (dd > 170 || p.dead) { p.human.dispose(); this.list.splice(k, 1); continue; }
      if (p.down > 0) { p.down -= dt; p.fall = Math.min(1, p.fall + dt * 4); p.human.fall(p.fall); if (p.down <= 0) p.dead = true; }
      else if (dd < 140) {
        const tx = pedLine(p.ta), tz = pedLine(p.tb); const dx = tx - p.x, dz = tz - p.z; const dl = Math.hypot(dx, dz);
        if (dl < 0.3) {
          const pa = p.a, pb = p.b; p.a = p.ta; p.b = p.tb; const opts: [number, number][] = [];
          if (p.a > A_MIN) opts.push([-1, 0]); if (p.a < A_MAX) opts.push([1, 0]); if (p.b > B_MIN) opts.push([0, -1]); if (p.b < B_MAX) opts.push([0, 1]);
          const fwd = opts.filter((o) => !(p.a + o[0] === pa && p.b + o[1] === pb));
          const list = fwd.length ? fwd : opts;
          const pick = list[Math.floor(this.rnd() * list.length)]; p.ta = p.a + pick[0]; p.tb = p.b + pick[1];
        } else { p.x += (dx / dl) * p.speed * dt; p.z += (dz / dl) * p.speed * dt; p.h = lerpAngle(p.h, Math.atan2(dx, dz), Math.min(1, dt * 6)); }
        p.phase += dt * p.speed * 5.2; p.human.walk(p.phase, p.speed);
      }
      p.human.root.position.x = p.x; p.human.root.position.z = p.z; p.human.root.position.y = p.down > 0 ? p.human.root.position.y : 0.05; p.human.root.rotation.y = p.h;
    }
  }
  /** Renvoie vrai si un piéton est renversé. */
  hit(x: number, z: number, r: number, push: Vec2): number {
    let n = 0;
    for (const p of this.list) if (p.down <= 0 && Math.hypot(p.x - x, p.z - z) < r) { p.down = 4; p.x += push.x * 0.3; p.z += push.z * 0.3; n++; }
    return n;
  }
  clearAll() { for (const p of this.list) p.human.dispose(); this.list.length = 0; }
  blockers(out: Blocker[]) { for (const p of this.list) if (p.down <= 0) out.push({ x: p.x, z: p.z, r: 0.5 }); }
}
