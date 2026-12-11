import {
  Color3, Engine, FreeCamera, Mesh, MeshBuilder, Scene, ShadowGenerator, SpotLight, StandardMaterial, TransformNode, Vector3,
} from './babylon';
import { AudioSys } from './audio';
import { JAX_LOOK, CAR_COLORS, INTRO_SHOTS, MISSIONS, START_CASH, type Line, type Mission, type NpcDef, type Step } from './missions';
import { makeHuman, type Human, type Look } from './character';
import { loadHumanModel } from './human-model';
import { Mats } from './materials';
import { Sky, WEATHER_FR, type WeatherName } from './sky';
import { Peds, Traffic, type Blocker, type TCar } from './traffic';
import {
  BOUNDS, CELL, DISTRICT_NAMES, DIRS, LOCS, I_MAX, I_MIN, J_MAX, J_MIN, HW_Z, cellOf, clamp, damp, district, fmtTime, lerp, lerpAngle, smooth, type Vec2,
} from './util';
import { SPECS, makeCar, type CarModel, type CarSpec } from './vehicles';
import { World } from './world';
import type { Box } from './city';

export type Mode = 'loading' | 'title' | 'cinematic' | 'play' | 'dialogue' | 'pause' | 'garage';
export interface HudState {
  mode: Mode; loading: number; speed: number; gear: number; rpm: number; inCar: boolean; health: number; carHp: number; cash: number;
  clock: string; weather: string; place: string; objective: string; objDist: number | null; timer: number | null; prompt: string | null;
  dialogue: { who: string; text: string; i: number; n: number } | null; caption: { text: string; sub?: string; big?: boolean } | null;
  toast: string | null; quality: string; fps: number; cam: number; radio: boolean; lights: boolean; mission: string; hasSave: boolean;
  garage: { cars: { id: string; name: string; owned: boolean; hp: number; color: string }[]; cur: string; colors: string[]; cash: number } | null;
  cinematic: boolean; night: number; rain: number; stage: string;
}
export const input = { moveX: 0, moveY: 0, gas: 0, brake: 0, hand: false, sprint: false, horn: false, lookDX: 0, lookDY: 0 };

interface Veh {
  spec: CarSpec; model: CarModel; x: number; z: number; h: number; vx: number; vz: number; steer: number; hp: number; pitch: number; pitchV: number;
  roll: number; rollV: number; rpm: number; gear: number; lights: boolean; braking: boolean; skid: number; odo: number; aLong: number; vfPrev: number; id: string; spin: number;
}
interface Save { v: number; cash: number; mission: number; owned: string[]; colors: Record<string, string>; cur: string; hp: Record<string, number>; hour: number; upgrades: number; x: number; z: number; h: number; inCar: boolean; carX: number; carZ: number; carH: number; health: number }
interface Npc { def: NpcDef; human: Human }

const TIERS = [
  { ratio: 0.85, r0: 1, r1: 3, traffic: 5, peds: 5, shadow: false, name: 'Basse' },
  { ratio: 1.15, r0: 2, r1: 3, traffic: 9, peds: 9, shadow: true, name: 'Moyenne' },
  { ratio: 1.6, r0: 2, r1: 4, traffic: 14, peds: 14, shadow: true, name: 'Haute' },
];
const SAVE_KEY = 'vcr_save_v1';

function circleBox(b: Box, cx: number, cz: number, r: number) {
  const qx = clamp(cx, b.x0, b.x1), qz = clamp(cz, b.z0, b.z1); const dx = cx - qx, dz = cz - qz; const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 < 1e-8) {
    const l = cx - b.x0, rr = b.x1 - cx, t = cz - b.z0, bt = b.z1 - cz; const m = Math.min(l, rr, t, bt);
    if (m === l) return { nx: -1, nz: 0, pen: l + r }; if (m === rr) return { nx: 1, nz: 0, pen: rr + r };
    if (m === t) return { nx: 0, nz: -1, pen: t + r }; return { nx: 0, nz: 1, pen: bt + r };
  }
  const d = Math.sqrt(d2); return { nx: dx / d, nz: dz / d, pen: r - d };
}

export class Game {
  engine: Engine; scene: Scene; camera: FreeCamera; mats!: Mats; sky!: Sky; world!: World; traffic!: Traffic; peds!: Peds; audio = new AudioSys();
  shadow: ShadowGenerator | null = null; headSpot!: SpotLight;
  mode: Mode = 'loading'; stage = 'Initialisation'; loadP = 0;
  // joueur
  px = LOCS.garage.x; pz = LOCS.garage.z + 2; ph = 0; pvx = 0; pvz = 0; human!: Human; walkPhase = 0; health = 100; cash = START_CASH;
  veh: Veh | null = null; inCar = false; owned = new Set<string>(['vortex']); colors: Record<string, string> = {}; hpMap: Record<string, number> = {}; curCar = 'vortex'; upgrades = 0;
  // caméra
  camMode = 0; look = { yaw: 0, pitch: 0, last: -10 }; footYaw = 0; camH = 0; shake = 0; cinT = 0; camPos = new Vector3(); fovBase = 0.95;
  // hud
  onHud: (h: HudState) => void = () => {}; private hudT = 0; toast: string | null = null; private toastT = 0; caption: HudState['caption'] = null;
  dialogue: { lines: Line[]; i: number; done: () => void } | null = null; prompt: { text: string; act: () => void } | null = null;
  // missions
  progress = 0; ms: { state: 'none' | 'pending' | 'active'; step: number; timer: number | null; cp: number; failT: number; target: TCar | null; auto: number } = { state: 'none', step: -1, timer: null, cp: 0, failT: 0, target: null, auto: 0 };
  npcs: Npc[] = []; private humanModelFactory: Awaited<ReturnType<typeof loadHumanModel>> | null = null; marker: TransformNode; markerMat: StandardMaterial; marker2: Mesh; objective = ''; objPos: Vec2 | null = null; objR = 10;
  // système
  tier = 1; auto = true; maxTier = 2; private fpsAcc = 0; private fpsN = 0; private lowT = 0; private highT = 0; fps = 60;
  time = 0; private nightT = 0; minimap: HTMLCanvasElement | null = null; private mmT = 0; private boxes: Box[] = []; private blockers: Blocker[] = [];
  keys = new Set<string>(); private pressed: Record<string, boolean> = {}; hasSave = false; started = false; private saveT = 0;
  edge = { interact: false, cam: false, lights: false };

