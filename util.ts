// Utilitaires partagés : constantes de la ville, maths, bruit pseudo-aléatoire, quartiers.
export type V3 = [number, number, number];
export type RGB = [number, number, number];
export interface Vec2 { x: number; z: number }

export const CELL = 120; // taille d'une cellule (quartier chargé indépendamment)
export const ROAD = 16;
export const HALF = 8;
export const LANE = 4;
export const I_MIN = -6, I_MAX = 5, J_MIN = -5, J_MAX = 6;
export const TJ_MIN = -4; // première rangée d'intersections (la rangée -5 est la plage/port)
export const HW_ROW = 6; // rangée de l'autoroute
export const HW_Z = HW_ROW * CELL; // origine z de la rangée autoroute
export const BOUNDS = { minX: I_MIN * CELL + 6, maxX: (I_MAX + 1) * CELL - 6, minZ: J_MIN * CELL + 26, maxZ: HW_Z + 112 };

export const DIRS: Vec2[] = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];

export function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(i: number, j: number, s = 0): number {
  let h = Math.imul((i * 374761393 + j * 668265263 + s * 982451653) | 0, 1274126177);
  h ^= h >>> 13; h = Math.imul(h, 1103515245); h ^= h >>> 16;
  return h >>> 0;
}
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const damp = (cur: number, target: number, rate: number, dt: number) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export function wrapAngle(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
export function lerpAngle(a: number, b: number, t: number) { return a + wrapAngle(b - a) * t; }
export const cellOf = (v: number) => Math.floor(v / CELL);
export const nodePos = (i: number, j: number): Vec2 => ({ x: i * CELL + HALF, z: j * CELL + HALF });
export const loc = (i: number, j: number, lx: number, lz: number): Vec2 => ({ x: i * CELL + lx, z: j * CELL + lz });
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export type District = 'downtown' | 'commercial' | 'residential' | 'industrial' | 'port' | 'beach' | 'highway' | 'park';

export function district(i: number, j: number): District {
  if (j === HW_ROW) return 'highway';
  if (j === J_MIN) return i >= 2 ? 'port' : 'beach';
  if (i === -3 && j === -1) return 'residential'; // garage
  if (i === 0 && j === 1) return 'downtown'; // tour Vane
  if (i >= 3 && j <= 1) return 'industrial';
  if (i >= 3) return 'residential';
  if (i <= -3) return hash2(i, j, 5) % 6 === 0 ? 'park' : 'residential';
  if (i >= -1 && i <= 1 && j >= 0 && j <= 3) return 'downtown';
  if (hash2(i, j, 7) % 8 === 0) return 'park';
  return 'commercial';
}
export const DISTRICT_NAMES: Record<District, string> = {
  downtown: 'Centre-ville', commercial: 'Quartier commerçant', residential: 'Quartier résidentiel',
  industrial: 'Zone industrielle', port: 'Port de Neo Vice', beach: 'Plage de Marea', highway: 'Autoroute A1', park: 'Parc',
};

// Lieux clés de l'histoire
export const LOCS = {
  garage: loc(-3, -1, 47, 23),
  lola: loc(-3, -1, 52, 22),
  carSpawn: loc(-3, -1, 24, 23.5),
  cafe: loc(-1, -5, 60, 62),
  port: loc(3, -5, 52, 62),
  warehouse: loc(4, -2, 60, 22),
  hwStart: { x: -560, z: HW_Z + 40.5 },
  tower: loc(0, 1, 60, 22),
  quay: loc(4, -5, 80, 40),
};

// Signalisation tricolore (cycle partagé)
export type Light = 'g' | 'y' | 'r';
export function signalState(t: number): { ns: Light; ew: Light } {
  const c = t % 32;
  if (c < 12) return { ns: 'g', ew: 'r' };
  if (c < 14) return { ns: 'y', ew: 'r' };
  if (c < 16) return { ns: 'r', ew: 'r' };
  if (c < 28) return { ns: 'r', ew: 'g' };
  if (c < 30) return { ns: 'r', ew: 'y' };
  return { ns: 'r', ew: 'r' };
}

export function hex(h: string): RGB {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function fmtTime(h: number) {
  const hh = Math.floor(h) % 24; const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}
