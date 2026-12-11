import { Mesh, MeshBuilder, type Scene } from './babylon';
import { buildChunk, type Box } from './city';
import type { Mats } from './materials';
import { CELL, I_MAX, I_MIN, J_MAX, J_MIN, cellOf } from './util';

interface Chunk { key: string; i: number; j: number; lod: number; meshes: Mesh[]; cols: Box[] }
interface Job { i: number; j: number; lod: number; d: number }

/** Monde ouvert découpé en cellules chargées/déchargées progressivement autour du joueur, avec LOD. */
export class World {
  chunks = new Map<string, Chunk>();
  r0 = 2; r1 = 4; sea: Mesh; cooldown = 0; builtCount = 0;
  private queue: Job[] = [];

  constructor(private scene: Scene, private mats: Mats) {
    this.sea = MeshBuilder.CreateGround('sea', { width: 9000, height: 9000, subdivisions: 1 }, scene);
    this.sea.position.y = -0.6; this.sea.material = mats.water; this.sea.isPickable = false; this.sea.freezeWorldMatrix();
  }

  private key(i: number, j: number) { return i + ',' + j; }
  private ok(i: number, j: number) { return i >= I_MIN && i <= I_MAX && j >= J_MIN && j <= J_MAX; }

  setRadius(r0: number, r1: number) { this.r0 = r0; this.r1 = r1; }

  private plan(px: number, pz: number) {
    const ci = cellOf(px), cj = cellOf(pz); const want = new Map<string, Job>();
    const loadRadius = this.r1 + 1;\n    for (let di = -loadRadius; di <= loadRadius; di++) for (let dj = -loadRadius; dj <= loadRadius; dj++) {
      const i = ci + di, j = cj + dj; if (!this.ok(i, j)) continue;
      const d = Math.max(Math.abs(di), Math.abs(dj)); const dd = Math.hypot(di, dj);
      want.set(this.key(i, j), { i, j, lod: d <= this.r0 ? 0 : 1, d: dd });
    }
    for (const [k, ch] of this.chunks) {\n      const distance = Math.max(Math.abs(ch.i - ci), Math.abs(ch.j - cj));\n      if (distance > this.r1 + 2) { this.free(ch); this.chunks.delete(k); }\n    }
    this.queue = [];
    for (const [k, w] of want) { const ch = this.chunks.get(k); if (!ch || ch.lod !== w.lod) this.queue.push(w); }
    this.queue.sort((a, b) => a.lod - b.lod || a.d - b.d);
  }

  private free(ch: Chunk) { for (const m of ch.meshes) m.dispose(true, false); ch.meshes.length = 0; }

  private build(job: Job) {
    const k = this.key(job.i, job.j); const old = this.chunks.get(k);
    const b = buildChunk(this.scene, this.mats, job.i, job.j, job.lod);
    if (old) this.free(old);
    this.chunks.set(k, { key: k, i: job.i, j: job.j, lod: job.lod, meshes: b.meshes, cols: b.cols });
    this.builtCount++;
  }

  private lastCell = '';
  update(px: number, pz: number, force = false) {
    const cell = cellOf(px) + ',' + cellOf(pz);
    if (cell !== this.lastCell || force) { this.lastCell = cell; this.plan(px, pz); }
    if (this.cooldown > 0) { this.cooldown--; return; }
    const job = this.queue.shift();
    if (job) { this.build(job); this.cooldown = 2; }
  }
  get pending() { return this.queue.length; }

  async preload(px: number, pz: number, onProgress: (p: number) => void) {
    this.lastCell = ''; this.plan(px, pz);
    const need = this.queue.filter((q) => q.d <= 1.5); const total = need.length;
    for (let n = 0; n < total; n++) {
      const job = this.queue.shift()!; this.build(job); onProgress((n + 1) / total);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  reset() { for (const ch of this.chunks.values()) this.free(ch); this.chunks.clear(); this.queue = []; this.lastCell = ''; }

  /** Boîtes de collision proches d'un cercle. */
  nearby(x: number, z: number, r: number, out: Box[]) {
    out.length = 0;
    const i0 = cellOf(x - r), i1 = cellOf(x + r), j0 = cellOf(z - r), j1 = cellOf(z + r);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const ch = this.chunks.get(this.key(i, j)); if (!ch) continue;
      for (const b of ch.cols) if (b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r) out.push(b);
    }
  }
  inside(x: number, z: number, margin = 0): boolean {
    const ch = this.chunks.get(this.key(cellOf(x), cellOf(z))); if (!ch) return false;
    for (const b of ch.cols) if (x > b.x0 - margin && x < b.x1 + margin && z > b.z0 - margin && z < b.z1 + margin) return true;
    return false;
  }
  dispose() { this.reset(); this.sea.dispose(); }
}
export { CELL };