  constructor(public canvas: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1;
    this.tier = 2;
    this.engine = new Engine(canvas, true, { powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(dpr, TIERS[this.tier].ratio));
    this.scene = new Scene(this.engine); this.scene.skipPointerMovePicking = true; this.scene.autoClear = true;
    this.camera = new FreeCamera('cam', new Vector3(0, 5, -10), this.scene); this.camera.minZ = 0.25; this.camera.maxZ = 2100; this.camera.fov = this.fovBase; this.camera.inputs.clear();
    this.marker = new TransformNode('marker', this.scene);
    this.markerMat = new StandardMaterial('markerM', this.scene); this.markerMat.diffuseColor = Color3.Black(); this.markerMat.emissiveColor = new Color3(1, 0.85, 0.1); this.markerMat.alpha = 0.3; this.markerMat.backFaceCulling = false; this.markerMat.disableLighting = true;
    const beam = MeshBuilder.CreateCylinder('beam', { diameter: 2, height: 60, tessellation: 16, cap: Mesh.NO_CAP }, this.scene); beam.material = this.markerMat; beam.parent = this.marker; beam.position.y = 30; beam.isPickable = false;
    const ring = MeshBuilder.CreateTorus('ring', { diameter: 2, thickness: 0.12, tessellation: 28 }, this.scene); ring.material = this.markerMat; ring.parent = this.marker; ring.position.y = 0.3; ring.isPickable = false;
    this.marker2 = MeshBuilder.CreateCylinder('beam2', { diameter: 1.4, height: 30, tessellation: 10, cap: Mesh.NO_CAP }, this.scene); this.marker2.material = this.markerMat; this.marker2.isPickable = false; this.marker2.setEnabled(false);
    this.marker.setEnabled(false);
    window.addEventListener('keydown', (e) => { this.keys.add(e.code); if (e.code === 'KeyE' || e.code === 'Enter') this.edge.interact = true; if (e.code === 'KeyC') this.edge.cam = true; if (e.code === 'KeyL') this.edge.lights = true; if (e.code === 'KeyR') this.toggleRadio(); if (e.code === 'Escape') this.togglePause(); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('resize', () => this.engine.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.saveGame(true); if (this.mode === 'play') this.mode = 'pause'; } });
    try { this.hasSave = !!localStorage.getItem(SAVE_KEY); } catch { this.hasSave = false; }
  }

  // ------------------------------------------------------------------------------------ initialisation
  async init() {
    const set = (s: string, p: number) => { this.stage = s; this.loadP = p; this.emitHud(true); return new Promise((r) => setTimeout(r, 16)); };
    await set('Textures procédurales', 0.05);
    this.mats = new Mats(this.scene, this.tier >= 1 ? 512 : 256);
    await set('Ciel et lumières', 0.15);
    this.sky = new Sky(this.scene);
    this.shadow = new ShadowGenerator(2048, this.sky.sun); this.shadow.usePercentageCloserFiltering = true; this.shadow.filteringQuality = ShadowGenerator.QUALITY_HIGH; this.shadow.bias = 0.00035; this.shadow.normalBias = 0.012; this.shadow.setDarkness(0.28);
    const sun = this.sky.sun; sun.autoUpdateExtends = false; sun.orthoLeft = -42; sun.orthoRight = 42; sun.orthoTop = 42; sun.orthoBottom = -42; sun.shadowMinZ = 1; sun.shadowMaxZ = 260;
    this.headSpot = new SpotLight('head', new Vector3(), new Vector3(0, 0, 1), 1.15, 8, this.scene); this.headSpot.intensity = 0; this.headSpot.range = 75; this.headSpot.diffuse = new Color3(1, 0.95, 0.8); this.headSpot.specular = new Color3(0.4, 0.4, 0.35);
    await set('Monde ouvert', 0.25);
    this.world = new World(this.scene, this.mats);
    const has = (i: number, j: number) => this.world.chunks.has(i + ',' + j);
    this.traffic = new Traffic(this.scene, this.mats, has, null); this.peds = new Peds(this.scene, this.mats, has, null);
    try { this.humanModelFactory = await loadHumanModel(this.scene); } catch (error) { console.warn('Modèle humain importé indisponible, personnage de secours activé.', error); }
    this.human = this.createHuman(JAX_LOOK, this.shadow); this.human.root.setEnabled(false);
    this.applyTier(this.tier);
    this.loadSave(false);
    const sx = this.px, sz = this.pz;
    await this.world.preload(sx, sz, (p) => { this.loadP = 0.3 + p * 0.6; this.stage = 'Quartiers de Neo Vice'; this.emitHud(true); });
    await set('Personnages 3D', 0.91);
    await this.peds.ready;
    await set('Véhicules', 0.95);
    this.spawnVeh(this.curCar, LOCS.carSpawn.x, LOCS.carSpawn.z, Math.PI / 2);
    this.camPos.set(LOCS.carSpawn.x + 8, 4, LOCS.carSpawn.z - 8);
    this.scene.onBeforeRenderObservable.add(() => this.frame());
    this.engine.runRenderLoop(() => this.scene.render());
    this.sky.hour = 17.4;
    this.mode = 'title'; this.loadP = 1; this.emitHud(true);
  }

  applyTier(t: number) {
    this.tier = t; const c = TIERS[t]; const dpr = window.devicePixelRatio || 1;
    this.engine.setHardwareScalingLevel(1 / Math.min(dpr, c.ratio));
    this.world?.setRadius(c.r0, c.r1); if (this.traffic) this.traffic.max = c.traffic; if (this.peds) this.peds.max = c.peds;
    if (this.sky) this.sky.sun.shadowEnabled = true;
    if (this.sky) this.sky.fogBase = c.r1 <= 3 ? 0.0052 : 0.0042;
  }
  setQuality(q: 'auto' | 0 | 1 | 2) { if (q === 'auto') { this.auto = true; } else { this.auto = false; this.applyTier(q); } this.maxTier = 2; }
  get qualityLabel() { return (this.auto ? 'Auto · ' : '') + TIERS[this.tier].name; }

  // ------------------------------------------------------------------------------------ véhicules
  spawnVeh(id: string, x: number, z: number, h: number) {
    if (this.veh) { this.veh.model.dispose(); this.veh = null; }
    const spec = SPECS[id]; const color = this.colors[id] ?? spec.color;
    const model = makeCar(this.scene, this.mats, spec, color, true, this.shadow, false);
    this.veh = { spec, model, x, z, h, vx: 0, vz: 0, steer: 0, hp: this.hpMap[id] ?? 100, pitch: 0, pitchV: 0, roll: 0, rollV: 0, rpm: 0.15, gear: 1, lights: false, braking: false, skid: 0, odo: 0, aLong: 0, vfPrev: 0, id, spin: 0 };
    this.curCar = id; this.syncVeh();
  }
  private syncVeh() {
    const v = this.veh!; const m = v.model;
    m.root.position.set(v.x, 0, v.z); m.root.rotation.y = v.h;
    m.body.rotation.x = v.pitch; m.body.rotation.z = v.roll;
    const damage = 1 - clamp(v.hp / 100, 0, 1);
    m.body.scaling.set(1 - damage * 0.018, 1 - damage * 0.045, 1 - damage * 0.025);
    m.paintMat.diffuseColor = Color3.FromHexString(this.colors[v.id] ?? v.spec.color).scale(1 - damage * 0.2);
    const sp = Math.hypot(v.vx, v.vz);
    const kmh = sp * 3.6;
    m.wheels.forEach((w, k) => {
      w.spin.rotation.x = v.spin; if (w.front) w.pivot.rotation.y = v.steer;
      const bump = 0.012 * Math.sin(v.odo * 7.3 + k * 2.1) * Math.min(1, sp / 15);
      const comp = (-v.pitch * w.z * 0.25) + (v.roll * w.x * 0.25);
      w.pivot.position.y = v.spec.wr + bump + clamp(comp, -0.06, 0.06);
    });
    if (m.steer) m.steer.rotation.z = -v.steer * 4.2;
    if (m.needleSpd) m.needleSpd.rotation.z = -(0.75 * Math.PI + clamp(kmh / 300, 0, 1) * 1.5 * Math.PI);
    if (m.needleRpm) m.needleRpm.rotation.z = -(0.75 * Math.PI + clamp(v.rpm, 0, 1) * 1.5 * Math.PI);
    m.setLights(v.lights, v.braking);
  }

  private drive(dt: number, steerIn: number, thr: number, brk: number, hand: boolean) {
    const v = this.veh!; const s = v.spec;
    const sh = Math.sin(v.h), ch = Math.cos(v.h);
    let vf = v.vx * sh + v.vz * ch;
    const condition = 0.08 + 0.92 * clamp(v.hp / 100, 0, 1); if (v.hp <= 0) { thr = 0; v.lights = false; } const maxV = s.maxSpeed * (1 + 0.08 * this.upgrades) * condition;
    let a = 0;
    if (thr > 0.02) { if (vf > -0.6) a += thr * s.accel * condition * (1 - Math.pow(Math.max(0, vf) / maxV, 1.7)); else a += s.brake; }
    v.braking = brk > 0.05 && vf > 0.5;
    if (brk > 0.02) { if (vf > 0.8) a -= brk * s.brake; else a -= brk * s.accel * 0.5 * (1 - Math.pow(Math.max(0, -vf) / (maxV * 0.25), 1.5)); }
    if (Math.abs(vf) > 0.2) a -= Math.sign(vf) * (0.4 + (thr < 0.02 ? 1.3 : 0) + (hand ? 7 : 0));
    const vfOld = vf; vf += a * dt; if (hand && Math.sign(vf) !== Math.sign(vfOld)) vf = 0;
    const maxSteer = s.steer / (1 + Math.pow(Math.abs(vf) / 24, 1.5));
    v.steer = lerp(v.steer, steerIn * maxSteer, Math.min(1, dt * 9));
    let yaw = (vf / s.wb) * Math.tan(v.steer);
    const lim = (hand ? 16 : 10 * (1 - this.sky.rain * 0.2)) / Math.max(Math.abs(vf), 5);
    yaw = clamp(yaw * (hand && Math.abs(vf) > 6 ? 1.35 : 1), -lim * (hand ? 1.4 : 1), lim * (hand ? 1.4 : 1));
    v.h += yaw * dt;
    const sh2 = Math.sin(v.h), ch2 = Math.cos(v.h);
    // recompose : la vitesse mondiale reste, la composante latérale est amortie (adhérence)
    const vfN = v.vx * sh2 + v.vz * ch2; let vl = v.vx * ch2 - v.vz * sh2;
    const grip = (hand ? 1.4 : s.grip * (1 - this.sky.rain * 0.22));
    vl *= Math.exp(-grip * dt);
    const fwdN = vf - vfN; // conserve l'accélération appliquée
    const vfF = vfN + fwdN;
    v.vx = sh2 * vfF + ch2 * vl; v.vz = ch2 * vfF - sh2 * vl;
    v.skid = clamp(Math.abs(vl) / 5, 0, 1) * (Math.abs(vfF) > 4 ? 1 : 0) + (hand && Math.abs(vfF) > 8 ? 0.5 : 0);
    v.x += v.vx * dt; v.z += v.vz * dt;
    v.spin += (vfF / s.wr) * dt; v.odo += Math.abs(vfF) * dt;
    // boîte de vitesses (rapports simulés)
    const sf = clamp(Math.abs(vfF) / maxV, 0, 1) * 6; const gear = Math.min(6, Math.floor(sf) + 1);
    if (gear !== v.gear) { v.gear = gear; v.rpm -= 0.2; }
    v.rpm = damp(v.rpm, 0.2 + 0.78 * (sf - Math.floor(Math.min(sf, 5.999))) * (gear < 6 ? 1 : 0.9) + thr * 0.06, 10, dt);
    // suspensions : ressort-amortisseur en tangage/roulis
    const aLong = (vfF - v.vfPrev) / Math.max(dt, 0.001); v.vfPrev = vfF; v.aLong = lerp(v.aLong, aLong, Math.min(1, dt * 8));
    const aLat = yaw * vfF;
    const pt = clamp(-v.aLong * 0.0075, -0.07, 0.07), rt = clamp(aLat * 0.007, -0.09, 0.09);
    v.pitchV += ((pt - v.pitch) * 90 - v.pitchV * 11) * dt; v.pitch += v.pitchV * dt;
    v.rollV += ((rt - v.roll) * 90 - v.rollV * 11) * dt; v.roll += v.rollV * dt;
    // collisions
    this.collideVeh(dt);
  }

  private collideVeh(dt: number) {
    const v = this.veh!; const s = v.spec; const r = s.hw * 0.98; const off = [-(s.L / 2 - r), 0, s.L / 2 - r];
    for (let pass = 0; pass < 2; pass++) {
      const sh = Math.sin(v.h), ch = Math.cos(v.h);
      this.world.nearby(v.x, v.z, s.L, this.boxes);
      for (const zo of off) {
        const cx = v.x + sh * zo, cz = v.z + ch * zo;
        for (const b of this.boxes) {
          const hit = circleBox(b, cx, cz, r); if (!hit) continue;
          this.impact(v, hit.nx, hit.nz, hit.pen, zo, 0, 0);
        }
        for (const t of this.traffic.cars) {
          if (Math.abs(t.x - v.x) > 8 || Math.abs(t.z - v.z) > 8) continue;
          const tsh = Math.sin(t.h), tch = Math.cos(t.h);
          for (const to of [-1.2, 1.2]) {
            const tx = t.x + tsh * to, tz = t.z + tch * to; const dx = cx - tx, dz = cz - tz; const d = Math.hypot(dx, dz); const rr = r + 0.95;
            if (d < rr && d > 0.001) this.impact(v, dx / d, dz / d, rr - d, zo, tsh * t.speed, tch * t.speed);
          }
        }
      }
    }
    // limites de la carte
    if (v.x < BOUNDS.minX || v.x > BOUNDS.maxX) { v.x = clamp(v.x, BOUNDS.minX, BOUNDS.maxX); v.vx *= -0.3; }
    if (v.z < BOUNDS.minZ || v.z > BOUNDS.maxZ) { v.z = clamp(v.z, BOUNDS.minZ, BOUNDS.maxZ); v.vz *= -0.3; }
    // piétons
    const sp = Math.hypot(v.vx, v.vz);
    if (sp > 3 && this.inCar) { const n = this.peds.hit(v.x + (v.vx / sp) * 2, v.z + (v.vz / sp) * 2, 1.5, { x: v.vx / sp, z: v.vz / sp }); if (n) { this.audio.thump(3); v.vx *= 0.95; v.vz *= 0.95; this.shake = 0.3; } }
    void dt;
  }
  private impact(v: Veh, nx: number, nz: number, pen: number, zo: number, ovx: number, ovz: number) {
    v.x += nx * pen; v.z += nz * pen;
    const rvx = v.vx - ovx, rvz = v.vz - ovz; const vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      v.vx -= 1.3 * vn * nx; v.vz -= 1.3 * vn * nz;
      const ch = Math.cos(v.h), sh = Math.sin(v.h); const nr = nx * ch - nz * sh;
      v.steer *= 0.7; void nr;
      const imp = -vn;
      if (imp > 3) { v.hp = Math.max(0, v.hp - (imp - 2.5) * 3.0); this.audio.thump(imp); this.shake = Math.min(1, imp / 18); if (this.inCar) this.hpMap[v.id] = v.hp; }
      v.vx *= 0.985; v.vz *= 0.985;
      v.vfPrev = v.vx * Math.sin(v.h) + v.vz * Math.cos(v.h);
      // couple : un impact à l'avant fait pivoter la voiture
      v.h += clamp(zo * nr * imp * 0.015, -0.3, 0.3);
    }
  }

  // ------------------------------------------------------------------------------------ joueur à pied
  private walk(dt: number, mx: number, my: number, sprint: boolean) {
    const mag = Math.min(1, Math.hypot(mx, my));
    const yaw = this.footYaw; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const dx = fx * my + fz * mx, dz = fz * my - fx * mx;
    const sp = mag > 0.05 ? (sprint ? 7.1 : 1.2 + mag * 3.2) : 0;
    const tvx = mag > 0.05 ? (dx / mag) * sp : 0, tvz = mag > 0.05 ? (dz / mag) * sp : 0;
    const response = mag > 0.05 ? 15 : 19; this.pvx = damp(this.pvx, tvx, response, dt); this.pvz = damp(this.pvz, tvz, response, dt);
    this.px += this.pvx * dt; this.pz += this.pvz * dt;
    const spd = Math.hypot(this.pvx, this.pvz);
    if (spd > 0.3) this.ph = lerpAngle(this.ph, Math.atan2(this.pvx, this.pvz), Math.min(1, dt * 12));
    // collisions
    this.world.nearby(this.px, this.pz, 1.5, this.boxes);
    for (const b of this.boxes) { const h = circleBox(b, this.px, this.pz, 0.4); if (h) { this.px += h.nx * h.pen; this.pz += h.nz * h.pen; } }
    for (const t of this.traffic.cars) {
      if (Math.abs(t.x - this.px) > 6 || Math.abs(t.z - this.pz) > 6) continue;
      const tsh = Math.sin(t.h), tch = Math.cos(t.h);
      for (const to of [-1.3, 1.3]) {
        const dx = this.px - (t.x + tsh * to), dz = this.pz - (t.z + tch * to); const d = Math.hypot(dx, dz);
        if (d < 1.25 && d > 0.001) {
          this.px += (dx / d) * (1.25 - d); this.pz += (dz / d) * (1.25 - d);
          if (t.speed > 3.5) { this.hurt(t.speed * 3.2); this.audio.thump(5); this.shake = 0.5; this.pvx += tsh * 4; this.pvz += tch * 4; }
        }
      }
    }
    if (this.veh) { // la voiture est un obstacle
      const v = this.veh; const sh = Math.sin(v.h), ch = Math.cos(v.h);
      for (const zo of [-1.4, 0, 1.4]) { const dx = this.px - (v.x + sh * zo), dz = this.pz - (v.z + ch * zo); const d = Math.hypot(dx, dz); if (d < 1.3 && d > 0.001) { this.px += (dx / d) * (1.3 - d); this.pz += (dz / d) * (1.3 - d); } }
    }
    this.px = clamp(this.px, BOUNDS.minX, BOUNDS.maxX); this.pz = clamp(this.pz, BOUNDS.minZ, BOUNDS.maxZ);
    this.walkPhase += dt * spd * 1.55; this.human.walk(this.walkPhase, spd);
    const hr = this.human.root; hr.position.set(this.px, 0.05, this.pz); hr.rotation.y = this.ph;
  }
  hurt(n: number) {
    this.health -= n;
    if (this.health <= 0) {
      this.health = 100; this.cash = Math.max(0, this.cash - 100); this.toastMsg('Hôpital de Neo Vice : −100 $');
      this.leaveCarQuiet(); this.px = LOCS.garage.x; this.pz = LOCS.garage.z + 3; this.world.update(this.px, this.pz, true);
    }
  }

  // ------------------------------------------------------------------------------------ interactions
  private enterCar() {
    if (!this.veh) return; this.inCar = true; this.human.root.setEnabled(false); this.audio.door();
    this.look.yaw = 0; this.look.pitch = 0; this.camH = this.veh.h; this.toastMsg(this.veh.spec.name);
  }
  private leaveCarQuiet() { this.inCar = false; this.human.root.setEnabled(true); }
  private exitCar() {
    const v = this.veh!; const rx = Math.cos(v.h), rz = -Math.sin(v.h);
    for (const side of [-2.1, 2.1, -3.4]) {
      const x = v.x + rx * side, z = v.z + rz * side;
      if (!this.world.inside(x, z, 0.5)) { this.px = x; this.pz = z; break; }
    }
    this.pvx = this.pvz = 0; this.ph = v.h; this.footYaw = v.h; this.inCar = false; this.human.root.setEnabled(true); this.audio.door();
  }
  private findPrompt() {
    this.prompt = null;
    const px = this.inCar && this.veh ? this.veh.x : this.px, pz = this.inCar && this.veh ? this.veh.z : this.pz;
    if (this.inCar) {
      const sp = this.veh ? Math.hypot(this.veh.vx, this.veh.vz) : 0;
      if (sp < 9) this.prompt = { text: 'Descendre', act: () => this.exitCar() };
      const g = Math.hypot(px - LOCS.garage.x, pz - LOCS.garage.z); if (g < 14 && sp < 6) this.prompt = { text: 'Garage Rivera', act: () => { this.exitCar(); this.openGarage(); } };
      return;
    }
    if (Math.hypot(px - LOCS.garage.x, pz - LOCS.garage.z) < 6.5) this.prompt = { text: 'Garage · Sauvegarde · Repos', act: () => this.openGarage() };
    else if (Math.hypot(px - LOCS.cafe.x, pz - LOCS.cafe.z) < 6) this.prompt = { text: 'Café Marea · Expresso (15 $)', act: () => { if (this.cash >= 15) { this.cash -= 15; this.health = Math.min(100, this.health + 40); this.toastMsg('Santé restaurée'); this.audio.blip(660); } else this.toastMsg('Pas assez d’argent'); } };
    if (this.veh && Math.hypot(this.px - this.veh.x, this.pz - this.veh.z) < 4.6) this.prompt = { text: `Monter — ${this.veh.spec.name}`, act: () => this.enterCar() };
  }
  interact() { if (this.mode === 'dialogue') { this.advance(); return; } if (this.mode !== 'play') return; this.prompt?.act(); }
  toggleCam() { if (this.inCar) { this.camMode = (this.camMode + 1) % 3; this.look.yaw = 0; this.look.pitch = 0; } }
  toggleLights() { if (this.veh) { this.pressed.manualL = true; this.veh.lights = !this.veh.lights; this.audio.blip(500, 0.06); } }
  toggleRadio() { this.audio.start(); this.audio.radio(!this.audio.radioOn); this.toastMsg(this.audio.radioOn ? 'Radio Neo FM' : 'Radio coupée'); }

  // garage
  openGarage() { this.mode = 'garage'; if (this.veh) { this.veh.vx = this.veh.vz = 0; } }
  closeGarage() { this.mode = 'play'; }
  garageRepair() { if (!this.veh) return; const cost = Math.round((100 - this.veh.hp) * 1.5); if (cost === 0) { this.toastMsg('Véhicule en parfait état'); return; } if (this.cash < cost) { this.toastMsg('Pas assez d’argent'); return; } this.cash -= cost; this.veh.hp = 100; this.hpMap[this.veh.id] = 100; this.toastMsg(`Réparé (−${cost} $)`); this.audio.blip(740); }
  garagePaint(hex: string) { if (!this.veh) return; this.colors[this.veh.id] = hex; this.veh.model.paintMat.diffuseColor = Color3.FromHexString(hex); this.audio.blip(620, 0.07); }
  garageSelect(id: string) {
    if (!this.owned.has(id)) return; this.hpMap[this.curCar] = this.veh?.hp ?? 100;
    const sx = LOCS.carSpawn.x, sz = LOCS.carSpawn.z; this.spawnVeh(id, sx, sz, Math.PI / 2); this.toastMsg(SPECS[id].name + ' sorti du garage'); this.audio.blip(800);
  }
  garageSleep() { this.sky.hour = 7.0; this.health = 100; this.saveGame(); this.toastMsg('Bonne nuit… 07:00 — Partie sauvegardée'); this.audio.blip(520, 0.3); }

  // ------------------------------------------------------------------------------------ dialogues
  openDialogue(lines: Line[], done: () => void) { this.dialogue = { lines, i: 0, done }; this.mode = 'dialogue'; this.audio.blip(900, 0.05); }
  advance() {
    const d = this.dialogue; if (!d) return; this.audio.blip(700, 0.04);
    d.i++; if (d.i >= d.lines.length) { this.dialogue = null; this.mode = 'play'; d.done(); }
  }

  // ------------------------------------------------------------------------------------ missions
  private mission(): Mission | null { return MISSIONS[this.progress] ?? null; }
  private createHuman(look: Look, shadow?: ShadowGenerator | null): Human {
    return this.humanModelFactory ? this.humanModelFactory(look, shadow) : makeHuman(this.scene, this.mats, look, shadow);
  }
  private clearNpcs() { for (const n of this.npcs) n.human.dispose(); this.npcs = []; }
  private spawnNpcs(m: Mission) {
    this.clearNpcs();
    for (const def of m.npcs) { const human = this.createHuman(def.look, null); human.root.position.set(def.pos.x, 0.12, def.pos.z); human.root.rotation.y = def.face; this.npcs.push({ def, human }); }
  }
  beginMission(idx: number, immediate: boolean) {
    this.progress = idx; const m = this.mission();
    if (!m) { this.ms.state = 'none'; this.objective = ''; this.objPos = null; this.marker.setEnabled(false); this.clearNpcs(); return; }
    this.spawnNpcs(m);
    if (m.giver && !immediate) { this.ms.state = 'pending'; this.objective = `Parle à ${m.npcs.find((n) => n.id === m.giver!.npc)?.name ?? 'votre contact'}`; this.objPos = m.giver.pos; this.objR = 7; this.marker.setEnabled(true); }
    else if (!immediate) { this.ms.state = 'pending'; this.ms.auto = 6; this.objective = ''; this.objPos = null; this.marker.setEnabled(false); }
    else this.startMission();
  }
  private startMission() {
    const m = this.mission(); if (!m) return; this.ms.state = 'active'; this.ms.step = -1; this.ms.timer = null; this.ms.cp = 0;
    if (m.clock !== undefined && this.started) { /* horloge conservée */ }
    this.toastMsg(`Mission : ${m.title}`); this.nextStep();
  }
  private nextStep() {
    const m = this.mission(); if (!m) return; this.ms.step++; this.ms.timer = null; this.ms.failT = 0;
    const s = m.step[this.ms.step]; if (!s) return;
    this.enterStep(s);
  }
  private enterStep(s: Step) {
    this.marker.setEnabled(false); this.marker2.setEnabled(false); this.objPos = null;
    if (s.t === 'say') { this.objective = ''; this.openDialogue(s.lines, () => this.nextStep()); }
    else if (s.t === 'goto') { this.objective = s.text; this.objPos = s.to; this.objR = s.r; this.ms.timer = s.time ?? null; this.marker.setEnabled(true); }
    else if (s.t === 'race') { this.ms.cp = 0; this.ms.timer = s.time; this.objective = s.text; this.objPos = s.pts[0]; this.objR = 14; this.marker.setEnabled(true); }
    else if (s.t === 'follow') {
      this.objective = s.text; this.ms.failT = 0; this.ms.target = this.traffic.spawnAt(s.spawn.i, s.spawn.j, s.spawn.d, 0.6, { spec: 'marlin', color: '#101014', goal: s.goal, target: true, cruise: 12.5 });
      this.objPos = null;
    } else if (s.t === 'reward') {
      this.cash += s.cash; if (s.unlock) this.owned.add(s.unlock); if (s.upgrade) this.upgrades++;
      this.toastMsg(`+${s.cash} $ — ${s.note}`, 5); this.audio.blip(988, 0.25);
      this.progress++; this.ms.state = 'none'; this.saveGame(); this.beginMission(this.progress, false);
    }
  }
  private failStep(msg: string) {
    this.toastMsg(msg, 4); const m = this.mission(); if (!m) return; const s = m.step[this.ms.step];
    if (this.ms.target) { this.ms.target.dead = true; this.ms.target = null; }
    if (s) this.enterStep(s);
  }
  private updateMission(dt: number) {
    if (this.ms.state === 'pending') {
      const m = this.mission(); if (!m) return;
      if (m.giver) { const px = this.inCar && this.veh ? this.veh.x : this.px, pz = this.inCar && this.veh ? this.veh.z : this.pz; if (Math.hypot(px - m.giver.pos.x, pz - m.giver.pos.z) < 7) this.startMission(); }
      else if (this.mode === 'play') { this.ms.auto -= dt; if (this.ms.auto <= 0) this.startMission(); }
      return;
    }
    if (this.ms.state !== 'active') return;
    const m = this.mission(); if (!m) return; const s = m.step[this.ms.step]; if (!s) return;
    const px = this.inCar && this.veh ? this.veh.x : this.px, pz = this.inCar && this.veh ? this.veh.z : this.pz;
    if (this.mode === 'play' && this.ms.timer !== null && (s.t === 'goto' || s.t === 'race')) { this.ms.timer -= dt; if (this.ms.timer <= 0) { this.failStep('Temps écoulé ! Recommence.'); return; } }
    if (s.t === 'goto') {
      const d = Math.hypot(px - s.to.x, pz - s.to.z);
      if (d < s.r && (!s.car || this.inCar)) { this.audio.blip(880); this.nextStep(); }
    } else if (s.t === 'race') {
      const p = s.pts[this.ms.cp]; const d = Math.hypot(px - p.x, pz - p.z);
      if (d < 16 && this.inCar) { this.ms.cp++; this.audio.blip(1100, 0.15); if (this.ms.cp >= s.pts.length) { this.nextStep(); return; } this.objPos = s.pts[this.ms.cp]; this.toastMsg(`Point ${this.ms.cp}/${s.pts.length}`); }
      this.objective = `${s.text} (${this.ms.cp}/${s.pts.length})`;
      if (this.ms.cp + 1 < s.pts.length) { this.marker2.setEnabled(true); this.marker2.position.set(s.pts[this.ms.cp + 1].x, 15, s.pts[this.ms.cp + 1].z); } else this.marker2.setEnabled(false);
    } else if (s.t === 'follow') {
      const t = this.ms.target; if (!t) return; this.objPos = { x: t.x, z: t.z };
      const d = Math.hypot(px - t.x, pz - t.z);
      this.marker.setEnabled(false);
      if (d > 150) { this.ms.failT += dt; if (this.ms.failT > 8) this.failStep('Tu as perdu Kruger…'); } else this.ms.failT = 0;
      if (t.arrived) { if (d < 45) { t.dead = true; this.ms.target = null; this.nextStep(); } else this.objective = 'Rapproche-toi de la berline noire'; }
    }
  }

  // ------------------------------------------------------------------------------------ nouvelle partie / sauvegarde
  newGame() {
    this.audio.start(); this.audio.radio(false);
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    this.cash = START_CASH; this.owned = new Set(['vortex']); this.colors = {}; this.hpMap = {}; this.upgrades = 0; this.progress = 0; this.health = 100;
    this.spawnVeh('vortex', LOCS.carSpawn.x, LOCS.carSpawn.z, Math.PI / 2);
    this.px = LOCS.garage.x - 1; this.pz = LOCS.garage.z + 0.5; this.ph = 0; this.footYaw = 0; this.inCar = false; this.human.root.setEnabled(true);
    this.sky.hour = 17.4; this.sky.setWeather('clear'); this.started = true; this.startCinematic();
  }
  continueGame() {
    this.audio.start(); this.loadSave(true); this.started = true; this.mode = 'play';
    this.world.update(this.px, this.pz, true);
    this.beginMission(this.progress, this.progress === 0);
    if (this.ms.state === 'active' && this.progress === 0) { /* démarre au dialogue de Lola */ }
    this.toastMsg('Partie chargée');
  }
  private loadSave(apply: boolean) {
    let raw: string | null = null; try { raw = localStorage.getItem(SAVE_KEY); } catch { raw = null; }
    if (!raw) return; let s: Save; try { s = JSON.parse(raw) as Save; } catch { return; }
    if (!apply) { this.px = s.carX ?? this.px; this.pz = s.carZ ?? this.pz; return; }
    this.cash = s.cash; this.progress = s.mission; this.owned = new Set(s.owned); this.colors = s.colors ?? {}; this.hpMap = s.hp ?? {}; this.upgrades = s.upgrades ?? 0; this.health = s.health ?? 100;
    this.sky.hour = s.hour; this.px = s.x; this.pz = s.z; this.ph = s.h; this.footYaw = s.h;
    this.spawnVeh(s.cur in SPECS ? s.cur : 'vortex', s.carX, s.carZ, s.carH);
    if (s.inCar) { this.enterCar(); this.px = s.carX; this.pz = s.carZ; } else { this.inCar = false; this.human.root.setEnabled(true); }
  }
  saveGame(silent = false) {
    if (!this.started || !this.veh || this.mode === 'title') return;
    const v = this.veh; this.hpMap[v.id] = v.hp;
    const s: Save = { v: 1, cash: this.cash, mission: this.progress, owned: [...this.owned], colors: this.colors, cur: v.id, hp: this.hpMap, hour: this.sky.hour, upgrades: this.upgrades, x: this.inCar ? v.x : this.px, z: this.inCar ? v.z : this.pz, h: this.inCar ? v.h : this.ph, inCar: this.inCar, carX: v.x, carZ: v.z, carH: v.h, health: this.health };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); this.hasSave = true; if (!silent) this.toastMsg('Partie sauvegardée'); } catch { /* quota */ }
  }
  quitToTitle() { this.saveGame(true); this.mode = 'title'; this.dialogue = null; this.clearNpcs(); this.ms.state = 'none'; if (this.ms.target) { this.ms.target.dead = true; this.ms.target = null; } this.marker.setEnabled(false); this.marker2.setEnabled(false); this.objective = ''; this.started = false; this.inCar = false; this.human.root.setEnabled(false); }

  // ------------------------------------------------------------------------------------ cinématique d'introduction
  startCinematic() {
    this.mode = 'cinematic'; this.cinT = 0; this.world.update(-60, -500, true); this.toastMsg('', 0);
  }
  skipCinematic() { if (this.mode === 'cinematic') this.endCinematic(); }
  private endCinematic() {
    this.caption = null; this.mode = 'play'; this.px = LOCS.garage.x - 3; this.pz = LOCS.garage.z + 2; this.footYaw = Math.PI / 2; this.ph = Math.PI / 2; this.camH = 0;
    this.world.update(this.px, this.pz, true);
    this.beginMission(0, true); this.saveGame(true);
  }
  private updateCinematic(dt: number) {
    this.cinT += dt; let t = this.cinT; let idx = 0;
    for (; idx < INTRO_SHOTS.length; idx++) { if (t < INTRO_SHOTS[idx].dur) break; t -= INTRO_SHOTS[idx].dur; }
    if (idx >= INTRO_SHOTS.length) { this.endCinematic(); return; }
    const sh = INTRO_SHOTS[idx]; const k = smooth(t / sh.dur);
    const p = sh.a.p.map((a, n) => lerp(a, sh.b.p[n], k)); const tg = sh.a.t.map((a, n) => lerp(a, sh.b.t[n], k));
    this.camera.position.set(p[0], p[1], p[2]); this.camera.setTarget(new Vector3(tg[0], tg[1], tg[2]));
    this.camera.fov = idx === 2 ? 0.7 : 0.85;
    this.caption = t > 0.6 && t < sh.dur - 0.8 ? sh.cap : null;
    this.world.update(p[0], p[2]);
    this.px = LOCS.garage.x - 3; this.pz = LOCS.garage.z + 2;
  }

  // ------------------------------------------------------------------------------------ caméra
  private updateCamera(dt: number) {
    const cam = this.camera; let tx = 0, ty = 0, tz = 0;
    // entrées de regard
    if (input.lookDX || input.lookDY) { this.look.last = this.time; this.look.yaw += input.lookDX * 0.0055; this.look.pitch = clamp(this.look.pitch + input.lookDY * 0.004, -0.5, 0.9); if (!this.inCar) this.footYaw += input.lookDX * 0.0055; }
    input.lookDX = 0; input.lookDY = 0;
    const idle = this.time - this.look.last;
    let fov = this.fovBase;
    if (this.mode === 'title') {
      const a = this.time * 0.12 + 1; const c = LOCS.carSpawn;
      cam.position.set(c.x + Math.cos(a) * 9, 3.2, c.z + Math.sin(a) * 9); cam.setTarget(new Vector3(c.x, 1, c.z)); cam.fov = 0.8; this.camPos.copyFrom(cam.position); return;
    }
    if (this.inCar && this.veh) {
      const v = this.veh; const sp = Math.hypot(v.vx, v.vz);
      const sh = Math.sin(v.h), ch = Math.cos(v.h);
      if (this.camMode === 2 || this.camMode === 1) {
        if (idle > 1.2) { this.look.yaw = damp(this.look.yaw, 0, 4, dt); this.look.pitch = damp(this.look.pitch, 0, 4, dt); }
        this.look.yaw = clamp(this.look.yaw, -2.2, 2.2);
        const e = v.model.eye; let ex = e.x, ey = e.y, ez = e.z;
        if (this.camMode === 1) { ex = 0; ey = v.spec.hood + 0.55; ez = v.spec.L / 2 - 0.2; }
        const wx = v.x + ex * ch + ez * sh, wz = v.z - ex * sh + ez * ch;
        cam.position.set(wx, ey + v.model.body.position.y * 0 + v.pitch * -0.5, wz);
        const yaw = v.h + this.look.yaw, pit = -this.look.pitch * 0.6 + v.pitch * 0.8;
        cam.setTarget(new Vector3(wx + Math.sin(yaw) * Math.cos(pit) * 10, cam.position.y - Math.sin(pit) * 10, wz + Math.cos(yaw) * Math.cos(pit) * 10));
        fov = this.camMode === 2 ? 1.05 : 1.0; cam.minZ = 0.12;
      } else {
        cam.minZ = 0.25;
        if (idle > 1.8) { this.look.yaw = damp(this.look.yaw, 0, 2.2, dt); this.look.pitch = damp(this.look.pitch, 0, 2, dt); }
        this.camH = lerpAngle(this.camH, v.h, Math.min(1, dt * (sp > 3 ? 4 : 1.5)));
        const yaw = this.camH + this.look.yaw; const pit = 0.2 + this.look.pitch * 0.6; const dist = 7.2 + Math.min(sp, 60) * 0.045;
        tx = v.x + sh * 1.5; ty = 1.3; tz = v.z + ch * 1.5;
        this.placeOrbit(tx, ty, tz, yaw, pit, dist, dt, 9);
        fov = this.fovBase + Math.min(sp / 60, 1) * 0.22;
      }
    } else {
      cam.minZ = 0.25;
      if (this.mode !== 'cinematic') {
        const yaw = this.footYaw; const pit = 0.28 + this.look.pitch * 0.7;
        this.placeOrbit(this.px, 1.55, this.pz, yaw, pit, 4.8, dt, 14);
      }
    }
    if (this.shake > 0.01) { const s = this.shake * 0.12; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; this.shake = damp(this.shake, 0, 6, dt); }
    cam.fov = damp(cam.fov, fov, 4, dt);
    this.camPos.copyFrom(cam.position);
  }
  private placeOrbit(tx: number, ty: number, tz: number, yaw: number, pit: number, dist: number, dt: number, rate: number) {
    const dx = -Math.sin(yaw) * Math.cos(pit), dy = Math.sin(pit), dz = -Math.cos(yaw) * Math.cos(pit);
    let d = dist;
    for (let s = 1; s <= 6; s++) { const t = (s / 6) * dist; const x = tx + dx * t, z = tz + dz * t, y = ty + dy * t; if (y < 0.5 || this.world.inside(x, z, 0.35) && y < 60) { d = Math.max(1.2, t - dist / 6); break; } }
    const wx = tx + dx * d, wy = Math.max(0.5, ty + dy * d), wz = tz + dz * d;
    const k = 1 - Math.exp(-rate * dt); const c = this.camera.position;
    if (!isFinite(c.x) || Math.hypot(c.x - wx, c.z - wz) > 60) c.set(wx, wy, wz); else c.set(lerp(c.x, wx, k), lerp(c.y, wy, k), lerp(c.z, wz, k));
    this.camera.setTarget(new Vector3(tx, ty, tz));
  }

  // ------------------------------------------------------------------------------------ boucle principale
  private readInput() {
    const k = this.keys; const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0);
    const ky = (k.has('KeyW') || k.has('ArrowUp') || k.has('KeyZ') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const tm = Math.hypot(input.moveX, input.moveY) > 0.05;
    return { mx: tm ? input.moveX : kx, my: tm ? input.moveY : ky, gas: Math.max(input.gas, !this.inCar ? 0 : (ky > 0 ? 1 : 0), (tm && input.moveY > 0.7 && this.inCar) ? 0 : 0), brake: Math.max(input.brake, this.inCar && ky < 0 ? 1 : 0, k.has('ShiftLeft') && this.inCar ? 1 : 0), hand: input.hand || k.has('Space'), sprint: input.sprint || k.has('ShiftLeft'), horn: input.horn || k.has('KeyH') };
  }
  private frame() {
    const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.05); if (!(dt > 0)) return;
    this.time += dt;
    if (this.mode === 'loading') return;
    const paused = this.mode === 'pause' || this.mode === 'garage';
    const inp = this.readInput();
    const play = this.mode === 'play';
    if (this.edge.interact) { this.edge.interact = false; this.interact(); }
    if (this.edge.cam) { this.edge.cam = false; this.toggleCam(); }
    if (this.edge.lights) { this.edge.lights = false; this.toggleLights(); }
    const v = this.veh;
    if (this.mode !== 'pause') {
      // véhicule (physique active même quand on est à pied : il finit par s'arrêter)
      if (v) {
        const ctl = this.inCar && play;
        if (this.mode !== 'title' && this.mode !== 'cinematic') {
          const steer = ctl ? inp.mx : 0; const thr = ctl ? inp.gas : 0; const brk = ctl ? inp.brake : 0;
          const moving = Math.hypot(v.vx, v.vz) > 0.05 || ctl || Math.abs(v.hp) < 0;
          if (moving) this.drive(dt, steer, thr, this.inCar && !ctl ? 1 : brk, ctl ? inp.hand : !this.inCar);
          else { v.braking = false; v.skid = 0; }
        }
        // phares automatiques
        if (this.inCar && !this.pressed.autoL) { /* manuel + auto */ }
        const wantL = this.sky.night > 0.35 || this.sky.rain > 0.5;
        if (this.inCar && this.time - this.nightT > 3) { this.nightT = this.time; if (wantL !== v.lights && !this.pressed.manualL) v.lights = wantL; }
        this.syncVeh();
        this.updateHeadlight(v);
        if (!this.inCar && v.lights && Math.hypot(v.vx, v.vz) < 0.2) { /* phares restent allumés */ }
      }
      if (this.mode === 'play' || this.mode === 'dialogue') {
        if (!this.inCar) { const act = play; this.walk(dt, act ? inp.mx : 0, act ? inp.my : 0, act && inp.sprint); if (!act) this.human.walk(this.walkPhase, 0); }
        else if (v) { this.px = v.x; this.pz = v.z; }
        this.audio.horn(play && this.inCar && inp.horn);
        this.findPrompt();
        this.updateMission(dt);
        this.updateNpcs();
        if (play) { this.saveT += dt; if (this.saveT > 45) { this.saveT = 0; this.saveGame(true); } }
      }
      if (this.mode === 'cinematic') this.updateCinematic(dt);
      this.updateCamera(dt);
      // monde
      const cx = this.mode === 'cinematic' ? this.camera.position.x : this.inCar && v ? v.x : this.px, cz = this.mode === 'cinematic' ? this.camera.position.z : this.inCar && v ? v.z : this.pz;
      if (this.mode === 'title') this.world.update(LOCS.carSpawn.x, LOCS.carSpawn.z); else this.world.update(cx, cz);
      this.sky.update(dt, this.camPos, paused ? 0 : 1);
      this.mats.tick(dt, this.sky.top, this.sky.hor, this.sky.night);
      this.mats.updateSignals(this.traffic.time);
      this.nightApply(dt);
      this.markers(dt);
      // trafic & piétons
      if (this.mode !== 'title') {
        const fx = this.camera.getForwardRay(1).direction; const fwd = { x: fx.x, z: fx.z };
        this.blockers.length = 0; this.peds.blockers(this.blockers);
        if (v) { const sh = Math.sin(v.h), ch = Math.cos(v.h); for (const zo of [-1.3, 0, 1.3]) this.blockers.push({ x: v.x + sh * zo, z: v.z + ch * zo, r: 1.1 }); }
        if (!this.inCar) this.blockers.push({ x: this.px, z: this.pz, r: 0.6 });
        if (this.mode !== 'cinematic') { this.traffic.update(dt, cx, cz, fwd, this.blockers); this.peds.update(dt, cx, cz, fwd); }
      }
      // ombres : suivent le joueur
      if (this.sky.sun.shadowEnabled) { const d = this.sky.sun.direction; const tx = this.mode === 'cinematic' ? this.camera.position.x : cx, tz = this.mode === 'cinematic' ? this.camera.position.z : cz; this.sky.sun.position.set(tx - d.x * 110, 0 - d.y * 110, tz - d.z * 110); }
      // audio
      if (v && this.audio.ctx) this.audio.engine(v.rpm, input.gas > 0 || this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0.2, this.inCar && this.mode !== 'title', Math.hypot(v.vx, v.vz), this.inCar ? v.skid : 0, this.sky.rain, this.inCar);
    }
    this.perf(dt);
    this.mmT -= dt; if (this.mmT <= 0) { this.mmT = 0.08; this.drawMinimap(); }
    this.toastT -= dt; if (this.toastT <= 0) this.toast = null;
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.1; this.emitHud(); }
  }
  private updateHeadlight(v: Veh) {
    const sp = this.headSpot; const on = v.lights && this.mode !== 'title';
    sp.intensity = on ? 2.4 : 0; if (!on) return;
    const sh = Math.sin(v.h), ch = Math.cos(v.h);
    sp.position.set(v.x + sh * (v.spec.L / 2), 0.8, v.z + ch * (v.spec.L / 2));
    sp.direction.set(sh, -0.1, ch);
  }
  private nightApply(dt: number) {
    this.nightT2 -= dt; if (this.nightT2 > 0) return; this.nightT2 = 0.2;
    this.mats.setNight(this.sky.night, this.sky.rain);
  }
  private nightT2 = 0;
  private markers(dt: number) {
    void dt; const m = this.marker;
    if (this.objPos && m.isEnabled()) {
      m.position.set(this.objPos.x, 0, this.objPos.z); const r = this.objR * (0.9 + 0.08 * Math.sin(this.time * 3));
      m.scaling.set(r, 1, r);
      (m.getChildren()[0] as Mesh).scaling.y = 1; // faisceau
    }
  }
  private updateNpcs() {
    for (const n of this.npcs) {
      const d = Math.hypot(n.def.pos.x - this.px, n.def.pos.z - this.pz); const on = d < 220; n.human.root.setEnabled(on);
      if (on && d < 25) n.human.root.rotation.y = lerpAngle(n.human.root.rotation.y, Math.atan2(this.px - n.def.pos.x, this.pz - n.def.pos.z), 0.08);
      if (on) n.human.walk(this.time * 2, 0);
    }
  }
  private perf(dt: number) {
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc >= 2) {
      this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0;
      if (this.auto && (this.mode === 'play' || this.mode === 'dialogue')) {
        if (this.fps < 29) { this.lowT++; this.highT = 0; } else if (this.fps > 56) { this.highT++; this.lowT = 0; } else { this.lowT = 0; this.highT = 0; }
        if (this.lowT >= 2 && this.tier > 0) { this.applyTier(this.tier - 1); this.lowT = 0; }
        if (this.highT >= 5 && this.tier < this.maxTier) { this.applyTier(this.tier + 1); this.highT = 0; }
      }
    }
  }

  // ------------------------------------------------------------------------------------ interface
  toastMsg(t: string, s = 2.6) { this.toast = t || null; this.toastT = s; }
  togglePause() { if (this.mode === 'play') { this.mode = 'pause'; this.saveGame(true); } else if (this.mode === 'pause') this.mode = 'play'; }
  setPaused(p: boolean) { if (p && this.mode === 'play') this.togglePause(); else if (!p && this.mode === 'pause') this.mode = 'play'; }
  setWeather(w: WeatherName) { this.sky.auto = false; this.sky.setWeather(w); }
  setVolume(v: number) { this.audio.setVolume(v); }
  setHour(h: number) { this.sky.hour = h; }

  emitHud(force = false) {
    void force; const v = this.veh; const sp = v ? Math.hypot(v.vx, v.vz) : 0;
    const cx = this.inCar && v ? v.x : this.px, cz = this.inCar && v ? v.z : this.pz;
    const dialog = this.dialogue ? { who: this.dialogue.lines[this.dialogue.i].who, text: this.dialogue.lines[this.dialogue.i].text, i: this.dialogue.i, n: this.dialogue.lines.length } : null;
    const s = this.ms.state === 'active' ? this.mission()?.step[this.ms.step] : undefined;
    const showTimer = this.ms.timer !== null && s && (s.t === 'goto' || s.t === 'race');
    const m = this.mission();
    this.onHud({
      mode: this.mode, loading: this.loadP, stage: this.stage, speed: Math.round(sp * 3.6), gear: v && sp > 0.3 ? v.gear : 0, rpm: v?.rpm ?? 0, inCar: this.inCar,
      health: Math.round(this.health), carHp: Math.round(v?.hp ?? 100), cash: this.cash, clock: fmtTime(this.sky?.hour ?? 12), weather: this.sky ? WEATHER_FR[this.sky.weather] : '',
      place: DISTRICT_NAMES[district(clamp(cellOf(cx), I_MIN, I_MAX), clamp(cellOf(cz), J_MIN, J_MAX))],
      objective: this.objective, objDist: this.objPos ? Math.round(Math.hypot(this.objPos.x - cx, this.objPos.z - cz)) : null,
      timer: showTimer ? Math.max(0, Math.ceil(this.ms.timer!)) : null, prompt: this.mode === 'play' ? this.prompt?.text ?? null : null,
      dialogue: dialog, caption: this.mode === 'cinematic' ? this.caption : null, toast: this.toast, quality: this.engine ? this.qualityLabel : '', fps: Math.round(this.fps),
      cam: this.camMode, radio: this.audio.radioOn, lights: !!v?.lights, mission: m ? (this.ms.state === 'pending' ? `Prochaine : ${m.title}` : m.title) : 'Mode libre', hasSave: this.hasSave,
      garage: this.mode === 'garage' ? { cars: Object.keys(SPECS).filter((k) => ['vortex', 'marlin', 'bison'].includes(k)).map((id) => ({ id, name: SPECS[id].name, owned: this.owned.has(id), hp: Math.round(id === this.curCar ? v?.hp ?? 100 : this.hpMap[id] ?? 100), color: this.colors[id] ?? SPECS[id].color })), cur: this.curCar, colors: CAR_COLORS, cash: this.cash } : null,
      cinematic: this.mode === 'cinematic', night: this.sky?.night ?? 0, rain: this.sky?.rain ?? 0,
    });
  }

  private drawMinimap() {
    const cv = this.minimap; if (!cv || this.mode === 'title' || this.mode === 'loading') return; const c = cv.getContext('2d'); if (!c) return;
    const W = cv.width, H = cv.height; const v = this.veh; const px = this.inCar && v ? v.x : this.px, pz = this.inCar && v ? v.z : this.pz;
    const heading = this.inCar && v ? v.h : this.footYaw; const scale = (W / 2) / 190;
    c.clearRect(0, 0, W, H); c.save(); c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#10161d'; c.fillRect(0, 0, W, H);
    c.translate(W / 2, H / 2); c.rotate(-heading); c.scale(scale, -scale); c.translate(-px, -pz);
    const ci = cellOf(px), cj = cellOf(pz);
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) {
      if (i < I_MIN || i > I_MAX || j < J_MIN || j > J_MAX) continue; const d = district(i, j); const ox = i * CELL, oz = j * CELL;
      c.fillStyle = d === 'park' ? '#1f4a2a' : d === 'beach' ? '#6d6240' : d === 'port' ? '#37424d' : d === 'industrial' ? '#2f3338' : d === 'downtown' ? '#3a4150' : d === 'highway' ? '#22262b' : '#2b3036';
      c.fillRect(ox + 16, oz + 16, 104, 104);
      c.fillStyle = '#4a525c';
      if (d === 'highway') c.fillRect(ox, oz + 27, CELL, 34);
      c.fillRect(ox, oz, 16, CELL); if (d !== 'beach') c.fillRect(ox, oz, CELL, 16);
    }
    // objectif
    if (this.objPos) {
      const dx = this.objPos.x - px, dz = this.objPos.z - pz; const dd = Math.hypot(dx, dz); const lim = 175;
      const k = dd > lim ? lim / dd : 1; const ox = px + dx * k, oz = pz + dz * k;
      c.fillStyle = '#ffd21f'; c.beginPath(); c.arc(ox, oz, dd > lim ? 9 : 12, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke();
    }
    c.restore();
    c.save(); c.translate(W / 2, H / 2); c.fillStyle = '#35d0ff'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 5); c.lineTo(-8, 9); c.closePath(); c.fill(); c.stroke(); c.restore();
    c.strokeStyle = '#8fa3b8'; c.lineWidth = 3; c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); c.stroke();
  }
}
export { HW_Z, DIRS, I_MAX };
